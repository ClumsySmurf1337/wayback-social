// Replay-text extraction + charging math (audit 2026-12-15 §2.1).
//
// extractPostText(html) pulls the post copy out of an archived
// capture: og:/twitter: description first (that is the post text
// on most networks), else visible body text with chrome stripped
// (script/style/nav/header/footer/forms, archive toolbars).
// Login walls and JS shells return null — "no text recovered"
// is an honest answer and, per the credits terms, costs nothing.
//
// chargeForFetch is pure: the tier's included fetch_text cap
// applies per search run; each recovered text past it costs
// 1 credit; no balance = no text (the endpoint withholds it
// rather than giving it away and clamping a debit after).
const MAX_TEXT_CHARS = 2000;

const LOGIN_WALL = [
  /log in to (see|view|continue)/i,
  /sign up to see/i,
  /you must be logged in/i,
  /this content isn'?t available/i,
  /page not found/i,
  /account suspended/i,
  /this post is unavailable/i,
];
const BOILERPLATE = [
  /^(save page now|go to the|wayback machine|archivecheck index)/i,
  /^(log in|sign up|sign in|join now|forgot password)$/i,
  /^(home|explore|notifications|messages|profile|settings|search)$/i,
  /cookie/i,
  /^(terms|privacy|about|help|advertise|©)/i,
];

export function decodeEntities(s) {
  return String(s || "")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (m, n) => {
      const c = Number(n);
      return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : m;
    })
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => {
      const c = parseInt(h, 16);
      return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : m;
    });
}

function cleanText(s) {
  return decodeEntities(String(s || ""))
    .replace(/https?:\/\/web\.archive\.org\/\S+/gi, "")
    .replace(/\bwayback machine( toolbar)?\b/gi, "")
    .replace(/\s+/g, " ").trim();
}

function metaContent(html, names) {
  for (const name of names) {
    const re = new RegExp(
      `<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, "i");
    const tag = html.match(re);
    if (!tag) continue;
    const c = tag[0].match(/content=["']([^"']*)["']/i) ||
      tag[0].match(/content=([^\s>]+)/i);
    if (c && cleanText(c[1]).length >= 10) return cleanText(c[1]);
  }
  return null;
}

export function extractPostText(html) {
  const doc = String(html || "");
  if (!doc) return null;
  const meta = metaContent(doc, [
    "og:description", "twitter:description", "description",
  ]);
  let body = doc
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|form|nav|header|footer|head)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<div[^>]+id=["'](?:wm-ipp-base|donato|arquivo-toolbar)["'][\s\S]*?<\/div>\s*<\/div>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|article|blockquote|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  const lines = body.split("\n").map(cleanText)
    .filter((ln) => ln.length >= 3)
    .filter((ln) => !BOILERPLATE.some((re) => re.test(ln)));
  // The post is usually the longest meaningful block; joining
  // every line drags in sidebars. Keep lines within reach of
  // the longest, in order, capped.
  let visible = null;
  if (lines.length) {
    const longest = Math.max(...lines.map((l) => l.length));
    if (longest >= 20) {
      visible = lines.filter((l) => l.length >= Math.min(40, longest / 3))
        .join("\n").slice(0, MAX_TEXT_CHARS).trim() || null;
    }
  }
  const text = (meta && (!visible || meta.length >= 40)) ? meta : (visible || meta);
  if (!text || text.length < 10) return null;
  if (LOGIN_WALL.some((re) => re.test(text)) && text.length < 200) return null;
  return text.slice(0, MAX_TEXT_CHARS);
}

export function extractTitle(html) {
  const m = String(html || "").match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const t = m ? cleanText(m[1].replace(/<[^>]+>/g, " ")) : "";
  return t && t.length >= 3 ? t.slice(0, 300) : null;
}

/** Pure charge decision for one recovered text.
 * recoveredInRun = texts already recovered in this run (before
 * this one). Returns {kind: 'included'|'credit'|'admin'|'blocked',
 * debit, includedLeft}. */
export function chargeForFetch({ recoveredInRun, included, balance, admin } = {}) {
  const used = Math.max(0, recoveredInRun || 0);
  const cap = Math.max(0, included || 0);
  if (admin) return { kind: "admin", debit: 0, includedLeft: null };
  if (used < cap) return { kind: "included", debit: 0, includedLeft: cap - used - 1 };
  if ((balance || 0) >= 1) return { kind: "credit", debit: 1, includedLeft: 0 };
  return { kind: "blocked", debit: 0, includedLeft: 0 };
}
