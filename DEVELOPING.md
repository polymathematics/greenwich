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
