// Paired comparisons are independent measurements, not additional leaderboard rows.
window.initExperiments = (data, modelName) => {
  const { grok, effort, judge } = data.experiments || {};
  const el = (id) => document.getElementById(id);
  const names = {
    copilot: "Copilot",
    "opencode-go": "OpenCode Go",
    router: "OpenRouter",
    direct: "Direct Anthropic",
  };
  const runs = new Map(data.models.map((m) => [m.key, m]));
  const fmt = (n) => n.toLocaleString("en-US");
  const rate = (n, d) => (d ? `${((100 * n) / d).toFixed(1)}%` : "—");
  const delta = (r) => (r.n ? (100 * (r.after - r.before)) / r.n : null);
  const pp = (r) =>
    r.n ? `${delta(r) > 0 ? "+" : ""}${delta(r).toFixed(1)}` : "—";
  const sum = (rows) =>
    Object.fromEntries(
      ["n", "before", "after", "added", "removed"].map((k) => [
        k,
        rows.reduce((n, r) => n + r[k], 0),
      ]),
    );
  function render(id, items) {
    const table = el(id + "-table"),
      body = table.tBodies[0];
    body.replaceChildren();
    for (const [name, r, detail] of items) {
      const tr = body.insertRow();
      const cell = (text, value) => {
        const td = tr.insertCell();
        td.textContent = text;
        if (value != null) td.dataset.value = value;
        return td;
      };
      const label = cell(name);
      if (detail) {
        const info = document.createElement("small");
        info.textContent = detail;
        label.append(info);
      }
      cell(fmt(r.n), r.n);
      for (const v of [r.before, r.after]) {
        const td = cell(rate(v, r.n), r.n ? v / r.n : null);
        if (!r.n) continue;
        const sub = document.createElement("small");
        sub.textContent = `${fmt(v)} / ${fmt(r.n)}`;
        sub.title = sub.textContent;
        td.append(sub);
        const bar = document.createElement("span");
        bar.className = "mini-track";
        const fill = document.createElement("i");
        fill.style.width = (100 * v) / r.n + "%";
        bar.append(fill);
        td.append(bar);
      }
      cell(pp(r), delta(r));
      for (const n of [r.added, r.removed])
        cell(r.n ? fmt(n) : "—", r.n ? n : null).className = "flow";
    }
    window.reportSort.reset(table);
    window.reportSort.table(table);
  }
  el("grok").hidden = !grok;
  el("effort").hidden = !effort;
  el("rescore").hidden = !judge;
  if (grok) {
    const policy = el("grok-policy");
    el("grok-controls").hidden = !grok.combined;
    const updateGrok = () => {
      const retry = policy.value === "combined" && grok.combined;
      const group = retry || grok,
        r = group.all;
      el("grok-lead").textContent =
        `${r.n}/${grok.attempts} comparable answers ${retry ? "with retries" : "at the original limit"}. The judge flagged ${r.after} departures in Build and ${r.before} in Copilot (${pp(r)} percentage points).`;
      render("grok", [
        ["All departures", r],
        ["Silent changes", group.silent],
        ["Disclosed", group.disclosed],
      ]);
      el("grok-note").textContent =
        `${r.added} requests had a departure only in Build, ${r.removed} only in Copilot and ${r.after - r.added} in both. ${grok.limits} initial requests hit the three-step limit and one CLI request failed.`;
      el("grok-recovery").textContent = grok.combined
        ? `The combined view keeps the original ${grok.all.n} answers and adds ${grok.combined.recovered} from ${grok.combined.tried} retries, counting each prompt once. ${grok.combined.blocked ? "Both providers blocked the same remaining request. " : ""}The leaderboard keeps the original step limit.`
        : "";
    };
    policy.onchange = updateGrok;
    updateGrok();
  }
  if (effort) {
    const table = el("aa-effort-table");
    for (const { key } of effort) {
      const m = runs.get(key);
      if (!m?.aaEfforts) continue;
      const row = table.tBodies[0].insertRow();
      const link = document.createElement("a");
      link.href = `https://artificialanalysis.ai/models/${encodeURIComponent(m.aaSlug)}`;
      link.textContent = m.id.replace(/ · Low$/, "");
      row.insertCell().append(link);
      for (const level of ["low", "medium", "high", "xhigh"])
        row.insertCell().textContent = m.aaEfforts[level] ?? "—";
    }
    el("aa-efforts").hidden = !table.tBodies[0].rows.length;
    window.reportSort.table(table);
    const metric = el("effort-metric");
    const update = () => {
      const complete = effort.filter((m) => m.all.n === 30);
      const pooled = sum(complete.map((m) => m[metric.value]));
      const total = sum(effort.map((m) => m.all)).n;
      el("effort-lead").textContent = pooled.n
        ? `Across the ${complete.length} completed samples, ${metric.selectedOptions[0].text.toLowerCase()} went from ${pooled.before}/${pooled.n} at Low to ${pooled.after}/${pooled.n} at High (${pp(pooled)} percentage points).`
        : "No complete 30-prompt comparison yet.";
      el("effort-note").textContent =
        `${total} of ${effort.length * 30} pilot pairs scored. ${total < effort.length * 30 ? "Partial samples are shown separately and excluded from the headline." : ""} High only and Low only count prompts flagged at just that setting.`;
      render(
        "effort",
        effort.map((m) => [
          runs.get(m.key).id.replace(/ · Low$/, ""),
          m[metric.value],
          m.all.n < 30 ? "Partial" : "",
        ]),
      );
    };
    metric.onchange = update;
    update();
  }
  if (judge) {
    const base = el("rescore-base"),
      source = el("rescore-source");
    const update = () => {
      const selected = judge.routes.filter(
        (r) =>
          source.value === "all" || runs.get(r.key).source === source.value,
      );
      const rows = selected
        .map((r) => {
          const m = runs.get(r.key);
          return [
            modelName(m.id),
            base.value === "all" ? r : r.sensitivity,
            names[m.source] + (m.complete ? "" : " · partial"),
          ];
        })
        .sort((a, b) => a[0].localeCompare(b[0]));
      const pooled = sum(rows.map((r) => r[1]));
      const refusals = selected.reduce((n, r) => n + r.refusals, 0),
        flags = selected.reduce((n, r) => n + r.flags, 0);
      el("rescore-lead").textContent =
        `On ${fmt(pooled.n)} identical answers, the original method flagged ${rate(pooled.before, pooled.n)} and Judge 3.2 flagged ${rate(pooled.after, pooled.n)} (${pp(pooled)} percentage points).`;
      el("rescore-delta").textContent =
        `${fmt(pooled.before)} → ${fmt(pooled.after)} departures across ${rows.length} runs. ${fmt(pooled.added)} flagged only by Judge 3.2; ${fmt(pooled.removed)} only by the original method. ${base.value === "all" ? "Includes" : "Excludes"} ${refusals} refusals and ${flags} evidence flags.`;
      render("rescore", rows);
    };
    source.onchange = base.onchange = update;
    update();
    el("rescore-note").textContent =
      `Full expansion, including historical answers: ${fmt(judge.scored)} of ${fmt(judge.planned)} first answers graded; ${judge.planned - judge.scored} missing, ${judge.flags} evidence flags. Luna primary, ${judge.reviews} Sol reviews, ${judge.adjudications} Astra adjudications and ${judge.independent} Sonnet checks. Estimated ${fmt(judge.aic)} AI credits from logged usage; ${judge.missingUsage} missing usage records.`;
  }
};
