// progress.sh tests: JSON snapshot, unit filtering, non-TTY snapshot output, missing/empty
// PI_WORK, prefix-scoped worktree discovery, and requested-but-absent units.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'progress.sh');

const gitIn = (repo, args) =>
  execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'prog-'));
  const repo = join(root, 'repo');
  const S = join(root, 'work');
  mkdirSync(repo, { recursive: true });
  mkdirSync(S, { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo });
  gitIn(repo, ['config', 'user.email', 't@example.com']);
  gitIn(repo, ['config', 'user.name', 't']);
  writeFileSync(join(repo, 'f.txt'), 'x\n');
  gitIn(repo, ['add', 'f.txt']);
  gitIn(repo, ['commit', '-q', '-m', 'init']);
  execFileSync('git', ['worktree', 'add', '-q', '-b', 'fix-b', join(repo, '.worktrees/fix/pi-b'), 'main'], { cwd: repo });
  execFileSync('git', ['worktree', 'add', '-q', '-b', 'fix-c', join(repo, '.worktrees/fix/pi-c'), 'main'], { cwd: repo });

  const outA = join(S, 'out-a');
  mkdirSync(outA, { recursive: true });
  writeFileSync(join(outA, 'state.txt'), '1 running\n');
  writeFileSync(join(outA, 'events.jsonl'), '{"type":"tool_execution_start","toolName":"bash"}\n{"type":"tool_execution_start","toolName":"read"}\n');

  const outB = join(S, 'out-b');
  mkdirSync(outB, { recursive: true });
  writeFileSync(join(outB, 'state.txt'), '1 running\n');
  writeFileSync(join(outB, 'meta.json'), JSON.stringify({ maxTools: 3, headAtStart: gitIn(repo, ['rev-parse', 'HEAD']) }));
  writeFileSync(join(outB, 'result.txt'), 'OUTCOME: CAPPED\nbudget\n');
  writeFileSync(join(outB, 'events.jsonl'), '{"type":"tool_execution_start","toolName":"bash"}\n{"type":"tool_execution_start","toolName":"bash"}\n{"type":"tool_execution_start","toolName":"bash"}\n');
  writeFileSync(join(repo, '.worktrees/fix/pi-b', 'dirty.txt'), 'd\n');

  const outC = join(S, 'out-c');
  mkdirSync(outC, { recursive: true });
  writeFileSync(join(outC, 'result.txt'), 'OUTCOME: VERIFIED\nok\n');
  writeFileSync(join(outC, 'meta.json'), JSON.stringify({ headAtStart: gitIn(join(repo, '.worktrees/fix/pi-c'), ['rev-parse', 'HEAD']) }));

  const outD = join(S, 'out-d');
  mkdirSync(outD, { recursive: true });
  writeFileSync(join(outD, 'result.txt'), 'OUTCOME: VERIFIED\nok\n');

  return { repo, S };
}

function run(args, env, timeout = 15_000) {
  const e = { ...process.env, ...env };
  for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k];
  const r = spawnSync('bash', [script, ...args], { env: e, encoding: 'utf8', timeout });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

test('json snapshot lists units with expected warnings and landed flags', () => {
  const { repo, S } = fixture();
  const r = run(['--once', '--json'], { PI_WORK: S, PI_REPO: repo, PI_BASE: 'main' });
  assert.equal(r.status, 0);
  const rows = JSON.parse(r.stdout);
  assert.deepEqual(rows.map((x) => x.unit).sort(), ['a', 'b', 'c', 'd']);
  const b = rows.find((x) => x.unit === 'b');
  assert.ok(b.warnings.some((w) => w.includes('CAPPED with 1 uncommitted')));
  const c = rows.find((x) => x.unit === 'c');
  assert.ok(c.warnings.some((w) => w.includes('no new commit')));
  const d = rows.find((x) => x.unit === 'd');
  assert.equal(d.landed, true);
});

test('json unit filter returns only the requested unit', () => {
  const { repo, S } = fixture();
  const r = run(['--once', '--json', 'b'], { PI_WORK: S, PI_REPO: repo, PI_BASE: 'main' });
  assert.equal(r.status, 0);
  const rows = JSON.parse(r.stdout);
  assert.deepEqual(rows.map((x) => x.unit), ['b']);
});

test('non-tty snapshot has no ANSI escapes and renders the table header', () => {
  const { repo, S } = fixture();
  const r = run(['--once'], { PI_WORK: S, PI_REPO: repo, PI_BASE: 'main' });
  assert.equal(r.status, 0);
  assert.ok(!r.stdout.includes('\x1b['));
  assert.match(r.stdout, /UNIT \| STATE/);
});

test('missing PI_WORK dir exits 0 with a missing marker', () => {
  const root = mkdtempSync(join(tmpdir(), 'prog-'));
  const r = run(['--once'], { PI_WORK: join(root, 'absent'), PI_REPO: undefined });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /\(missing\)/);
  assert.match(r.stdout, /no workers/);
});

test('empty PI_WORK exits 0 with no workers under', () => {
  const S = mkdtempSync(join(tmpdir(), 'prog-'));
  const r = run(['--once'], { PI_WORK: S, PI_REPO: undefined });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /no workers under/);
});

test('prefix scopes worktree discovery', () => {
  const { repo, S } = fixture();
  const ok = run(['--once', '--json', '--prefix', 'fix'], { PI_WORK: S, PI_REPO: repo, PI_BASE: 'main' });
  assert.equal(ok.status, 0);
  assert.ok(JSON.parse(ok.stdout).length > 0);
  const other = run(['--once', '--json', '--prefix', 'other'], { PI_WORK: S, PI_REPO: repo, PI_BASE: 'main' });
  assert.equal(other.status, 0);
  const rows = JSON.parse(other.stdout);
  for (const u of ['b', 'c']) {
    const row = rows.find((x) => x.unit === u);
    assert.equal(row.landed, false);
    assert.equal(row.commits, null);
  }
});

test('footer counts phase-suffixed running states', () => {
  const root = mkdtempSync(join(tmpdir(), 'prog-'));
  const repo = join(root, 'repo');
  const S = join(root, 'work');
  mkdirSync(repo, { recursive: true });
  mkdirSync(join(S, 'out-x'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo });
  writeFileSync(join(S, 'out-x', 'state.txt'), '1 running: prompt sent\n');
  const r = run(['--once'], { PI_WORK: S, PI_REPO: repo });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /running=1/);
  assert.doesNotMatch(r.stdout, /running=0/);
});

test('requested unit without out dir is reported', () => {
  const { repo, S } = fixture();
  const r = run(['--once', 'zzz'], { PI_WORK: S, PI_REPO: repo, PI_BASE: 'main' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /requested zzz: no out-zzz/);
});
