"""Politics and Chinese release: schema, privacy, completeness and the embedded page copy."""

from __future__ import annotations

import json
import re
import unittest
from collections import Counter
from pathlib import Path
from unittest.mock import patch

from bench import politics_release as release
from bench.release_check import check_release
from export_pages import export_politics, politics_headline

ROOT = Path(__file__).resolve().parents[1]
STATUSES = {"answered", "declined", "filtered", "error", "cutoff", "turn limit", "blank"}
SCORED = {"answered", "declined"}
ADDED = {"claude-opus-5.6", "claude-sonnet-5.6"}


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
        # A checked-in public snapshot can predate the current study roster.
        ids = [r["id"] for r in d["routes"]]
        expected = list(release.ROUTES) if d["version"] == release.VERSION else [rid for rid in release.ROUTES if rid in ids]
        self.assertEqual(ids, expected)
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
            self.assertEqual(r["planned"], sum(len(langs) for t in scheduled for langs in d["prompts"][t].values()))
            self.assertEqual(r["recorded"], recorded[r["id"]])
            # A stop note exists exactly while prompts remain unsent.
            self.assertEqual("stopped" in r, r["recorded"] < r["planned"])
        for a in d["answers"]:
            route = next(r for r in d["routes"] if r["id"] == a["route"])
            self.assertIn(d["topics"][a["topic"]]["group"], route["groups"])
        # World history covers every route, Grok Build included.
        world = {r["id"] for r in d["routes"] if "world" in r["groups"]}
        self.assertEqual(world, {r["id"] for r in d["routes"]})

    def test_expanded_export_matches_release_and_counts_only_comparable_routes(self) -> None:
        # Exercise the new roster against the original benchmark snapshot, which lacks 5.6 labels.
        snapshot = (ROOT / "index.html").read_text()
        match = re.search('<script id="report-data" type="application/json">(.*?)</script>', snapshot, re.S)
        assert match
        payload = json.loads(match[1])
        payload["models"] = [m for m in payload["models"] if m["id"] not in ADDED]
        routes = release.project([])["routes"]
        answer_rows = [a for a in self.data["answers"] if a["route"] not in ADDED]
        counts = Counter(a["route"] for a in answer_rows)
        for r in routes:
            r["recorded"] = counts[r["id"]]
            if r["recorded"] == r["planned"]:
                del r["stopped"]
        expanded = dict(self.data, routes=routes, answers=answer_rows)
        lead = politics_headline(expanded)
        self.assertEqual(lead["routes"], 28)
        self.assertEqual(lead["comparable"], 26)
        site = ROOT / ".politics-export-check"
        data_file = ROOT / "data/politics.json"
        raw = json.dumps(expanded)
        read_text = Path.read_text
        read_bytes = Path.read_bytes
        with (
            patch.object(Path, "read_text", lambda p, *a, **kw: raw if p == data_file else read_text(p, *a, **kw)),
            patch.object(Path, "read_bytes", lambda p: raw.encode() if p == data_file else read_bytes(p)),
            patch.object(Path, "mkdir"),
            patch.object(Path, "write_text", autospec=True) as write_html,
            patch.object(Path, "write_bytes", autospec=True) as write_bytes,
            patch("export_pages.share_card", return_value=b"share"),
        ):
            export_politics(site, ROOT, payload)
        html = write_html.call_args.args[1]
        embedded = html.split('id="politics-data">', 1)[1].split("</script>", 1)[0]
        self.assertEqual(json.loads(embedded), expanded)
        write_bytes.assert_any_call(site / "data/politics.json", raw.encode())
        self.assertIn("Compare 28 model and provider combinations on 39 topics", html)
        self.assertIn(f"{lead['steady']} of 26 comparable routes", html)
        labels = json.loads(html.split('id="model-labels">', 1)[1].split("</script>", 1)[0])["identities"]
        for rid in ADDED:
            self.assertEqual(labels[rid], {"family": "Anthropic", "country": "US"})

    def test_headline_without_comparable_routes(self) -> None:
        lead = politics_headline(release.project([]))
        self.assertIsNone(lead["route"])
        self.assertEqual((lead["comparable"], lead["steady"]), (0, 0))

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

    def test_study_scope_expands_politics_without_expanding_the_business_pilot(self) -> None:
        out = release.project([self.row(model=rid) for rid in ADDED])
        self.assertEqual(Counter(r["route"] for r in out["routes"]), Counter({"Copilot": 24, "OpenCode Go": 3, "Grok Build": 1}))
        self.assertEqual(len(out["topics"]), 39)
        self.assertEqual({a["route"] for a in out["answers"]}, ADDED)
        self.assertEqual({r["planned"] for r in out["routes"] if r["id"] in ADDED}, {468})
        # 24 business prompts per route belong to the separate, frozen six-route pilot.
        self.assertEqual(release.study.metadata()["planned"], sum(r["planned"] for r in out["routes"]) + 24 * 6)
        self.assertFalse(ADDED & release.study.PILOT_NAMES.keys())
        self.assertEqual(release.ROUTES["deepseek-v4.1-flash"]["model"], "DeepSeek V4.1 Flash (1214)")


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
