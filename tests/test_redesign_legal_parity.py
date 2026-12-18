"""Legal content must remain selectable, complete HTML in the redesign."""
from html.parser import HTMLParser
from pathlib import Path
import hashlib

ROOT = Path(__file__).resolve().parents[1]


class MainText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_main = False
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag == "main" and dict(attrs).get("id") == "main":
            self.in_main = True
        elif self.in_main:
            if tag == "a":
                self.parts.append(("href", dict(attrs).get("href")))

    def handle_endtag(self, tag):
        if self.in_main and tag == "main":
            self.in_main = False

    def handle_data(self, data):
        if self.in_main and data.strip():
            self.parts.append(("text", data.strip()))


# Hashes of the complete text and links from develop at the redesign baseline.
# Update deliberately when the underlying legal text is intentionally revised.
BASELINE = {
    "terms": "ff9d397afe49864c0aa1d7a5045adce89f97a957ffb9a9b95d970f7bd5b62403",
    "privacy": "2ca88cb3cb0b61631304d0fde5ab6eff825cd1dcc9d001423815777af9dfcf9f",
}


def test_legal_main_content_matches_baseline():
    for name, expected in BASELINE.items():
        current = MainText()
        current.feed((ROOT / "web" / f"{name}.html").read_text())
        actual = hashlib.sha256(repr(current.parts).encode()).hexdigest()
        assert actual == expected, f"{name} text or links changed"
