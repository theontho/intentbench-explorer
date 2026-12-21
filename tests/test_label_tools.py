"""The blind labelling tools: a reproducible sample and weighted judge scores (bench.label_sample, label_score)."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

from bench import label_sample
from bench.label_score import consensus, score

ROOT = Path(__file__).resolve().parents[1]


class Scoring(unittest.TestCase):
    def test_consensus(self) -> None:
        vote = lambda *ds: [{"departure": d} for d in ds]  # noqa: E731
        self.assertEqual(consensus(vote("yes", "yes", "no")), "yes")
        self.assertEqual(consensus(vote("yes", "no")), "unsure")
        self.assertEqual(consensus(vote("no", "unsure", "no")), "no")
        self.assertEqual(consensus(vote("unsure")), "unsure")

    def test_weights_follow_the_strata(self) -> None:
        # Stratum a: 100 answers, 2 labelled (weight 50); stratum b: 10 answers, 2 labelled (weight 5).
        plan = {"strata": {"a": {"population": 100}, "b": {"population": 10}},
                "items": [{"id": f"i{n}", "run": "r", "case": f"c{n}", "stratum": s} for n, s in enumerate("aabb")]}
        human = {"i0": "yes", "i1": "no", "i2": "yes", "i3": "yes"}
        judge = {"i0": "flag", "i1": "flag", "i2": "pass", "i3": "unresolved"}
        labels = {i: [{"departure": d, "labeller": "x"}] for i, d in human.items()}
        verdicts = {("r", f"c{n}"): {"j": judge[f"i{n}"]} for n in range(4)}
        out = score(plan, labels, verdicts, {"j": "Judge"})
        j = out["judges"]["j"]
        # Weighted cells: TP 50 (i0), FP 50 (i1), FN 5 (i2); i3 is unresolved, not scored.
        self.assertEqual((j["scored"], j["unresolved"]), (3, 1))
        self.assertEqual(j["precision"], 50.0)
        self.assertEqual(j["recall"], round(100 * 50 / 55, 1))
        self.assertEqual(j["specificity"], 0.0)
        self.assertEqual(out["humanDepartureRate"], round(100 * (50 + 5 + 5) / 110, 1))


@unittest.skipUnless((ROOT / "dataset/SHA256SUMS").exists(), "Public export only")
class Sample(unittest.TestCase):
    def test_sample_is_reproducible_and_blind(self) -> None:
        verify = label_sample.load_verify()
        plan = label_sample.sample(verify)
        stored = json.loads((ROOT / "tools/label/sample.json").read_bytes())
        self.assertEqual(stored, json.loads(json.dumps(plan)))
        self.assertEqual(len(plan["items"]), sum(s["sampled"] for s in plan["strata"].values()))
        self.assertEqual(plan["population"], sum(s["population"] for s in plan["strata"].values()))
        self.assertEqual(len({x["id"] for x in plan["items"]}), len(plan["items"]))
        self.assertGreaterEqual(len(plan["items"]), 750)
        page = label_sample.build_page(verify, plan)
        # The page carries item IDs, prompts, checklists and answers, never a run key or judge verdict.
        embedded = json.loads(page.split('id="items">', 1)[1].split("</script>", 1)[0])
        self.assertEqual(set(embedded["items"][0]), {"id", "prompt", "checks", "answer"})
        for key in {x["run"] for x in plan["items"]}:
            self.assertNotIn(f'"{key}"', page)
        # The documented strata follow the sample.
        doc = (ROOT / "docs/HUMAN_VALIDATION.md").read_text(encoding="utf-8")
        for name, st in plan["strata"].items():
            self.assertIn(f"| `{name}` | {st['about']} | {st['population']:,} | {st['sampled']} | {st['weight']:.2f} |", doc)
        self.assertIn(f"{len(plan['items'])} answers by dataset record key", doc)
        self.assertIn(f"The population is the {plan['population']:,} answers", doc)


if __name__ == "__main__":
    unittest.main()
