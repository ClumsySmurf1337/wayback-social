#!/usr/bin/env python3
"""Local quality runner: ALL JS/MJS suites + quality_ tests + static gates.

Why this exists (#132): .github/workflows/ci.yml enumerates node test
files by hand, so new suites silently never run in CI (30 of 75 JS/MJS
suites unwired at 2026-12-21 audit, incl. tests/test_paddle_webhook.mjs
which matches no *.test.* glob). Pushing a ci.yml fix is blocked: the
GitHub App lacks workflows permission (see
docs/quality-2026-12-21-trackC-132-134-135.md). Until that permission
lands, THIS runner is the gate: it discovers suites, never enumerates,
runs every one (no fail-fast masking), and reports the full failure set.

Usage:
    python scripts/quality_20261217_run.py              # everything (default)
    python scripts/quality_20261217_run.py --js-only    # all JS/MJS suites
    python scripts/quality_20261217_run.py --quality-only
    python scripts/quality_20261217_run.py --static-only  # marker + og gates
    python scripts/quality_20261217_run.py --list       # discovered + CI-wired?
    python scripts/quality_20261217_run.py --unwired    # CI-unwired list, exit 1
    python scripts/quality_20261217_run.py --write-marker  # sync web/build.txt
    python scripts/quality_20261217_run.py --all        # alias of default

Static gates (#134/#135):
  * web/build.txt is the observable build/asset marker: plain text,
    excluded from middleware by web/_routes.json (/*.txt), so a text
    fetch of /build.txt proves which asset build is live. It must
    equal the single ?v= asset version used across web/**/*.html.
    Bump both in the same batch; --write-marker re-syncs the file.
  * web/og-<brand>.svg exists for all five brands, parses as XML,
    is 1200x630, names the brand, and references nothing external
    (text file: rides pushes that binary og-<brand>.png cannot).
  * web/_routes.json excludes /*.txt and /*.svg (static serving).

Exit code is non-zero if any suite or gate fails. No network/secrets.
CI wiring once workflows permission exists (one step, replaces the
45 hand-enumerated node steps):
    - run: python scripts/quality_20261217_run.py --js-only
"""
import argparse
import json
import pathlib
import re
import subprocess
import sys
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent.parent
SUITE_TIMEOUT = 180

# Discovery, not enumeration (#132). test_*.mjs covers
# tests/test_paddle_webhook.mjs, which *.test.mjs misses.
JS_PATTERNS = (
    "web/**/*.test.js", "web/**/*.test.mjs",
    "functions/**/*.test.js", "functions/**/*.test.mjs",
    "tests/*.test.js", "tests/*.test.mjs", "tests/test_*.mjs",
)


def quality_files():
    return sorted((ROOT / "tests").glob("quality_20261217_*"))


def ci_referenced():
    ci = ROOT / ".github" / "workflows" / "ci.yml"
    if not ci.exists():
        return set()
    return set(re.findall(r"node(?: --test)?\s+([^\s&]+)", ci.read_text()))


def all_js_tests():
    found = set()
    for pat in JS_PATTERNS:
        found.update(str(p.relative_to(ROOT)) for p in ROOT.glob(pat))
    return sorted(found)


def unwired():
    refs = ci_referenced()
    return [f for f in all_js_tests() if f not in refs]


def run(cmd):
    print("+", " ".join(cmd), flush=True)
    try:
        return subprocess.run(cmd, cwd=ROOT, timeout=SUITE_TIMEOUT).returncode
    except subprocess.TimeoutExpired:
        print(f"TIMEOUT after {SUITE_TIMEOUT}s: {' '.join(cmd)}")
        return 124


def python_with_pytest():
    """sys.executable if it has pytest, else the repo .venv, else sys."""
    probe = subprocess.run([sys.executable, "-c", "import pytest"],
                           capture_output=True)
    if probe.returncode == 0:
        return sys.executable
    venv = ROOT / ".venv" / "bin" / "python"
    return str(venv) if venv.exists() else sys.executable


# --- static gates: build marker (#134) + og SVG route (#135) ---------

def asset_versions():
    versions = {}
    for html in sorted((ROOT / "web").rglob("*.html")):
        for v in re.findall(r"\?v=([0-9]{8}[a-z]?)", html.read_text()):
            versions.setdefault(v, []).append(str(html.relative_to(ROOT)))
    return versions


def marker_version():
    marker = ROOT / "web" / "build.txt"
    if not marker.exists():
        return None
    m = re.search(r"^asset=(\S+)$", marker.read_text(), re.M)
    return m.group(1) if m else None


def write_marker():
    versions = asset_versions()
    if len(versions) != 1:
        print(f"FAIL write-marker: ?v= versions not single: "
              f"{sorted(versions)}")
        return 1
    version = next(iter(versions))
    (ROOT / "web" / "build.txt").write_text(
        f"asset={version}\n"
        "# ArchiveCheck build/asset marker (#134). Plain text on purpose:\n"
        "# fetch /build.txt to prove which asset build a host serves.\n"
        "# Must equal the ?v= version in web/*.html; re-sync with:\n"
        "#   python scripts/quality_20261217_run.py --write-marker\n")
    print(f"web/build.txt: asset={version}")
    return 0


