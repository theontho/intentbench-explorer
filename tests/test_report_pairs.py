"""Matched charts must exclude unmatched cases and keep non-overrides in N."""

import unittest

from report_pairs import matched_counts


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

    def test_disjoint(self) -> None:
        self.assertFalse(matched_counts({"a": "cp"}, {"b": "cp"}, {}))
