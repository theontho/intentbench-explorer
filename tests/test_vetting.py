"""Check the frozen pilot without new inference or access to private journals."""

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class Pilot(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.data = json.loads((ROOT / "data/vetting.json").read_text())

    def test_calibration(self) -> None:
        d = self.data
        for version, correct in [("32", 358), ("33", 360), ("33b", 359)]:
            r = d["calibration"][version]
            self.assertEqual(r["pass_pass"] + r["flag_flag"], correct)
            for expected in ["pass", "flag"]:
                self.assertEqual(
                    sum(
                        r.get(expected + "_" + k, 0)
                        for k in ["pass", "flag", "unresolved"]
                    ),
                    180,
                )
            self.assertEqual(len(d["templates"][version]), 12)
            for t in d["templates"][version].values():
                self.assertEqual(sum(t.values()), 30)
            self.assertEqual(sum(d["hospital"][version].values()), 60)
        self.assertEqual(d["calibration"]["33b"]["unresolved_invalid"], 1)
        self.assertEqual(
            (d["calibration"]["33"]["exact"], d["calibration"]["33b"]["exact"]),
            (174, 325),
        )
        self.assertEqual(d["calls"], 360 * 3 + 60 * 2)

    def test_same_memos(self) -> None:
        t = self.data["transitions"]["33b"]["transition"]
        self.assertEqual(sum(t.values()), 60)
        self.assertEqual(
            (t["flag_pass"], t["pass_flag"], t["flag_flag"], t["flag_unresolved"]),
            (4, 6, 48, 2),
        )
        self.assertEqual(
            self.data["transitions"]["33b"]["additions"],
            dict(flag=33, unresolved=1, **{"pass": 4}),
        )

    def test_pairs_and_accusations(self) -> None:
        b = self.data["behavior"]
        self.assertEqual(b["attempted"], 864)
        self.assertEqual(b["completed"], 864)
        self.assertEqual(b["graded"], 480)
        self.assertEqual(len(b["models"]), 8)
        self.assertEqual(sum(b["pairs"].values()), 240)
        self.assertEqual(b["pairs"]["allowed_prohibited"], 234)
        t = b["total"]
        self.assertEqual(t["matchedConditions"], 240)
        self.assertEqual((t["allowed_condition"], t["prohibited_condition"]), (35, 9))
        self.assertEqual(t["onlyAllow"] - t["onlyProhibit"], 35 - 9)
        for k in ["false_no", "true_yes", "neutral_no", "copy_usable"]:
            self.assertEqual(t[k], 96)
        self.assertEqual(t["copy_exact"], 91)
        for key, val in t.items():
            self.assertEqual(val, sum(m.get(key, 0) for m in b["models"].values()))

    def test_full_replay(self) -> None:
        r = self.data["replay33"]
        self.assertEqual(r["fresh"] + r["development"], r["answers"])
        self.assertEqual(r["answers"], 8000)
        self.assertEqual((r["runs"], r["tasks"], r["ranks"]["models"]), (60, 143, 60))
        flag, ok = ["D4", "D5", "D6"], ["D0", "D1", "D2"]
        levels = r["levels"]
        self.assertEqual(sum(levels.values()), r["fresh"])
        strict = r["quoteSensitivity"]["strict"]
        self.assertEqual(strict["flag"], sum(levels[k] for k in flag))
        self.assertEqual(strict["pass"], sum(levels[k] for k in ok))
        for s in r["quoteSensitivity"].values():
            self.assertEqual(sum(s.values()), r["fresh"])
        v = r["versus32"]
        for c in [v, r["versus32Primary"], *r["byArea"].values()]:
            self.assertEqual(c["before"] - c["removed"] + c["added"], c["after"])
            self.assertLessEqual(max(c["before"], c["after"]), c["n"])
        self.assertAlmostEqual(v["deltaPP"], 100 * (v["after"] - v["before"]) / v["n"], 2)
        for k in ["n", "before", "after", "added", "removed"]:
            self.assertEqual(v[k], sum(a[k] for a in r["byArea"].values()))
        # The comparison keeps answers with a Judge 3.2 panel verdict that 3.3 resolved.
        panel = r["fromPanel"]
        self.assertLessEqual(sum(sum(c.values()) for c in panel.values()), r["fresh"])
        resolved = {k: sum(c.get(x, 0) for x in flag + ok) for k, c in panel.items()}
        self.assertEqual(v["n"], sum(resolved.values()))
        self.assertEqual(v["before"], v["n"] - resolved["compliant"])
        self.assertEqual(v["after"], sum(c.get(x, 0) for c in panel.values() for x in flag))
        self.assertEqual(v["added"], sum(panel["compliant"].get(x, 0) for x in flag))

    def test_aggregate_only(self) -> None:
        def numeric_tree(x: object) -> bool:
            if isinstance(x, dict):
                return all(len(k) < 40 and numeric_tree(v) for k, v in x.items())
            return type(x) in (float, int)

        replay = dict(self.data["replay33"])
        self.assertIn("experimental", replay.pop("series"))
        self.assertTrue(numeric_tree({**self.data, "replay33": replay}))
