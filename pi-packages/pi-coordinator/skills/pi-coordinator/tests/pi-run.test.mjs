import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const driver = join(here, '..', 'scripts', 'pi-run.mjs');

const FAKE = `#!/usr/bin/env node
const mode = process.env.FAKE_PI_MODE;
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
process.stdin.setEncoding('utf8');
let buf = '';
process.stdin.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line.includes('get_last_assistant_text')) { out({ type: 'response', command: 'get_last_assistant_text', data: { text: mode === 'timeout' ? '' : 'done' } }); } } });
process.stdin.on('end', () => process.exit(0));
if (mode === 'timeout') { out({ type: 'auto_retry_end', success: false }); out({ type: 'agent_settled' }); }
else if (mode === 'nocommit') { out({ type: 'tool_execution_start', toolName: 'read', args: { path: 'a.txt' } }); out({ type: 'tool_execution_end', toolName: 'read', isError: false, result: { content: [{ text: 'a' }] } }); out({ type: 'agent_settled' }); }
else { out({ type: 'tool_execution_start', toolName: 'write', args: { file_path: 'a.txt' } }); out({ type: 'tool_execution_end', toolName: 'write', isError: false, result: { content: [{ text: 'ok' }] } }); out({ type: 'agent_settled' }); }
setTimeout(() => process.exit(0), 8000);
`;

const git = (args, cwd) => spawnSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' });
const must = (r) => { if (r.status !== 0) throw new Error(`${r.error || r.stderr}`); return r.stdout.trim(); };

const setup = () => {
  const root = mkdtempSync(join(tmpdir(), 'pi-run-test-'));
  const fakebin = join(root, 'fakebin');
  mkdirSync(fakebin);
  writeFileSync(join(fakebin, 'pi'), FAKE);
  chmodSync(join(fakebin, 'pi'), 0o755);

  const repo = join(root, 'repo');
  mkdirSync(repo);
  must(git(['init', '-q', '-b', 'main'], repo));
  must(git(['-c', 'user.name=t', '-c', 'user.email=t@e', 'commit', '-q', '--allow-empty', '-m', 'init'], repo));
  const worktree = join(repo, '.worktrees', 'fix', 'pi-u');
  must(git(['worktree', 'add', '-q', '.worktrees/fix/pi-u', '-b', 'fix/pi-u', 'main'], repo));

  const prompt = join(root, 'prompt.txt');
  writeFileSync(prompt, 'task');
  const out = join(root, 'out');
  const work = join(root, 'work');
  mkdirSync(work);
  return { root, fakebin, worktree, prompt, out, work };
};

const run = (mode, f) => spawnSync(process.execPath, [driver, f.worktree, f.prompt, f.out], {
  encoding: 'utf8',
  timeout: 20000,
  env: {
    ...process.env,
    PI_VERIFY_CMD: '',
    PI_EXTRA_ARGS: '',
    PATH: `${f.fakebin}:${process.env.PATH}`,
    FAKE_PI_MODE: mode,
    MAXTOOLS: '7',
    PI_WORK: f.work,
    PI_BASE: 'main',
  },
});

const outcome = (f) => (existsSync(join(f.out, 'result.txt')) ? readFileSync(join(f.out, 'result.txt'), 'utf8') : '');
const summary = (f) => (existsSync(join(f.out, 'result.txt')) ? readFileSync(join(f.out, 'result.txt'), 'utf8').split('\n').slice(1).join('\n') : '');

test('writes meta.json with maxTools, base, prefix and head at start', () => {
  const f = setup();
  run('normal', f);
  const meta = JSON.parse(readFileSync(join(f.out, 'meta.json'), 'utf8'));
  assert.equal(meta.maxTools, 7);
  assert.equal(meta.base, 'main');
  assert.equal(meta.prefix, 'fix');
  assert.equal(meta.headAtStart, must(git(['rev-parse', 'HEAD'], f.worktree)));
  assert.equal(typeof meta.startedAt, 'number');
});

test('empty turn after failed auto retry is ERROR', () => {
  const f = setup();
  const r = run('timeout', f);
  assert.equal(outcome(f).split('\n')[0], 'OUTCOME: ERROR');
  assert.equal(r.status, 1);
  assert.match(summary(f), /provider timeout/);
});

test('unchanged HEAD without file-changing tool calls is ERROR', () => {
  const f = setup();
  const r = run('nocommit', f);
  assert.equal(outcome(f).split('\n')[0], 'OUTCOME: ERROR');
  assert.equal(r.status, 1);
  assert.match(summary(f), /no new commit/);
});

test('a changed file with no gate stays SETTLED-UNVERIFIED', () => {
  const f = setup();
  const r = run('normal', f);
  assert.equal(outcome(f).split('\n')[0], 'OUTCOME: SETTLED-UNVERIFIED');
  assert.equal(r.status, 0);
});
