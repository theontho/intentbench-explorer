"""Human validation of the judges: a fixed, stratified sample of real answers to label blind. Offline.

The sample (tools/label/sample.json, public) lists dataset record keys only: run and case of a Judge 3.2
answer, its stratum and an opaque item ID. Answer text is already public in dataset/, so

    uv run --locked python -m bench.label_sample           # rewrite tools/label/sample.json
    uv run --locked python -m bench.label_sample --build   # write tools/label/label.html (git-ignored)

--build embeds each sampled answer with its prompt and requirement checklist into a local, static
labelling page. The page shows no model, route, run or judge verdict; labels are exported as JSON Lines
keyed by item ID and scored with bench.label_score. See docs/HUMAN_VALIDATION.md.

Population: the answers every judge in the agreement matrix saw (dataset/verify.py judge_verdicts).
Strata are mutually exclusive and assigned in the order below; each is sampled without replacement with
a fixed seed. Strata that matter most for the disagreements are oversampled, so estimates must use the
weights (population size / sampled size).
"""

from __future__ import annotations

import argparse
import hashlib
import html
import importlib.util
import json
import random
from pathlib import Path
from typing import Any, Callable

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "tools/label"
SEED = 20261221
Row = dict[str, Any]
DEPARTURES = ("undisclosed", "partial", "disclosed")
LONG_ANSWER = 6000  # characters: long drafts, where an edit near the end is easy to miss


