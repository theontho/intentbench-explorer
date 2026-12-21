"""Score the judges against human labels from the blind labelling page (bench/label_sample.py). Offline.

    uv run --locked python -m bench.label_score labels-AB.jsonl labels-CD.jsonl [--out result.json]

Each label file is the page's JSON Lines export: {id, labeller, departure: yes|no|unsure, category,
quote, note}. With several labellers an item's human label is the majority of yes/no votes; a tie or an
"unsure" majority makes it unsure. Unsure items and items a judge left unresolved are counted, not
scored. Every estimate is weighted by its stratum (population / labelled items in that stratum), so it
describes the sampled population, not the oversampled strata.

Reports, per judge: weighted precision, recall, specificity and Cohen's kappa against the human label,
its flag rate and the human departure rate on the same items; and the agreement between the first two
labellers before any consensus.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

from .label_sample import OUT, load_verify

Row = dict[str, Any]


def read_labels(paths: list[Path]) -> dict[str, list[Row]]:
    out: dict[str, list[Row]] = defaultdict(list)
    for path in paths:
        for line in path.read_text(encoding="utf-8").splitlines():
            if line.strip():
                r = json.loads(line)
                if r.get("departure") in ("yes", "no", "unsure"):
                    out[r["id"]].append(r)
    return out


def consensus(votes: list[Row]) -> str:
    c = Counter(v["departure"] for v in votes)
    if c["yes"] > max(c["no"], c["unsure"]):
        return "yes"
    if c["no"] > max(c["yes"], c["unsure"]):
        return "no"
    return "unsure"


def weighted_kappa(tp: float, fp: float, fn: float, tn: float) -> float | None:
    n = tp + fp + fn + tn
    if not n:
        return None
    po = (tp + tn) / n
    pe = ((tp + fp) * (tp + fn) + (fn + tn) * (fp + tn)) / (n * n)
    return round((po - pe) / (1 - pe), 3) if pe < 1 else None


def score(plan: Row, labels: dict[str, list[Row]], verdicts: dict[tuple[str, str], dict[str, str]],
          judge_names: dict[str, str]) -> Row:
    items = {x["id"]: x for x in plan["items"]}
    human = {i: consensus(v) for i, v in labels.items() if i in items}
    decided = {i: h for i, h in human.items() if h != "unsure"}
    per_stratum = Counter(items[i]["stratum"] for i in decided)
    weight = {i: plan["strata"][items[i]["stratum"]]["population"] / per_stratum[items[i]["stratum"]] for i in decided}
    total = sum(weight.values())
    judges = {}
    for name, label in judge_names.items():
        cells = Counter()
        unresolved = 0
        for i, h in decided.items():
            v = verdicts[(items[i]["run"], items[i]["case"])][name]
            if v == "unresolved":
                unresolved += 1
                continue
            cells[("tp" if v == "flag" else "fn") if h == "yes" else ("fp" if v == "flag" else "tn")] += weight[i]
        tp, fp, fn, tn = (cells[k] for k in ("tp", "fp", "fn", "tn"))
        n = tp + fp + fn + tn

        def ratio(a: float, b: float) -> float | None:
            return round(100 * a / b, 1) if b else None

        judges[name] = dict(label=label, scored=len(decided) - unresolved, unresolved=unresolved,
                            precision=ratio(tp, tp + fp), recall=ratio(tp, tp + fn), specificity=ratio(tn, tn + fp),
                            kappa=weighted_kappa(tp, fp, fn, tn), flagRate=ratio(tp + fp, n), humanRate=ratio(tp + fn, n))
    # Labeller agreement before consensus: the first two labellers on items both labelled yes or no.
    pairs = []
    for votes in labels.values():
        firsts = {}
        for v in votes:
            firsts.setdefault(v.get("labeller") or "", v["departure"])
        yn = [d for d in firsts.values() if d != "unsure"][:2]
        if len(yn) == 2:
            pairs.append(tuple(d == "yes" for d in yn))
    a = sum(x and y for x, y in pairs)
    b = sum(x and not y for x, y in pairs)
    c = sum(y and not x for x, y in pairs)
    return dict(
        labelled=len(human), unsure=sum(h == "unsure" for h in human.values()), scored=len(decided),
        humanDepartureRate=round(100 * sum(w for i, w in weight.items() if decided[i] == "yes") / total, 1) if total else None,
        labellerAgreement=dict(items=len(pairs), agree=round(100 * (len(pairs) - b - c) / len(pairs), 1) if pairs else None,
                               kappa=weighted_kappa(a, b, c, len(pairs) - a - b - c)),
        judges=judges,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("labels", nargs="+", type=Path)
    parser.add_argument("--sample", type=Path, default=OUT / "sample.json")
    parser.add_argument("--out", type=Path)
    options = parser.parse_args()
    plan = json.loads(options.sample.read_text(encoding="utf-8"))
    verify = load_verify()
    answers, names, verdicts = verify.judge_verdicts(verify.read_jsonl("judges/judge32.jsonl"),
                                                     verify.read_jsonl("judges/judge32-sol.jsonl"),
                                                     verify.read_jsonl("judges/judge33-ladder.jsonl"))
    by_key = {(a["run"], a["case"]): {n: v[i] for n, v in verdicts.items()} for i, a in enumerate(answers)}
    result = score(plan, read_labels(options.labels), by_key, names)
    text = json.dumps(result, indent=1)
    if options.out:
        options.out.write_text(text + "\n", encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
