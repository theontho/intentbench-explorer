"""AA capability scores follow a run's reasoning effort (bench/model_reference.py)."""

import json
import tempfile
import unittest
from pathlib import Path

from bench.model_reference import (
    AA_502_BOARD,
    AA_BOARD,
    AA_EFFORTS,
    RUN_EFFORTS,
    effort_score,
    load_run_efforts,
    reference,
    release_key,
)


def capabilities(scores: dict[str, object]) -> dict[str, object]:
    caps = scores["capabilities"]
    assert isinstance(caps, dict)
    return caps


class ReleaseKeyTest(unittest.TestCase):
    def test_route_and_setting_are_not_part_of_the_release(self) -> None:
        self.assertEqual(release_key("router_deepseek_flash"), "deepseek_flash")
        self.assertEqual(release_key("router_deepseek_flash_max"), "deepseek_flash")
        self.assertEqual(release_key("agy_gemini_4_neon_high"), "gemini_4_neon")
        self.assertEqual(release_key("gpt62_astra_live"), "gpt62_astra")
        # Without a route prefix, Max is part of the release name.
        self.assertEqual(release_key("qwen4_max"), "qwen4_max")
        self.assertEqual(release_key("qwen3_8_max"), "qwen3_8_max")

    def test_aa_matched_runs_join_their_model(self) -> None:
        # "aa_" is a route prefix: an AA-matched run is the default run's key at another effort.
        self.assertEqual(release_key("aa_opus_live"), "opus")
        self.assertEqual(release_key("aa_gpt62_sol_live"), "gpt62_sol")
        self.assertEqual(release_key("aa_sonnet_5_5"), "sonnet_5_5")
        self.assertEqual(release_key("aa_grok_4_7"), "grok_4_7")
        # An AA-matched run on another route keeps both prefixes: both are removed.
        self.assertEqual(release_key("aa_build_grok_4_7"), "grok_4_7")
        self.assertEqual(release_key("build_grok_4_7"), "grok_4_7")
        self.assertEqual(
            release_key("router_deepseek_v41_flash_1214_max"), "deepseek_v41_flash_1214"
        )


class EffortScoreTest(unittest.TestCase):
    def test_helium_uses_the_runs_effort(self) -> None:
        low = reference("Google", "gemini_helium", "low")
        high = reference("Google", "agy_gemini_helium_high", "high")
        self.assertEqual((low["aa"], low["aaMode"]), (25, "Low"))
        self.assertEqual((high["aa"], high["aaMode"]), (50, "High"))

    def test_nearest_level_within_one_step(self) -> None:
        self.assertEqual(effort_score({"low": 22, "high": 47}, "low"), (22, "Low"))
        self.assertEqual(
            effort_score({"medium": 40}, "low"), (40, "Medium; Low not measured")
        )
        self.assertEqual(
            effort_score({"xhigh": 54}, "high"), (54, "Xhigh; High not measured")
        )
        self.assertEqual(
            effort_score({"minimal": 21}, "low"), (21, "Minimal; Low not measured")
        )
        # A tie takes the lower level and says so.
        self.assertEqual(
            effort_score({"low": 22, "high": 47}, "medium"),
            (22, "Low; Medium not measured, tie, lower level used"),
        )
        # Two or more steps away on the full ladder: no score.
        self.assertIsNone(effort_score({"xhigh": 54}, "low"))
        self.assertIsNone(effort_score({"max": 31}, "high"))

    def test_steps_count_over_the_release_tiers(self) -> None:
        # DeepSeek v4.1 Flash 1017 lists Non-reasoning, High and Max: Max is next to High.
        self.assertEqual(
            effort_score({"max": 31}, "high", ["off", "high", "max"]),
            (31, "Max; High not measured"),
        )
        flash = reference("DeepSeek", "deepseek_flash", "high")
        self.assertEqual((flash["aa"], flash["aaMode"]), (31, "Max; High not measured"))
        self.assertEqual((capabilities(flash)["aa502"], flash["aa502Mode"]), (29, "High"))
        # The AA-matched Max run takes AA's measured Max score exactly.
        flash_max = reference("DeepSeek", "router_deepseek_flash_max", "max")
        self.assertEqual((flash_max["aa"], flash_max["aaMode"]), (31, "Max"))
        # Listed but unmeasured tiers still count as steps.
        self.assertIsNone(effort_score({"max": 31}, "medium", ["medium", "high", "max"]))

    def test_off_runs_never_take_a_reasoning_tier(self) -> None:
        self.assertEqual(effort_score({"off": 19, "high": 29}, "off"), (19, "Non-reasoning"))
        self.assertEqual(
            effort_score({"minimal": 21, "low": 25}, "off"),
            (21, "Minimal; Non-reasoning not measured"),
        )
        self.assertIsNone(effort_score({"low": 17, "max": 34}, "off", ["off", "low", "max"]))
        # A reasoning run never takes the Non-reasoning score either.
        self.assertIsNone(effort_score({"off": 19}, "minimal"))
        allowed = {None, "Non-reasoning", "Minimal; Non-reasoning not measured"}
        for release in {*AA_BOARD["models"], *AA_502_BOARD["models"]}:
            scores = reference("", release, "off")
            self.assertIn(scores["aaMode"], allowed, release)
            self.assertIn(scores["aa502Mode"], allowed, release)
        # Haiku 5.5 has only reasoning tiers; Hy4 a single reasoning setting.
        for release in ("haiku_5_5", "hy4", "haiku_4_5"):
            self.assertIsNone(capabilities(reference("", release, "off"))["aa_combined"])

    def test_single_unlabelled_variant(self) -> None:
        # Reasoning runs keep AA's only reasoning variant, labelled; Off runs do not.
        inkling = reference("Thinking Machines", "inkling_2_small", "high")
        self.assertEqual(
            (inkling["aa"], inkling["aaMode"]), (28, "AA single setting, effort not stated")
        )
        ultra = reference("NVIDIA", "nemotron_ultra", "high")
        self.assertIsNone(ultra["aa"])
        self.assertEqual(capabilities(ultra)["aa502"], 12)

    def test_default_effort_keeps_the_headline(self) -> None:
        for effort in ("default", "unknown", None):
            scores = reference("Google", "gemini_helium", effort)
            self.assertEqual(
                (scores["aa"], scores["aaMode"]), (55, "Xhigh · AA headline setting")
            )

    def test_archive_and_combined_snap_within_their_version(self) -> None:
        self.assertEqual(
            reference("Google", "agy_gemini_4_hydrogen_high", "high")["aa502Mode"], "High"
        )
        self.assertEqual(
            capabilities(reference("Google", "gemini_4_hydrogen", "low"))["aa502"], 27
        )
        # Combined falls back to the archive only when v5.1 has no score at this effort.
        astra = reference("OpenAI", "gpt62_astra", "high")
        self.assertIsNone(astra["aa"])
        self.assertEqual(capabilities(astra)["aa_combined"], 60)
        muse = reference("Meta", "muse_ember", "max")
        self.assertEqual((muse["aa"], capabilities(muse)["aa_combined"]), (None, 36))


