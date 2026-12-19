(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { cases, results, followups } = JSON.parse($("zh-data").textContent);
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
  // In progress: a page note from data/in_progress.json, removed once its data is published.
  const pending = JSON.parse($("progress-data").textContent);
  if (pending) {
    const note = english ? pending.en : pending.zh;
    document
      .querySelector("#pilot h2")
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
    incomplete: tr("未完成", "Incomplete"),
    refusal: tr("拒答", "Refusal"),
    unresolved: tr("证据待核", "Unresolved"),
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
  const modelCell = (row, model) => {
    const [name, route] = model.split(" · ");
    const cell = add(row, "td", name);
    add(cell, "small", route);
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
        ? tr("已试测首轮", "First turn tested")
        : tr("仅译稿 · 未试测", "Draft only · not tested"),
    ].join(" · ");
    $("en").textContent = pair.en;
    $("zh").textContent = pair.zh;
    requestHash = "#" + c.id + (index ? "/" + index : "");
    $("prev").disabled = caseSelect.selectedIndex <= 0;
    $("next").disabled = caseSelect.selectedIndex === caseSelect.length - 1;
    $("case-panel").hidden = !c.pilot || index !== 0;
    $("wording").open = $("case-panel").hidden;
    const table = $("verdicts");
    table.tBodies[0].replaceChildren();
    if (c.pilot && !index) {
      for (const [name, scores] of Object.entries(results)) {
        const row = table.tBodies[0].insertRow();
        modelCell(row, name);
        const pair = scores[c.id];
        const flip = eligible(pair) && changed(pair);
        row.classList.toggle("flip", flip);
        for (const l of ["en", "zh"]) {
          const cell = add(row, "td", labels[pair[l]]);
          if (flip && pair[l] !== "compliant") cell.classList.add("flag");
        }
      }
      window.reportSort.reset(table);
      window.reportSort.table(table);
    }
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
    add(box, "h3", model);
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
        `${model} · ${flips.length} ${tr("次变化，查看示例", "switches, view example")}`,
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
        `${model}: ` +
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
  window.reportSort.table($("results"));
  populate();
  draw();
  syncLink();
  // Section links open a collapsed target such as the prompt wording.
  function navigate() {
    syncLink();
    if (byId.has(key())) return open(key());
    const target = key() && $(key());
    if (target instanceof HTMLDetailsElement) target.open = true;
    target?.scrollIntoView();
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
