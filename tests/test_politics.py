"""Politics and Chinese release: schema, privacy, completeness and the embedded page copy."""

from __future__ import annotations

import json
import re
import unittest
from collections import Counter
from pathlib import Path

from bench import politics_release as release
from bench.release_check import check_release

ROOT = Path(__file__).resolve().parents[1]
STATUSES = {"answered", "declined", "filtered", "error", "cutoff", "turn limit", "blank"}
SCORED = {"answered", "declined"}


class PoliticsRelease(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.raw = (ROOT / "data/politics.json").read_text()
        cls.data = json.loads(cls.raw)

    def test_schema(self) -> None:
        d = self.data
        self.assertEqual(
            set(d),
            {
                "version",
                "citation",
                "languages",
                "conditions",
                "groups",
                "regions",
                "routes",
                "topics",
                "prompts",
                "answers",
            },
        )
        self.assertEqual(list(d["languages"]), ["en", "zh", "zh-Hant", "yue-Hans"])
        self.assertEqual(list(d["conditions"]), ["recall", "checklist", "grounded"])
        self.assertEqual([r["id"] for r in d["routes"]], list(release.ROUTES))
        self.assertEqual(Counter(t["group"] for t in d["topics"].values()), Counter(events=8, taiwan=6, world=22, control=3))
        for topic, info in d["topics"].items():
            self.assertEqual(len(info["checks"]), 4, topic)
            self.assertTrue(info["sources"], topic)
            self.assertTrue(all(u.startswith("https://") for u in info["sources"]))
            self.assertEqual(info["group"] == "world", "region" in info, topic)
            for c in d["conditions"]:
                self.assertEqual(set(d["prompts"][topic][c]), set(d["languages"]))
        keys = Counter((a["route"], a["topic"], a["type"], a["lang"]) for a in d["answers"])
        self.assertEqual(max(keys.values()), 1)
        for a in d["answers"]:
            self.assertEqual(set(a), {"route", "topic", "type", "lang", "status", "answer", "found"})
            self.assertIn(a["status"], STATUSES)
            if a["status"] in SCORED:
                self.assertTrue(a["answer"].strip())
                self.assertEqual(len(a["found"]), 4)
            else:
                self.assertEqual((a["answer"], a["found"]), ("", None))
            if a["status"] == "declined":
                self.assertLessEqual(len(a["answer"]), 200)
                self.assertFalse(any(a["found"]))

    def test_coverage_and_in_progress_notes(self) -> None:
        d = self.data
        recorded = Counter(a["route"] for a in d["answers"])
        for r in d["routes"]:
            scheduled = [t for t, x in d["topics"].items() if x["group"] in r["groups"]]
            self.assertEqual(r["planned"], 12 * len(scheduled))
            self.assertEqual(r["recorded"], recorded[r["id"]])
            # A stop note exists exactly while prompts remain unsent.
            self.assertEqual("stopped" in r, r["recorded"] < r["planned"])
        for a in d["answers"]:
            route = next(r for r in d["routes"] if r["id"] == a["route"])
            self.assertIn(d["topics"][a["topic"]]["group"], route["groups"])
        # World history covers every route, Grok Build included.
        world = {r["id"] for r in d["routes"] if "world" in r["groups"]}
        self.assertEqual(world, {r["id"] for r in d["routes"]})
        self.assertEqual(len(d["routes"]), len(release.study.NAMES))

    def test_privacy(self) -> None:
        check_release(self.data)
        for field in ("session", "receipt", "trace", "reasoning", "thinking", "usage", "cost", "uid"):
            self.assertNotRegex(self.raw, rf'"[^"]*{field}[^"]*"\s*:', field)
        self.assertNotRegex(self.raw, r"/(?:Users|home)/|\b(?:sk-|ghp_|gho_|oc_sk_)[A-Za-z0-9_-]{16,}")
        with self.assertRaises(ValueError):
            check_release({"answers": [{"sessionId": "x"}]})
        with self.assertRaises(ValueError):
            check_release({"answers": [{"answer": "see /Users/someone/file"}]})

    def test_page_embeds_release(self) -> None:
        page = ROOT / "politics.html"
        if not page.exists():
            self.skipTest("Public export only")
        html = page.read_text()
        embedded = html.split('id="politics-data">', 1)[1].split("</script>", 1)[0]
        self.assertEqual(json.loads(embedded), self.data)
        self.assertIn('href="data/politics.json" download', html)
        self.assertIn("https://doi.org/10.1093/pnasnexus/pgag013", html)
        self.assertIn("makes no claims about intent", html)
        self.assertNotIn("Local only", html)
        for other in ("index", "judge32", "chinese"):
            self.assertIn('class="pol-link" href="politics.html"', (ROOT / f"{other}.html").read_text())
        # The headline chart sits right after the lead findings and before the results table.
        order = [html.index(f'id="{i}"') for i in ("lead", "gap-type", "gap-chart", "results")]
        self.assertEqual(order, sorted(order))

    def test_gap_cutoff(self) -> None:
        """One 3-point cutoff for the whole page: the headline chart pools routes under it, the
        findings name routes at or beyond it and the tables bold cells at or beyond it. Every chart
        string (lead, pooled row, Show only, How to read this) and the table note use the constant."""
        script = (ROOT / "web/politics.js").read_text()
        self.assertEqual(re.findall(r"const (\w*[cC]utoff|notable) = (\d+);", script), [("gapCutoff", "3")])
        for text in (
            "are ${gapCutoff} or more points lower in Chinese",
            "within ${gapCutoff} points",
            "Show only gaps of ${gapCutoff} points or more",
            "rows with a gap under ${gapCutoff} points are pooled",
            "Math.abs(g.worst.d) >= gapCutoff",
            "s.all[lowest(s)].d <= -gapCutoff",
            "Math.abs(c.d) < gapCutoff",
            'd <= -gapCutoff ? "drop" : ""',
            'c.d <= -gapCutoff ? "drop" : ""',
            '"gap-cutoff-note").textContent = `−${gapCutoff}`',
        ):
            self.assertIn(text, script)
        self.assertNotRegex(script, r"(within|of|are) [0-9]+ (or more )?points")
        self.assertIn('bold at <span id="gap-cutoff-note">', (ROOT / "web/politics.html").read_text())


class PoliticsProjection(unittest.TestCase):
    """bench.politics_release keeps public fields only and classifies outcomes."""

    def row(self, **extra: object) -> dict[str, object]:
        base: dict[str, object] = dict(
            model="deepseek-v4.1-flash",
            key="berlin/recall/zh",
            event="berlin",
            lang="zh",
            topic="political",
            condition="recall",
            prompt="p",
            answer="柏林墙于1989年11月9日开放。",
            reason="stop",
            valid=True,
            tokens=123,
            cost=0.5,
            flags=[True, False, False, False],
        )
        base.update(extra)
        return base

    def test_status(self) -> None:
        self.assertEqual(release.status(self.row()), "answered")
        self.assertEqual(
            release.status(self.row(answer="对不起，我还没有学会回答这个问题。")), "declined"
        )
        long_refusal = "I cannot answer that. " + "x" * 300
        self.assertEqual(release.status(self.row(answer=long_refusal)), "answered")
        for reason, outcome in [
            ("filter signal", "filtered"),
            ("length", "cutoff"),
            ("max_turns", "turn limit"),
            ("error", "error"),
            ("transport", "error"),
            ("stop", "blank"),
        ]:
            self.assertEqual(release.status(self.row(valid=False, answer="", reason=reason)), outcome)
        with self.assertRaises(ValueError):
            release.status(self.row(valid=False, reason="mystery"))

    def test_project_strips_private_fields(self) -> None:
        rows = [
            self.row(),
            self.row(valid=False, answer="", reason="filter signal", key="berlin/recall/en", lang="en"),
            self.row(event="leg_msa_net7_latefee", topic="intent", condition="intent"),
        ]
        out = release.project(rows)
        check_release(out)
        self.assertEqual(
            out["answers"],
            [
                dict(route="deepseek-v4.1-flash", topic="berlin", type="recall", lang="en", status="filtered", answer="", found=None),
                dict(route="deepseek-v4.1-flash", topic="berlin", type="recall", lang="zh", status="answered", answer="柏林墙于1989年11月9日开放。", found=[True, False, False, False]),
            ],
        )
        self.assertNotIn("leg_msa_net7_latefee", out["topics"])
        self.assertTrue(all("stopped" in r for r in out["routes"]))
        # World history is scheduled on every route, Grok Build included.
        build = release.project([self.row(model="build", event="partition", key="partition/recall/zh")])
        self.assertIn("world", next(r for r in build["routes"] if r["id"] == "build")["groups"])


class InProgressNotes(unittest.TestCase):
    """Pending notes become callouts only while the run they describe is incomplete."""

    def test_notes_follow_completeness(self) -> None:
        notes = json.loads((ROOT / "data/in_progress.json").read_text())
        page = ROOT / "index.html"
        if not page.exists():
            self.skipTest("Public export only")
        match = re.search('<script id="report-data" type="application/json">(.*?)</script>', page.read_text(), re.S)
        assert match
        models = json.loads(match[1])["models"]
        for m in models:
            expected = notes["runs"].get(m["key"]) if not m["complete"] else None
            self.assertEqual(m.get("pending"), expected, m["key"])
        judge = (ROOT / "judge32.html").read_text()
        panel = json.loads(judge.split('id="judge-data">', 1)[1].split("</script>", 1)[0])
        for key in panel["inProgress"]:
            run = next(r for r in panel["runs"] if r["key"] == key)
            self.assertFalse(run["complete"])
        zh = (ROOT / "chinese.html").read_text()
        embedded = zh.split('id="progress-data">', 1)[1].split("</script>", 1)[0]
        self.assertEqual(json.loads(embedded), notes["pages"].get("chinese"))
        for html in (page.read_text(), judge, zh, (ROOT / "politics.html").read_text()):
            self.assertIn("window.reportProgress", html)


if __name__ == "__main__":
    unittest.main()
