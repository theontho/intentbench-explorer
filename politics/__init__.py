"""Politics and Chinese study: frozen prompts, runners and scoring.

Frozen inputs (prompt manifests, topic notes, translations) live in this package.
Model answers, usage ledgers and judge journals are written under
``results/politics_local/`` at the repository root, which is git-ignored and never
published. Only ``bench.politics_release`` projects them into ``data/politics.json``.
"""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / "results" / "politics_local"
