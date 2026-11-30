from hashlib import sha256
from html.parser import HTMLParser
from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]

# Fingerprints cover the supplied paragraphs and table cells in reading order.
DOCUMENTS = {
    "dost-privacy.html": "d7c576140b7a4f876310bf2170ab2d5c69780c1c4dfd56d35c79354875e34637",
    "dost-privacy-uz.html": "fe310c7776f5ff00358f19a7c941e968dd254b122a7c6eaca473baad30e6b848",
    "dost-offer.html": "ec145423eea8a9c70b39d2c3f40ee22c24f0a72e7d4947d4d87c0f7a37c47fa3",
    "dost-offer-uz.html": "3ab5c6c54d88004894364ab1e2ea6bbdaa39bc2ac44f775a96e2bd050642840c",
    "dost-consent.html": "258dbaf01d1ebbb00fcb9e3dd06e159b05056abe655c8b52bef81994250f8f45",
}


class DocumentText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_article = False
        self.hidden = 0
        self.stack = []
        self.blocks = []

    def handle_starttag(self, tag, attrs):
        if tag == "article":
            self.in_article = True
        if not self.in_article:
            return
        if self.hidden or dict(attrs).get("aria-hidden") == "true":
            self.hidden += 1
        elif tag in {"h1", "h2", "p", "li", "th", "td"}:
            block = []
            self.blocks.append(block)
            self.stack.append((tag, block))

    def handle_endtag(self, tag):
        if not self.in_article:
            return
        if self.hidden:
            self.hidden -= 1
        elif self.stack and self.stack[-1][0] == tag:
            self.stack.pop()
        if tag == "article":
            self.in_article = False

    def handle_data(self, data):
        if self.in_article and not self.hidden and self.stack:
            self.stack[-1][1].append(data)


class LegalDocumentsTest(unittest.TestCase):
    def test_legal_text_matches_supplied_documents(self):
        for name, expected in DOCUMENTS.items():
            with self.subTest(page=name):
                parser = DocumentText()
                parser.feed((ROOT / name).read_text(encoding="utf-8"))
                text = "\n".join("".join(block).strip() for block in parser.blocks)
                self.assertEqual(sha256(text.encode("utf-8")).hexdigest(), expected)


if __name__ == "__main__":
    unittest.main()
