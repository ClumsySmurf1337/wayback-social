"""Text-fetch credits — CLI client for the server ledger (issue #32).

The CLI is the only text-fetch consumer today (the web console lists
CDX metadata and links out to replays — it never fetches post text,
so web/ has no spend path yet; see docs/credits-ledger.md §4).
``archive`` / ``diff`` / ``find`` / ``batch --fetch-text`` recover
post text via oEmbed, capped at the tier's included fetch_text cap.
``--fetch-credits`` extends that cap by the account's credit balance
and reports the spend to POST /api/credits/spend afterwards.

A credit is spent per post text actually RECOVERED past the
included cap — a fetch that returns no text costs nothing (what the
buyer sees — "text recovered for N" — is what they are charged for).

Every function here is best-effort and never raises: a ledger that
cannot be reached means "cap only, no credits spent" — the local
run must never break because the server is down. The server is the
authority (it clamps every debit at the real balance); the CLI only
ever reports what it did.

API base: WAYBACK_SOCIAL_API_BASE env var, default the canonical
site (the Pages Functions live on every subdomain of the project).
"""
from __future__ import annotations

import os

import requests

from .plans import fetch_text_cap

API_BASE = os.environ.get(
    "WAYBACK_SOCIAL_API_BASE", "https://deletedproof.northforgelabs.dev"
).rstrip("/")
TIMEOUT = 15


def get_balance(key: str) -> tuple[bool, dict | str]:
    """GET /api/credits/balance?key=... — (True, data) or (False, reason)."""
    try:
        res = requests.get(
            f"{API_BASE}/api/credits/balance",
            params={"key": key},
            timeout=TIMEOUT,
        )
    except requests.RequestException as exc:
        return False, f"could not reach {API_BASE} ({exc})"
    try:
        data = res.json()
    except ValueError:
        data = {}
    if res.status_code == 404:
        return False, "no server record for this key — the key has no D1 licences row yet"
    if not res.ok:
        return False, (data.get("error") or f"server answered HTTP {res.status_code}")
    return True, data


def report_spend(key: str, recovered: int, included: int, run_id: str) -> str | None:
    """Report one text-fetch unit's spend to POST /api/credits/spend.

    recovered = post texts actually recovered in this unit;
    included = the tier's fetch_text cap for the unit; run_id = a
    unique id for the unit (one per run, or per network/target in
    multi-unit commands) — the server's idempotency key, so a
    retried report never debits twice. Returns a human message to
    print, or None when nothing was spent. Never raises.
    """
    excess = max(0, (recovered or 0) - (included or 0))
    if excess == 0:
        return None
    try:
        res = requests.post(
            f"{API_BASE}/api/credits/spend",
            json={"key": key, "fetched": recovered, "idempotency_key": run_id},
            timeout=TIMEOUT,
        )
    except requests.RequestException as exc:
        return (
            f"Warning: could not record the credit spend ({exc}) — "
            f"{excess} credit(s) were NOT debited."
        )
    try:
        data = res.json()
    except ValueError:
        data = {}
    if not res.ok:
        return (
            "Warning: the credit spend was not recorded "
            f"({data.get('error') or f'server answered HTTP {res.status_code}'}) — "
            f"{excess} credit(s) were NOT debited."
        )
    if data.get("duplicate"):
        return "Credit spend already recorded for this run — no second debit."
    debited = data.get("debited", 0)
    balance = data.get("balance")
    msg = f"Spent {debited} text-fetch credit(s)"
    if balance is not None:
        msg += f"; balance {balance}"
    if data.get("shortfall"):
        msg += (
            f" ({data['shortfall']} fetch(es) beyond your balance "
            "were not charged.)"
        )
    return msg + "."


def resolve_fetch_cap(plan: str, licence_key: str | None, want_credits: bool) -> tuple[int, str | None]:
    """Fetch cap for a single-unit command (archive / diff).

    Returns (cap, note). With --fetch-credits and a licence key,
    the cap is extended by the account's credit balance; any
    failure leaves the plain included cap and a note saying why.
    """
    cap = fetch_text_cap(plan)
    if not want_credits:
        return cap, None
    if not licence_key:
        return cap, (
            "Note: --fetch-credits needs --licence KEY (credits live on "
            "the buyer's account) — fetching within the plan cap only."
        )
    ok, data = get_balance(licence_key)
    if not ok:
        return cap, f"Note: could not read your credit balance ({data}) — fetching within the plan cap only."
    balance = data.get("balance", 0) or 0
    if balance <= 0:
        return cap, "Note: --fetch-credits set but your credit balance is 0 — fetching within the plan cap only."
    return cap + balance, (
        f"Text-fetch credits: {balance} available — fetching up to "
        f"{cap + balance} posts ({cap} included + {balance} credits)."
    )


def credit_pool_for_run(licence_key: str | None, want_credits: bool) -> tuple[int, str | None]:
    """Credit pool for a multi-unit command (find / batch): the
    balance read once at the start, shared across units. Returns
    (pool, note) — pool 0 when credits are unavailable, with a
    note saying why. Each unit then takes its cap from
    cap + remaining pool and decrements the pool by what it spent
    (the server still clamps every debit at the real balance)."""
    if not want_credits:
        return 0, None
    if not licence_key:
        return 0, (
            "Note: --fetch-credits needs --licence KEY (credits live on "
            "the buyer's account) — fetching within the plan cap only."
        )
    ok, data = get_balance(licence_key)
    if not ok:
        return 0, f"Note: could not read your credit balance ({data}) — fetching within the plan cap only."
    balance = data.get("balance", 0) or 0
    if balance <= 0:
        return 0, "Note: --fetch-credits set but your credit balance is 0 — fetching within the plan cap only."
    return balance, (
        f"Text-fetch credits: {balance} available — fetching past the "
        "included cap where needed, 1 credit per extra post recovered."
    )
