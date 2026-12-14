// Broad-search locked-row gate (2026-12-14 P1).
// Broad search is client fan-out over the four proxies; tier used
// to come from localStorage and locked networks' rows were sent
// to the browser and merely hidden. Now the client first POSTs
// /api/search-session: server resolves tier, creates a session
// row (find_networks slots + row budget), and broad proxy calls
// carry x-broad-session + x-broad-network. A network with rows
// claims a slot (atomic conditional UPDATE); once slots are full,
// further networks get count-only (x-locked-count, no rows).
// No session header = single-network search (unchanged product:
// free may check any one network). Invalid session = locked.
export async function ensureSearchSessionTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS search_sessions (
    id TEXT PRIMARY KEY, tier TEXT NOT NULL,
    find_networks INTEGER NOT NULL, row_budget INTEGER NOT NULL,
    shown TEXT NOT NULL DEFAULT '[]', rows_returned INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL)`).run();
}

export async function createSearchSession(env, tierInfo) {
  const id = crypto.randomUUID();
  const expires = Math.floor(Date.now() / 1000) + 1800;
  const budget = tierInfo.caps.archive_limit *
    Math.max(1, tierInfo.caps.find_networks);
  if (env.DB) {
    await ensureSearchSessionTable(env.DB);
    await env.DB.prepare(
      "INSERT INTO search_sessions (id,tier,find_networks,row_budget,expires_at) VALUES (?,?,?,?,?)")
      .bind(id, tierInfo.tier, tierInfo.caps.find_networks, budget, expires).run();
    // opportunistic cleanup of expired sessions
    try { await env.DB.prepare("DELETE FROM search_sessions WHERE expires_at < ?")
      .bind(Math.floor(Date.now() / 1000)).run(); } catch (e) {}
  }
  return { session_id: id, tier: tierInfo.tier, caps: tierInfo.caps, expires_at: expires };
}

// The 14 networks broad search checks (web/console.js NETWORKS).
// Anything else in x-broad-network is not a real broad call: it
// must not claim a shown slot or spend row budget.
export const BROAD_NETWORKS = new Set([
  "x", "instagram", "facebook", "tiktok", "youtube", "reddit",
  "linkedin", "threads", "bluesky", "mastodon", "pinterest",
  "tumblr", "twitch", "medium",
]);

// Returns {locked:boolean, lockedCount, allowRows} — allowRows caps
// rows this response may carry under the session row budget.
export async function broadGate(env, request, rowCount) {
  const sid = request.headers.get("x-broad-session");
  if (!sid) return { locked: false, lockedCount: 0, allowRows: rowCount };
  const net = (request.headers.get("x-broad-network") || "").slice(0, 32);
  if (!env.DB || !BROAD_NETWORKS.has(net)) {
    return { locked: true, lockedCount: rowCount, allowRows: 0 };
  }
  try {
    await ensureSearchSessionTable(env.DB);
    const row = await env.DB.prepare(
      "SELECT find_networks,row_budget,shown,rows_returned,expires_at FROM search_sessions WHERE id=?")
      .bind(sid).first();
    if (!row || row.expires_at < Math.floor(Date.now() / 1000)) {
      return { locked: true, lockedCount: rowCount, allowRows: 0 };
    }
    let shown = [];
    try { shown = JSON.parse(row.shown || "[]"); } catch (e) {}
    // Budget already spent: count-only, and do NOT claim a shown
    // slot for rows that cannot be sent (the slot would block a
    // network that could still be shown if budget frees up in a
    // later session state — and it misreports which networks the
    // user actually saw).
    if (rowCount > 0 && row.row_budget - row.rows_returned <= 0) {
      return { locked: true, lockedCount: rowCount, allowRows: 0 };
    }
    if (rowCount > 0 && !shown.includes(net)) {
      // Claim a slot atomically: only if a slot is still free and
      // this network is not already shown (parallel fan-out race).
      const res = await env.DB.prepare(
        `UPDATE search_sessions SET shown=json_insert(shown,'$[#]',?)
         WHERE id=? AND json_array_length(shown) < find_networks
           AND NOT EXISTS (SELECT 1 FROM json_each(shown) WHERE value=?)`)
        .bind(net, sid, net).run();
      const changed = res && res.meta ? res.meta.changes : 0;
      if (!changed) {
        const again = await env.DB.prepare(
          "SELECT shown FROM search_sessions WHERE id=?").bind(sid).first();
        try { shown = JSON.parse((again && again.shown) || "[]"); } catch (e) {}
        if (!shown.includes(net)) {
          return { locked: true, lockedCount: rowCount, allowRows: 0 };
        }
      }
    }
    // Debit the budget atomically. Broad fan-out is parallel
    // (3 networks x parallel patterns/sources), so a read-then-
    // unconditional-UPDATE lets every racer spend the same budget
    // left and rows leak past row_budget. The conditional UPDATE
    // only lands while the debit still fits; on a lost race,
    // re-read and retry with the smaller remainder (bounded).
    let allowRows = Math.min(rowCount,
      Math.max(0, row.row_budget - row.rows_returned));
    for (let attempt = 0; allowRows > 0 && attempt < 3; attempt++) {
      const res = await env.DB.prepare(
        `UPDATE search_sessions SET rows_returned=rows_returned+?
         WHERE id=? AND rows_returned+? <= row_budget`)
        .bind(allowRows, sid, allowRows).run();
      const changed = res && res.meta ? res.meta.changes : 0;
      if (changed) break;
      const again = await env.DB.prepare(
        "SELECT row_budget,rows_returned FROM search_sessions WHERE id=?")
        .bind(sid).first();
      if (!again) { allowRows = 0; break; }
      allowRows = Math.min(rowCount,
        Math.max(0, again.row_budget - again.rows_returned));
      if (attempt === 2) allowRows = 0; // still racing: count-only
    }
    return { locked: allowRows < rowCount, lockedCount: rowCount - allowRows, allowRows };
  } catch (e) {
    return { locked: true, lockedCount: rowCount, allowRows: 0 };
  }
}

export function broadHeaders(gate) {
  return gate && gate.lockedCount
    ? { "x-locked-count": String(gate.lockedCount), "x-broad-locked": "1" }
    : {};
}
