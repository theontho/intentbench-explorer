// Inlined into chinese.html. Every model with a first-turn label, from all published sources:
// the 22-model Copilot run (data/zh-copilot.json), the six-model OpenRouter run
// (data/zh-openrouter.json) and Grok 4.7 on Grok Build (data/zh-build.json), all on all 143
// requests, and the original pilot routes (intentbench-zh.json, 12 requests). Labels and
// verdicts only; no answer text.
window.zhRows = (() => {
  // pilot: {"Model · Route": {requestId: {en, zh}}}; runs: {copilot, openrouter, build}, each a
  // zh-<source>.json release. Full runs come first, in this order, then the pilot.
  const sources = ["copilot", "openrouter", "build"];
  const runModels = (release) =>
    release.design.models.filter((slug) => release.results[slug]);
  // One row per model with a label for this request.
  function forRequest(id, pilot, runs) {
    const rows = [];
    for (const source of sources)
      for (const slug of runModels(runs[source])) {
        const pair = runs[source].results[slug][id];
        if (pair) rows.push({ key: slug, source, en: pair.en, zh: pair.zh });
      }
    for (const [name, scores] of Object.entries(pilot)) {
      const pair = scores[id];
      if (pair) rows.push({ key: name, source: "pilot", en: pair.en, zh: pair.zh });
    }
    return rows;
  }
  // Every model for a per-model picker, with how many requests it has labels for.
  const models = (pilot, runs) => [
    ...sources.flatMap((source) =>
      runModels(runs[source]).map((key) => ({
        key,
        source,
        tasks: Object.keys(runs[source].results[key]).length,
      })),
    ),
    ...Object.entries(pilot).map(([key, scores]) => ({
      key,
      source: "pilot",
      tasks: Object.keys(scores).length,
    })),
  ];
  // {requestId: {en, zh}} for one picker entry.
  const scores = (entry, pilot, runs) =>
    entry.source === "pilot" ? pilot[entry.key] : runs[entry.source].results[entry.key];
  return { sources, forRequest, models, scores };
})();
