// Inlined into index.html and judge32.html. One row per underlying model, not per run.
window.modelGroups = (() => {
  // Same release rule as export_pages.py and bench/model_reference.reference(): a route
  // prefix, the Copilot "_live" suffix and the High-effort "_high" suffix are run settings.
  // Dated or versioned releases already have distinct keys, so they stay separate.
  const routePrefixes = ["router_", "direct_", "agy_", "build_"];
  function releaseKey(key) {
    const prefix = routePrefixes.find((p) => key.startsWith(p));
    const release = prefix ? key.slice(prefix.length) : key;
    return release.replace(/_live$/, "").replace(/_high$/, "");
  }
  // Published paper rows are a different measurement series and never join our runs.
  const groupKey = (run) =>
    run.source === "paper" ? `paper:${run.key}` : releaseKey(run.key);
  function median(values) {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) return null;
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2
      ? sorted[mid]
      : (sorted[mid - 1] + sorted[mid]) / 2;
  }
  // Median and range over the counted runs only; other runs are listed but do not move it.
  function summary(runs, value, counted = (run) => run.complete) {
    const values = runs.filter(counted).map(value).filter(Number.isFinite);
    return values.length
      ? {
          median: median(values),
          min: Math.min(...values),
          max: Math.max(...values),
          n: values.length,
        }
      : null;
  }
  // Keep first-appearance order so callers decide how groups are ranked.
  function group(runs) {
    const groups = new Map();
    for (const run of runs) {
      const key = groupKey(run);
      if (!groups.has(key)) groups.set(key, { key, runs: [] });
      groups.get(key).runs.push(run);
    }
    return [...groups.values()];
  }
  // "By model" is the default; links carry runs=every only for the per-run view.
  const everyRun = () =>
    new URLSearchParams(window.location.search).get("runs") === "every";
  return { releaseKey, groupKey, median, summary, group, everyRun };
})();
