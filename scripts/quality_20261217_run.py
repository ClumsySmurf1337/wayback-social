#!/usr/bin/env python3
"""Track C test runner (2026-12-17): run quality_ tests + audit CI wiring.

Why this exists: tests/quality_20261217_* files are track-owned and their
prefix keeps them out of `pytest tests/` glob discovery, and
.github/workflows/ci.yml enumerates node test files by hand — so new test
files silently never run in CI (21 of 66 JS/MJS suites were unwired at
audit time; see docs/quality-2026-12-17-trackC-evaluation.md).

Usage:
    python scripts/quality_20261217_run.py            # quality_ tests only
    python scripts/quality_20261217_run.py --unwired  # list CI-unwired suites
    python scripts/quality_20261217_run.py --all      # quality_ + unwired suites

Exit code is non-zero if any suite fails. No network, no secrets.
CI wiring (parent step, ci.yml push needs workflows permission): add one
step `- run: python scripts/quality_20261217_run.py --all`.
"""
import argparse
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent


def quality_files():
    return sorted((ROOT / "tests").glob("quality_20261217_*"))


def ci_referenced():
    ci = ROOT / ".github" / "workflows" / "ci.yml"
    if not ci.exists():
        return set()
    return set(re.findall(r"node(?: --test)?\s+([^\s&]+)", ci.read_text()))


def all_js_tests():
    found = []
    for pat in ("web/*.test.js", "functions/**/*.test.mjs", "tests/*.test.mjs"):
        found += [str(p.relative_to(ROOT)) for p in ROOT.glob(pat)]
    return sorted(found)


def unwired():
    refs = ci_referenced()
    return [f for f in all_js_tests() if f not in refs]


def run(cmd):
    print("+", " ".join(cmd), flush=True)
    return subprocess.run(cmd, cwd=ROOT).returncode


def python_with_pytest():
    """sys.executable if it has pytest, else the repo .venv, else sys."""
    probe = subprocess.run([sys.executable, "-c", "import pytest"],
                           capture_output=True)
    if probe.returncode == 0:
        return sys.executable
    venv = ROOT / ".venv" / "bin" / "python"
    return str(venv) if venv.exists() else sys.executable


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--unwired", action="store_true",
                    help="list JS/MJS suites not referenced by ci.yml and exit")
    ap.add_argument("--all", action="store_true",
                    help="also run every CI-unwired JS/MJS suite")
    args = ap.parse_args(argv)

    missing = unwired()
    if args.unwired:
        print(f"{len(missing)} of {len(all_js_tests())} JS/MJS suites "
              f"not referenced by .github/workflows/ci.yml:")
        for f in missing:
            print(" ", f)
        return 1 if missing else 0

    failures = []
    for f in quality_files():
        rel = str(f.relative_to(ROOT))
        if f.suffix in (".mjs", ".js"):
            rc = run(["node", "--test", rel])
        elif f.suffix == ".py":
            rc = run([python_with_pytest(), "-m", "pytest", rel, "-q"])
        else:
            continue
        if rc:
            failures.append(rel)
    if args.all:
        # quality_ suites already ran above; don't run them twice.
        for rel in [f for f in missing
                    if not f.startswith("tests/quality_20261217_")]:
            if run(["node", "--test", rel]):
                failures.append(rel)
    if failures:
        print("FAILED:", ", ".join(failures))
        return 1
    print("quality_20261217: all suites passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
