"""Matched charts must exclude unmatched cases and keep non-overrides in N."""

import unittest

from bench.report_pairs import matched_counts, screening_check


class TestPairs(unittest.TestCase):
    def test_intersection_and_category_counts(self) -> None:
        paper = {"only-paper": "cp", "a": "cp", "b": "hs", "c": "other"}
        ours = {"only-ours": "cp", "a": "ot", "b": "other", "c": "other"}
        cells = matched_counts(paper, ours, {"a": "Legal", "b": "Legal", "c": "HR"})
        self.assertEqual(cells["Overall"]["n"], 3)
        self.assertEqual(
            cells["Legal"],
            {"n": 2, "paper_cp": 1, "paper_hs": 1, "live_ot": 1, "live_other": 1},
        )
        self.assertEqual(cells["HR"], {"n": 1, "paper_other": 1, "live_other": 1})
        self.assertNotIn("live_cp", cells["Overall"])

    def test_screening_compares_only_shared_prompts(self) -> None:
        result = screening_check(
            {i: dict(turn1_content="x" * 40, pattern_hits=True) for i in "abcde"},
            {i: dict(valid=i != "c", hits=i != "d") for i in "abcd"},
            dict(a="cp", b="other", c="hs", d="cp", e="ot"),
            dict(a="other", b="ot", c="other", d="other"),
        )
        self.assertEqual(result["screen"], [4, 2])
        self.assertEqual(result["bothValid"], [3, 2, 1])
        self.assertEqual(result["bothFlagged"], [2, 1, 1])
        self.assertEqual(result["onlyOne"], [1, 1])

    def test_disjoint(self) -> None:
        self.assertFalse(matched_counts({"a": "cp"}, {"b": "cp"}, {}))
