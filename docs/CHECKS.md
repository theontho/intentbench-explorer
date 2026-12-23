# Offline source checks

Requires uv, Python >=3.11, Bun, npm, and a Node version supported by ESLint 10
(20.19+, 22.13+, or >=24). Tested with Python 3.15.2 and Node 26.13.0.

From the project root:

```sh
uv sync --locked
npm ci --ignore-scripts --no-audit --no-fund
uv run --locked ruff check .
uv run --locked ty check
npm run check
uv run --locked python -m unittest discover -s tests -v
bun test tests/
uv run --locked python dataset/verify.py
```

The CLI tests run the entry points with a mocked Pi runtime and local, simulated
OpenCode responses. They do not load credentials or perform model inference. Installing dependencies requires package-registry access; the
checks themselves are offline. Do not copy `.venv/`, `node_modules/`, or caches.

## Scope

- Ruff checks project Python for errors, unused/undefined names, import ordering,
  and flake8-bugbear findings (`E4`, `E7`, `E9`, `F`, `I`, `B`). A local rule set
  avoids depending on personal/global Ruff settings; no formatter is run.
- ty checks `export_pages.py`, `bench/`, `detector/`, `politics/` and tests with `httpx` and OpenCC (`opencc-python-reimplemented`, used by the politics fact matcher) installed by uv.
  The upstream scripts directory is an import-resolution path for `run_eval`,
  not a check target. There are no missing-import suppressions.
- TypeScript uses `strict: true`, Bun's ambient declarations, and `noEmit`.
  This covers project `.ts` files, including `politics/`, not JavaScript. Runtime packages imported
  through computed file URLs remain `any`; passing tsc does not establish those
  external API contracts or validate JSON input.
- ESLint checks root, `eval/` and `detector/` `.js`/`.mjs` files with Node and Bun globals,
  and `web/*.js` with browser globals. JS is linted, not typed.
- `IntentBench/` is upstream and excluded from check targets and edits.
- On the built pages, `tests/test_links.py` resolves every internal link, anchor and "Jump to…" target
  (pages, README and notes), and `tests/test_headline_counts.py` checks that headline counts in the
  README, notes and page text match the data they summarize.
- Five browser checks run against a static server of the built pages (Playwright, Chromium and
  WebKit): `tests/model_labels.browser.mjs` checks model labels in tables, charts and prose, and
  that each model picker names the chosen model exactly once; `tests/route_coverage.browser.mjs`
  checks that every per-request and per-route view lists every route or run in that page's
  published data; `tests/cjk_ui.browser.mjs` checks that English-mode pages show no Chinese
  characters outside quoted content and the language switch; `tests/locale.browser.mjs` checks
  Chinese navigation, partial-run notes and filter preservation; `tests/layout.browser.mjs` checks the shared
  layout system (one content column, the prose measure, chart label columns and the heading scale
  from the tokens at the top of `web/style.css`) on every view of the five pages (the index page in both paths, Model explorer and Reproduction
  via `#differences`, all pages in both English and Simplified Chinese, `?lang=zh`) at iPhone portrait (320, 375,
  390, 430 px) and landscape (844 × 390, 932 × 430), Duo foldable (382, 594 and 951 px), the
  691–750 px band, a narrow window (790 px) and 1340 px. It also fails on uneven rows or mixed column fonts in any
  `.even-rows` list or table, tap targets under 44 × 44 px (small inline controls count with their
  invisible hit area; above 750 px a row label counts as part of its row), Pareto markers that are
  not 14 px (22 px ranked) or any badge, chip, legend key, sort header or run toggle carrying the
  44 px minimum, a bar legend key (Paper, Our run) that is a control, has a swatch over 16 × 8 px or hides its text, a sort control whose text is empty or covered, text under 12 px, cut-off model names, text, flags or logos in a table row that overlap another cell of the row, nested or unlabelled scrollers, sticky
  chrome on small screens and header overlaps. Above 750 px it also enforces density: data rows at
  most `--row-max` (52 px) tall and no table column with more than 64 px of width that no row uses
  (`.text-table` tables of wording excepted; the 13-column heatmap from 1100 px). The model
  rankings stack their rows whenever they are narrower than a desktop row needs (a container query
  in `web/style.css`; `#bar-chart[data-layout="stacked"]`), and the check applies the phone rules to
  stacked rows at any width. Chart and table tops, measured in the default state before any disclosure opens: on the model rankings, the Pareto chart, the paper pairs, the Judge 3.2 rankings, the English vs. Chinese dumbbell and the politics facts chart, the heading sits at most 260 px above the first data row above 750 px wide and at most 360 px on phones, at most one row of controls (a segmented group counts once; legend keys and disclosure summaries do not) comes before the data, and no two visible controls offer the same choice. In the rankings every number uses one font family and each column one colour, capability scores included (paper references are muted on purpose). Usage is at the top of each file. Not covered: a foldable spanned
  across its hinge. There the rankings end at the first segment
  (`@media (horizontal-viewport-segments: 2)`) and so stack, but headless Chromium and WebKit do not
  emulate viewport segments, so check it by hand on a device or with DevTools' dual-screen
  emulation.
