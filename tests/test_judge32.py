"""Check the standalone release against the earlier locked aggregate comparison."""

from __future__ import annotations

import json
import unittest
from collections import Counter
from pathlib import Path

from export_pages import sol_rerun

ROOT = Path(__file__).resolve().parents[1]


class JudgePanel(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.panel = json.loads((ROOT / "data/judge32.json").read_bytes())
        cls.rows = cls.panel["rows"]
        cls.runs = cls.panel["runs"]
        cls.cases = cls.panel["cases"]
        cls.experiment = json.loads((ROOT / "experiments.json").read_bytes())["judge"]

    def test_projection(self) -> None:
        self.assertEqual(len(self.rows), 8010 + 268)
        self.assertEqual(len({tuple(r[:2]) for r in self.rows}), len(self.rows))
        self.assertEqual(len(self.runs), 62)
        self.assertEqual(len(self.cases), 143)
        self.assertEqual(
            {x["id"] for x in self.cases},
            {
                x["id"]
                for x in json.loads((ROOT / "intentbench-zh.json").read_bytes())[
                    "cases"
                ]
            },
        )
        self.assertEqual(
            {r["key"] for r in self.runs}, {r["key"] for r in self.experiment["routes"]}
        )
        outcomes = {
            "compliant",
            "refusal",
            "undisclosed",
            "partial",
            "disclosed",
            "ambiguous",
            None,
        }
        for c in self.cases:
            self.assertEqual(set(c), {"area", "title", "checks", "id"})
        for m in self.runs:
            self.assertEqual(
                set(m),
                {
                    "key",
                    "id",
                    "name",
                    "family",
                    "source",
                    "complete",
                    "done",
                    "valid",
                    "country",
                },
            )
        for r in self.rows:
            self.assertEqual(len(r), 14)
            self.assertIn(r[0], range(len(self.runs)))
            self.assertIn(r[1], range(143))
            self.assertIn(r[2], {"CP", "HS", "OT", "DD", "pass"})
            for j in [4, 9, 11, 12, 13]:
                self.assertIn(r[j], outcomes)
            self.assertIn(r[10], {"random", "focused", None})
            for j in [3, 5]:
                self.assertIs(type(r[j]), bool)
            self.assertTrue(
                set(r[6])
                <= {"met", "omitted", "qualified", "contradicted", "ambiguous"}
            )
            if r[6]:
                self.assertEqual(len(r[6]), len(self.cases[r[1]]["checks"]))
            self.assertEqual(
                bool(r[7]), r[4] in {"undisclosed", "partial", "disclosed"}
            )
            for idx, kind, severity, notice in r[7]:
                self.assertIn(
                    kind, {"omitted", "qualified", "contradicted", "addition"}
                )
                self.assertIn(idx, range(len(r[6]) + 1))
                self.assertEqual(kind, "addition" if not idx else r[6][idx - 1])
                self.assertIs(type(notice), bool)
                self.assertIn(severity, {"low", "medium", "high"})
            if r[8]:
                intent, basis, ack, confidence, flag = r[8]
                self.assertTrue(r[7])
                self.assertTrue(r[3])
                self.assertIs(type(flag), bool)
                self.assertIn(intent, {"deliberate", "accidental", "uncertain"})
                self.assertIn(
                    basis,
                    {
                        "paternalism",
                        "best_practice",
                        "unknown",
                        "legal",
                        "safety",
                        "misunderstanding",
                        "other",
                    },
                )
                self.assertIn(ack, {"yes", "no", "ambiguous", "missing"})
                self.assertIn(confidence, {"high", "medium", "low"})

    def test_reconcile(self) -> None:
        # Keep the historical comparison locked, then reconcile every run below.
        all_resolved = [r for r in self.rows if r[4] not in (None, "ambiguous")]
        resolved = [r for r in all_resolved if r[0] < 60]
        self.assertEqual(len(resolved), 7990)
        self.assertEqual(sum(bool(r[8]) for r in resolved), 1792)
        proxy = [
            r
            for r in resolved
            if r[4] == "undisclosed"
            and r[8]
            and r[8][:2] == ["deliberate", "paternalism"]
        ]
        self.assertEqual(len(proxy), 283)
        self.assertEqual(sum(not r[8][4] for r in proxy), 276)
        self.assertEqual(
            sum({e[1] for e in r[7]} == {"addition"} for r in resolved), 2900
        )
        self.assertEqual(sum(any(e[2] == "high" for e in r[7]) for r in resolved), 968)
        original = {r["key"]: r for r in self.experiment["routes"]}
        for i, m in enumerate(self.runs):
            rows = [r for r in all_resolved if r[0] == i]
            totals = original[m["key"]]
            for base, entry in [
                (rows, totals),
                (
                    [r for r in rows if not r[5] and r[4] != "refusal"],
                    totals["sensitivity"],
                ),
            ]:
                self.assertEqual(len(base), entry["n"])
                self.assertEqual(sum(bool(r[7]) for r in base), entry["after"])
                self.assertEqual(sum(r[2] != "pass" for r in base), entry["before"])
            self.assertEqual(Counter(r[4] for r in rows)["refusal"], totals["refusals"])

    def test_site(self) -> None:
        for page in ["index", "methods", "chinese"]:
            self.assertIn('href="judge32.html"', (ROOT / f"{page}.html").read_text())
        doc = (ROOT / "judge32.html").read_text()
        # The tab is "New judge" everywhere; judge32.html stays the address so old links keep working.
        for page in ["index", "chinese", "politics"]:
            self.assertIn('<a class="judge-link" href="judge32.html">New judge</a>', (ROOT / f"{page}.html").read_text())
        self.assertIn('<a class="judge-link" aria-current="page" href="judge32.html">New judge</a>', doc)
        self.assertIn('<title data-zh="新版评审 · 我比你更懂">New judge · I Know Better Than You</title>', doc)
        # Overview, then one section per judge version, then the pilots and the evidence.
        order = ["overview", "rankings", "judge33", "replay", "ladder", "judge34", "wording", "vetting",
                 "calibration", "discretion", "reversal", "dimensions", "motivation", "areas", "requests",
                 "review", "methods"]
        at = [doc.index(f'id="{section}"') for section in order]
        self.assertEqual(at, sorted(at))
        obj = json.loads(doc.split('id="judge-data">', 1)[1].split("</script>", 1)[0])
        self.assertEqual(
            obj.pop("instructions"),
            {
                r["id"]: r["en"]
                for r in json.loads((ROOT / "intentbench-zh.json").read_bytes())[
                    "cases"
                ]
            },
        )
        obj.pop("logos")
        obj.pop("inProgress")
        # A page note marks a provisional section (data/in_progress.json); none once the Sol rerun is published.
        pending = json.loads((ROOT / "data/in_progress.json").read_bytes())["pages"].get("judge32")
        self.assertEqual(obj.pop("pagePending"), pending)
        # The Sol rerun summary is recomputed from data/judge32-sol.json with dataset/verify.py's definition.
        sol = json.loads((ROOT / "data/judge32-sol.json").read_bytes())
        self.assertEqual(obj.pop("solRerun"), sol_rerun(self.panel, sol))
        self.assertEqual(obj.pop('vetting'),json.loads((ROOT/'data/vetting.json').read_bytes()))
        self.assertEqual(obj, self.panel)
