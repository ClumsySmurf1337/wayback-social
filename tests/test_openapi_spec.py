"""Phase 1 contract checks for docs/api/openapi.yaml (#158).
Stdlib-only so CI actually runs it (no yaml dependency)."""
import pathlib, re
SPEC = pathlib.Path(__file__).parent.parent / "docs" / "api" / "openapi.yaml"
TEXT = SPEC.read_text()

def test_openapi_31_and_v1_paths():
    assert re.search(r"^openapi: 3\.1\.", TEXT, re.M)
    for path in ("/v1/searches:", "/v1/searches/{id}:",
                 "/v1/keyword-searches:", "/v1/snapshots/{id}:",
                 "/v1/account:", "/v1/packs:", "/v1/packs/{id}/download:"):
        assert path in TEXT, path

def test_all_refs_defined():
    for kind, name in set(re.findall(r"#/components/(\w+)/([\w]+)", TEXT)):
        assert re.search(rf"^    {re.escape(name)}:", TEXT, re.M), (kind, name)

def test_honesty_states_and_no_upstream_naming():
    assert "enum: [answered, answered_empty, didnt_answer]" in TEXT
    low = TEXT.lower()
    for upstream in ("wayback", "arquivo", "ghostarchive",
                     "commoncrawl", "memgator", "archive.today"):
        assert upstream not in low, upstream

def test_auth_and_error_contract():
    assert "apiKey:" in TEXT and "ac_live_" in TEXT
    assert "application/problem+json" in TEXT
    assert "request_id" in TEXT and "Idempotency-Key" in TEXT
