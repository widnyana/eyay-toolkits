import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseState,
  parseResult,
  countTools,
  lastAction,
  gateRound,
  parseMeta,
  warnings,
  renderTable,
} from '../scripts/lib/status.mjs';

test('parseState: valid last non-empty line', () => {
  assert.deepEqual(parseState('1 old\n1700000000000 running\n\n'), { epochMs: 1700000000000, state: 'running' });
});

test('parseState: empty', () => {
  assert.deepEqual(parseState(''), { epochMs: null, state: 'starting' });
  assert.deepEqual(parseState('\n  \n'), { epochMs: null, state: 'starting' });
});

test('parseState: truncated line', () => {
  assert.deepEqual(parseState('17'), { epochMs: null, state: 'starting' });
});

test('parseResult: VERIFIED with summary', () => {
  assert.deepEqual(parseResult('OUTCOME: VERIFIED\nall checks pass'), { outcome: 'VERIFIED', summary: 'all checks pass' });
});

test('parseResult: missing', () => {
  assert.deepEqual(parseResult('no outcome here'), { outcome: null, summary: '' });
  assert.deepEqual(parseResult(''), { outcome: null, summary: '' });
});

test('countTools: counts only valid tool_execution_start lines', () => {
  const text = [
    JSON.stringify({ type: 'tool_execution_start' }),
    'not json',
    JSON.stringify({ type: 'tool_execution_start' }),
    JSON.stringify({ type: 'tool_execution_end' }),
    '',
  ].join('\n');
  assert.equal(countTools(text), 2);
});

test('lastAction: half-written last line ignored', () => {
  const text = [
    JSON.stringify({ type: 'tool_execution_start', toolName: 'bash', args: { command: 'ls -la' } }),
    '{"type":"tool_execution_start","toolName":"ba',
  ].join('\n');
  assert.deepEqual(lastAction(text), { toolName: 'bash', detail: 'ls -la' });
});

test('lastAction: command newlines flattened', () => {
  const text = JSON.stringify({ type: 'tool_execution_start', toolName: 'bash', args: { command: 'a\nb\tc' } });
  assert.deepEqual(lastAction(text), { toolName: 'bash', detail: 'a b c' });
});

test('lastAction: file_path', () => {
  const text = JSON.stringify({ type: 'tool_execution_start', toolName: 'edit', args: { file_path: '/x/y.ts' } });
  assert.deepEqual(lastAction(text), { toolName: 'edit', detail: '/x/y.ts' });
});

test('lastAction: null without tool events', () => {
  assert.equal(lastAction(''), null);
  assert.equal(lastAction(JSON.stringify({ type: 'tool_execution_end' })), null);
});

test('gateRound: last match', () => {
  assert.equal(gateRound('12 gate round 2: failed, sending back'), 2);
  assert.equal(gateRound('gate round 1 ok\ngate round 5: failed'), 5);
  assert.equal(gateRound('running'), null);
});

test('parseMeta: object only', () => {
  assert.deepEqual(parseMeta('{"cap":10}'), { cap: 10 });
  assert.equal(parseMeta('null'), null);
  assert.equal(parseMeta('[1]'), null);
  assert.equal(parseMeta('bad'), null);
});

test('warnings: idle while running', () => {
  assert.deepEqual(warnings({ state: 'running', idleSec: 200 }), ['idle 200s while running']);
});

test('warnings: provider timeout', () => {
  assert.deepEqual(warnings({ retryFailed: true }), ['provider timeout (auto_retry_end success=false)']);
});

test('warnings: tool cap reached', () => {
  assert.deepEqual(warnings({ cap: 10, tools: 10, outcome: null }), ['tool cap reached (10/10)']);
});

test('warnings: VERIFIED with no new commit', () => {
  assert.deepEqual(warnings({ outcome: 'VERIFIED', headAtStart: 'abc', head: 'abc' }), [
    'VERIFIED with no new commit (HEAD == headAtStart)',
  ]);
});

test('warnings: CAPPED with dirty', () => {
  assert.deepEqual(warnings({ outcome: 'CAPPED', dirty: 3 }), ['CAPPED with 3 uncommitted file(s)']);
});

test('warnings: dirty worktree at VERIFIED', () => {
  assert.deepEqual(warnings({ outcome: 'VERIFIED', dirty: 1 }), ['dirty worktree at VERIFIED']);
});

test('warnings: meta missing', () => {
  assert.deepEqual(warnings({ metaMissing: true }), ['meta.json missing (cap unknown)']);
});

test('warnings: clean row', () => {
  assert.deepEqual(warnings({ state: 'done', outcome: 'VERIFIED', tools: 3, cap: 10, idleSec: 5, dirty: 0 }), []);
  assert.deepEqual(warnings({}), []);
});

test('renderTable: no color escapes by default', () => {
  const s = renderTable([{ unit: 'u1', state: 'running', outcome: 'VERIFIED', tools: 1, cap: 5 }]);
  assert.ok(!s.includes('\x1b['));
  assert.ok(s.startsWith('UNIT | STATE'));
  assert.ok(s.endsWith('\n'));
});

test('renderTable: color wraps state and outcome', () => {
  const s = renderTable(
    [
      { unit: 'u1', state: 'running' },
      { unit: 'u2', outcome: 'VERIFIED' },
    ],
    { color: true },
  );
  assert.ok(s.includes('\x1b[32m'));
  assert.ok(s.includes('\x1b[36m'));
});

test('renderTable: narrow width truncates long last action', () => {
  const s = renderTable(
    [{ unit: 'u1', state: 'running', lastAction: { toolName: 'bash', detail: 'x'.repeat(400) } }],
    { width: 80 },
  );
  const line = s.split('\n')[0 + 1];
  assert.ok(line.length <= 80);
});

test('renderTable: landed row', () => {
  const s = renderTable([{ unit: 'u1', landed: true, commits: 1 }]);
  assert.ok(s.includes('landed'));
});

test('warnings: running with phase suffix triggers idle warning', () => {
  const w = warnings({ state: 'running: prompt sent', idleSec: 300 });
  assert.ok(w.some((e) => /idle 300s while running/.test(e)));
});

test('renderTable: running with phase suffix is colored green', () => {
  const s = renderTable([{ unit: 'a', state: 'running: prompt sent', outcome: null, tools: 1, cap: 5 }], { color: true, width: 120 });
  assert.ok(s.includes('\x1b[32m'));
});
