# Developing Greenwich

For installing and using Greenwich, see the [README](README.md).

```
extension/   the Chrome extension: load this folder unpacked
worker/      the server: a Cloudflare Worker with a D1 (SQLite) database
test/        extension tests
```

The live server is `https://greenwich.greenwich-worker.workers.dev`. The
extension's server address is set by `DEFAULT_API_BASE` at the top of
[extension/background.js](extension/background.js#L8).

## How pages are matched

The extension keeps a local copy of every visible suggestion and matches pages
against it, so the server never learns which pages people visit. While someone
is browsing, it asks `/suggestions` for anything new at most every five minutes.
A new suggestion can therefore take that long to reach other people.

`extension/pageUrl.js` and `normalizeUrl` in `worker/src/validate.js` must turn
a URL into the same key. The tests check this.

## Changing the server

Edits under `worker/` don't go live until you deploy them:

```bash
cd worker
npx wrangler login     # once per computer
npm run deploy
```

`npm run db:init:remote` applies `worker/schema.sql`, but it only creates tables
and indexes that don't exist yet. To change a table that already holds data, run
an `ALTER TABLE` with `npx wrangler d1 execute greenwich --remote --command "…"`.

## Releasing a new version of the extension

Copies installed from GitHub check the server's `/version` every 12 hours and
show an orange **NEW** badge when they're behind. That number comes from
`extension/manifest.json` and is bundled into the server when it's deployed.

1. Raise `version` in `extension/manifest.json`, for example `2.1.0` → `2.2.0`.
2. Commit and push to `main`, so the download link serves the new version.
3. Deploy the server: `cd worker && npm run deploy`.

Do step 3 last: deploying first would tell people to update before the new
version can be downloaded.

## When something breaks

```bash
cd worker
npm run tail           # live server logs while you reproduce the problem
```

## Tests

```bash
npm install            # once, at the top of the repo and in worker/
npm test
```
