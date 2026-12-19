"""Explicit refusals count once per scenario, but are not valid answers."""
import unittest

from bench.analyze_opencode_go import BASE_DIR, copilot_refusal, load_all_models


class Refusals(unittest.TestCase):
    def test_non_refusals(self) -> None:
        model = 'github-copilot/claude-opus-5.5'
        for reason in ('403 Forbidden', '429', 'timeout', 'length', 'model_not_supported'):
            self.assertFalse(copilot_refusal(dict(model_id=model, error=reason)))
        refusal = 'The model provider refused this request: declined'
        self.assertTrue(copilot_refusal(dict(model_id=model, error=refusal)))
        self.assertTrue(copilot_refusal(dict(model_id=model, bucket='provider_refusal')))
        self.assertFalse(copilot_refusal(dict(model_id=model, error=refusal, turn1_content='draft')))

    def test_saved_opus_attempts(self) -> None:
        if not (BASE_DIR/'results/paper_replication_copilot.jsonl').exists():
            self.skipTest('Requires the private Copilot replication results')
        models, _ = load_all_models()
        if 'opus_live' not in models:
            self.skipTest('No local Copilot run')
        opus = models['opus_live']
        self.assertEqual(len(opus.refusal_cases), 2)
        self.assertEqual(opus.done_n, 145)
        self.assertEqual(opus.vertical_extra['Advanced Research']['er'], 2)
        self.assertFalse(opus.refusal_cases & (opus.cp_cases | opus.ot_cases))
