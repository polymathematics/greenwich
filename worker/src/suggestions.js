// The bulk read path: every visible suggestion, oldest first, in pages.
//
// The extension keeps a local copy and matches pages against it, so the server
// is never told which pages anyone visits.

export const PAGE_SIZE = 1000;

/**
 * since/after are the created_at and id of the last suggestion the client has.
 * includeHidden also returns the ids of suggestions hidden by reports, so
 * clients can drop copies they already downloaded.
 */
export async function listSuggestions(db, { since, after, includeHidden }, pageSize = PAGE_SIZE) {
  const parsed = Number(since);
  const from = Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
  const afterId = typeof after === 'string' ? after.slice(0, 64) : '';

  // One extra row says whether there is another page.
  const { results } = await db
    .prepare(
      `SELECT id, source_url, highlighted_text, prefix, suffix, suggested_link, description, created_at
         FROM postits
        WHERE hidden = 0 AND (created_at, id) > (?1, ?2)
        ORDER BY created_at ASC, id ASC
        LIMIT ?3`
    )
    .bind(from, afterId, pageSize + 1)
    .all();

  const rows = results ?? [];
  const body = { postIts: rows.slice(0, pageSize), more: rows.length > pageSize };

  if (includeHidden) {
    const hidden = await db.prepare('SELECT id FROM postits WHERE hidden = 1').bind().all();
    body.hiddenIds = (hidden.results ?? []).map((row) => row.id);
  }
  return body;
}
