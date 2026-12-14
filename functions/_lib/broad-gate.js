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

// Returns {locked:boolean, lockedCount, allowRows} — allowRows caps
// rows this response may carry under the session row budget.
export async function broadGate(env, request, rowCount) {
  const sid = request.headers.get("x-broad-session");
  if (!sid) return { locked: false, lockedCount: 0, allowRows: rowCount };
  const net = (request.headers.get("x-broad-network") || "").slice(0, 32);
  if (!env.DB || !net) return { locked: true, lockedCount: rowCount, allowRows: 0 };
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
    const budgetLeft = Math.max(0, row.row_budget - row.rows_returned);
    const allowRows = Math.min(rowCount, budgetLeft);
    if (allowRows > 0) {
      await env.DB.prepare(
        "UPDATE search_sessions SET rows_returned=rows_returned+? WHERE id=?")
        .bind(allowRows, sid).run();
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
