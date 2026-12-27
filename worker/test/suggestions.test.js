import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { listSuggestions } from '../src/suggestions.js';

/** The real schema in an in-memory SQLite database, behind D1's interface. */
function setup(rows) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const insert = sqlite.prepare(
    `INSERT INTO postits (id, source_url, highlighted_text, suggested_link, description, created_at, client_id, hidden)
     VALUES (?, 'https://example.com', ?, 'https://example.org', 'd', ?, 'private-id', ?)`
  );
  for (const [id, createdAt, hidden = 0] of rows) insert.run(id, id, createdAt, hidden);
  return {
    // node:sqlite binds plain "?" positionally, where D1 uses "?1", "?2", ...
    prepare: (sql) => {
      const statement = sqlite.prepare(sql.replace(/\?\d+/g, '?'));
      return { bind: (...args) => ({ all: async () => ({ results: statement.all(...args) }) }) };
    },
  };
}
const ids = (body) => body.postIts.map((p) => p.id);

test('listSuggestions pages through every visible row, including ties', async () => {
  const db = setup([['c', 5], ['a', 5], ['b', 5], ['old', 1], ['gone', 3, 1]]);
  const first = await listSuggestions(db, { since: '0', after: '', includeHidden: true }, 2);
  assert.deepEqual(ids(first), ['old', 'a']);
  assert.equal(first.more, true);
  assert.deepEqual(first.hiddenIds, ['gone']);

  const second = await listSuggestions(db, { since: '5', after: 'a' }, 2);
  assert.deepEqual(ids(second), ['b', 'c']);
  assert.equal(second.more, false);
  assert.equal('hiddenIds' in second, false);
});

test('listSuggestions treats a missing or invalid cursor as the start', async () => {
  const db = setup([['a', 1]]);
  for (const since of [null, '', 'abc', '-5', '1e999']) {
    assert.deepEqual(ids(await listSuggestions(db, { since, after: null })), ['a'], String(since));
  }
});

test('listSuggestions never exposes client ids', async () => {
  const db = setup([['a', 1]]);
  assert.doesNotMatch(JSON.stringify(await listSuggestions(db, { includeHidden: true })), /private-id/);
});
