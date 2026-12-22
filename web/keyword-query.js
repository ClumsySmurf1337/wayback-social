/* Browser copy of functions/_lib/keyword-query.js (#153/#154). */
(function(){
"use strict";
/* Keyword operators (#153/#154): language:, site:, type:, quoted
 * phrase and -exclude. Pure parser shared in spirit with
 * web/keyword-query.js (Functions cannot import from web/). */
const KEYWORD_TYPES = new Set(["html","pdf","doc","docx","xls","xlsx","ppt","pptx","txt","rtf","odt","ods","odp"]);
const MAX_KEYWORD_SITES = 5;

function validLanguage(code) {
  const c = String(code || "").toLowerCase();
  if (!/^[a-z]{2}$/.test(c)) return false;
  try {
    const name = new Intl.DisplayNames(["en"], { type: "language" }).of(c);
    return !!name && name.toLowerCase() !== c;
  } catch { return true; }
}
function languageName(code) {
  try { return new Intl.DisplayNames(["en"], { type: "language" }).of(code) || code; }
  catch { return code; }
}
function validSite(site) {
  let s = String(site || "").trim().toLowerCase().replace(/\.$/, "");
  if (s.startsWith("*.")) s = s.slice(2);
  if (!s || s.length > 253 || s.includes("/") || s.includes(":") || s.includes("@")) return false;
  if (s === "localhost" || s.endsWith(".localhost") || s.endsWith(".local") ||
      s.endsWith(".internal") || s.endsWith(".home") || s.endsWith(".lan")) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s) || s.includes("[")) return false; // no IPs/private
  const labels = s.split(".");
  if (labels.length < 2) return false;
  if (!/^[a-z]{2,63}$/.test(labels[labels.length - 1])) return false;
  return labels.every((l) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l));
}
function tokenize(q) {
  const out = []; let cur = "", quoted = false;
  for (let i = 0; i < q.length; i++) {
    const ch = q[i];
    if (ch === '"') { quoted = !quoted; cur += ch; }
    else if (!quoted && /\s/.test(ch)) { if (cur) out.push(cur); cur = ""; }
    else cur += ch;
  }
  if (quoted) return null;
  if (cur) out.push(cur);
  return out;
}
/* explicit: {language, site (comma list), type} from UI/params.
 * Returns {q, language, sites, type, scope} or {error}. */
function parseKeywordQuery(raw, explicit = {}) {
  const input = String(raw || "").trim();
  if (!input) return { error: "Enter a keyword to search" };
  if (input.length > 500) return { error: "Keyword query is too long (500 characters max)" };
  const tokens = tokenize(input);
  if (!tokens) return { error: 'Unbalanced quote in keyword query — close the "phrase"' };
  let language = "", type = ""; const sites = []; const terms = [];
  const addSite = (s) => {
    const v = String(s || "").trim().toLowerCase();
    if (!validSite(v)) return `Invalid site filter: ${s} (use site:example.com or site:*.example.com)`;
    if (!sites.includes(v)) sites.push(v);
    return "";
  };
  for (const tok of tokens) {
    const m = /^(language|lang|site|type):(.+)$/i.exec(tok);
    if (!m) { terms.push(tok); continue; }
    const [, op, val] = m; const key = op.toLowerCase();
    if (key === "site") { const e = addSite(val); if (e) return { error: e }; }
    else if (key === "type") {
      const v = val.toLowerCase();
      if (!KEYWORD_TYPES.has(v)) return { error: `Unsupported type filter: ${val}` };
      if (type && type !== v) return { error: "Only one type: filter per search" };
      type = v;
    } else {
      const v = val.toLowerCase();
      if (!validLanguage(v)) return { error: `Invalid language code: ${val} (use a 2-letter code like language:es)` };
      if (language && language !== v) return { error: "Only one language: filter per search" };
      language = v;
    }
  }
  if (explicit.language) {
    const v = String(explicit.language).toLowerCase();
    if (!validLanguage(v)) return { error: `Invalid language code: ${explicit.language}` };
    if (language && language !== v) return { error: "Language selector and language: operator disagree — use one" };
    language = v;
  }
  if (explicit.type) {
    const v = String(explicit.type).toLowerCase();
    if (!KEYWORD_TYPES.has(v)) return { error: `Unsupported type filter: ${explicit.type}` };
    if (type && type !== v) return { error: "Type selector and type: operator disagree — use one" };
    type = v;
  }
  if (explicit.site) {
    for (const s of String(explicit.site).split(",")) {
      if (!s.trim()) continue;
      const e = addSite(s); if (e) return { error: e };
    }
  }
  if (sites.length > MAX_KEYWORD_SITES)
    return { error: `Too many site filters (max ${MAX_KEYWORD_SITES})` };
  const q = terms.join(" ").trim();
  if (!q) return { error: "Add keyword words as well as filters — filters alone can't search" };
  const scopeBits = [];
  if (language) scopeBits.push(`language ${languageName(language)} (${language})`);
  if (sites.length) scopeBits.push("site " + sites.join(", "));
  if (type) scopeBits.push("type " + type);
  return { q, language, sites, type,
    scope: scopeBits.length ? scopeBits.join(" · ") : "all languages/sites" };
}

var api={parseKeywordQuery:parseKeywordQuery,validLanguage:validLanguage,validSite:validSite,languageName:languageName,KEYWORD_TYPES:KEYWORD_TYPES,MAX_KEYWORD_SITES:MAX_KEYWORD_SITES};
if(typeof window!=="undefined")window.WS_KEYWORD_QUERY=api;
if(typeof module!=="undefined"&&module.exports)module.exports=api;
})();
