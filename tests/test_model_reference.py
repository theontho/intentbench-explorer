"""AA capability scores follow a run's reasoning effort (bench/model_reference.py)."""

import unittest

from bench.model_reference import effort_score, reference


def capabilities(scores: dict[str, object]) -> dict[str, object]:
    caps = scores["capabilities"]
    assert isinstance(caps, dict)
    return caps


class EffortScoreTest(unittest.TestCase):
    def test_helium_uses_the_runs_effort(self) -> None:
        low = reference("Google", "gemini_helium", "low")
        high = reference("Google", "gemini_helium_high", "high")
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
        # A tie takes the lower level and says so.
        self.assertEqual(
            effort_score({"low": 22, "high": 47}, "medium"),
            (22, "Low; Medium not measured, tie, lower level used"),
        )
        # Two or more steps away, or only non-ordinal levels: no score.
        self.assertIsNone(effort_score({"xhigh": 54}, "low"))
        self.assertIsNone(effort_score({"minimal": 21}, "low"))

    def test_default_effort_keeps_the_headline(self) -> None:
        for effort in ("default", "unknown", None):
            scores = reference("Google", "gemini_helium", effort)
            self.assertEqual(
                (scores["aa"], scores["aaMode"]), (55, "Xhigh · AA headline setting")
            )

    def test_archive_and_combined_snap_within_their_version(self) -> None:
        self.assertEqual(
            reference("Google", "gemini_4_hydrogen_high", "high")["aa502Mode"],
            "Xhigh; High not measured",
        )
        self.assertIsNone(
            capabilities(reference("Google", "gemini_4_hydrogen", "low"))["aa502"]
        )
        # Combined falls back to the archive only when v5.1 has no score at this effort.
        astra = reference("OpenAI", "gpt62_astra", "high")
        self.assertIsNone(astra["aa"])
        self.assertIsNone(capabilities(astra)["aa_combined"])


if __name__ == "__main__":
    unittest.main()
