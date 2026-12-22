"""Guide contents must stay in sync with each article's actual headings."""
from pathlib import Path
import subprocess
import sys


def test_generated_guide_contents_are_current():
    root = Path(__file__).resolve().parents[1]
    result = subprocess.run([sys.executable, str(root / 'scripts/sync_guide_contents.py'), '--check'],
                            cwd=root, capture_output=True, text=True)
    assert result.returncode == 0, result.stdout + result.stderr