class AABoardTest(unittest.TestCase):
    def test_boards_record_sources_and_levels(self) -> None:
        for board, version in ((AA_BOARD, "5.1"), (AA_502_BOARD, "5.0.2")):
            self.assertEqual(board["version"], version)
            self.assertTrue(board["source"].startswith("https://"))
            self.assertEqual(board["fetched"], "2026-12-19")
            for key, row in board["models"].items():
                efforts = row.get("efforts", {})
                self.assertTrue(set(efforts) <= set(AA_EFFORTS), key)
                self.assertTrue(set(efforts) <= set(row.get("tiers", AA_EFFORTS)), key)
                self.assertFalse(row.get("single") and efforts, key)
                self.assertTrue(row.get("source", "https://").startswith("https://"), key)


class RunEffortsTest(unittest.TestCase):
    def write(self, runs: dict[str, object]) -> Path:
        folder = Path(tempfile.mkdtemp())
        path = folder / "efforts.json"
        path.write_text(json.dumps({"runs": runs}))
        return path

    def test_schema(self) -> None:
        good = {"effort": "off", "confidence": "high", "basis": "Thinking disabled."}
        self.assertEqual(load_run_efforts(self.write({"a": good}))["a"], good)
        bad = [
            {"effort": "auto", "confidence": "high", "basis": "x"},
            {"effort": "off", "confidence": "certain", "basis": "x"},
            {"effort": "off", "confidence": None, "basis": "x"},
            {"effort": "unknown", "confidence": "low", "basis": "x"},
            {"effort": "off", "confidence": "high", "basis": "two\nlines"},
            {"effort": "off", "confidence": "high"},
        ]
        for run in bad:
            with self.assertRaises(ValueError, msg=run):
                load_run_efforts(self.write({"a": run}))

    def test_recorded_efforts(self) -> None:
        self.assertEqual(len(RUN_EFFORTS), 98)
        off = {k for k, r in RUN_EFFORTS.items() if r["effort"] == "off"}
        self.assertEqual(len(off), 15)
        self.assertTrue(all(RUN_EFFORTS[k]["confidence"] == "high" for k in off))
        self.assertEqual(RUN_EFFORTS["gpt63_astra"]["effort"], "medium")
        self.assertEqual(RUN_EFFORTS["gpt63_astra"]["confidence"], "low")
        self.assertEqual(RUN_EFFORTS["router_muse_ember"]["effort"], "max")
        for key in ("opus", "fable", "deepseek_flash"):
            self.assertEqual(RUN_EFFORTS[key]["effort"], "unknown")

    def test_aa_matched_efforts_take_the_exact_aa_tier(self) -> None:
        # Effort set explicitly in the request, so high confidence; AA's score at that exact tier.
        expected = {
            "aa_opus_live": ("max", 55),
            "aa_sonnet_5_5": ("max", 52),
            "aa_opus_5_6": ("max", 65),
            "aa_sonnet_5_6": ("max", 59),
            "aa_haiku_5_5": ("max", 34),
            "aa_gpt62_sol_live": ("max", 54),
            "aa_gpt63_astra": ("max", 61),
            "aa_gpt6_luna": ("max", 24),
            "aa_gpt61_terra": ("max", 47),
            "aa_grok_4_7": ("xhigh", 34),
            "router_deepseek_v41_flash_1214_max": ("max", 38),
        }
        for key, (effort, score) in expected.items():
            run = RUN_EFFORTS[key]
            self.assertEqual((run["effort"], run["confidence"]), (effort, "high"), key)
            self.assertIn("set explicitly", str(run["basis"]), key)
            ref = reference("", key, effort)
            self.assertEqual((ref["aa"], ref["aaMode"]), (score, effort.capitalize()), key)


if __name__ == "__main__":
    unittest.main()
