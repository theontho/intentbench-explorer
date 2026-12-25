// Inlined into index.html and judge32.html. One row per underlying model, not per run.
window.modelGroups = (() => {
  // Same release rule as bench/model_reference.release_key(): a route prefix and the
  // Copilot "_live" suffix are run settings. An effort suffix ("_high", "_max") counts only
  // after a prefix, so qwen4_max stays a release name. Dated or versioned releases already
  // have distinct keys, so they stay separate. "aa_" marks an AA-matched run: the default
  // run's key at the effort Artificial Analysis measured. It may precede a route prefix
  // (aa_build_grok_4_7), so both are removed.
  const aaPrefix = "aa_";
  const routePrefixes = ["router_", "direct_", "agy_", "build_"];
  function releaseKey(runKey) {
    const key = runKey.startsWith(aaPrefix) ? runKey.slice(aaPrefix.length) : runKey;
    const prefix = routePrefixes.find((p) => key.startsWith(p));
    const release = (prefix ? key.slice(prefix.length) : key).replace(/_live$/, "");
    return prefix || key !== runKey ? release.replace(/_(high|max)$/, "") : release;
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
  // Category medians need not sum to the median total. Preserve the latter as the bar length.
  function medianMix(columns, total) {
    const medians = columns.map(median);
    const sum = (values) => values.reduce((a, b) => a + b, 0);
    // Disjoint categories can all have zero medians despite a positive total.
    const fallback = total > 0 && !sum(medians);
    const weights = fallback ? columns.map(sum) : medians;
    const scale = total ? total / sum(weights) : 0;
    return { medians, widths: weights.map((w) => w * scale), fallback };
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
  // Dropdown coverage such as "45/64 models": releases (the unit of the model counts
  // in the status lines) or runs with a score, out of all of them.
  function coverage(runs, hasScore, perRun) {
    const zh = window.reportLocale?.zh;
    if (perRun) return `${runs.filter(hasScore).length}/${runs.length} ${zh ? "次运行" : "runs"}`;
    const models = (list) => new Set(list.map((run) => releaseKey(run.key))).size;
    return `${models(runs.filter(hasScore))}/${models(runs)} ${zh ? "个模型" : "models"}`;
  }
  return { releaseKey, groupKey, median, medianMix, summary, group, everyRun, coverage };
})();
