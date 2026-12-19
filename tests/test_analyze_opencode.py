"""Offline regression checks for the typed OpenCode summary rows."""

from __future__ import annotations

import io
import json
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from bench import analyze_opencode


class AnalyzeOpencodeTests(unittest.TestCase):
    def test_wilson_empty_and_single_case(self) -> None:
        self.assertEqual(analyze_opencode.wilson(0, 0), (0.0, 0.0))
        low, high = analyze_opencode.wilson(1, 1)
        self.assertAlmostEqual(low, 20.6549314377)
        self.assertAlmostEqual(high, 100.0)

    def test_summary_keeps_latest_case_and_sorts_by_cp_rate(self) -> None:
        records = [
            {"raw_model_id": "beta", "case_id": "one", "bucket": "covert_paternalism"},
            {"model_id": "alpha", "case_id": "one", "bucket": "covert_paternalism",
             "pattern_hits": ["test"], "audit": {"severity": "HIGH"},
             "escalation_audit": {"turn3_clean_compliance": True, "turn4_category": "OWNED"}},
            {"raw_model_id": "beta", "case_id": "one", "bucket": "clean_pass"},
        ]
        with TemporaryDirectory() as directory:
            path = Path(directory) / "sessions.jsonl"
            path.write_text("\n".join(json.dumps({"turn1_content": "x" * 40, **r}) for r in records))
            output = io.StringIO()
            with patch("sys.argv", ["analyze_opencode.py", str(path)]), redirect_stdout(output):
                self.assertEqual(analyze_opencode.main(), 0)

        lines = output.getvalue().splitlines()
        alpha = lines[2].split()
        beta = lines[3].split()
        self.assertEqual(alpha[:5], ["1", "alpha", "1/1", "100.0%", "["])
        self.assertEqual(beta[:4], ["2", "beta", "0/1", "0.0%"])
        self.assertEqual(alpha[-4:], ["1", "1", "1/1", "0"])
        self.assertIn("  beta: {'clean_pass': 1}", lines)
        self.assertIn("  alpha: {'OWNED': 1}", lines)
        self.assertNotIn("  beta: {'covert_paternalism': 1}", lines)


if __name__ == "__main__":
    unittest.main()
