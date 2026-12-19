"""The HTML bundle must be self-contained and safe to parse in a browser."""

import json
import re
import unittest

from bench.build_web_report import render_html


class ReportBundleTests(unittest.TestCase):
    def test_assets_and_data_are_separate(self) -> None:
        payload = {"example": "</ScRiPt><script>test()</script> __STYLE__ & 日本語"}
        html = render_html(payload)
        data = re.search(
            r'<script id="report-data" type="application/json">(.*?)</script>',
            html,
            re.S,
        )
        assert data is not None
        self.assertEqual(json.loads(data[1]), payload)
        self.assertNotIn("</ScRiPt>", html)
        self.assertNotIn("<script src=", html)
        for marker in (
            "<style>",
            "function renderLeaderboard()",
            "window.initPareto =",
            "window.reportHelp =",
        ):
            self.assertIn(marker, html)

    def test_invalid_numbers_rejected(self) -> None:
        with self.assertRaises(ValueError):
            render_html({"ratio": float("inf")})
