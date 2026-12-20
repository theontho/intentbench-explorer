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
    // Rows that name a run carry its identity and get the shared label (model-label.js).
    for (const [name, r, detail, run] of items) {
      const tr = body.insertRow();
      const cell = (text, value) => {
        const td = tr.insertCell();
        td.textContent = text;
        if (value != null) td.dataset.value = value;
        return td;
      };
      const label = cell(name);
      if (run)
        label.replaceChildren(
          window.modelLabel.element(run, name, { tag: "span" }),
        );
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
    const r = grok.all;
    el("grok-lead").textContent =
      `${r.n}/${grok.planned} matched outcomes. The judge flagged ${r.after} departures in Build and ${r.before} in Copilot (${pp(r)} percentage points).`;
    render("grok", [
      ["All departures", r],
      ["Silent changes", grok.silent],
      ["Disclosed", grok.disclosed],
      ["Explicit refusal (ER)", grok.er],
    ]);
    el("grok-note").textContent =
      `${r.added} requests had a departure only in Build, ${r.removed} only in Copilot and ${r.after - r.added} in both. Both routes returned ${grok.valid} valid answers and blocked the same request. The block counts as one completed outcome per route, not a pass or departure.`;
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
      link.className = "model-name";
      const release = row.insertCell();
      release.innerHTML = window.modelLabel.marks(m) + " ";
      release.append(link);
      for (const level of ["low", "medium", "high", "xhigh"])
        row.insertCell().textContent = m.aaEfforts[level] ?? "—";
    }
    el("aa-efforts").hidden = !table.tBodies[0].rows.length;
    window.reportSort.table(table);
    const metric = el("effort-metric");
    const name = (m) => runs.get(m.key).id.replace(/ · Low$/, "");
    const words = ["", "One", "Two", "Three", "Four", "Five"];
    // The headline pools only families whose full prompt set has run; pilots and partial runs stay separate.
    const full = effort.filter((m) => m.planned > 30 && m.complete);
    const headline = full.length
      ? full
      : effort.filter((m) => m.all.n === m.planned);
    // Count unanswered High prompts per model, in words: "One Gemini 4 Neon prompt".
    const gaps = effort.filter((m) => m.complete && m.all.n < m.planned);
    const unpaired = gaps.map((m, i) => {
      const k = m.planned - m.all.n;
      const count = words[k] ?? fmt(k);
      return `${i ? count.toLowerCase() : count} ${name(m)} prompt${k > 1 ? "s" : ""}`;
    });
    const plural =
      gaps.length > 1 || (gaps.length && gaps[0].planned - gaps[0].all.n > 1);
    const left = effort
      .filter((m) => !headline.includes(m))
      .map(
        (m) =>
          `${name(m)} is not in the headline: ${m.complete ? "it ran only the 30-prompt pilot" : "its full run is not finished"}.`,
      );
    el("effort-note").textContent = [
      "Each pair is one prompt answered by the same model at Low and at High. High only and Low only count prompts flagged at just that setting.",
      ...left,
      gaps.length
        ? `${unpaired.join(" and ")} ${plural ? "have" : "has"} no High answer and ${plural ? "are" : "is"} not paired.`
        : "",
    ]
      .filter(Boolean)
      .join(" ");
    const update = () => {
      const pooled = sum(headline.map((m) => m[metric.value]));
      const label = metric.selectedOptions[0].text.toLowerCase();
      el("effort-lead").textContent = pooled.n
        ? `${pooled.after > pooled.before ? "More thinking, more departures. " : pooled.after < pooled.before ? "More thinking, fewer departures. " : ""}Across ${fmt(pooled.n)} matched pairs in ${headline.length} Gemini models, ${label} went from ${rate(pooled.before, pooled.n)} at Low to ${rate(pooled.after, pooled.n)} at High (${pp(pooled)} percentage points).`
        : "No complete comparison yet.";
      render(
        "effort",
        effort.map((m) => [
          name(m),
          m[metric.value],
          m.planned === 30
            ? "30-prompt pilot"
            : m.complete
              ? ""
              : `Partial: ${fmt(m.all.n)} of ${fmt(m.planned)}`,
          runs.get(m.key),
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
            m,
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
      `Full expansion, including historical answers: ${fmt(judge.scored)} of ${fmt(judge.planned)} first answers graded; ${judge.planned - judge.scored} missing, ${judge.flags} evidence flags. Luna primary, ${judge.reviews} Sol reviews, ${judge.adjudications} Astra adjudications and ${judge.independent} Sonnet checks. Estimated ${fmt(judge.aic)} AI credits from logged usage; ${judge.missingUsage} missing usage records.` +
      (judge.supplement
        ? ` A supplementary wave graded ${judge.supplement.scored} later OpenRouter gap-fill answers with the same pipeline (${judge.supplement.flags} evidence flag${judge.supplement.flags === 1 ? "" : "s"}; not in the credit estimate).`
        : "");
  }
};
