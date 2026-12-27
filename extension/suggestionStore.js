// Greenwich suggestion store: a local copy of every visible suggestion.
//
// Pages are matched against this copy on the user's computer, so the server is
// never told which pages they visit. Storage and network access are passed in,
// so this can be unit tested outside the browser. Loaded by the service worker
// (importScripts) as globalThis.GreenwichSuggestionStore.

(() => {
  'use strict';

  const STORAGE_KEY = 'suggestions';
  const SYNC_INTERVAL_MS = 5 * 60 * 1000;
  // Each sync re-reads the last minute, in case a suggestion was still being
  // saved while the previous sync ran. Duplicates are dropped by id.
  const OVERLAP_MS = 60 * 1000;
  const MAX_PAGES_PER_SYNC = 500;

  /**
   * storage: { get(key), set(object) }, like chrome.storage.local
   * request: (path) => Promise<{ ok, data, error }>
   * getBase: () => Promise<string>, the server the copy belongs to
   */
  function create({ storage, request, getBase, normalizeUrl, now = Date.now }) {
    let state = null; // { base, attemptedAt, complete, since, after, byId, byUrl }
    let loading = null;
    let syncing = null;

    function index(target, postIt) {
      if (!postIt || !postIt.id || !postIt.source_url || target.byId.has(postIt.id)) return false;
      target.byId.set(postIt.id, postIt);
      const list = target.byUrl.get(postIt.source_url);
      if (list) list.push(postIt);
      else target.byUrl.set(postIt.source_url, [postIt]);
      return true;
    }

    function remove(target, id) {
      const postIt = target.byId.get(id);
      if (!postIt) return;
      target.byId.delete(id);
      const left = target.byUrl.get(postIt.source_url).filter((other) => other.id !== id);
      if (left.length > 0) target.byUrl.set(postIt.source_url, left);
      else target.byUrl.delete(postIt.source_url);
    }

    async function read(base) {
      const { [STORAGE_KEY]: saved } = await storage.get(STORAGE_KEY);
      // A copy from a different server is useless here, so start over.
      const usable = saved && saved.base === base && Array.isArray(saved.postIts) ? saved : {};
      const fresh = {
        base,
        attemptedAt: usable.attemptedAt || 0,
        complete: Boolean(usable.complete),
        since: usable.since || 0,
        after: usable.after || '',
        byId: new Map(),
        byUrl: new Map(),
      };
      for (const postIt of usable.postIts || []) index(fresh, postIt);
      return fresh;
    }

    async function load() {
      const base = await getBase();
      if (state && state.base === base) return state;
      if (!loading) {
        loading = read(base)
          .then((fresh) => {
            state = fresh;
            return fresh;
          })
          .finally(() => {
            loading = null;
          });
      }
      return loading;
    }

    async function save(target) {
      const { byId, byUrl, ...rest } = target;
      try {
        await storage.set({ [STORAGE_KEY]: { ...rest, postIts: [...byId.values()] } });
      } catch {
        // Still usable from memory until the service worker restarts.
      }
    }

    async function runSync(target) {
      target.attemptedAt = now();

      // `after` is only kept when a sync stopped partway, and resumes it there.
      let since = target.after ? target.since : Math.max(0, target.since - OVERLAP_MS);
      let after = target.after;
      let error = null;
      let askForHidden = true;

      for (let page = 0; page < MAX_PAGES_PER_SYNC; page += 1) {
        const query = new URLSearchParams({ since: String(since), after });
        if (askForHidden) query.set('hidden', '1');
        const result = await request(`/suggestions?${query}`);
        if (!result.ok || !result.data || !Array.isArray(result.data.postIts)) {
          error = result.error || 'The Greenwich server returned an unexpected response.';
          break;
        }
        askForHidden = false;

        const { postIts, hiddenIds, more } = result.data;
        for (const id of Array.isArray(hiddenIds) ? hiddenIds : []) {
          remove(target, id);
        }
        for (const postIt of postIts) index(target, postIt);

        const last = postIts[postIts.length - 1];
        if (last) {
          since = last.created_at;
          after = last.id;
          target.since = Math.max(target.since, since);
          target.after = after;
        }
        if (!more || !last) {
          target.after = '';
          target.complete = true;
          break;
        }
      }

      // Also records a failed attempt, so an unreachable server is not retried
      // on every page load.
      await save(target);
      return { ok: !error, error };
    }

    /** Fetches what is new, at most every five minutes. Concurrent calls share. */
    async function sync({ force = false } = {}) {
      const target = await load();
      if (syncing) return syncing;
      if (!force && now() - target.attemptedAt < SYNC_INTERVAL_MS) return { ok: true };
      syncing = runSync(target).finally(() => {
        syncing = null;
      });
      return syncing;
    }

    /** Suggestions for a page, matched locally. */
    async function forPage(pageUrl) {
      const key = normalizeUrl(pageUrl);
      if (!key) return { ok: true, postIts: [] };
      const result = await sync();
      const target = await load();
      const postIts = [...(target.byUrl.get(key) || [])].sort((a, b) => a.created_at - b.created_at);
      if (!result.ok && !target.complete) return { ok: false, postIts, error: result.error };
      return { ok: true, postIts };
    }

    /** Adds a suggestion the user just made, without waiting for a sync. */
    async function add(postIt) {
      const target = await load();
      if (index(target, postIt)) await save(target);
    }

    return { sync, forPage, add };
  }

  globalThis.GreenwichSuggestionStore = { create, STORAGE_KEY, SYNC_INTERVAL_MS };
})();
