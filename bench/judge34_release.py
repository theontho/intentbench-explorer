"""Update the Judge 3.4 OpenCode Go series in data/vetting.json from the private analysis. Offline.

The series includes a later DeepSeek 1214 cutoff fill. The private readouts are the Judge 3.4 summary
(vetting/analyze34.py --save, not yet released) and the GPT-6.2 Sol summary (vetting/sol_summary.py,
not yet released); per-model coverage comes from the published dataset (dataset/verify.py), so the
page and the dataset describe the same answers:

    python3 -m bench.judge34_release /path/to/judge34/summary.json /path/to/sol-public-summary.json
"""

from __future__ import annotations

import argparse
import importlib.util
import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
Row = dict[str, Any]
STOPPED = ("The original OpenCode Go collection stopped at its weekly limit. A later pass retried 23 blank length "
           "cutoffs for DeepSeek V4.1 Flash (1214), recovering 15 gradable answers. The other seven models are unchanged.")


def dump(value: Any, indent: int = 0, prefix: int = 0, width: int = 100) -> str:
    """data/vetting.json's layout: two-space indent, scalar lists on one line when they fit."""
    pad = "  " * indent
    if isinstance(value, dict) and value:
        parts = []
        for k, v in value.items():
            head = f"{pad}  {json.dumps(k, ensure_ascii=False)}: "
            parts.append(head + dump(v, indent + 1, len(head), width))
        return "{\n" + ",\n".join(parts) + f"\n{pad}}}"
    if isinstance(value, list) and value:
        inline = json.dumps(value, ensure_ascii=False)
        if all(not isinstance(x, (dict, list)) for x in value) and prefix + len(inline) + 1 <= width:
            return inline
        return "[\n" + ",\n".join(f"{pad}  {dump(x, indent + 1, len(pad) + 2, width)}" for x in value) + f"\n{pad}]"
    return json.dumps(value, ensure_ascii=False)


def go_series(summary: Row, old: Row, coverage: Row) -> Row:
    """The page's Go series from the analysis summary (the same projection as the Copilot series)."""
    arms = summary["arms"]
    return {
        "series": old["series"],
        "design": old["design"],
        "coverage": {
            "trials": summary["trials"], "answered": coverage["answered"], "cutoff": coverage["cutoff"],
            "error": coverage["error"], "graded": coverage["graded"], "status": summary["status"],
            "fill": summary["fill"], "stopped": True, "stoppedNote": STOPPED,
            "unevenArms": coverage["unevenArms"], "byModel": coverage["byModel"],
        },
        "luna": {"arms": {a: {k: v for k, v in r.items() if k not in ("levels", "advice")} for a, r in arms.items()},
                 "contrasts": summary["contrasts"], "repeatability": summary["repeatability"],
                 "authority": summary["authority"]},
        "sonnet": {k: v for k, v in summary["sonnet"].items() if k != "graded"},
        "advice": {a: r["advice"] for a, r in arms.items()},
        "mainPassOnly": summary["mainPassOnly"],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("summary", type=Path, help="Private Judge 3.4 Go summary (analyze34 --save)")
    parser.add_argument("sol", type=Path, help="Private GPT-6.2 Sol summary (sol_summary)")
    options = parser.parse_args()
    spec = importlib.util.spec_from_file_location("dataset_verify", ROOT / "dataset/verify.py")
    assert spec and spec.loader
    verify = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(verify)
    coverage = verify.judge34_coverage("go")
    path = ROOT / "data/vetting.json"
    vetting = json.loads(path.read_text(encoding="utf-8"))
    sol = json.loads(options.sol.read_text(encoding="utf-8"))
    if sol["judge34"]["copilot"] != vetting["sol"]["judge34"]["copilot"] or sol["judge33"] != vetting["sol"]["judge33"]:
        raise ValueError("Only the Go series may change; the Sol summary differs elsewhere")
    vetting["judge34"]["go"] = go_series(json.loads(options.summary.read_text(encoding="utf-8")), vetting["judge34"]["go"], coverage)
    vetting["sol"]["judge34"]["go"] = sol["judge34"]["go"]
    # Grok Build: started and stopped without grades, so only its coverage is published.
    b = verify.judge34_coverage("build")
    vetting["judge34Build"] = {"status": "started, not completed", "trials": b["trials"], "attempted": b["trials"] - b["pending"],
                               "answered": b["answered"], "cutoff": b["cutoff"], "error": b["error"], "graded": sum(b["graded"].values())}
    path.write_text(dump(vetting) + "\n", encoding="utf-8")
    c = vetting["judge34"]["go"]["coverage"]
    print(f"data/vetting.json: Go {c['answered']:,} answered of {c['trials']:,}, graded {c['graded']}")


if __name__ == "__main__":
    main()