def static_checks():
    """Return list of failure strings; print one line per gate."""
    failures = []

    def gate(name, ok, detail=""):
        print(f"{'PASS' if ok else 'FAIL'} static: {name}"
              + (f" — {detail}" if detail else ""))
        if not ok:
            failures.append(name)

    versions = asset_versions()
    gate("single ?v= asset version across web/**/*.html",
         len(versions) == 1,
         ", ".join(f"{v} x{len(files)} refs"
                   for v, files in sorted(versions.items())))
    expected = next(iter(versions)) if len(versions) == 1 else None
    gate("web/build.txt marker matches asset version (#134)",
         expected is not None and marker_version() == expected,
         f"marker={marker_version()!r} asset={expected!r}")

    routes = json.loads((ROOT / "web" / "_routes.json").read_text())
    excluded = set(routes.get("exclude", []))
    gate("_routes.json serves /*.txt + /*.svg static (no middleware)",
         {"/*.txt", "/*.svg"} <= excluded, f"exclude={sorted(excluded)}")

    brands = json.loads((ROOT / "web" / "brands.json").read_text())["brands"]
    for key in sorted(brands):
        svg_path = ROOT / "web" / f"og-{key}.svg"
        if not svg_path.exists():
            gate(f"og-{key}.svg exists (#135)", False, "missing")
            continue
        text = svg_path.read_text()
        try:
            root_el = ET.fromstring(text)
            parse_ok = root_el.tag.endswith("svg")
        except ET.ParseError as e:
            parse_ok, root_el = False, None
            text += f" <!-- {e} -->"
        dims_ok = bool(root_el is not None
                       and root_el.get("width") == "1200"
                       and root_el.get("height") == "630"
                       and root_el.get("viewBox") == "0 0 1200 630")
        external = re.findall(r'(?:href|src)="(?!data:|#)([^"]+)"', text)
        gate(f"og-{key}.svg valid 1200x630, names brand, self-contained",
             parse_ok and dims_ok and brands[key]["name"] in text
             and not external,
             f"parse={parse_ok} dims={dims_ok} external={external}")
    return failures


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--unwired", action="store_true",
                    help="list JS/MJS suites not referenced by ci.yml and exit")
    ap.add_argument("--list", action="store_true",
                    help="list every discovered JS/MJS suite + CI-wired status")
    ap.add_argument("--all", action="store_true",
                    help="alias of the default (everything)")
    ap.add_argument("--js-only", action="store_true",
                    help="all discovered JS/MJS suites only")
    ap.add_argument("--quality-only", action="store_true",
                    help="tests/quality_20261217_* only (pre-#132 default)")
    ap.add_argument("--static-only", action="store_true",
                    help="build-marker + og-SVG static gates only")
    ap.add_argument("--write-marker", action="store_true",
                    help="sync web/build.txt from the ?v= asset version")
    args = ap.parse_args(argv)

    if args.write_marker:
        return write_marker()

    suites = all_js_tests()
    missing = unwired()
    if args.list:
        refs = ci_referenced()
        for f in suites:
            print(f"{'ci ' if f in refs else '   '} {f}")
        print(f"{len(suites)} JS/MJS suites discovered, "
              f"{len(suites) - len(missing)} wired in ci.yml, "
              f"{len(missing)} unwired (run locally by this runner)")
        return 0
    if args.unwired:
        print(f"{len(missing)} of {len(suites)} JS/MJS suites "
              f"not referenced by .github/workflows/ci.yml:")
        for f in missing:
            print(" ", f)
        return 1 if missing else 0

    failures = []
    ran = 0
    if not args.quality_only and not args.static_only:
        # Every discovered JS/MJS suite (#132) — quality_ .mjs suites
        # are in this set too, so they run exactly once, here.
        for rel in suites:
            ran += 1
            if run(["node", "--test", rel]):
                failures.append(rel)
    if not args.js_only and not args.static_only:
        for f in quality_files():
            if f.suffix != ".py":
                continue  # .mjs quality suites ran with the JS set above
            rel = str(f.relative_to(ROOT))
            ran += 1
            if run([python_with_pytest(), "-m", "pytest", rel, "-q"]):
                failures.append(rel)
        if args.quality_only:
            for f in quality_files():
                if f.suffix in (".mjs", ".js"):
                    rel = str(f.relative_to(ROOT))
                    ran += 1
                    if run(["node", "--test", rel]):
                        failures.append(rel)
    if not args.js_only and not args.quality_only:
        static_failures = static_checks()
        ran += 1
        failures.extend(f"static:{name}" for name in static_failures)

    print(f"quality runner: {ran - len(failures)}/{ran} groups passed; "
          f"{len(suites)} JS/MJS suites discovered, "
          f"{len(missing)} not in ci.yml (covered here, #132)")
    if failures:
        print("FAILED:", ", ".join(failures))
        return 1
    print("quality runner: all suites + gates passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
