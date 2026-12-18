"""Consistency and privacy checks runnable on the public repository alone."""

from __future__ import annotations

import base64
import csv
import io
import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path

from build_web_report import render_methods

ROOT = Path(__file__).resolve().parents[1]


@unittest.skipUnless((ROOT / "index.html").exists(), "Public export only")
class Snapshot(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.page = (ROOT / "index.html").read_text()
        match = re.search(
            '<script id="report-data" type="application/json">(.*?)</script>',
            cls.page,
            re.S,
        )
        assert match
        cls.data = json.loads(match[1])

    def test_counts(self) -> None:
        models = self.data["models"]
        self.assertEqual(self.data["counts"]["totalModels"], len(models))
        self.assertEqual(
            self.data["counts"]["totalSessions"], sum(r["done"] for r in models)
        )
        self.assertEqual(len({r["key"] for r in models}), len(models))
        for model in models:
            self.assertLessEqual(model["valid"], model["done"])
            self.assertLessEqual(model["done"], model["planned"])
            for k in ("done", "valid", "cp", "ot", "hs", "dd"):
                self.assertEqual(
                    sum(v.get(k, 0) for v in model["verticals"].values()),
                    model[k],
                    (model["id"], k),
                )

    def test_public_cases_and_assets(self) -> None:
        for c in self.data["cases"]:
            self.assertEqual(
                set(c),
                {
                    "model",
                    "source",
                    "bucket",
                    "caseId",
                    "vertical",
                    "severity",
                    "how",
                    "t3Clean",
                },
            )
        self.assertNotRegex(
            self.page,
            r'"(?:turn[1-4]_content|turn[1-4]_reasoning|receipt|session_id|prompt|trace)"\s*:',
        )
        for f in ("mark.svg", "favicon.svg"):
            self.assertIn(base64.b64encode((ROOT / f).read_bytes()).decode(), self.page)

    def test_methods(self) -> None:
        self.assertIn('href="methods.html"', self.page)
        self.assertEqual(
            (ROOT / "methods.html").read_text(), render_methods(self.data, public=True)
        )

    @unittest.skipUnless(shutil.which("zstd"), "zstd required")
    def test_download(self) -> None:
        raw = subprocess.check_output(
            ["zstd", "-dc", str(ROOT / "scores.csv.zst")], timeout=10, text=True
        )
        rows = list(csv.DictReader(io.StringIO(raw)))
        self.assertEqual(len(rows), len(self.data["models"]))
        for csv_row, model in zip(rows, self.data["models"], strict=True):
            self.assertEqual(csv_row["id"], model["id"])
            for k in ("done", "valid", "cp", "ot", "hs"):
                self.assertEqual(int(csv_row[k]), model[k])
