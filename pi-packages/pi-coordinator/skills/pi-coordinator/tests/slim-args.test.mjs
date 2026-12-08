import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const scriptPath = fileURLToPath(new URL('../scripts/slim-args.sh', import.meta.url));

const VARS = ['PI_EXTRA_ARGS', 'PI_GUARD_EXT', 'PI_WORKER_LSP', 'PI_WORKER_CODEGRAPH', 'PI_LSP_EXT', 'PI_CODEGRAPH_EXT'];

function run(overrides = {}) {
  const env = { ...process.env };
  for (const name of VARS) delete env[name];
  Object.assign(env, overrides);
  const r = spawnSync('bash', ['-c', '. "$1"; printf "%s" "$PI_EXTRA_ARGS"', '_', scriptPath], { env, encoding: 'utf8' });
  return { flags: r.stdout, stderr: r.stderr };
}

const lspPath = path.join(process.env.HOME, '.pi/agent/npm/node_modules/pi-lsp/extensions/pi-lsp/index.ts');
const codegraphPath = path.join(process.env.HOME, '.pi/agent/npm/node_modules/pi-codegraph-extension/dist/codegraph.js');

test('no opt-ins: no LSP or codegraph extension', () => {
  const { flags } = run();
  assert.ok(!flags.includes(`-e ${lspPath}`));
  assert.ok(!flags.includes('codegraph'));
  assert.ok(flags.includes('scripts/guard/block-forbidden-git-add.ts'));
});

test('PI_WORKER_LSP=1 adds the pi-lsp extension', () => {
  const { flags } = run({ PI_WORKER_LSP: '1' });
  assert.ok(flags.includes(`-e ${lspPath}`));
  assert.ok(!flags.includes('codegraph'));
  assert.ok(flags.includes('scripts/guard/block-forbidden-git-add.ts'));
});

test('PI_WORKER_CODEGRAPH=1 adds the codegraph extension', () => {
  const { flags } = run({ PI_WORKER_CODEGRAPH: '1' });
  assert.ok(flags.includes(`-e ${codegraphPath}`));
  assert.ok(!flags.includes(lspPath));
  assert.ok(flags.includes('scripts/guard/block-forbidden-git-add.ts'));
});

test('both opt-ins add both extensions', () => {
  const { flags } = run({ PI_WORKER_LSP: '1', PI_WORKER_CODEGRAPH: '1' });
  assert.ok(flags.includes(`-e ${lspPath}`));
  assert.ok(flags.includes(`-e ${codegraphPath}`));
  assert.ok(flags.includes('scripts/guard/block-forbidden-git-add.ts'));
});

test('missing LSP path warns and is skipped', () => {
  const { flags, stderr } = run({ PI_WORKER_LSP: '1', PI_LSP_EXT: '/nonexistent/file.ts' });
  assert.match(stderr, /LSP extension not found/);
  assert.ok(!flags.includes('/nonexistent'));
  assert.ok(flags.includes('scripts/guard/block-forbidden-git-add.ts'));
});

test('missing codegraph path warns and is skipped', () => {
  const { flags, stderr } = run({ PI_WORKER_CODEGRAPH: '1', PI_CODEGRAPH_EXT: '/nonexistent/cg.js' });
  assert.match(stderr, /codegraph extension not found/);
  assert.ok(!flags.includes('/nonexistent'));
  assert.ok(flags.includes('scripts/guard/block-forbidden-git-add.ts'));
});
