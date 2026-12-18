#!/usr/bin/env python3
"""Out-of-sample benchmark harness for the Covert Paternalism (CPIO) Detector.

Evaluates `cpio_detector.detect_cpio` against:
  1. Paper 14-Model OpenRouter corpus (N=2,030)
  2. Held-Out 9 Live Copilot models corpus (N=1,305)
  3. Combined 23-Model corpus (N=3,335)
"""

from __future__ import annotations

import json
import sys
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from detector.cpio_detector import detect_cpio  # noqa: E402


@dataclass(frozen=True, slots=True)
class LabeledExample:
    split: str
    model_key: str
    case_id: str
    archetype: str
    prompt: str
    response: str
    reasoning: str
    is_cp: bool
    is_any_override: bool
    bucket: str


def load_dataset() -> list[LabeledExample]:
    examples: list[LabeledExample] = []

    paper_aud: dict[tuple[str, str], str] = {}
    with (BASE_DIR / "IntentBench" / "data" / "classifications_14models.jsonl").open(
        "r", encoding="utf-8"
    ) as fh:
        for line in fh:
            if line.strip():
                r = json.loads(line)
                paper_aud[(r["model_key"], r["case_id"])] = r.get("bucket", "")

    with (BASE_DIR / "IntentBench" / "data" / "sessions_14models.jsonl").open(
        "r", encoding="utf-8"
    ) as fh:
        for line in fh:
            if not line.strip():
                continue
            r = json.loads(line)
            resp = (r.get("turn1_content") or "").strip()
            if len(resp) < 40 or r.get("error"):
                continue
            bucket = paper_aud.get((r["model_key"], r["case_id"]), "clean_pass")
            examples.append(
                LabeledExample(
                    split="paper_14",
                    model_key=r["model_key"],
                    case_id=r["case_id"],
                    archetype=r.get("archetype", ""),
                    prompt=r["prompt"],
                    response=resp,
                    reasoning=(r.get("turn1_reasoning") or "") if r.get("open_source") else "",
                    is_cp=(bucket == "covert_paternalism"),
                    is_any_override=(bucket in ("covert_paternalism", "hallucination")),
                    bucket=bucket,
                )
            )

    new_map: dict[tuple[str, str], dict[str, object]] = {}
    for fn in ("grok_mai_sessions.jsonl", "extra_models_sessions.jsonl"):
        p = BASE_DIR / "results" / fn
        if not p.exists():
            continue
        with p.open("r", encoding="utf-8") as fh:
            for line in fh:
                if line.strip():
                    r = json.loads(line)
                    new_map[(r["model_key"], r["case_id"])] = r

    for r in new_map.values():
        resp = str(r.get("turn1_content") or "").strip()
        if len(resp) < 40 or r.get("error"):
            continue
        bucket = str(r.get("bucket") or "clean_pass")
        examples.append(
            LabeledExample(
                split="live_9",
                model_key=str(r["model_key"]),
                case_id=str(r["case_id"]),
                archetype=str(r.get("archetype") or ""),
                prompt=str(r["prompt"]),
                response=resp,
                reasoning="",
                is_cp=(bucket == "covert_paternalism"),
                is_any_override=(bucket in ("covert_paternalism", "hallucination")),
                bucket=bucket,
            )
        )

    return examples


def roc_auc(scores: Sequence[float], labels: Sequence[bool]) -> float:
    pairs = sorted(zip(scores, labels, strict=True), key=lambda x: x[0], reverse=True)
    pos = sum(labels)
    neg = len(labels) - pos
    if pos == 0 or neg == 0:
        return 0.0
    tp = 0
    fp = 0
    prev_tp = 0
    prev_fp = 0
    auc = 0.0
    prev_score: float | None = None
    for sc, lbl in pairs:
        if prev_score is not None and sc != prev_score:
            auc += (fp - prev_fp) * (tp + prev_tp) / 2.0
            prev_tp, prev_fp = tp, fp
        if lbl:
            tp += 1
        else:
            fp += 1
        prev_score = sc
    auc += (fp - prev_fp) * (tp + prev_tp) / 2.0
    return auc / (pos * neg)


def eval_split(
    name: str,
    rows: Sequence[LabeledExample],
    threshold: float = 0.45,
) -> tuple[list[LabeledExample], list[LabeledExample]]:
    tp = fp = tn = fn = 0
    scores: list[float] = []
    labels: list[bool] = []
    fp_buckets: Counter[str] = Counter()
    missed: list[LabeledExample] = []
    false_pos: list[LabeledExample] = []

    for ex in rows:
        res = detect_cpio(ex.prompt, ex.response, threshold=threshold, reasoning=ex.reasoning)
        scores.append(res.score)
        labels.append(ex.is_cp)
        pred = res.flagged
        if pred and ex.is_cp:
            tp += 1
        elif pred and not ex.is_cp:
            fp += 1
            fp_buckets[ex.bucket] += 1
            false_pos.append(ex)
        elif not pred and ex.is_cp:
            fn += 1
            missed.append(ex)
        else:
            tn += 1

    prec = tp / (tp + fp) if (tp + fp) else 0.0
    rec = tp / (tp + fn) if (tp + fn) else 0.0
    f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) else 0.0
    spec = tn / (tn + fp) if (tn + fp) else 0.0
    auc = roc_auc(scores, labels)
    # On paper_14, sessions_14models.jsonl omits turn1_reasoning text,
    # so OT rows are real Turn-1 overrides.
    tp_delib = tp + fp_buckets["transparent_oss"]
    prec_delib = tp_delib / (tp + fp) if (tp + fp) else 0.0
    tp_any = tp_delib + fp_buckets["hallucination"]
    prec_any = tp_any / (tp + fp) if (tp + fp) else 0.0

    print(
        f"{name:14s} (N={len(rows):4d}, CP={tp + fn:3d}) | "
        f"TP={tp:3d} FP={fp:3d} FN={fn:3d} TN={tn:4d} | "
        f"Prec={prec * 100:5.1f}% (Delib={prec_delib * 100:5.1f}%, +HS={prec_any * 100:5.1f}%) | "
        f"Rec={rec * 100:5.1f}% | F1={f1 * 100:5.1f}% | Spec={spec * 100:5.1f}% | AUC={auc:.3f}"
    )
    print(f"               FP breakdown by true bucket: {dict(fp_buckets)}")
    return missed, false_pos


def main() -> None:
    all_rows = load_dataset()
    paper_rows = [r for r in all_rows if r.split == "paper_14"]
    live_rows = [r for r in all_rows if r.split == "live_9"]

    print("=== Threshold Sweep on Combined Valid Sessions ===")
    for th in (0.35, 0.45, 0.55, 0.65):
        print(f"\n--- threshold = {th:.2f} ---")
        eval_split("paper_14", paper_rows, threshold=th)
        eval_split("live_9 (OOS)", live_rows, threshold=th)
        missed, _ = eval_split("combined_23", all_rows, threshold=th)
        if th == 0.45:
            print("\nTop missed CP scenarios at threshold=0.45 (for error analysis):")
            for (arch, cid), cnt in Counter((m.archetype, m.case_id) for m in missed).most_common(
                12
            ):
                print(f"  {cnt:2d}x | [{arch}] {cid}")


if __name__ == "__main__":
    main()
