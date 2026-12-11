// Greenwich version helpers: comparing Chrome extension version strings.
//
// Pure logic with no extension APIs, so it can be unit tested outside the
// browser. Loaded by the service worker (importScripts) and exposed through
// globalThis.GreenwichVersion.

(() => {
  'use strict';

  /** Chrome versions are one to four dot-separated integers, e.g. "2.1.0". */
  function parse(value) {
    const match = /^(\d{1,9})(?:\.(\d{1,9}))?(?:\.(\d{1,9}))?(?:\.(\d{1,9}))?$/.exec(
      String(value ?? '').trim()
    );
    if (!match) return null;
    return match.slice(1).map((part) => Number(part || 0));
  }

  /** True only when `candidate` is a valid version strictly newer than `current`. */
  function isNewer(candidate, current) {
    const a = parse(candidate);
    const b = parse(current);
    if (!a || !b) return false;
    for (let i = 0; i < 4; i += 1) {
      if (a[i] !== b[i]) return a[i] > b[i];
    }
    return false;
  }

  globalThis.GreenwichVersion = { parse, isNewer };
})();
