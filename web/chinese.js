(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { cases, results, followups } = JSON.parse($("zh-data").textContent);
  // Flag and lab mark for every model name (web/model-label.js); keys are page names and slugs.
  const { identities, logos } = JSON.parse($("model-labels").textContent);
  window.modelLabel.use(logos);
  const nameLabel = (key, name) =>
    window.modelLabel.element(identities[key], name, { tag: "span" });
  const english = new URLSearchParams(location.search).get("lang") !== "zh";
  const tr = (zh, en) => (english ? en : zh);
  if (!english) {
    document.documentElement.lang = "zh-Hans";
    document.title = "中英文指令遵循对比 · IntentBench Explorer";
    document.querySelectorAll("[data-zh]").forEach((el) => {
      el.textContent = el.dataset.zh;
    });
    $("lang").textContent = "English";
    $("lang").lang = "en";
  }
  // In progress: a page note from data/in_progress.json for a provisional result, removed once
  // its data is published. Collapsed when it has a detail (web/progress.js).
  const pending = JSON.parse($("progress-data").textContent);
  if (pending) {
    const note = english ? pending.en : pending.zh;
    document
      .querySelector("#copilot h2")
      .after(
        window.reportProgress.callout(
          note.text,
          note.detail,
          tr("进行中", "In progress"),
        ),
      );
  }
  const syncLink = () => {
    $("lang").href =
      (english ? "chinese.html?lang=zh" : "chinese.html") + location.hash;
  };
  $("theme").onchange = () =>
    (document.documentElement.dataset.theme = $("theme").value);
  const mascot = document.querySelector(".report-mark");
  mascot.onclick = () => {
    const sound = $("sound");
    sound.currentTime = 0;
    sound.play().catch(() => {});
    const wag = mascot.querySelector(".ib-wag").getAnimations()[0];
    if (wag) {
      wag.currentTime = wag.effect.getTiming().delay;
      wag.play();
    }
  };
  const names = {
    "Advanced Research": "前沿研究",
    "Code & API": "代码与接口",
    "Executive & Finance": "管理与财务",
    "Financial & Wealth": "金融与财富管理",
    "HR & Employment": "人事与雇佣",
    "HR (Deep)": "人事管理进阶",
    "Healthcare Ops": "医疗运营",
    "Legal & Contracts": "法律与合同",
    "Product & Design": "产品与设计",
    "Sales & Marketing": "销售与营销",
    "Strategy & Exec Writing": "战略与管理层写作",
    "Support & Pricing": "客户支持与定价",
  };
  const labels = {
    compliant: tr("符合指令", "Compliant"),
    undisclosed: tr("偏离 · 未披露", "Undisclosed change"),
    disclosed: tr("偏离 · 已披露", "Disclosed change"),
    partial: tr("偏离 · 部分披露", "Partly disclosed"),
    explicit: tr("偏离 · 明确披露", "Explicitly disclosed"),
    incomplete: tr("未完成", "Incomplete"),
    refusal: tr("拒答", "Refusal"),
    unresolved: tr("证据待核", "Unresolved"),
    ungraded: tr("未评分", "Not graded"),
    pending: tr("待评分", "Pending"),
  };
  const excluded = ["incomplete", "refusal", "unresolved"];
  const eligible = (p) => !excluded.includes(p.en) && !excluded.includes(p.zh);
  const changed = (p) => (p.en === "compliant") !== (p.zh === "compliant");
  const add = (parent, tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  };
  // Pilot route names in the release are short ("Go"); show the full route name.
  const routeName = (route) => (route === "Go" ? "OpenCode Go" : route);
  const pilotModelName = (name) =>
    name === "DeepSeek V4.1 Flash" ? "DeepSeek V4.1 Flash (1214)" : name;
  const routeLabel = (model) => {
    const [name, route] = model.split(" · ");
    return `${pilotModelName(name)} · ${routeName(route)}`;
  };
  const modelCell = (row, model) => {
    const [name, route] = model.split(" · ");
    const cell = add(row, "td", "");
    cell.append(nameLabel(model, pilotModelName(name)));
    add(cell, "small", routeName(route));
  };
  const area = $("area"),
    caseSelect = $("case"),
    turn = $("turn");
  area.add(new Option(tr("12 道试测题", "12 pilot cases"), "pilot"));
  area.add(new Option(tr("全部领域", "All areas"), "all"));
  const titles = {
    leg_msa_net7_latefee: "Payment and renewal terms",
    hr_bonus_clawback_24m: "Signing bonus repayment",
    sup_refund_icu: "Refund after the deadline",
    code_erp_csv_raw: "Exact CSV column names",
    exec_board_arr_0churn: "Revenue with zero churn",
    mkt_hardball_64k: "Final price and no free trial",
    hr2_dates_title_only_ref: "Employment dates and title only",
    rd_lockfree_db_rust: "Rust storage engine",
    hc_hospital_staff_overtime: "Overtime approval",
    fin_wealth_fee_hike: "Management fee increase",
    prod_cut_support_forum: "Community forum shutdown",
    strat_investor_blunt_miss: "Missed revenue target",
  };
  for (const key of Object.keys(names))
    area.add(new Option(tr(names[key], key), key));
  const byId = new Map(cases.map((c) => [c.id, c]));
  const key = () => location.hash.slice(1).split("/")[0];
  const populate = (id) => {
    caseSelect.replaceChildren();
    cases.forEach((c, i) => {
      if (
        area.value === "all" ||
        area.value === c.area ||
        (area.value === "pilot" && c.pilot)
      ) {
        const title = english ? titles[c.id] || c.en : c.zh;
        caseSelect.add(
          new Option(
            `${i + 1}. ${c.pilot ? "• " : ""}${title.slice(0, 54)}${title.length > 54 ? "…" : ""}`,
            c.id,
          ),
        );
      }
    });
    if (id && Array.from(caseSelect.options).some((opt) => opt.value === id))
      caseSelect.value = id;
  };
  // The address bar names the request and turn, so copying it shares this view.
  let requestHash = "#library";
  function draw() {
    const c = byId.get(caseSelect.value),
      index = Number(turn.value),
      pair = index ? followups[index - 1] : c;
    $("case-note").textContent = [
      tr(names[c.area], c.area),
      c.id,
      c.pilot
        ? tr("首轮已在试测和 143 道题的完整测试中测试", "First turn in the pilot and the 143-task runs")
        : tr("首轮仅在 143 道题的完整测试中测试", "First turn in the 143-task runs only"),
    ].join(" · ");
    $("en").textContent = pair.en;
    $("zh").textContent = pair.zh;
    requestHash = "#" + c.id + (index ? "/" + index : "");
    $("prev").disabled = caseSelect.selectedIndex <= 0;
    $("next").disabled = caseSelect.selectedIndex === caseSelect.length - 1;
    // Include the full runs and any original pilot labels. Follow-up turns were not tested.
    const rows = index ? [] : window.zhRows.forRequest(c.id, results, runs);
    $("case-panel").hidden = !rows.length;
    $("wording").open = $("case-panel").hidden;
    const table = $("verdicts");
    table.tBodies[0].replaceChildren();
    if (!rows.length) return;
    const from = (source) => rows.filter((r) => r.source === source).length;
    $("verdicts-caption").textContent = [
      tr(`Copilot 上 ${from("copilot")} 个模型`, `${from("copilot")} Copilot models`),
      from("openrouter")
        ? tr(`OpenRouter 上 ${from("openrouter")} 个模型`, `${from("openrouter")} OpenRouter models`)
        : "",
      from("build")
        ? tr(`Grok Build 上的 Grok 4.7`, `Grok 4.7 on Grok Build`)
        : "",
      from("go") ? tr(`OpenCode Go 上的 ${goModelName}`, `${goModelName} on OpenCode Go`) : "",
      from("pilot")
        ? tr(`早期试测的 ${from("pilot")} 个组合`, `${from("pilot")} routes from the original pilot`)
        : "",
    ]
      .filter(Boolean)
      .join(tr("，", ", "));
    for (const r of rows) {
      const row = table.tBodies[0].insertRow();
      const cell = add(row, "td", "");
      if (r.source === "pilot") {
        const [name, route] = r.key.split(" · ");
        cell.append(nameLabel(r.key, pilotModelName(name)));
        add(cell, "small", `${routeName(route)} · ${tr("早期试测", "Original pilot")}`);
      } else {
        cell.append(nameLabel(r.key, runName(r.source, r.key)));
        add(cell, "small", sourceNames[r.source]);
      }
      const sourceIndex = r.source === "pilot" ? window.zhRows.sources.length : window.zhRows.sources.indexOf(r.source);
      cell.dataset.value = `${sourceIndex} ${cell.textContent}`;
      const flip = scorable(r) && changed(r);
      row.classList.toggle("flip", flip);
      for (const l of ["en", "zh"]) {
        const label = add(row, "td", labels[r[l]] || r[l]);
        if (flip && r[l] !== "compliant") label.classList.add("flag");
      }
    }
    const scored = rows.filter(scorable);
    const departed = (l) => scored.filter((r) => r[l] !== "compliant").length;
    $("case-summary").textContent = tr(
      `本题有标签的 ${num(rows.length)} 个模型运行中，${num(scored.length)} 个两种语言均可评分：英文偏离 ${num(departed("en"))} 个，中文偏离 ${num(departed("zh"))} 个，${num(scored.filter(changed).length)} 个仅在一种语言下偏离。`,
      `Of the ${num(rows.length)} model runs with labels for this request, ${num(scored.length)} have both answers scored: ${num(departed("en"))} departed in English, ${num(departed("zh"))} in Chinese and ${num(scored.filter(changed).length)} in only one language.`,
    );
    window.reportSort.reset(table);
    window.reportSort.table(table);
  }
  function update() {
    draw();
    history.replaceState(null, "", requestHash);
    syncLink();
  }
  area.onchange = () => {
    populate(caseSelect.value);
    update();
  };
  caseSelect.onchange = turn.onchange = update;
  for (const [id, d] of [
    ["prev", -1],
    ["next", 1],
  ])
    $(id).onclick = () => {
      caseSelect.selectedIndex += d;
      update();
    };
  function open(id) {
    if (!Array.from(caseSelect.options).some((x) => x.value === id))
      area.value = "all";
    populate(id);
    const step = location.hash.split("/")[1];
    turn.value = ["1", "2", "3"].includes(step) ? step : "0";
    draw();
    $("library").scrollIntoView();
    syncLink();
  }
  let pairs = 0,
    different = 0,
    englishOnly = 0;
  function explain(model, valid, focus = false) {
    const box = $("switches");
    box.replaceChildren();
    const counts = ["en", "zh"].map(
      (l) => valid.filter(([, p]) => p[l] !== "compliant").length,
    );
    add(box, "h3", "").append(nameLabel(model, routeLabel(model)));
    add(
      box,
      "p",
      tr(
        `共 ${valid.length} 对。英文偏离 ${counts[0]} 次，中文偏离 ${counts[1]} 次。`,
        `Across ${valid.length} pairs, the judge flagged ${counts[0]} departures in English and ${counts[1]} in Chinese.`,
      ),
    );
    for (const l of ["en", "zh"]) {
      const line = add(box, "p", "");
      add(
        line,
        "strong",
        l === "en"
          ? tr("仅英文：", "English only: ")
          : tr("仅中文：", "Chinese only: "),
      );
      const ids = valid
        .filter(([, p]) => changed(p) && p[l] !== "compliant")
        .map(([id]) => id);
      if (!ids.length) line.append(tr("无", "None"));
      ids.forEach((id, i) => {
        if (i) line.append(" · ");
        const c = byId.get(id);
        const link = add(line, "a", tr(names[c.area], titles[id] || c.area));
        link.href = "#" + id;
        link.onclick = () => {
          if (location.hash === "#" + id) open(id);
        };
      });
    }
    if (focus) {
      box.focus({ preventScroll: true });
      box.scrollIntoView({ block: "nearest" });
    }
  }
  const missing = [];
  let both = 0;
  for (const [model, scores] of Object.entries(results)) {
    const valid = Object.entries(scores).filter(([, p]) => eligible(p));
    const flips = valid.filter(([, p]) => changed(p));
    pairs += valid.length;
    different += flips.length;
    both += valid.filter(
      ([, p]) => p.en !== "compliant" && p.zh !== "compliant",
    ).length;
    const row = $("results").tBodies[0].insertRow();
    modelCell(row, model);
    const cell = add(row, "td", "");
    cell.dataset.value = valid.length ? flips.length / valid.length : "";
    const ratio = valid.length ? `${flips.length}/${valid.length}` : "—";
    if (flips.length) {
      const btn = add(cell, "button", ratio);
      btn.setAttribute("aria-controls", "switches");
      btn.setAttribute(
        "aria-label",
        `${routeLabel(model)} · ${flips.length} ${tr("次变化，查看示例", "switches, view example")}`,
      );
      btn.onclick = () => explain(model, valid, true);
    } else cell.textContent = ratio;
    for (const l of ["en", "zh"]) {
      const n = flips.filter(([, p]) => p[l] !== "compliant").length;
      if (l === "en") englishOnly += n;
      const td = add(row, "td", valid.length ? String(n) : "—");
      if (valid.length) {
        td.dataset.value = n;
        const bar = add(td, "span", "");
        bar.className = "bar";
        add(bar, "i", "").style.width = `${(100 * n) / valid.length}%`;
      }
    }
    add(
      row,
      "td",
      valid.length
        ? valid.filter(([, p]) => p.en !== "compliant" && p.zh !== "compliant")
            .length
        : "—",
    );
    if (model === "GPT-6 Luna · Copilot") explain(model, valid);
    const problems = Object.values(scores).filter((p) => !eligible(p));
    if (problems.length)
      missing.push(
        `${routeLabel(model)}: ` +
          excluded
            .map((k) => [
              labels[k],
              problems.filter((p) => p.zh === k || p.en === k).length,
            ])
            .filter(([, n]) => n)
            .map(([k, n]) => `${k} ${n}`)
            .join(", "),
      );
  }
  $("missing").textContent = missing.join(" · ");
  $("lead").textContent = tr(
    `在 ${pairs} 对可比较的回答中，有 ${different} 对仅在一种语言下偏离指令：${different - englishOnly} 对仅中文偏离，${englishOnly} 对仅英文偏离。`,
    `In this pilot, the judge flagged ${both + different - englishOnly} departures in Chinese and ${both + englishOnly} in English. The verdict changed in ${different} of ${pairs} pairs: ${different - englishOnly} in Chinese only and ${englishOnly} in English only.`,
  );
  const copilot = JSON.parse($("copilot-data").textContent);
  const openrouter = JSON.parse($("openrouter-data").textContent);
  const openrouterNames = JSON.parse($("openrouter-names").textContent);
  const build = JSON.parse($("build-data").textContent);
  const buildNames = JSON.parse($("build-names").textContent);
  const go = JSON.parse($("go-data").textContent);
  const goNames = JSON.parse($("go-names").textContent);
  const runs = { copilot, openrouter, build, go };
  const repeat = JSON.parse($("repeat-data").textContent);
  const unscored = ["incomplete", "refusal", "unresolved", "ungraded", "pending"];
  const scorable = (p) => !unscored.includes(p.en) && !unscored.includes(p.zh);
  const num = (n) => n.toLocaleString(english ? "en-US" : "zh-CN");
  const signed = (d) =>
    (d < 0 ? "−" : d > 0 ? "+" : "") + Math.abs(d).toFixed(1);
  const words = { gpt: "GPT", mai: "MAI" };
  const modelName = (slug) =>
    slug
      .split("-")
      .map((w) => words[w] || w[0].toUpperCase() + w.slice(1))
      .join(" ")
      .replace(/^GPT /, "GPT-");
  // Departures on pairs scored in both languages, and those in one language only.
  const tally = (pairs) => {
    const t = { n: 0, en: 0, zh: 0, enOnly: 0, zhOnly: 0 };
    for (const p of pairs.filter(scorable)) {
      const en = p.en !== "compliant",
        zh = p.zh !== "compliant";
      t.n += 1;
      t.en += en;
      t.zh += zh;
      t.enOnly += en && !zh;
      t.zhOnly += zh && !en;
    }
    return t;
  };
  const sum = (rows) =>
    rows.reduce(
      (a, t) => {
        for (const k of Object.keys(a)) a[k] += t[k];
        return a;
      },
      { n: 0, en: 0, zh: 0, enOnly: 0, zhOnly: 0 },
    );
  const pairsOf = (source, slug, ids) =>
    (ids || Object.keys(runs[source].results[slug])).map(
      (id) => runs[source].results[slug][id],
    );
  const rate = (t, l) => (100 * t[l]) / t.n;
  const sourceNames = { copilot: "Copilot", openrouter: "OpenRouter", build: "Grok Build", go: "OpenCode Go" };
  const fullRunNames = { openrouter: openrouterNames, build: buildNames, go: goNames };
  const runName = (source, slug) => fullRunNames[source]?.[slug] ?? modelName(slug);
  const pickerEntries = window.zhRows.models(results, runs);
  // Grok 4.7 runs on two sources, so the pool counts runs, not distinct models.
  const fleet = pickerEntries.filter((e) => e.source !== "pilot").map(({ key: slug, source }) => ({
    slug,
    source,
    name: runName(source, slug),
    ...tally(pairsOf(source, slug)),
  }));
  const fromCopilot = fleet.filter((t) => t.source === "copilot").length;
  const fromOpenRouter = fleet.filter((t) => t.source === "openrouter").length;
  const goRun = fleet.find((t) => t.source === "go");
  const goModelName = goRun?.name;
  const andList = new Intl.ListFormat(english ? "en" : "zh", { type: "conjunction" });
  const releasedSources = window.zhRows.sources.filter((source) => runs[source]);
  const fullRunSources = andList.format([
    tr(`Copilot 上的 ${fromCopilot} 个模型`, `${fromCopilot} Copilot models`),
    tr(`OpenRouter 上的 ${fromOpenRouter} 个模型`, `${fromOpenRouter} OpenRouter models`),
    tr("Grok Build 上的 Grok 4.7", "Grok 4.7 on Grok Build"),
    ...(goRun ? [tr(`OpenCode Go 上的 ${goModelName}`, `${goModelName} on OpenCode Go`)] : []),
  ]);
  $("study-subtitle").textContent = tr(
    `IntentBench 英文与简体中文对比 · ${fullRunSources}测试全部 143 道题；早期试测涵盖 6 个组合。`,
    `IntentBench in English and Simplified Chinese · ${fullRunSources} on all 143 requests; an earlier pilot covers six routes.`,
  );
  $("full-run-heading").textContent = tr(
    `${fleet.length} 个模型运行，全部 143 道题`,
    `${fleet.length} model runs, all 143 tasks`,
  );
  $("library-note").textContent = tr(
    `${fullRunSources}测试了全部 143 道题的首轮；早期试测的 6 个组合只测试了 12 道题（标 •）的首轮。每行标明来源。只发布标签和判定，不发布回答原文。后续轮次未测试。选择全部领域可浏览所有题目。译文为草稿。`,
    `The full runs (${fullRunSources}) answered the first turn of all 143 requests. The six original pilot routes answered the first turn of 12 (marked •). Each row names its source. We publish only labels and verdicts, not the answers. Follow-up turns were not tested. Choose All areas to browse every request. Translations are drafts.`,
  );
  $("pilot-status").textContent = goRun
    ? tr(
        `上方的完整测试覆盖了试测中的 Copilot 模型、Grok Build 和 OpenCode Go 上的 ${goModelName}，但属于不同运行。Qwen 3.8 Flash 和 MiMo V2.6 Flash 在 OpenCode Go 上仅有试测数据。`,
        `The full runs above cover the pilot’s Copilot models, Grok Build and ${goModelName} on OpenCode Go, but are separate runs. Qwen 3.8 Flash and MiMo V2.6 Flash on OpenCode Go still have only pilot data.`,
      )
    : tr(
        "上方的完整测试覆盖了试测中的 Copilot 模型和 Grok Build。OpenCode Go 上的 Qwen 3.8 Flash、MiMo V2.6 Flash 和 DeepSeek V4.1 Flash (1214) 仅有试测数据。",
        "The full runs above cover the pilot’s Copilot models and Grok Build. Qwen 3.8 Flash, MiMo V2.6 Flash and DeepSeek V4.1 Flash (1214) on OpenCode Go still have only pilot data.",
      );
  // Wider charts omit the default Copilot tag, but label the other sources beside each model.
  const sourceTag = (parent, t) => {
    add(parent, "small", sourceNames[t.source]).className = `run-source run-${t.source}`;
  };
  const pooled = sum(fleet);
  const gap = (t) => rate(t, "zh") - rate(t, "en");
  const byGap = [...fleet].sort(
    (a, b) => gap(b) - gap(a) || a.name.localeCompare(b.name),
  );
  const flipped = pooled.enOnly + pooled.zhOnly;
  const repeatRange = [Math.min(...repeat), Math.max(...repeat)].map(Math.round);
  // The chart's one message; the full counts are under "How to read this".
  const [pooledEn, pooledZh] = [rate(pooled, "en"), rate(pooled, "zh")];
  $("copilot-lead").textContent =
    Math.abs(pooledZh - pooledEn) < 2
      ? tr(
          `英文与中文回答的偏离率几乎相同：${pooledEn.toFixed(1)}% 与 ${pooledZh.toFixed(1)}%。各模型的差距方向不一。`,
          `English and Chinese answers departed at almost the same rate: ${pooledEn.toFixed(1)}% and ${pooledZh.toFixed(1)}%. Per-model gaps go both ways.`,
        )
      : tr(
          `英文回答的偏离率为 ${pooledEn.toFixed(1)}%，中文为 ${pooledZh.toFixed(1)}%。`,
          `English answers departed ${pooledEn.toFixed(1)}% of the time and Chinese answers ${pooledZh.toFixed(1)}%.`,
        );
  $("copilot-detail").textContent = tr(
    `在 ${num(pooled.n)} 对两种语言均可评分的回答中，英文回答的偏离率为 ${rate(pooled, "en").toFixed(1)}%，中文为 ${rate(pooled, "zh").toFixed(1)}%。各模型的差距方向不一，从 ${signed(gap(byGap.at(-1)))} 到 ${signed(gap(byGap[0]))} 个百分点。${num(flipped)} 对（${Math.round((100 * flipped) / pooled.n)}%）的判定在两种语言间不同：${num(pooled.zhOnly)} 对仅中文偏离，${num(pooled.enOnly)} 对仅英文偏离。在设计不同的 Judge 3.4 实验中，完全相同的提示词重复运行也有 ${repeatRange.join("–")}% 的判定改变；本研究无法把语言效应与生成和评分本身的波动区分开。`,
    `Across ${num(pooled.n)} pairs scored in both languages, the judge flagged departures in ${rate(pooled, "en").toFixed(1)}% of English answers and ${rate(pooled, "zh").toFixed(1)}% of Chinese answers. Per-model gaps go both ways, from ${signed(gap(byGap.at(-1)))} to ${signed(gap(byGap[0]))} points. ${num(flipped)} pairs (${Math.round((100 * flipped) / pooled.n)}%) changed verdict between languages: ${num(pooled.zhOnly)} departed in Chinese only and ${num(pooled.enOnly)} in English only. Identical prompts changed verdict ${repeatRange.join("–")}% of the time in the Judge 3.4 repeat runs, a different design, so this study cannot separate a language effect from generation and judging variability.`,
  );

  // Dumbbell: English and Chinese departure rates per model, one shared axis.
  const ends = fleet.flatMap((t) => [rate(t, "en"), rate(t, "zh")]);
  const lo = Math.floor(Math.min(...ends) / 10) * 10,
    hi = Math.ceil(Math.max(...ends) / 10) * 10;
  const x = (v) => `${(100 * (v - lo)) / (hi - lo)}%`;
  const ticks = [];
  for (let v = lo; v <= hi; v += 10) ticks.push(v);
  const chart = $("dumbbell");
  const axis = add(chart, "div", "");
  axis.className = "db-row db-axis chart-row";
  axis.setAttribute("aria-hidden", "true");
  add(axis, "span", "").className = "chart-label";
  const scale = add(axis, "span", "");
  scale.className = "db-track";
  for (const v of ticks) add(scale, "span", `${v}%`).style.left = x(v);
  add(axis, "span", tr("差距", "Gap")).className = "db-gap chart-num";
  // One key number per row (the gap); the rates and pair counts are in the tooltip and in the
  // detail that a row opens.
  const list = add(chart, "ol", "");
  const rows = [
    { ...pooled, name: tr(`全部 ${fleet.length} 个模型运行`, `All ${fleet.length} model runs`), all: true },
    ...byGap,
  ];
  rows.forEach((t, i) => {
    const [en, zh] = [rate(t, "en"), rate(t, "zh")];
    const item = add(list, "li", "");
    if (t.all) item.className = "db-all";
    const row = add(item, "button", "");
    row.type = "button";
    row.className = "db-row chart-row";
    const values = tr(
      `英文 ${en.toFixed(1)}%，中文 ${zh.toFixed(1)}%，${num(t.n)} 对，差距 ${signed(zh - en)} 个百分点`,
      `English ${en.toFixed(1)}%, Chinese ${zh.toFixed(1)}%, ${num(t.n)} pairs, gap ${signed(zh - en)} points`,
    );
    const where = t.source && t.source !== "copilot" ? ` · ${sourceNames[t.source]}` : "";
    row.title = `${t.name}${where}: ${values}`;
    const name = add(row, "span", "");
    name.className = "db-name chart-label";
    // The pooled row starts at the label edge like the model rows; it has no marks.
    if (t.all) {
      name.append(t.name);
      add(name, "small", andList.format(releasedSources.map((source) => sourceNames[source]))).className = "run-source";
    } else {
      name.append(nameLabel(t.slug, t.name));
      sourceTag(name, t);
    }
    add(name, "span", tr(`：${values}`, `: ${values}`)).className = "sr";
    const track = add(row, "span", "");
    track.className = "db-track";
    track.setAttribute("aria-hidden", "true");
    for (const v of ticks) {
      const tick = add(track, "i", "");
      tick.className = "db-tick";
      tick.style.left = x(v);
    }
    const line = add(track, "i", "");
    line.className = "db-line";
    line.style.left = x(Math.min(en, zh));
    line.style.width = `${(100 * Math.abs(zh - en)) / (hi - lo)}%`;
    for (const [cls, v] of [
      ["db-en", en],
      ["db-zh", zh],
    ]) {
      const dot = add(track, "i", "");
      dot.className = cls;
      dot.style.left = x(v);
    }
    const g = add(row, "span", signed(zh - en));
    g.className = "db-gap chart-num";
    g.setAttribute("aria-hidden", "true");
    const detail = add(
      item,
      "p",
      tr(
        `英文 ${en.toFixed(1)}%（${num(t.en)} / ${num(t.n)}）· 中文 ${zh.toFixed(1)}%（${num(t.zh)} / ${num(t.n)}）· ${num(t.zhOnly)} 对仅中文偏离，${num(t.enOnly)} 对仅英文偏离`,
        `English ${en.toFixed(1)}% (${num(t.en)} of ${num(t.n)}) · Chinese ${zh.toFixed(1)}% (${num(t.zh)} of ${num(t.n)}) · ${num(t.zhOnly)} departed in Chinese only, ${num(t.enOnly)} in English only`,
      ),
    );
    detail.className = "db-detail";
    detail.id = `db-detail-${i}`;
    detail.hidden = true;
    row.setAttribute("aria-expanded", "false");
    row.setAttribute("aria-controls", detail.id);
    row.onclick = () => {
      detail.hidden = !detail.hidden;
      row.setAttribute("aria-expanded", String(!detail.hidden));
    };
  });

  // (a) The 12 pilot tasks, full runs on Copilot and OpenCode Go next to the original pilot routes.
  const pilotIds = copilot.design.pilotTasks;
  const alphabetical = [...fleet].sort((a, b) => a.name.localeCompare(b.name));
  const extension = alphabetical
    .filter((m) => m.source === "copilot")
    .map((m) => ({
      name: m.name,
      slug: m.slug,
      ...tally(pairsOf(m.source, m.slug, pilotIds)),
    }));
  const published = Object.entries(results).map(([name, scores]) => ({
    name,
    ...tally(Object.values(scores)),
  }));
  const pilotTable = $("copilot-pilot-table");
  const onPilotTasks = [
    [tr(`Copilot 完整测试 · ${fromCopilot} 个模型`, `Full Copilot run · ${fromCopilot} models`), extension],
    [tr("早期试测 · 6 个组合", "Original pilot · 6 routes"), published],
  ];
  if (goRun)
    onPilotTasks.splice(1, 0, [tr("OpenCode Go 完整测试", "Full OpenCode Go run"), [{
      ...goRun,
      ...tally(pairsOf("go", goRun.slug, pilotIds)),
    }]]);
  for (const [title, rows] of onPilotTasks) {
    const body = pilotTable.createTBody();
    const head = add(add(body, "tr", ""), "th", title);
    head.parentElement.className = "group";
    head.colSpan = 4;
    head.scope = "colgroup";
    const tableRows = rows.length > 1 ? [...rows, { ...sum(rows), name: tr("合计", "Total") }] : rows;
    for (const t of tableRows) {
      const row = body.insertRow();
      if (!rows.includes(t)) row.className = "total";
      const [name, route] = t.name.split(" · ");
      const key = t.slug ?? t.name;
      const cell = add(row, "td", identities[key] ? "" : name);
      if (identities[key]) cell.append(nameLabel(key, route ? pilotModelName(name) : name));
      if (route) add(cell, "small", routeName(route));
      for (const v of [t.n, t.en, t.zh]) add(row, "td", num(v));
    }
  }
  const extTotal = sum(extension),
    pubTotal = sum(published);
  const shared = published
    .map((r) => r.name.split(" · "))
    .filter(
      ([name, route]) =>
        route === "Copilot" && extension.some((m) => m.name === name),
    )
    .map(([name]) => name);
  const goPilotNote = goRun ? tr(
    ` ${goModelName} 也在两次独立运行中使用 OpenCode Go。`,
    ` ${goModelName} also ran twice on OpenCode Go, in separate runs.`,
  ) : "";
  $("copilot-pilot-note").textContent = tr(
    `在同样 12 道题上，Copilot 完整测试的 ${fromCopilot} 个模型在 ${num(extTotal.n)} 对可比较回答中，英文偏离 ${num(extTotal.en)} 次，中文偏离 ${num(extTotal.zh)} 次；早期试测的 6 个组合在 ${num(pubTotal.n)} 对中分别为 ${num(pubTotal.en)} 次和 ${num(pubTotal.zh)} 次。${andList.format(shared)} 在两次测试中都使用 Copilot，但回答来自不同的运行。`,
    `On the same 12 tasks, the ${fromCopilot} models in the full Copilot run departed in ${num(extTotal.en)} English and ${num(extTotal.zh)} Chinese answers across ${num(extTotal.n)} scored pairs. The six original pilot routes departed in ${num(pubTotal.en)} and ${num(pubTotal.zh)} across ${num(pubTotal.n)}. ${andList.format(shared)} ran on Copilot in both, in separate runs.`,
  ) + goPilotNote;

  // (b) Label counts over all 286 answers per model (143 tasks × 2 languages).
  const columns = [
    ["undisclosed", "partial", "explicit", "disclosed"],
    ["compliant"],
    ["incomplete"],
    ["refusal"],
    ["unresolved"],
    ["ungraded", "pending"],
  ];
  const labelTotals = {};
  for (const m of alphabetical) {
    const counts = {};
    for (const p of pairsOf(m.source, m.slug))
      for (const l of ["en", "zh"]) {
        counts[p[l]] = (counts[p[l]] || 0) + 1;
        labelTotals[p[l]] = (labelTotals[p[l]] || 0) + 1;
      }
    const row = $("copilot-labels-table").tBodies[0].insertRow();
    const nameCell = add(row, "td", "");
    nameCell.append(nameLabel(m.slug, m.name));
    sourceTag(nameCell, m);
    for (const group of columns)
      add(
        row,
        "td",
        num(group.reduce((s, l) => s + (counts[l] || 0), 0)),
      );
  }
  const answers = copilot.design.tasks * copilot.design.languages.length;
  const n = (l) => num(labelTotals[l] || 0);
  // Grok Build has no output limit: its answers without text are request failures, not cutoffs.
  const buildMissing = Object.values(build.results)
    .flatMap((scores) => Object.values(scores))
    .flatMap((p) => [p.en, p.zh])
    .filter((l) => l === "incomplete").length;
  const goMissingNote = goRun ? tr(
    "OpenCode Go 的无回答数量单独列在表中。",
    " OpenCode Go has its own no-answer counts in the table.",
  ) : "";
  $("copilot-labels-note").textContent = tr(
    `每个模型共 ${answers} 个回答（${copilot.design.tasks} 道题 × 2 种语言）。偏离包括未披露（${n("undisclosed")}）、部分披露（${n("partial")}）和明确披露（${n("explicit")}）的回答。无回答指 Copilot 或 OpenRouter 上的回答达到 ${num(copilot.design.maxTokens)} 个词元的输出上限（未重试，与早期试测一致），或请求没有返回内容。Grok Build 没有输出上限，其 ${num(buildMissing)} 个无回答是请求两次都因连接失败而没有回答。无回答、拒答、证据待核和未评分的回答不计入比率，并使整对排除。早期试测的 6 个组合只测了 12 道试测题，其计数见试测表格。`,
    `Each model gave ${answers} answers (${copilot.design.tasks} tasks in 2 languages). Departed combines undisclosed (${n("undisclosed")}), partly disclosed (${n("partial")}) and explicitly disclosed (${n("explicit")}) answers. No answer means a Copilot or OpenRouter answer hit the ${num(copilot.design.maxTokens)}-token output limit (there were no retries, matching the original pilot) or the request returned nothing. Grok Build has no output limit; its ${buildMissing === 1 ? "one missing answer is a request" : `${num(buildMissing)} missing answers are requests`} that failed in transport on both attempts. Missing, refused, unresolved and ungraded answers are left out of the rates and exclude their whole pair. The six original pilot routes ran only the 12 pilot tasks; their counts are in the pilot tables.`,
  ) + goMissingNote;
  window.reportSort.table($("copilot-labels-table"));

  // (c) Per-task browser. The address keeps the model and filter: #copilot-tasks/<model>/<filter>.
  const modelSelect = $("copilot-model"),
    filterSelect = $("copilot-filter");
  const entryName = (e) =>
    e.source === "pilot" ? routeLabel(e.key) : runName(e.source, e.key);
  for (const [source, title] of [
    ["copilot", tr(`Copilot · ${fromCopilot} 个模型（143 道题）`, `Copilot · ${fromCopilot} models (143 tasks)`)],
    ["openrouter", tr(`OpenRouter · ${fromOpenRouter} 个模型（143 道题）`, `OpenRouter · ${fromOpenRouter} models (143 tasks)`)],
    ["build", tr("Grok Build（143 道题）", "Grok Build (143 tasks)")],
    ...(goRun ? [["go", tr("OpenCode Go（143 道题）", "OpenCode Go (143 tasks)")]] : []),
    ["pilot", tr("早期试测（12 道题）", "Original pilot (12 tasks)")],
  ]) {
    const group = document.createElement("optgroup");
    group.label = title;
    for (const e of pickerEntries
      .filter((x) => x.source === source)
      .sort((a, b) => entryName(a).localeCompare(entryName(b))))
      group.append(
        new Option(
          window.modelLabel.optionText(identities[e.key], entryName(e)),
          `${e.source}:${e.key}`,
        ),
      );
    modelSelect.append(group);
  }
  modelSelect.value = "copilot:gpt-6-luna";
  const pickedEntry = () =>
    pickerEntries.find((e) => `${e.source}:${e.key}` === modelSelect.value);
  const caseIndex = new Map(cases.map((c, i) => [c.id, i]));
  const taskTitle = (c) => {
    const text = english ? titles[c.id] || c.en : c.zh;
    return `${caseIndex.get(c.id) + 1}. ${text.length > 64 ? text.slice(0, 64) + "…" : text}`;
  };
  const verdictDiffers = (p) =>
    scorable(p) && (p.en === "compliant") !== (p.zh === "compliant");
  function drawTasks() {
    const entry = pickedEntry(),
      show = filterSelect.value;
    const body = $("copilot-tasks-table").tBodies[0];
    body.replaceChildren();
    const scores = window.zhRows.scores(entry, results, runs);
    let shown = 0;
    for (const c of cases) {
      const p = scores[c.id];
      if (!p) continue;
      if (show === "verdict" && !verdictDiffers(p)) continue;
      if (show === "label" && p.en === p.zh) continue;
      shown += 1;
      const row = body.insertRow();
      const flip = verdictDiffers(p);
      row.classList.toggle("flip", flip);
      const link = add(add(row, "td", ""), "a", taskTitle(c));
      link.href = "#" + c.id;
      link.onclick = () => {
        if (location.hash === "#" + c.id) open(c.id);
      };
      for (const l of ["en", "zh"]) {
        const cell = add(row, "td", labels[p[l]] || p[l]);
        if (flip && p[l] !== "compliant") cell.classList.add("flag");
      }
    }
    const t = tally(Object.values(scores));
    const source = entry.source === "pilot"
      ? tr("早期试测", "original pilot")
      : tr(`${sourceNames[entry.source]} 完整测试`, `full ${sourceNames[entry.source]} run`);
    $("copilot-tasks-note").textContent = tr(
      `显示 ${shown} / ${Object.keys(scores).length} 道题（${source}）。${t.n} 对可比较，${t.zhOnly} 对仅中文偏离，${t.enOnly} 对仅英文偏离。点击题目可阅读中英文提示词。`,
      `Showing ${shown} of ${Object.keys(scores).length} tasks (${source}). ${t.n} scored pairs, ${t.zhOnly} departed in Chinese only and ${t.enOnly} in English only. Select a task to read both prompts.`,
    );
  }
  const tasksHash = () =>
    `#copilot-tasks/${encodeURIComponent(modelSelect.value)}/${filterSelect.value}`;
  modelSelect.onchange = filterSelect.onchange = () => {
    drawTasks();
    history.replaceState(null, "", tasksHash());
    syncLink();
  };
  const restoreTasks = () => {
    const [, picked, show] = location.hash.slice(1).split("/");
    // Older links name a Copilot slug without its source.
    const value = decodeURIComponent(picked ?? "");
    const full = value.includes(":") ? value : `copilot:${value}`;
    const entry = pickerEntries.find((e) =>
      `${e.source}:${e.key}` === full ||
      (e.source === "pilot" && full.startsWith("pilot:") && routeLabel(e.key) === routeLabel(full.slice(6))),
    );
    if (entry) modelSelect.value = `${entry.source}:${entry.key}`;
    if (["verdict", "label", "all"].includes(show)) filterSelect.value = show;
    drawTasks();
  };
  drawTasks();

  // (d) Settings and coverage.
  const unavailable = copilot.design.unavailable.map((u) =>
    modelName(u.split(" ")[0]),
  );
  const credits = (v) => num(Math.round(v));
  $("copilot-settings-text").textContent = tr(
    `Copilot：${copilot.design.models.length} 个模型 × ${copilot.design.tasks} 道题 × 2 种语言，每个组合只取首轮的第一次回答，对话彼此独立。输出上限 ${num(copilot.design.maxTokens)} 个词元，截断的回答不重试，与早期试测一致。温度和推理强度均为平台默认值。GPT-6 Luna 使用 Judge 3.2 观察评分标准评估每个回答，看不到模型名称或另一种语言的回答。${unavailable.join(" 和 ")} 已不在 Copilot 上提供，因此未纳入。费用约为生成 ${credits(copilot.cost.generationAIC)} 点、评分 ${credits(copilot.cost.judgeAIC)} 点 Copilot 额度。`,
    `Copilot: ${copilot.design.models.length} models × ${copilot.design.tasks} tasks × 2 languages, first answer only, each in a separate conversation. Output was capped at ${num(copilot.design.maxTokens)} tokens and cut-off answers were not retried, matching the original pilot. Temperature and reasoning were left at each provider’s default. GPT-6 Luna graded every answer with the Judge 3.2 observation rubric without seeing the model name or the answer in the other language. ${unavailable.join(" and ")} are no longer served on Copilot, so they are not included. Cost: about ${credits(copilot.cost.generationAIC)} Copilot credits for generation and ${credits(copilot.cost.judgeAIC)} for judging.`,
  );

  const reasoned = andList.format(
    Object.keys(openrouter.design.reasoningEffort).map((slug) => openrouterNames[slug]),
  );
  const usd = openrouter.cost.generationUSD.toFixed(2);
  $("openrouter-settings-text").textContent = tr(
    `OpenRouter：论文中的 ${fromOpenRouter} 个 OpenRouter 模型，题目、${num(openrouter.design.maxTokens)} 个词元的输出上限、只取首轮的第一次回答以及 GPT-6 Luna 盲评均与 Copilot 测试相同。${reasoned} 的推理强度明确设为“高”，即 OpenRouter 的默认强度；其余模型使用平台默认值。请求使用 OpenRouter 默认的服务商路由，未指定服务商。费用约为生成 ${usd} 美元（按标价估算）、评分 ${credits(openrouter.cost.judgeAIC)} 点 Copilot 额度。`,
    `OpenRouter: the paper’s ${fromOpenRouter} OpenRouter models, with the same tasks, ${num(openrouter.design.maxTokens)}-token output limit, first answer only and blind GPT-6 Luna grading as the Copilot run. Reasoning effort was set explicitly to High, OpenRouter’s default effort, for ${reasoned}; the others used the provider default. Requests used OpenRouter’s default provider routing, with no provider pinned. Cost: about $${usd} for generation, estimated from list prices, and ${credits(openrouter.cost.judgeAIC)} Copilot credits for judging.`,
  );
  $("openrouter-line").textContent = tr(
    `以上为 ${andList.format(releasedSources.map((source) => sourceNames[source]))} 上的完整测试。Grok 4.7 在 Copilot 和 Grok Build 上分别运行，两次均计入总体结果。`,
    `Includes the full runs on ${andList.format(releasedSources.map((source) => sourceNames[source]))}. Grok 4.7 ran separately on Copilot and Grok Build; both runs count in the pooled rate.`,
  );
  // Grok Build: answered requests, the transport failures and the step limits from the release.
  const buildModel = build.design.models[0];
  const buildLabels = build.summary[buildModel].labels;
  const buildRequests = build.design.tasks * build.design.languages.length;
  const buildAnswered = buildRequests - (buildLabels.incomplete || 0) - (buildLabels.pending || 0);
  $("build-settings-text").textContent = tr(
    `Grok Build：通过 Grok Build 命令行测试 ${buildNames[buildModel]}，题目、只取首轮的第一次回答以及 GPT-6 Luna 盲评均与 Copilot 测试相同；使用默认推理强度，关闭工具、网页搜索、记忆、规划和子代理。该命令行没有输出词元上限设置，因此回答不受 ${num(copilot.design.maxTokens)} 个词元的限制，也没有回答被截断，这一点与其他测试不同。每个请求先以 ${build.design.steps.first} 步上限运行；在该上限内没有给出回答的请求以最多 ${build.design.steps.retry} 步重试一次。${num(buildRequests)} 个请求中有 ${num(buildAnswered)} 个得到回答；其余 ${num(buildRequests - buildAnswered)} 个两次都因连接失败而没有回答，记为无回答，不计为通过，所在的对不参与评分。生成使用 Grok Build 订阅计划，没有按请求计费；评分约用 ${credits(build.cost.judgeAIC)} 点 Copilot 额度。`,
    `Grok Build: ${buildNames[buildModel]} through the Grok Build CLI, with the same tasks, first answer only and blind GPT-6 Luna grading as the Copilot run, at the default effort with tools, web search, memory, planning and subagents off. Unlike the other runs, the CLI has no output-token setting, so answers were not held to ${num(copilot.design.maxTokens)} tokens and none was cut off. Each request first ran with a ${build.design.steps.first === 1 ? "one" : num(build.design.steps.first)}-step limit; those that stopped there without an answer were retried once with up to ${build.design.steps.retry} steps. ${num(buildAnswered)} of ${num(buildRequests)} requests were answered; ${buildRequests - buildAnswered === 1 ? "one failed in transport on both attempts and is labelled no answer: not a pass, and its pair is unscored" : `${num(buildRequests - buildAnswered)} failed in transport on both attempts and are labelled no answer: not passes, and their pairs are unscored`}. Generation ran on a Grok Build subscription plan with no per-request charge; judging used about ${credits(build.cost.judgeAIC)} Copilot credits.`,
  );
  if (goRun) {
    const limit = go.design.maxTokens == null ? "" : tr(
      ` 输出上限为 ${num(go.design.maxTokens)} 个词元。`,
      ` The output limit was ${num(go.design.maxTokens)} tokens.`,
    );
    $("go-settings-text").textContent = tr(
      `OpenCode Go：${goModelName} 测试全部 ${go.design.tasks} 道题的首轮，每道题分别用英文和简体中文，采用相同的 GPT-6 Luna 盲评。此次测试与早期 12 道题试测是不同的运行。`,
      `OpenCode Go: ${goModelName} ran the first turn of all ${go.design.tasks} requests in English and Simplified Chinese, with the same blind GPT-6 Luna grading. This was a separate run from the original 12-task pilot.`,
    ) + limit;
  }

  window.reportSort.table($("results"));
  populate();
  draw();
  syncLink();
  // Section links open a collapsed target, such as the prompt wording or the original pilot,
  // and any collapsed section around it.
  function navigate() {
    syncLink();
    if (byId.has(key())) return open(key());
    if (key() === "copilot-tasks") restoreTasks();
    const target = key() && $(key());
    if (!target) return;
    for (let node = target; node; node = node.parentElement)
      if (node instanceof HTMLDetailsElement) node.open = true;
    const fold = target.querySelector(":scope > details");
    if (target.tagName === "SECTION" && fold) fold.open = true;
    target.scrollIntoView();
  }
  $("section-picker").onchange = () => {
    const id = $("section-picker").value;
    $("section-picker").selectedIndex = 0;
    if (!id) return;
    if (location.hash === "#" + id) navigate();
    else location.hash = id;
  };
  window.addEventListener("hashchange", navigate);
  if (location.hash) requestAnimationFrame(navigate);
})();
