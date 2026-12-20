// Inlined into chinese.html. Every model with a first-turn label, from both published sources:
// the 22-model Copilot run (data/zh-copilot.json, all 143 requests) and the original pilot
// routes (intentbench-zh.json, 12 requests). Labels and verdicts only; no answer text.
window.zhRows = (() => {
  // pilot: {"Model · Route": {requestId: {en, zh}}}; copilot: the zh-copilot.json release.
  const copilotModels = (copilot) =>
    copilot.design.models.filter((slug) => copilot.results[slug]);
  // One row per model with a label for this request: Copilot run first, then the pilot.
  function forRequest(id, pilot, copilot) {
    const rows = [];
    for (const slug of copilotModels(copilot)) {
      const pair = copilot.results[slug][id];
      if (pair) rows.push({ key: slug, source: "copilot", en: pair.en, zh: pair.zh });
    }
    for (const [name, scores] of Object.entries(pilot)) {
      const pair = scores[id];
      if (pair) rows.push({ key: name, source: "pilot", en: pair.en, zh: pair.zh });
    }
    return rows;
  }
  // Every model for a per-model picker, with how many requests it has labels for.
  const models = (pilot, copilot) => [
    ...copilotModels(copilot).map((key) => ({
      key,
      source: "copilot",
      tasks: Object.keys(copilot.results[key]).length,
    })),
    ...Object.entries(pilot).map(([key, scores]) => ({
      key,
      source: "pilot",
      tasks: Object.keys(scores).length,
    })),
  ];
  // {requestId: {en, zh}} for one picker entry.
  const scores = (entry, pilot, copilot) =>
    entry.source === "copilot" ? copilot.results[entry.key] : pilot[entry.key];
  return { forRequest, models, scores };
})();