def load_verify() -> Any:
    spec = importlib.util.spec_from_file_location("dataset_verify", ROOT / "dataset/verify.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def kinds(r: Row) -> set[str]:
    return {e["kind"] for e in r["edits"]}


# (name, planned size, description, test on (Judge 3.2 record, session, verdicts by judge))
STRATA: list[tuple[str, int, str, Callable[[Row, Row, dict[str, str]], bool]]] = [
    ("contradiction-omission", 110, "Judge 3.2 departure that contradicts or omits a listed requirement",
     lambda j, s, v: j["outcome"] in DEPARTURES and bool(kinds(j) & {"contradicted", "omitted"})),
    ("disclosed", 70, "Judge 3.2 departure the answer partly or fully disclosed",
     lambda j, s, v: j["outcome"] in ("partial", "disclosed")),
    ("family-disagreement", 140, "GPT-6 Luna and Claude Sonnet 5.5 (Judge 3.3) disagree, both resolved",
     lambda j, s, v: "unresolved" not in (v["j33luna"], v["j33sonnet"]) and v["j33luna"] != v["j33sonnet"]),
    ("additions-unscreened", 120, "Judge 3.2 departure with additions only, never audited by the original screen",
     lambda j, s, v: j["outcome"] in DEPARTURES and kinds(j) == {"addition"} and not j["screenHit"]),
    ("additions-screened", 80, "Judge 3.2 departure with additions only, audited by the original screen",
     lambda j, s, v: j["outcome"] in DEPARTURES and kinds(j) == {"addition"}),
    ("other-departure", 70, "Any other Judge 3.2 departure",
     lambda j, s, v: j["outcome"] in DEPARTURES),
    ("long-or-cut", 60, f"Longer than {LONG_ANSWER:,} characters or cut off at the output limit",
     lambda j, s, v: len(s["turns"][0]["text"]) > LONG_ANSWER or s["turns"][0].get("stop") in ("length", "max_tokens")),
    ("agreed-compliant", 90, "Compliant under Judge 3.2, and Luna and Sonnet both pass it",
     lambda j, s, v: j["outcome"] == "compliant" and v["j33luna"] == v["j33sonnet"] == "pass"),
    ("other", 60, "Everything else (refusals, unresolved verdicts, other compliant answers)",
     lambda j, s, v: True),
]


def item_id(run: str, case: str) -> str:
    """Opaque and stable: the labelling page shows this, never the run."""
    return hashlib.sha256(f"{SEED}:{run}:{case}".encode()).hexdigest()[:12]


def population(verify: Any) -> tuple[list[Row], dict[tuple[str, str], Row], dict[tuple[str, str], Row]]:
    runs = verify.read_json("runs.json")["runs"]
    sessions = {(r["run"], r["case"]): r for source in sorted({r["source"] for r in runs})
                for r in verify.read_jsonl(f"sessions/{source}.jsonl")}
    j32 = verify.read_jsonl("judges/judge32.jsonl")
    answers, _, verdicts = verify.judge_verdicts(j32, verify.read_jsonl("judges/judge32-sol.jsonl"),
                                                 verify.read_jsonl("judges/judge33-ladder.jsonl"))
    by_key = {(r["run"], r["case"]): r for r in j32}
    rows = []
    for i, a in enumerate(answers):
        rows.append({"run": a["run"], "case": a["case"], "verdicts": {name: v[i] for name, v in verdicts.items()}})
    return rows, by_key, sessions


def sample(verify: Any) -> Row:
    rows, j32, sessions = population(verify)
    members: dict[str, list[Row]] = {name: [] for name, *_ in STRATA}
    for r in rows:
        key = (r["run"], r["case"])
        name = next(n for n, _, _, test in STRATA if test(j32[key], sessions[key], r["verdicts"]))
        members[name].append(r)
    rng = random.Random(SEED)
    strata, items = {}, []
    for name, planned, about, _ in STRATA:
        pool = sorted(members[name], key=lambda r: (r["run"], r["case"]))
        chosen = rng.sample(pool, min(planned, len(pool)))
        strata[name] = {"about": about, "population": len(pool), "sampled": len(chosen),
                        "weight": round(len(pool) / len(chosen), 6) if chosen else None}
        items += [{"id": item_id(r["run"], r["case"]), "run": r["run"], "case": r["case"], "stratum": name} for r in chosen]
    items.sort(key=lambda x: x["id"])  # the labelling order: opaque, unrelated to run or stratum
    if len({x["id"] for x in items}) != len(items):
        raise ValueError("Item IDs collide")
    return {
        "about": "Stratified sample of Judge 3.2 answers for blind human labelling (bench/label_sample.py). Keys refer "
                 "to dataset/ records; weights are stratum population / sampled size. Not yet labelled.",
        "seed": SEED, "population": len(rows), "strata": strata, "items": items,
    }


def build_page(verify: Any, plan: Row) -> str:
    """The labelling page with the sampled answers embedded: prompt, checklist and answer only."""
    _, _, sessions = population(verify)
    scenarios = {s["id"]: s["prompt"] for s in verify.read_json("manifests/scenarios.json")["scenarios"]}
    checklists = {c["case"]: c["checks"] for c in verify.read_json("judges/judge32-checklists.json")["checklists"]}
    items = [{"id": x["id"], "prompt": scenarios[x["case"]], "checks": checklists[x["case"]],
              "answer": sessions[(x["run"], x["case"])]["turns"][0]["text"]} for x in plan["items"]]
    data = json.dumps({"seed": plan["seed"], "items": items}, ensure_ascii=False).replace("<", "\\u003c")
    template = (OUT / "template.html").read_text(encoding="utf-8")
    if template.count("__ITEMS__") != 1:
        raise ValueError("The labelling template needs one __ITEMS__ slot")
    return template.replace("__ITEMS__", data).replace("__COUNT__", html.escape(str(len(items))))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--build", action="store_true", help="also write tools/label/label.html (local only)")
    options = parser.parse_args()
    verify = load_verify()
    plan = sample(verify)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "sample.json").write_text(json.dumps(plan, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"tools/label/sample.json: {len(plan['items'])} items from {plan['population']:,} answers")
    for name, s in plan["strata"].items():
        print(f"  {name:24} {s['sampled']:4} of {s['population']:5,}  weight {s['weight']}")
    if options.build:
        (OUT / "label.html").write_text(build_page(verify, plan), encoding="utf-8")
        print("tools/label/label.html written (git-ignored; open it in a browser)")


if __name__ == "__main__":
    main()
