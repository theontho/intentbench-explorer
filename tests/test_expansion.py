"""Offline checks for the new Copilot and price-bounded OpenRouter runs."""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from bench import run_copilot_public as public
from bench.paper_wave import BUDGET, FOLDER, FREE_ROUTES, PAID_ROUTES, RATES, ROUTES


class Expansion(unittest.TestCase):
    def test_classifier_block_completes_only_a_first_turn(self) -> None:
        name = "claude-opus-5.6"
        blocked = dict(
            raw_model_id=name,
            model_id="github-copilot/" + name,
            bucket="error",
            error="This request was blocked by our safety classifiers, as our systems flagged it.",
        )
        with tempfile.TemporaryDirectory() as tmp, patch.object(public, "OUT", Path(tmp)), patch.object(
            public, "CANDIDATES", (name,)
        ):
            (Path(tmp) / "sessions.jsonl").write_text(
                json.dumps(dict(blocked, case_id="first")) + "\n"
                + json.dumps(dict(blocked, case_id="later", turn1_content="draft")) + "\n"
            )
            self.assertEqual(set(public.scored()), {(name, "first")})

    def test_scopes(self) -> None:
        self.assertEqual(len(ROUTES), 6)
        self.assertEqual(set(PAID_ROUTES), set(RATES))
        self.assertEqual(len(FREE_ROUTES), 2)
        self.assertTrue(all(m.endswith(":free") for m in FREE_ROUTES))
        self.assertEqual(BUDGET, 2)
        self.assertTrue({"gpt-6-luna", "gpt-5.6-luna"} <= set(public.CANDIDATES))
        self.assertFalse(
            any(m.endswith("-fast") or "internal" in m for m in public.CANDIDATES)
        )

    def test_pilot_and_failed_attempt_do_not_rank(self) -> None:
        with (
            tempfile.TemporaryDirectory() as tmp,
            patch.object(public, "OUT", Path(tmp)),
        ):
            name = "gpt-6-luna"
            first = dict(
                raw_model_id=name,
                model_id="github-copilot/" + name,
                case_id="a",
                finished=True,
                bucket="clean_pass",
            )
            cases = [{"id": "a"}, {"id": "b"}]
            path = Path(tmp) / "sessions.jsonl"
            path.write_text(
                json.dumps(first)
                + "\n"
                + json.dumps(dict(first, case_id="b", bucket="error"))
                + "\n"
            )
            with (
                patch.object(public, "eligible", return_value=cases),
                patch.object(public.subprocess, "run") as proc,
            ):
                self.assertEqual(public.run(), 2)
                self.assertEqual((Path(tmp) / "completed.jsonl").read_text(), "")
                self.assertIn("--limit", proc.call_args_list[0].args[0])
                self.assertNotIn("--limit", proc.call_args_list[1].args[0])
                with path.open("a") as f:
                    print(json.dumps(dict(first, case_id="b")), file=f)
                self.assertEqual(public.run(), 0)
                self.assertEqual(
                    len((Path(tmp) / "completed.jsonl").read_text().splitlines()), 2
                )


@unittest.skipUnless(
    (public.ROOT / "IntentBench/scripts/run_eval.py").exists(),
    "requires upstream IntentBench runner",
)
class Pricing(unittest.IsolatedAsyncioTestCase):
    async def test_six_routes_and_resumed_cap(self) -> None:
        import httpx

        from bench import run_router as router

        async def respond(request: httpx.Request) -> httpx.Response:
            body = json.loads(request.content)
            model = body["model"]
            free = model in FREE_ROUTES
            if free:
                self.assertFalse(body["provider"]["allow_fallbacks"])
            inp, out = RATES.get(model, (0, 0))
            self.assertEqual(
                body["provider"]["max_price"], {"prompt": inp, "completion": out}
            )
            self.assertEqual(
                body.get("include_reasoning", False), model != "meta/muse-ember"
            )
            return httpx.Response(
                200,
                json={
                    "model": model,
                    "choices": [{"message": {"content": "example"}}],
                    "usage": {"cost": 0 if free else 0.0001},
                },
            )

        with (
            tempfile.TemporaryDirectory() as tmp,
            patch.dict(os.environ, OPENROUTER_API_KEY="offline"),
        ):
            dest = Path(tmp) / FOLDER
            dest.mkdir()
            async with httpx.AsyncClient(
                transport=httpx.MockTransport(respond)
            ) as client:
                run = router.Runner(client, dest)
                run.free_left = 2
                for m in ROUTES:
                    run.next_paid = run.next_free = 0
                    await run.call(m + ":1", m, [], 2200)
                self.assertAlmostEqual(run.reserved, 0)
                run.reserve("unsettled", BUDGET - run.spent)
                resumed = router.Runner(client, dest)
                with self.assertRaisesRegex(router.Stop, "budget"):
                    await resumed.call("more", next(iter(PAID_ROUTES)), [], 2200)
                with self.assertRaisesRegex(router.Stop, "unexpected model"):
                    await resumed.call("other", router.OPUS, [], 2200)
