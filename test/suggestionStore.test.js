import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const context = vm.createContext({ URL, URLSearchParams });
for (const file of ['pageUrl.js', 'suggestionStore.js']) {
  vm.runInContext(readFileSync(new URL(`../extension/${file}`, import.meta.url), 'utf8'), context);
}
const { create, SYNC_INTERVAL_MS } = context.GreenwichSuggestionStore;
const { normalizeUrl } = context.GreenwichPageUrl;

const PAGE = 'https://example.com/article';
const START = 1_000_000_000;
const postIt = (id, created_at, source_url = PAGE) => ({ id, created_at, source_url });
const ids = (result) => Array.from(result.postIts, (p) => p.id);

/** A store backed by a fake server and fake chrome.storage. */
function setup({ rows = [], pageSize = 1000 } = {}) {
  const env = { rows, hidden: [], paths: [], down: false, failAfter: Infinity, time: START, saved: {}, base: 'https://a.test' };
  const request = async (path) => {
    env.paths.push(path);
    if (env.down || env.paths.length > env.failAfter) return { ok: false, error: 'down' };
    const q = new URL(path, 'https://a.test').searchParams;
    const since = Number(q.get('since'));
    const after = q.get('after');
    const found = env.rows
      .filter((r) => !env.hidden.includes(r.id))
      .filter((r) => r.created_at > since || (r.created_at === since && r.id > after))
      .sort((a, b) => a.created_at - b.created_at || (a.id < b.id ? -1 : 1));
    return {
      ok: true,
      data: {
        postIts: found.slice(0, pageSize),
        more: found.length > pageSize,
        ...(q.get('hidden') ? { hiddenIds: env.hidden } : {}),
      },
    };
  };
  const storage = {
    get: async (key) => structuredClone({ [key]: env.saved[key] }),
    set: async (values) => Object.assign(env.saved, structuredClone(values)),
  };
  env.open = () => create({ storage, request, getBase: async () => env.base, normalizeUrl, now: () => env.time });
  env.store = env.open();
  return env;
}

test('visiting pages never sends their URLs', async () => {
  const env = setup({ rows: [postIt('a', 1)] });
  await env.store.forPage('https://secret.example/reset?token=hunter2');
  assert.deepEqual(ids(await env.store.forPage(`${PAGE}?utm_source=x#part`)), ['a']);
  env.time += SYNC_INTERVAL_MS;
  await env.store.forPage('https://secret.example/other');
  assert.equal(env.paths.length, 2);
  for (const path of env.paths) assert.match(path, /^\/suggestions\?since=\d+&after=&hidden=1$/);
});

test('a sync follows every page, including ties on created_at', async () => {
  const env = setup({ rows: ['a', 'b', 'c', 'd', 'e'].map((id) => postIt(id, 5)), pageSize: 2 });
  assert.deepEqual(ids(await env.store.forPage(PAGE)), ['a', 'b', 'c', 'd', 'e']);
  assert.equal(env.paths.length, 3);
});

test('later syncs pick up new, late-saved and hidden suggestions', async () => {
  const env = setup({ rows: [postIt('a', START), postIt('b', START)] });
  await env.store.forPage(PAGE);
  env.rows.push(postIt('late', START - 1000), postIt('new', START + 1000));
  env.hidden.push('a');
  assert.deepEqual(ids(await env.store.forPage(PAGE)), ['a', 'b']);
  env.time += SYNC_INTERVAL_MS;
  assert.deepEqual(ids(await env.store.forPage(PAGE)), ['late', 'b', 'new']);
});

test('the copy survives a worker restart and an unreachable server', async () => {
  const env = setup({ rows: [postIt('a', 1)] });
  await env.store.forPage(PAGE);
  env.down = true;
  env.time += SYNC_INTERVAL_MS;
  const result = await env.open().forPage(PAGE);
  assert.equal(result.ok, true);
  assert.deepEqual(ids(result), ['a']);
});

test('a failed first sync reports an error and is not retried on every page', async () => {
  const env = setup();
  env.down = true;
  assert.equal((await env.store.forPage(PAGE)).ok, false);
  await env.store.forPage(PAGE);
  assert.equal(env.paths.length, 1);
});

test('an interrupted download resumes where it stopped', async () => {
  const env = setup({ rows: ['a', 'b', 'c', 'd'].map((id) => postIt(id, 5)), pageSize: 2 });
  env.failAfter = 1;
  assert.deepEqual(ids(await env.store.forPage(PAGE)), ['a', 'b']);
  env.failAfter = Infinity;
  env.time += SYNC_INTERVAL_MS;
  assert.deepEqual(ids(await env.open().forPage(PAGE)), ['a', 'b', 'c', 'd']);
  assert.match(env.paths.at(-1), /since=5&after=b/);
});

test('simultaneous page loads share one sync', async () => {
  const env = setup({ rows: [postIt('a', 1)] });
  await Promise.all([1, 2, 3].map(() => env.store.forPage(PAGE)));
  assert.equal(env.paths.length, 1);
});

test('a new suggestion shows immediately and is not duplicated by a sync', async () => {
  const env = setup();
  await env.store.forPage(PAGE);
  await env.store.add(postIt('mine', START));
  assert.deepEqual(ids(await env.store.forPage(PAGE)), ['mine']);
  env.rows.push(postIt('mine', START));
  env.time += SYNC_INTERVAL_MS;
  assert.deepEqual(ids(await env.store.forPage(PAGE)), ['mine']);
});

test('switching servers discards the old copy', async () => {
  const env = setup({ rows: [postIt('a', 1)] });
  await env.store.forPage(PAGE);
  env.base = 'https://b.test';
  env.rows = [postIt('b', 1)];
  assert.deepEqual(ids(await env.store.forPage(PAGE)), ['b']);
});
