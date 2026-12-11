import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../extension/version.js', import.meta.url), 'utf8');
const context = vm.createContext({});
vm.runInContext(source, context);
const { parse, isNewer } = context.GreenwichVersion;

test('parse accepts one to four numeric parts', () => {
  assert.deepEqual([...parse('2')], [2, 0, 0, 0]);
  assert.deepEqual([...parse('2.1.0')], [2, 1, 0, 0]);
  assert.deepEqual([...parse('1.2.3.4')], [1, 2, 3, 4]);
});

test('parse rejects anything that is not a Chrome version', () => {
  for (const bad of ['', 'v2.1', '2.1.0-beta', '1.2.3.4.5', '2..1', null, undefined, {}]) {
    assert.equal(parse(bad), null, String(bad));
  }
});

test('isNewer compares numerically, part by part', () => {
  assert.equal(isNewer('2.1.0', '2.0.0'), true);
  assert.equal(isNewer('2.10.0', '2.9.0'), true);
  assert.equal(isNewer('3', '2.9.9'), true);
  assert.equal(isNewer('2.0.0.1', '2.0.0'), true);
});

test('isNewer is false for equal, older or invalid versions', () => {
  assert.equal(isNewer('2.1.0', '2.1.0'), false);
  assert.equal(isNewer('2.1', '2.1.0'), false);
  assert.equal(isNewer('2.0.9', '2.1.0'), false);
  assert.equal(isNewer('garbage', '2.0.0'), false);
  assert.equal(isNewer('2.1.0', 'garbage'), false);
});
