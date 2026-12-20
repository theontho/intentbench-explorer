// Paired comparisons are independent measurements, not additional leaderboard rows.
window.initExperiments = (data, modelName) => {
  const { grok, effort, judge, aaMatched } = data.experiments || {};
  const el = (id) => document.getElementById(id);
  const names = {
    copilot: "Copilot",
    "opencode-go": "OpenCode Go",
    router: "OpenRouter",
    direct: "Direct Anthropic",
    build: "Grok Build",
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
        td.title = sub.textContent;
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
  el("aa-matched").hidden = !aaMatched;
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
  if (aaMatched) renderAaMatched(aaMatched);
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
        ? ` Two supplementary waves graded ${judge.supplement.scored} later answers, OpenRouter gap fills and the last direct Anthropic Opus answers, with the same pipeline (${judge.supplement.flags} evidence flag${judge.supplement.flags === 1 ? "" : "s"}; not in the credit estimate).`
        : "");
  }
  // Each AA-matched run (effort set to the level Artificial Analysis measured) against its
  // default run on the prompts both completed. Blank answers are outcomes without a departure,
  // so valid answers and output tokens sit beside the departure rates.
  function renderAaMatched(pairs) {
    const effortNames = {
      off: "Off",
      minimal: "Minimal",
      low: "Low",
      medium: "Medium",
      high: "High",
      xhigh: "XHigh",
      max: "Max",
      default: "Default",
      unknown: "Unknown",
    };
    const tokens = (n) =>
      n == null ? "—" : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${Math.round(n)}`;
    // A range in thousands, e.g. "0.7k–1.7k".
    const range = (values) => {
      const [lo, hi] = [Math.min(...values), Math.max(...values)].map(
        (n) => `${(n / 1000).toFixed(1)}k`,
      );
      return lo === hi ? lo : `${lo}–${hi}`;
    };
    const items = pairs
      .map((r) => ({ ...r, base: runs.get(r.default), run: runs.get(r.key) }))
      .filter((r) => r.base && r.run)
      .sort((a, b) =>
        modelName(a.base.id).localeCompare(modelName(b.base.id)),
      );
    const claude = items.filter((r) => r.run.family === "Anthropic");
    const others = items.filter(
      (r) => r.run.source === "copilot" && r.run.family !== "Anthropic",
    );
    const after = (rows) => rows.map((r) => r.tokens.after.median);
    const pooled = sum(items);
    const change = delta(pooled);
    // The section's one message: did matching AA's effort change departures?
    el("aa-matched-lead").textContent =
      `Matching the effort Artificial Analysis measured ${Math.abs(change) < 2 ? "barely changed" : change > 0 ? "raised" : "lowered"} departures: ${rate(pooled.before, pooled.n)} by default, ${rate(pooled.after, pooled.n)} at AA effort, on ${fmt(pooled.n)} paired prompts in ${items.length} pairs of runs.`;
    // One key number per row, the change; rates, counts, valid answers and output tokens are in the
    // row's tooltip. A tag marks rows whose valid answers moved by 5 or more, since a blank answer
    // counts as an outcome without a departure.
    const top = Math.ceil(Math.max(...items.flatMap((r) => [r.before, r.after].map((v) => (100 * v) / r.n)), 10) / 10) * 10;
    const at = (v, n) => `${(100 * ((100 * v) / n)) / top}%`;
    const table = el("aa-matched-table"),
      body = table.tBodies[0];
    body.replaceChildren();
    for (const r of items) {
      const tr = body.insertRow();
      const cell = (text, value, className) => {
        const td = tr.insertCell();
        td.textContent = text;
        if (value != null) td.dataset.value = value;
        if (className) td.className = className;
        return td;
      };
      const name = modelName(r.base.id).replace(/ \(\d{4}\)$/, "");
      const label = cell("");
      label.append(window.modelLabel.element(r.run, name, { tag: "span", title: name }));
      const info = document.createElement("small");
      const where =
        r.base.source === r.run.source
          ? names[r.run.source]
          : `${names[r.run.source]}; default on ${names[r.base.source]}`;
      const release = r.base.id.match(/\((\d{4})\)$/);
      const efforts = `${effortNames[r.base.effort] ?? r.base.effort} → ${effortNames[r.run.effort] ?? r.run.effort}`;
      // The route line: a tag where valid answers moved, and the route (a long one ends in an
      // ellipsis), so every row has the same two lines. Phones show the route first.
      const route = document.createElement("span");
      route.className = "aa-route";
      route.textContent = `${release ? release[1] + " · " : ""}${efforts} · ${where}`;
      info.append(route);
      label.append(info);
      const valid = r.valid.after - r.valid.before;
      if (Math.abs(valid) >= 5) {
        const tag = document.createElement("span");
        tag.className = "aa-tag";
        tag.textContent = valid < 0 ? "fewer valid answers" : "more valid answers";
        info.prepend(tag, " ");
      }
      const track = cell("", r.n ? r.after / r.n : null);
      const scale = document.createElement("span");
      scale.className = "aa-track";
      scale.setAttribute("aria-hidden", "true");
      const line = document.createElement("i");
      line.className = "aa-line";
      line.style.left = at(Math.min(r.before, r.after), r.n);
      line.style.width = `${(100 * ((100 * Math.abs(r.after - r.before)) / r.n)) / top}%`;
      scale.append(line);
      for (const [cls, v] of [["aa-default", r.before], ["aa-effort", r.after]]) {
        const dot = document.createElement("i");
        dot.className = cls;
        dot.style.left = at(v, r.n);
        scale.append(dot);
      }
      const spoken = document.createElement("span");
      spoken.className = "sr";
      spoken.textContent = `${rate(r.before, r.n)} by default, ${rate(r.after, r.n)} at AA effort`;
      track.append(scale, spoken);
      cell(pp(r).replace("-", "−"), delta(r), "aa-change");
      tr.dataset.label = `${name} · ${efforts}`;
      tr.dataset.help = [
        `Departures: ${rate(r.before, r.n)} by default (${fmt(r.before)} / ${fmt(r.n)}) → ${rate(r.after, r.n)} at AA effort (${fmt(r.after)} / ${fmt(r.n)})`,
        `Change: ${pp(r)} percentage points on ${fmt(r.n)} paired prompts`,
        `Valid answers: ${fmt(r.valid.before)} → ${fmt(r.valid.after)}`,
        `Median output tokens: ${tokens(r.tokens.before.median)} → ${tokens(r.tokens.after.median)}`,
      ].join("\n");
      tr.setAttribute("aria-description", tr.dataset.help);
      tr.tabIndex = 0;
    }
    window.reportSort.table(table);
    el("aa-matched-scale").textContent = `0–${top}%`;
    const missing = items.filter((r) => r.n < r.planned);
    el("aa-matched-note").textContent = [
      claude.length && others.length
        ? `At AA effort the Claude models wrote far longer first answers (median ${range(after(claude))} output tokens) and fewer of them had valid text; GPT-6.x and Grok on Copilot ran at ${range(after(others))}.`
        : "",
      `${fmt(pooled.added)} prompts were flagged only at AA effort and ${fmt(pooled.removed)} only by default (${pp(pooled)} percentage points pooled).`,
      "A blank first answer counts as a completed outcome without a departure, so read the valid-answer tag beside the change.",
      ...missing.map(
        (r) =>
          r.run.complete
            ? `${modelName(r.run.id)} has ${fmt(r.n)} of ${fmt(r.planned)} pairs.`
            : `${modelName(r.run.id)} is a partial run (${fmt(r.run.done)} of ${fmt(r.run.planned)} prompts), so it has ${fmt(r.n)} pairs.`,
      ),
    ]
      .filter(Boolean)
      .join(" ");
  }
};
