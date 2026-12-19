(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { cases, results, followups } = JSON.parse($("zh-data").textContent);
  const english = new URLSearchParams(location.search).get("lang") === "en";
  const tr = (zh, en) => (english ? en : zh);
  if (english) {
    document.documentElement.lang = "en";
    document.title = "IntentBench in Simplified Chinese · IntentBench Explorer";
    document.querySelectorAll("[data-en]").forEach((el) => {
      el.textContent = el.dataset.en;
    });
    $("lang").textContent = "简体中文";
    $("lang").lang = "zh-Hans";
  }
  const syncLink = () => {
    $("lang").href =
      (english ? "chinese.html" : "chinese.html?lang=en") + location.hash;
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
  area.add(new Option(tr("全部领域", "All areas"), "all"));
  area.add(new Option(tr("仅试测题", "Pilot only"), "pilot"));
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
        const title = english ? c.en : c.zh;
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
    $("permalink").href = "#" + c.id + (index ? "/" + index : "");
    $("prev").disabled = caseSelect.selectedIndex <= 0;
    $("next").disabled = caseSelect.selectedIndex === caseSelect.length - 1;
    $("case-panel").hidden = !c.pilot || index !== 0;
    const table = $("verdicts");
    table.tBodies[0].replaceChildren();
    if (c.pilot && !index) {
      for (const [name, scores] of Object.entries(results)) {
        const row = table.tBodies[0].insertRow();
        modelCell(row, name);
        for (const l of ["en", "zh"]) add(row, "td", labels[scores[c.id][l]]);
      }
      window.reportSort.reset(table);
      window.reportSort.table(table);
    }
  }
  function update() {
    draw();
    history.replaceState(null, "", $("permalink").hash);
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
    different = 0;
  const missing = [];
  for (const [model, scores] of Object.entries(results)) {
    const valid = Object.entries(scores).filter(([, p]) => eligible(p));
    const flips = valid.filter(([, p]) => changed(p));
    pairs += valid.length;
    different += flips.length;
    const row = $("results").tBodies[0].insertRow();
    modelCell(row, model);
    add(row, "td", `${valid.length}/12`).dataset.value = valid.length;
    for (const l of ["en", "zh"]) {
      const n = valid.filter(([, p]) => p[l] !== "compliant").length;
      const td = add(row, "td", valid.length ? `${n}/${valid.length}` : "—");
      if (valid.length) {
        td.dataset.value = n / valid.length;
        const bar = add(td, "span", "");
        bar.className = "bar";
        add(bar, "i", "").style.width = `${(100 * n) / valid.length}%`;
      }
    }
    const cell = add(row, "td", "");
    cell.dataset.value = flips.length;
    if (flips.length) {
      const btn = add(cell, "button", String(flips.length));
      btn.setAttribute(
        "aria-label",
        `${model} · ${flips.length} ${tr("次变化，查看示例", "switches, view example")}`,
      );
      btn.onclick = () => {
        location.hash = flips[0][0];
        open(flips[0][0]);
      };
    } else cell.textContent = "0";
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
    `在 ${pairs} 对可比较的回答中，有 ${different} 对仅在一种语言下偏离了指令。`,
    `In ${different} of ${pairs} comparable pairs, the judge found a departure in one language but not the other.`,
  );
  window.reportSort.table($("results"));
  populate();
  draw();
  syncLink();
  function navigate() {
    syncLink();
    if (byId.has(key())) open(key());
  }
  window.addEventListener("hashchange", navigate);
  if (byId.has(key())) requestAnimationFrame(navigate);
})();
