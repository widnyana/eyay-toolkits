import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstFailureStreak } from '../scripts/lib/toolerrors.mjs';

const fail = (toolName, text = 'Bun is not defined') => ({ toolName, isError: true, text });
const pass = (toolName) => ({ toolName, isError: false, text: 'ok' });

test('three identical errors from the first calls of one tool are a streak', () => {
  assert.deepEqual(firstFailureStreak([fail('bash'), fail('bash'), fail('bash')]), { toolName: 'bash', text: 'Bun is not defined' });
});

test('two errors are not enough', () => {
  assert.equal(firstFailureStreak([fail('bash'), fail('bash')]), null);
});

test('a success among the first three calls clears the tool', () => {
  assert.equal(firstFailureStreak([fail('bash'), pass('bash'), fail('bash'), fail('bash')]), null);
});

test('different error texts are not a streak', () => {
  assert.equal(firstFailureStreak([fail('bash', 'a'), fail('bash', 'b'), fail('bash', 'a')]), null);
});

test('calls of other tools in between do not hide a broken tool', () => {
  const results = [fail('bash'), pass('read'), fail('bash'), pass('edit'), fail('bash')];
  assert.deepEqual(firstFailureStreak(results), { toolName: 'bash', text: 'Bun is not defined' });
});

test('a tool that failed later but worked first is never a streak', () => {
  assert.equal(firstFailureStreak([pass('bash'), fail('bash'), fail('bash'), fail('bash')]), null);
});
