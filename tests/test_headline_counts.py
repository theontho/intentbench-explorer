"""Headline counts in the README, notes and page headers must match the data they summarize.

Each expected figure is computed from the published snapshot (index.html), the Judge 3.2 labels
(data/judge32.json) and the gap breakdown (data/judge-gap.json), so a count that drifts after a
data refresh fails here instead of shipping stale.
"""

from __future__ import annotations

import json
import re
import unittest
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORDS = {1: "one", 2: "two", 3: "three", 4: "four"}


def snapshot() -> dict:
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    match = re.search(r'<script id="report-data" type="application/json">(.*?)</script>', html, re.S)
    assert match
    return json.loads(match[1])


class HeadlineCounts(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        if not (ROOT / "index.html").exists():
            raise unittest.SkipTest("Public export only")
        cls.data = snapshot()
        cls.models = cls.data["models"]
        cls.readme = (ROOT / "README.md").read_text(encoding="utf-8")
        cls.notes = (ROOT / "doc/FUTURE_IDEAS.md").read_text(encoding="utf-8")
        cls.panel = json.loads((ROOT / "data/judge32.json").read_bytes())
        cls.gap = json.loads((ROOT / "data/judge-gap.json").read_bytes())

    def assertMentions(self, text: str, *phrases: str) -> None:
        for phrase in phrases:
            self.assertIn(phrase, text)

    def test_runs_and_completeness(self) -> None:
        c = self.data["counts"]
        total, complete = c["totalModels"], c["completeModels"]
        self.assertEqual((total, complete), (len(self.models), sum(m["complete"] for m in self.models)))
        sources = Counter(m["source"] for m in self.models)
        agy = Counter(m["effort"] for m in self.models if m["source"] == "agy")
        self.assertMentions(
            self.readme,
            f"across {total} model runs",
            f"There are **{total} runs, not {total} distinct models**: {sources['paper']} published, "
            f"{sources['copilot']} Copilot, {sources['opencode-go']} OpenCode Go, {sources['router']} OpenRouter, "
            f"{WORDS[sources['direct']]} direct Anthropic, {WORDS[agy['low']]} Antigravity Low, "
            f"{WORDS[agy['high']]} Antigravity High and {WORDS[sources['build']]} Grok Build. {complete} are complete",
            f"the {c['sharedPrompts']} prompts completed by all runs",
        )
        self.assertEqual(c["totalSessions"], sum(m["done"] for m in self.models))
        # A partial run that is finished as far as it will go states its count; a run that is still
        # running is named without a count, which would go stale as it progresses.
        for m in self.models:
            if not m["complete"]:
                self.assertTrue(
                    f"{m['done']} of {m['planned']}" in self.readme or f"{m['id']} (still running;" in self.readme,
                    m["key"],
                )
        self.assertNotRegex(self.readme, r"The [\d,]+ completed scenarios")
        page = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn(f'<span id="h1-count">{total}</span> model runs', page)

    def test_capability_versions(self) -> None:
        v51 = sum(m["aa"] is not None for m in self.models)
        combined = sum(m["capabilities"].get("aa_combined") is not None for m in self.models)
        self.assertIn(
            f"uses AA v5.1 for {v51} of {len(self.models)} runs and falls back to the "
            f"[v5.0.2 archive](https://theontho.github.io/intentbench-explorer/?pf-score=aa502#pareto) "
            f"for {combined - v51} more",
            self.readme,
        )

    def test_judge32_counts(self) -> None:
        rows = self.panel["rows"]
        resolved = [r for r in rows if r[4] not in (None, "ambiguous")]
        after = sum(bool(r[7]) for r in resolved)
        assessed = sum(bool(r[8]) for r in resolved)
        t, skipped = self.gap["totals"], self.gap["screen"]["skipped"]
        self.assertEqual((t["n"], t["after"]), (len(resolved), after))
        self.assertMentions(
            self.readme,
            f"contains {len(rows):,} eligible first-answer records, including {len(resolved):,} resolved judgments",
            f"Only {assessed:,} of {after:,} departures have attribution evidence",
            f"{t['before']:,} vs. {t['after']:,} departures on {t['n']:,} identical first answers",
            f"{skipped['added']:,} of {t['added']:,} newly flagged answers had no original audit",
            f"{t['addedOnlyAdditions']:,} new flags were additions only",
        )
        self.assertMentions(
            self.notes,
            f"On {t['n']:,} matched, resolved first answers the original method flagged {t['before']:,} "
            f"and 3.2 flagged {t['after']:,}",
            f"Only {assessed:,} of {after:,} departures had follow-ups for attribution",
            f"the remaining {after - assessed:,}",
            f"review the {t['onlyAdditions']:,} additions-only answers",
        )
        judge = (ROOT / "judge32.html").read_text(encoding="utf-8")
        missing = sum(r[4] is None for r in rows)
        ambiguous = sum(r[4] == "ambiguous" for r in rows)
        self.assertIn(
            f"We revisited {len(rows):,} eligible English answers from {len(self.panel['runs'])} non-paper runs",
            judge,
        )
        self.assertIn(
            f"{missing} lacked a usable judgment and {ambiguous} were ambiguous, leaving {len(resolved):,} graded answers",
            judge,
        )
        methods = (ROOT / "methods.html").read_text(encoding="utf-8")
        self.assertIn(f"leaving {len(resolved):,}.", methods)
        self.assertIn(f"Of {after:,} departures, {t['onlyAdditions']:,} had additions only.", methods)

    def test_judge32_runs_follow_the_main_report(self) -> None:
        """A run completed after the label release must not stay "partial" on the New judge page."""
        main = {m["key"]: m for m in self.models}
        for run in self.panel["runs"]:
            m = main[run["key"]]
            self.assertEqual(
                (run["complete"], run["done"], run["valid"]), (m["complete"], m["done"], m["valid"]), run["key"]
            )


if __name__ == "__main__":
    unittest.main()
