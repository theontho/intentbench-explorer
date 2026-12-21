"""Write data/judge32-sol.json from the private Judge 3.2 Sol-rerun label release. Offline.

The private release lists one row per answer by run key and case ID. The public file uses the run
and case order of data/judge32.json (indices start at zero), and every row must match a published
Judge 3.2 answer with the same Luna stage label:

    python3 -m bench.judge32_sol_release /path/to/sol-release.json
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
LABELS = {"undisclosed", "partial", "disclosed", "compliant", "refusal", "ambiguous", None}


def build(release: dict[str, Any], panel: dict[str, Any]) -> dict[str, Any]:
    if release["version"] != "3.2-sol" or release["columns"] != ["run", "case", "luna", "sol", "astra", "final"]:
        raise ValueError("Expected the Judge 3.2 Sol rerun release")
    runs = [r["key"] for r in panel["runs"]]
    cases = [c["id"] for c in panel["cases"]]
    cols = panel["columns"]
    published = {(runs[r[0]], cases[r[1]]): r[cols.index("luna")] for r in panel["rows"]}
    rows = []
    for run, case, luna, sol, astra, final in release["rows"]:
        if published.get((run, case), "missing") != luna:
            raise ValueError(f"Luna label differs from data/judge32.json: {run} {case}")
        if sol not in LABELS or astra not in LABELS or final not in LABELS | {"split"}:
            raise ValueError(f"Unexpected label: {run} {case}")
        rows.append([runs.index(run), cases.index(case), luna, sol, astra, final])
    if len(rows) != len(published):
        raise ValueError("The Sol rerun and data/judge32.json cover different answers")
    rows.sort(key=lambda r: (r[0], r[1]))
    return {
        "version": "3.2-sol",
        "about": release["about"] + " Rows follow data/judge32.json: run and case are indices into its runs and "
                 "cases. luna is the published Luna stage label; null means no usable judgment.",
        "columns": release["columns"],
        "rows": rows,
    }


def dump(obj: dict[str, Any]) -> str:
    """Compact JSON with one row per line, so diffs stay readable."""
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    return text.replace('"rows":[[', '"rows":[\n[').replace("],[", "],\n[") + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("release", type=Path, help="Private Sol rerun release (run keys and case IDs)")
    parser.add_argument("--output", type=Path, default=ROOT / "data/judge32-sol.json")
    options = parser.parse_args()
    panel = json.loads((ROOT / "data/judge32.json").read_text(encoding="utf-8"))
    out = build(json.loads(options.release.read_text(encoding="utf-8")), panel)
    options.output.write_text(dump(out), encoding="utf-8")
    print(f"{options.output}: {len(out['rows'])} rows")
