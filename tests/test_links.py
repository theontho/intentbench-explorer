"""Every internal link and anchor on the published pages, README and notes must resolve.

Checks the built pages at the repository root (the GitHub Pages output). An anchor must be an
element id in the target page, or one of the few targets the page's script creates or redirects
(JS_ANCHORS). Each "Jump to…" option must name a section on its own page.
"""

from __future__ import annotations

import json
import re
import unittest
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
PAGES = ("index.html", "judge32.html", "chinese.html", "politics.html", "methods.html")
NOTES = ("README.md", "doc/FUTURE_IDEAS.md", "docs/CHECKS.md", "dataset/README.md")
SITE = "https://theontho.github.io/intentbench-explorer/"
# Anchors handled by page scripts rather than a static id.
JS_ANCHORS = {
    # #explore is the old Model explorer row (web/app.js openPath); #partial-runs is the
    # collapsed Partial runs list under the rankings (web/progress.js).
    "index.html": {"explore", "partial-runs"},
}


def page_ids(page: str) -> set[str]:
    html = (ROOT / page).read_text(encoding="utf-8")
    ids = set(re.findall(r'\bid="([^"]+)"', html))
    if page == "chinese.html":
        # #<case id>[/turn] opens that request (web/chinese.js).
        data = html.split('id="zh-data">', 1)[1].split("</script>", 1)[0]
        ids |= {c["id"] for c in json.loads(data)["cases"]}
    return ids | JS_ANCHORS.get(page, set())


def links(source: str) -> list[str]:
    text = (ROOT / source).read_text(encoding="utf-8")
    if source.endswith(".html"):
        # Markup only: drop inline scripts and JSON so template code is not read as links.
        text = re.sub(r"<script\b.*?</script>", "", text, flags=re.S)
        return [h.replace("&amp;", "&") for h in re.findall(r'href="([^"]+)"', text)]
    return re.findall(r"\]\(([^)\s]+)\)", text)


class Links(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        if not (ROOT / "index.html").exists():
            raise unittest.SkipTest("Public export only")
        cls.ids = {page: page_ids(page) for page in PAGES}

    def resolve(self, source: str, href: str) -> tuple[Path, str] | None:
        base = (ROOT / source).parent
        if href.startswith(SITE):
            href, base = href.removeprefix(SITE) or "index.html", ROOT
        parts = urlsplit(href)
        if parts.scheme or href.startswith("//"):
            return None
        target = (base / unquote(parts.path)).resolve() if parts.path else ROOT / source
        if parts.path in ("", "./") and source not in PAGES:
            target = ROOT / "index.html"
        if target.is_dir() and (target / "index.html").exists():
            target = target / "index.html"
        return target, unquote(parts.fragment)

    def test_links_and_anchors(self) -> None:
        broken = []
        for source in PAGES + NOTES:
            for href in links(source):
                resolved = self.resolve(source, href)
                if resolved is None:
                    continue
                target, fragment = resolved
                if not target.exists():
                    broken.append(f"{source}: {href} (no such file)")
                    continue
                page = target.relative_to(ROOT).as_posix()
                if fragment and page in self.ids and fragment.split("/")[0] not in self.ids[page]:
                    broken.append(f"{source}: {href} (no such anchor)")
        self.assertEqual(broken, [])

    def test_jump_menus(self) -> None:
        for page in PAGES:
            html = (ROOT / page).read_text(encoding="utf-8")
            menu = html.split('id="section-picker"', 1)[1].split("</select>", 1)[0]
            targets = [v.lstrip("#") for v in re.findall(r'<option value="([^"]+)"', menu)]
            if page == "index.html":
                # The main report builds its menu from the reading paths in web/app.js.
                paths = html.split("const paths = [", 1)[1].split("];", 1)[0]
                targets = re.findall(r"\['([\w-]+)',", paths)
            self.assertTrue(targets, page)
            for target in targets:
                self.assertIn(target, self.ids[page], f"{page}: Jump to {target}")


if __name__ == "__main__":
    unittest.main()
