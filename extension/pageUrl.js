// Greenwich page URLs: turning an address into the key suggestions are stored
// under.
//
// This mirrors normalizeUrl in worker/src/validate.js. The two must agree, or
// suggestions silently stop matching; test/pageUrl.test.js checks that they do.
// Loaded by the service worker (importScripts) as globalThis.GreenwichPageUrl.

(() => {
  'use strict';

  const MAX_LENGTH = 2048;

  const TRACKING_PARAMS = [
    /^utm_/i,
    /^(fbclid|gclid|dclid|gbraid|wbraid|msclkid|igshid|mc_eid|mc_cid|yclid|twclid|ttclid)$/i,
    /^ref(_src|_url)?$/i,
    /^(si|share_id)$/i,
  ];

  /** Canonical key for a page, or null for pages that cannot have suggestions. */
  function normalizeUrl(input) {
    if (typeof input !== 'string' || input.length === 0 || input.length > MAX_LENGTH) return null;

    let u;
    try {
      u = new URL(input);
    } catch {
      return null;
    }

    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.username || u.password) return null;
    if (!u.hostname) return null;

    u.hash = '';
    u.hostname = u.hostname.toLowerCase();
    for (const name of [...u.searchParams.keys()]) {
      if (TRACKING_PARAMS.some((re) => re.test(name))) u.searchParams.delete(name);
    }
    u.searchParams.sort();

    let out = u.toString();
    if (u.pathname === '/' && !u.search) out = out.replace(/\/$/, '');
    return out;
  }

  globalThis.GreenwichPageUrl = { normalizeUrl };
})();
