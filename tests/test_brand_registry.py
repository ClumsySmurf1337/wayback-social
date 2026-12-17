"""D1 brand registry seed must match web/brands.json (migration 0013)."""
import json
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import generate_brand_seed  # noqa: E402


def test_migration_matches_brands_json():
    committed = (ROOT / "migrations" / "0013_site_brands.sql").read_text()
    assert committed == generate_brand_seed.render()


def test_seed_applies_idempotently_and_matches():
    db = sqlite3.connect(":memory:")
    sql = (ROOT / "migrations" / "0013_site_brands.sql").read_text()
    db.executescript(sql)
    # Admin edit, then re-apply: INSERT OR IGNORE must not clobber it.
    db.execute("UPDATE site_brands SET name='Edited' WHERE brand_key='apex'")
    db.executescript(sql)
    assert db.execute(
        "SELECT name FROM site_brands WHERE brand_key='apex'").fetchone()[0] == "Edited"
    brands = json.loads((ROOT / "web" / "brands.json").read_text())["brands"]
    rows = dict(db.execute("SELECT brand_key, data_json FROM site_brands"))
    assert sorted(rows) == sorted(brands)
    for key, payload in rows.items():
        assert json.loads(payload) == brands[key]


def test_0015_refresh_restores_seed_preserves_admin():
    db = sqlite3.connect(":memory:")
    db.executescript((ROOT / "migrations" / "0013_site_brands.sql").read_text())
    # Simulate stale live seed + one admin edit.
    db.execute("UPDATE site_brands SET name='ArchiveCheck' WHERE brand_key='apex'")
    db.execute("UPDATE site_brands SET name='Edited', version=2, updated_at=9 WHERE brand_key='app'")
    sql = (ROOT / "migrations" / "0015_site_brands_refresh.sql").read_text()
    db.executescript(sql)
    db.executescript(sql)  # idempotent
    brands = json.loads((ROOT / "web" / "brands.json").read_text())["brands"]
    rows = dict(db.execute("SELECT brand_key, data_json FROM site_brands"))
    assert json.loads(rows["apex"]) == brands["apex"]
    assert db.execute("SELECT name FROM site_brands WHERE brand_key='app'").fetchone()[0] == "Edited"
