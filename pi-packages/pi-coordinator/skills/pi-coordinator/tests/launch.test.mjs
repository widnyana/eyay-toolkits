import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const scripts = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'launch-'));
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 't@example.test');
  git(dir, 'config', 'user.name', 't');
  writeFileSync(join(dir, 'a.txt'), 'a\n');
  git(dir, 'add', 'a.txt');
  git(dir, 'commit', '-q', '-m', 'init');
  return dir;
}

test('a refused guard leaves no worktree and no branch behind', () => {
  const dir = repo();
  const work = mkdtempSync(join(tmpdir(), 'launch-work-'));
  writeFileSync(join(work, 'u.txt'), 'task');
  const r = spawnSync('bash', [join(scripts, 'launch.sh'), 'u', 'fix'], {
    cwd: dir,
    env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('PI_'))), PI_WORK: work, PI_GUARD_EXT: join(work, 'missing.ts') },
    encoding: 'utf8',
  });
  assert.equal(r.status, 1);
  assert.match(r.stdout + r.stderr, /git guard not found/);
  assert.equal(git(dir, 'worktree', 'list').split('\n').length, 1);
  assert.equal(git(dir, 'branch', '--list', 'fix/pi-u'), '');
});

test('the default guard ships inside the skill', () => {
  assert.ok(existsSync(join(scripts, 'guard', 'block-forbidden-git-add.ts')));
  assert.ok(existsSync(join(scripts, 'guard', 'block-forbidden-git-add.sh')));
});

test('the shipped guard denies a whole-tree add when its input arrives from node', () => {
  const r = spawnSync('bash', [join(scripts, 'guard', 'block-forbidden-git-add.sh')], {
    input: JSON.stringify({ tool_input: { command: 'git add -A' }, cwd: tmpdir() }),
    encoding: 'utf8',
  });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /"permissionDecision":"deny"/);
});