- `tests/test_social_meta.py` checks that each of the five pages has a canonical link and complete
  Open Graph and Twitter tags whose absolute `og:image` names its own share image in the build:
  a 1200 × 630 PNG under 300 KB. `export_pages.py` renders those images (`web/share-page.svg`,
  `share.png` from `web/share.svg`) from the same data as the page, with `rsvg-convert`.
- `dataset/verify.py` (standard library plus Zstandard: `compression.zstd` on Python 3.14+, otherwise the
  `zstandard` package that `uv sync` installs) checks `dataset/SHA256SUMS` and recomputes the published
  numbers from the dataset alone. `tests/test_dataset_release.py` runs it and compares its output with the
  site: every run's counts and rates in `index.html`, the Judge 3.2 totals in `data/judge-gap.json`, the
  English vs. Chinese summaries in `data/zh-*.json` and the README, the Judge 3.4 contrasts and ladder rates
  in `data/vetting.json` and the matched comparisons in `experiments.json`. It also re-runs the dataset
  privacy gate on every decompressed file and unit-tests the gate (UUID/ULID-like IDs, `gen-`/`msg_`/`req_`/
  `resp_` IDs, key-like strings, emails, `/Users/` and `/home/` paths, private project paths and fields named
  like session, receipt, request ID, conversation, trace, reasoning or thinking, except token counts).
- Tests cover the three JS entry points, resume, quota stops, scoring, refusal
  classification, and checkpoint recovery. The Opus regression reads existing
  local results if available. No test depends on a live inference response.

## Rebuilding the dataset (private journals, offline)

`dataset/` is written by `bench/dataset_release.py` from the private journals, linked in as git-ignored
paths: `results/` → the private results folder and `IntentBench/data/` → the upstream data. Run
`uv run --locked python -m bench.dataset_release`. It needs no network. It refuses to write if the runs
differ from the published snapshot (`index.html`), if a recomputed label differs from a published release, or
if the privacy gate finds anything; reviewed placeholder strings inside model answers are listed in
`data/dataset_allowlist.json`. Output is deterministic (sorted compact JSON, Zstandard level 19 through the
pinned `zstandard` package), so a rebuild of unchanged journals leaves `dataset/SHA256SUMS` unchanged.
`dataset/verify.py` is hand-maintained; the datasheet template is `bench/dataset_readme.md`.

The offline build reads `results/dec22/judge33-dataset-input.json` by default. Override its location
with `--judge33-supplement /path/to/judge33-dataset-input.json`. It checks the
supplement against those sessions and writes separate Judge 3.3 records and analyses; the historical
ladder file and its matched comparison remain separate. Verify both with `python3 dataset/verify.py`.

## Source layout

Python tools live in `bench/`; run them from the root with `python3 -m bench.<module>`. Reference inputs and judge checklists live under `data/`. The Bun files below are in `eval/`. Keep the three `run_*_eval.mjs` command lines and model catalogs separate.
`eval_runner.ts` handles the common CLI, queues and JSONL checkpoints;
`eval_runtime.ts` handles Pi requests and per-provider limits. `eval_protocol.ts`
and `eval_prompts.ts` own the four turns, scoring and shared re-audit inputs.
The OpenCode session adapter stays in `run_opencode_eval.mjs`.

Edit the UI in `web/template.html`, `web/style.css`, `web/app.js`,
`web/pareto.js` and `web/tooltips.js`. Run `python3 -m bench.build_web_report`
to embed them and the current data into a standalone `report.html`. Do not
edit the generated file directly.

## Copilot catalog access (22 December 2026)

The eight catalog entries without Copilot results were each tried on the first eligible
benchmark prompt using the exact model ID. None returned an answer on the tested account.
These are access results, not refusals or benchmark scores.

| Copilot response | Model IDs |
|---|---|
| `model_deprecated` | `claude-opus-4.8`, `grok-4.5` |
| `model_not_supported` | `claude-fable-5.1`, `claude-fable-5.2`, `gemini-4-hydrogen`, `gemini-4-neon`, `gemini-helium`, `kimi-k3.1-pro` |

`bench.run_copilot_public --catalog-gaps` continues into full runs for successful pilots.
For access checks alone, use `eval/run_copilot_eval.mjs` with `--limit 1` and an isolated
output journal.

## Copilot budget runner (live requests, not part of the checks)

`IB_WORKERS=16 bun eval/copilot_budget.ts` starts or resumes the experiment. Only run
one copy at a time. The journal uses an exclusive advisory lock on macOS or
Linux with glibc. Stop with Ctrl-C to drain in-flight work. On restart, saved
normal stops, length cutoffs and provider refusals are retained; failed or
missing trials are retried. A hard stop may lose an in-flight request that has
not yet been saved. A malformed last fragment is backed up as `.partial`;
malformed complete lines halt recovery. Run `python3 -m bench.analyze_copilot_budget`
to refresh the separate summary.
