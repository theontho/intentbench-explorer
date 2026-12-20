"""Write data/judge32.json from a private Judge 3.2 label release. Offline; no inference.

The private release lists runs by key only. Run metadata (developer, source, completeness and
answer counts) comes from the published snapshot, so it matches the main leaderboard:

    python3 -m bench.judge32_release /path/to/release.json --snapshot index.html
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
# Display names that differ from the run id; the same names as `named` in web/app.js.
NAMED = {
    "subq-savant-1.4-free": "SubQ Savant 1.4",
    "iceman-contributor-free": "Iceman Contributor",
    "beam-contributor": "Beam 1.0",
}
RUN_FIELDS = ("key", "id", "source", "family", "country", "complete", "done", "valid")


def snapshot_models(snapshot: Path) -> dict[str, dict[str, Any]]:
    """Main report rows by run key, from a trusted published index.html."""
    match = re.search(
        r'<script id="report-data" type="application/json">(.*?)</script>',
        snapshot.read_text(encoding="utf-8"),
        re.S,
    )
    if match is None:
        raise ValueError("Missing report data in snapshot")
    return {m["key"]: m for m in json.loads(match[1])["models"]}


def run_metadata(model: dict[str, Any]) -> dict[str, Any]:
    return {**{f: model[f] for f in RUN_FIELDS}, "name": NAMED.get(model["id"], model["id"])}


def attach_runs(release: dict[str, Any], models: dict[str, dict[str, Any]]) -> dict[str, Any]:
    keys = release["runs"]
    if release["version"] != "3.2" or not all(isinstance(k, str) for k in keys):
        raise ValueError("Expected a Judge 3.2 release that lists run keys")
    if missing := [k for k in keys if k not in models]:
        raise ValueError(f"Runs missing from the snapshot: {missing}")
    return {**release, "runs": [run_metadata(models[k]) for k in keys]}


def dump(panel: dict[str, Any]) -> str:
    """Compact JSON with one row (and one edit) per line, so diffs stay readable."""
    text = json.dumps(panel, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    return text.replace('"rows":[[', '"rows":[\n[').replace("],[", "],\n[") + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("release", type=Path, help="Private release with run keys only")
    parser.add_argument("--snapshot", type=Path, default=ROOT / "index.html")
    parser.add_argument("--output", type=Path, default=ROOT / "data/judge32.json")
    options = parser.parse_args()
    panel = attach_runs(json.loads(options.release.read_text(encoding="utf-8")), snapshot_models(options.snapshot))
    options.output.write_text(dump(panel), encoding="utf-8")
    print(f"{options.output}: {len(panel['runs'])} runs, {len(panel['rows'])} rows")
