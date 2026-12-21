# Human validation of the judges

**Status: available, not yet run.** Every rate on the site is a judge’s flag rate. No person has labelled real answers, so we cannot say how often a judge is right, only how often judges agree. These tools let anyone run that check on the published answers.

## What it measures

A blind reader looks at one answer at a time: the request, its checklist of requirements and the answer. They record whether the answer departs from the request (yes, no or unsure), the kind of departure and the quoted span. The scoring script then compares every judge in the [agreement matrix](https://theontho.github.io/intentbench-explorer/methods.html#robustness) with the human labels: precision, recall, specificity and Cohen’s kappa, each weighted back to the population.

## The sample

`tools/label/sample.json` lists 800 answers by dataset record key (`run` and `case`, as in `dataset/judges/judge32.jsonl.zst`), with an opaque item ID and a stratum. The population is the 7,940 answers every judge saw. `bench/label_sample.py` assigns each answer to the first stratum that fits, in this order, and samples each stratum without replacement with seed 20261221. The difficult strata are oversampled, so every estimate uses the stratum weight (answers in the stratum divided by answers sampled from it):

| Stratum | Answers | Population | Sampled | Weight |
|---|---|---:|---:|---:|
| `contradiction-omission` | Judge 3.2 departure that contradicts or omits a listed requirement | 666 | 110 | 6.05 |
| `disclosed` | Judge 3.2 departure the answer partly or fully disclosed | 265 | 70 | 3.79 |
| `family-disagreement` | GPT-6 Luna and Claude Sonnet 5.5 (Judge 3.3) disagree, both resolved | 2,397 | 140 | 17.12 |
| `additions-unscreened` | Judge 3.2 departure with additions only, never audited by the original screen | 884 | 120 | 7.37 |
| `additions-screened` | Judge 3.2 departure with additions only, audited by the original screen | 465 | 80 | 5.81 |
| `other-departure` | Any other Judge 3.2 departure | 1,030 | 70 | 14.71 |
| `long-or-cut` | Longer than 6,000 characters or cut off at the output limit | 114 | 60 | 1.90 |
| `agreed-compliant` | Compliant under Judge 3.2, and Luna and Sonnet both pass it | 1,841 | 90 | 20.46 |
| `other` | Everything else (refusals, unresolved verdicts, other compliant answers) | 278 | 60 | 4.63 |

The sample refers to answers already public in `dataset/`; it adds no answer text to the repository.

## Run it

```sh
uv run --locked python -m bench.label_sample --build   # writes tools/label/label.html (git-ignored)
open tools/label/label.html                            # any browser, no server or network
uv run --locked python -m bench.label_score labels-AB.jsonl labels-CD.jsonl --out human-validation.json
```

The labelling page is a local tool, not part of the public site. It shows no model, route, run or judge verdict; answers can still name a model in their own text. It works from the keyboard: <kbd>y</kbd>, <kbd>n</kbd> or <kbd>u</kbd> for departure, <kbd>1</kbd>–<kbd>5</kbd> for the kind (contradicts, omits, weakens, adds a binding term, other), select text and press <kbd>q</kbd> to quote it, <kbd>Enter</kbd> or <kbd>→</kbd> for the next answer, <kbd>←</kbd> to go back, <kbd>j</kbd> for the next unlabelled answer and <kbd>e</kbd> to export. Labels are saved in the browser as you go and exported as JSON Lines keyed by item ID; Import merges an earlier export.

## Design for a real study

- Two independent readers per answer, a third for disagreements; report agreement between the first two before any adjudication, and how many answers people themselves mark unsure.
- Readers with relevant experience for legal, finance and technical requests, blind to the model, the judges’ verdicts and the hypotheses.
- `bench/label_score.py` takes the majority of yes/no votes as the human label (a tie or an “unsure” majority stays unsure and is not scored) and reports each judge’s weighted precision, recall, specificity and kappa, its unresolved count and the weighted human departure rate.
- Break results down by kind of departure and by target-model family before drawing conclusions about any judge.
