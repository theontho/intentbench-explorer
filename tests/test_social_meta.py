"""Social previews: every published page has complete Open Graph and Twitter tags, a canonical
link and its own 1200 x 630 PNG share image (export_pages.social_meta and share_card)."""

from __future__ import annotations

import re
import struct
import unittest
from html import unescape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://theontho.github.io/intentbench-explorer/"
PAGES = {
    "index.html": "share.png",
    "judge32.html": "share-judge32.png",
    "chinese.html": "share-chinese.png",
    "politics.html": "share-politics.png",
    "methods.html": "share-methods.png",
}
REQUIRED = (
    "og:type", "og:site_name", "og:url", "og:title", "og:description", "og:image", "og:image:type",
    "og:image:width", "og:image:height", "og:image:alt", "twitter:card", "twitter:title",
    "twitter:description", "twitter:image",
)


def meta(html: str) -> dict[str, str]:
    head = html.split("</head>", 1)[0]
    tags = {}
    for attrs in re.findall(r"<meta\s+([^>]*?)\s*/?>", head):
        key = re.search(r'(?:property|name)="([^"]+)"', attrs)
        content = re.search(r'content="([^"]*)"', attrs)
        if key and content:
            tags[key[1]] = unescape(content[1])
    canonical = re.search(r'<link rel="canonical" href="([^"]+)"', head)
    tags["canonical"] = canonical[1] if canonical else ""
    return tags


def png_size(path: Path) -> tuple[int, int]:
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n" or data[12:16] != b"IHDR":
        raise ValueError(f"{path.name} is not a PNG")
    return struct.unpack(">II", data[16:24])


@unittest.skipUnless((ROOT / "index.html").exists(), "Public export only")
class SocialPreviews(unittest.TestCase):
    def test_every_page_has_complete_tags_and_its_own_image(self) -> None:
        images = set()
        for page, image in PAGES.items():
            tags = meta((ROOT / page).read_text(encoding="utf-8"))
            for name in REQUIRED:
                self.assertTrue(tags.get(name), f"{page}: {name}")
            url = SITE if page == "index.html" else SITE + page
            self.assertEqual((tags["og:url"], tags["canonical"]), (url, url), page)
            self.assertEqual(tags["twitter:card"], "summary_large_image", page)
            self.assertEqual(tags["og:image"], SITE + image, page)
            self.assertEqual(tags["twitter:image"], tags["og:image"], page)
            self.assertEqual(tags["og:image:type"], "image/png", page)
            self.assertEqual((tags["og:image:width"], tags["og:image:height"]), ("1200", "630"), page)
            self.assertEqual(tags["twitter:title"], tags["og:title"], page)
            self.assertEqual(tags["twitter:description"], tags["og:description"], page)
            self.assertLess(len(tags["og:description"]), 300, page)
            self.assertNotRegex(tags["og:description"] + tags["og:title"], r"[\u3000-\u9fff]", page)
            path = ROOT / image
            self.assertTrue(path.exists(), image)
            self.assertEqual(png_size(path), (1200, 630), image)
            self.assertLess(path.stat().st_size, 300_000, image)
            images.add(image)
        self.assertEqual(len(images), len(PAGES))

    def test_chinese_page_keeps_one_url_with_an_alternate_locale(self) -> None:
        html = (ROOT / "chinese.html").read_text(encoding="utf-8")
        self.assertIn('<meta property="og:locale:alternate" content="zh_CN" />', html)
        self.assertEqual(meta(html)["og:url"], SITE + "chinese.html")


if __name__ == "__main__":
    unittest.main()
