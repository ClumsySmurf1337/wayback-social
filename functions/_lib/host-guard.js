// SSRF host guard for caller-supplied fetch targets (live-check
// URLs, Mastodon instance hosts). Blocks literal private /
// loopback / link-local / metadata addresses and internal names.
// DNS rebinding to a public name that resolves privately cannot
// be seen from Workers; this closes the literal-address hole.
export function isBlockedHost(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/\.$/, "");
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost")
    || host.endsWith(".local") || host.endsWith(".internal")
    || host === "metadata.google.internal") return true;
  if (host.startsWith("[") || host.includes(":")) {
    const v6 = host.replace(/^\[|\]$/g, "");
    return v6 === "::1" || v6 === "::" || v6.startsWith("fe8")
      || v6.startsWith("fe9") || v6.startsWith("fea") || v6.startsWith("feb")
      || v6.startsWith("fc") || v6.startsWith("fd")
      || v6.startsWith("::ffff:127.") || v6.startsWith("::ffff:10.")
      || v6.startsWith("::ffff:192.168.") || v6.startsWith("::ffff:169.254.");
  }
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if ([m[1], m[2], m[3], m[4]].some((n) => Number(n) > 255)) return true;
    return a === 0 || a === 10 || a === 127 || a >= 224
      || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
      || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  // Decimal/octal/hex single-number IP forms (2130706433, 0x7f000001).
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/.test(host)) return true;
  return false;
}

export function isFetchableUrl(url) {
  try {
    const u = typeof url === "string" ? new URL(url) : url;
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    if (u.username || u.password) return false;
    return !isBlockedHost(u.hostname);
  } catch (e) { return false; }
}
