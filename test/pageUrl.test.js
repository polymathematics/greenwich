import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { normalizeUrl as serverNormalize } from '../worker/src/validate.js';

const source = readFileSync(new URL('../extension/pageUrl.js', import.meta.url), 'utf8');
const context = vm.createContext({ URL });
vm.runInContext(source, context);
const { normalizeUrl } = context.GreenwichPageUrl;

test('the extension and the server produce the same key for a page', () => {
  const urls = [
    'https://example.com', 'https://example.com/', 'https://EXAMPLE.com:443/a/#part',
    'https://example.com/?b=2&a=1', 'https://example.com/a?utm_source=x&id=3&fbclid=y',
    'https://example.com/a?ref=x&ref_src=y&ref_url=z&reference=keep', 'https://youtu.be/x?si=abc',
    'https://example.com/a?share_id=1&gclid=2&mc_eid=3', 'http://example.com:8080/a?q=a+b%20c',
    'https://example.com/caf\u00e9?x=\u00e9', 'https://b\u00fccher.example/', 'https://example.com/?utm_source=x',
    'https://user:pass@example.com/', 'file:///tmp/a', 'chrome://extensions', 'nonsense', '', null,
    `https://example.com/${'a'.repeat(2100)}`,
  ];
  for (const url of urls) assert.equal(normalizeUrl(url), serverNormalize(url), String(url));
});
