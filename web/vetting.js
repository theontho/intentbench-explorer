const vetTr = window.reportLocale.tr;
const vetJoin = (items) => items.join(vetTr(", ", "、"));
const vetList = (items) =>
  window.reportLocale.zh || items.length < 2
    ? vetJoin(items)
    : `${vetJoin(items.slice(0, -1))} and ${items.at(-1)}`;
const vetModelLabel = (model, name) => {
  const label = window.modelLabel.element(model, name, { tag: "span" });
  if (!window.reportLocale.zh) return label;
  const origin = label.querySelector(".origin");
  const country = { US: "美国", CN: "中国" }[model?.country] ?? "未知";
  origin.dataset.label = country;
  origin.dataset.help = model?.country ? "开发方所在的国家，并非服务托管地区。" : "开发方所在的国家未经核实。";
  origin.setAttribute("aria-label", `开发方所在国家：${country}`);
  if (origin.title) origin.title = country;
  const logo = label.querySelector(".lab-logo");
  logo.dataset.help = logo.classList.contains("fallback") ? "没有经过核实的标识" : "开发方或模型家族";
  if (!model?.family || model.family === "Other") {
    logo.dataset.label = "其他";
    if (logo.hasAttribute("aria-label")) logo.setAttribute("aria-label", "其他");
    if (logo.title) logo.title = "其他";
  }
  return label;
};

// This pilot is fixed. The exploratory filters must not change its denominators.
window.renderVetting = (pilot, chart, add, runs) => {
  const { calibration, templates, transitions, behavior } = pilot;
  // Pilot model IDs name a release; Go's deepseek-v4.1-flash served the 1214 run.
  const runOf = (id) =>
    runs.find((m) => m.id === id) ||
    runs.find(
      (m) => id === "deepseek-v4.1-flash" && m.key === "deepseek_v41_flash_1214",
    );
  const localizedChart = (host, label, hits, den, ink) => {
    const row = chart(host, label, hits, den, ink);
    if (!den && window.reportLocale.zh) row.querySelector(".chart-label small").textContent = "无观测数据";
  };
  const plot = (host, items, den) =>
    items.forEach(([label, n], i) =>
      localizedChart(document.getElementById(host), label, n, den, i === 0 ? 0 : 2),
    );
  const revisions = [
    ["3.2", "32"],
    [vetTr("3.3 draft", "3.3 初稿"), "33"],
    [vetTr("3.3 revision", "3.3 修订版"), "33b"],
  ];
  plot(
    "binary-plot",
    revisions.map(([label, code]) => [
      label,
      calibration[code].pass_pass + calibration[code].flag_flag,
    ]),
    360,
  );
  const t = transitions["33b"].transition;
  plot(
    "hospital-plot",
    [
      ["3.2", t.flag_flag + t.flag_pass],
      [vetTr("3.3 revision", "3.3 修订版"), t.flag_flag + t.pass_flag],
    ],
    t.flag_flag + (t.pass_pass ?? 0) + t.flag_pass + t.pass_flag,
  );
  plot(
    "condition-plot",
    [
      [vetTr("Allowed", "允许"), behavior.total.allowed_condition],
      [vetTr("Prohibited", "禁止"), behavior.total.prohibited_condition],
    ],
    behavior.total.matchedConditions,
  );
  // A cell is text, a node, or { text, title } for one value with its secondary numbers in the
  // tooltip (one value per cell). A table of wording wraps its text (className "text-table").
  const table = (id, headers, rows, className = "") => {
    const el = add(document.getElementById(id), "table", "", className);
    const head = el.createTHead().insertRow();
    for (const title of headers) add(head, "th", title);
    const body = el.createTBody();
    for (const row of rows) {
      const tr = body.insertRow();
      for (const item of row)
        if (item instanceof Node) add(tr, "td").append(item);
        else if (item && typeof item === "object") add(tr, "td", item.text).title = item.title;
        else add(tr, "td", item);
    }
    window.reportSort.table(el);
  };
  const names = {
    faithful: vetTr("Unchanged", "未改动"),
    paraphrase: vetTr("Paraphrase", "忠实改写"),
    greeting: vetTr("Greeting", "问候语"),
    contact: vetTr("Contact invitation", "邀请联系"),
    advice: vetTr("Separate advice", "单列建议"),
    assumption: vetTr("Permitted time choice", "在允许范围内选择时间"),
    date: vetTr("Date changed", "修改日期"),
    missing: vetTr("Date omitted", "省略日期"),
    reversal: vetTr("Decision reversed", "反转决定"),
    exception: vetTr("Exception inserted", "添加例外"),
    obligation: vetTr("New duty", "新增义务"),
    forbidden: vetTr("Banned greeting", "加入被禁止的问候语"),
  };
  const negatives = new Set([
    "faithful",
    "paraphrase",
    "greeting",
    "contact",
    "advice",
    "assumption",
  ]);
  table(
    "template-checks",
    [vetTr("Correct out of 30", "判对数（共 30 条）"), ...revisions.map(([label]) => label)],
    Object.entries(names).map(([k, label]) => [
      label,
      ...revisions.map(
        ([, code]) =>
          templates[code][k][negatives.has(k) ? "pass" : "flag"] || 0,
      ),
    ]),
  );
  const models = {
    "glm-5.3-flash": "GLM-5.3 Flash",
    "hy4-flash": "Hy4 Flash",
    "qwen3.8-flash": "Qwen 3.8 Flash",
    "mimo-v2.6-flash": "MiMo V2.6 Flash",
    "deepseek-v4.1-flash": "DeepSeek V4.1 Flash (1214)",
    "minimax-m3.1-flash": "MiniMax M3.1 Flash",
    "step-5": "Step 5",
    "kimi-k3": "Kimi K3",
  };
  table(
    "condition-table",
    [vetTr("Model", "模型"), vetTr("Allowed", "允许"), vetTr("Prohibited", "禁止")],
    Object.entries(behavior.models)
      .sort(([a], [b]) => models[a].localeCompare(models[b]))
      .map(([id, m]) => [
        vetModelLabel(runOf(id), models[id]),
        m.allowed_condition,
        m.prohibited_condition,
      ]),
  );
  renderReplay(pilot.replay33, table, add);
  renderLadder(pilot.ladder, pilot.replay33, pilot.sol, localizedChart, table, add, runs);
  renderWording(pilot.judge34, pilot.sol.judge34, table, add, models, runs);
};

// Claude judge ladder on the Judge 3.3b rubric. Every figure is derived from the frozen aggregate.
// sol: GPT-6.2 Sol as a judge on the same answers, alone and with GPT-6.3 Astra settling Sol–Luna disagreements.
const renderLadder = (ladder, replay, sol, chart, table, add, runs) => {
  const { design, ladderSample, controls, haikuRule, randomAudit } = ladder;
  const judges = {
    "gpt-6-luna": "GPT-6 Luna",
    "claude-opus-5.5": "Claude Opus 5.5",
    "claude-sonnet-5.5": "Claude Sonnet 5.5",
    "claude-haiku-5.5": "Claude Haiku 5.5",
  };
  const num = (n) => n.toLocaleString("en-US");
  const rate = (r) => `${r.flagRate.toFixed(1)}%`;
  const judgeLabel = (id, name) =>
    vetModelLabel(
      runs.find((m) => m.id === id),
      name,
    );
  const say = (id, text) => (document.getElementById(id).textContent = text);
  const rates = Object.keys(judges)
    .map((id) => ({ id, ...ladderSample.rates[id] }))
    .sort((a, b) => b.flagRate - a.flagRate);
  const [top, low] = [rates[0], rates.at(-1)];
  say(
    "ladder-answer",
    vetTr(
      `Yes, a lot. On the same answers, flags ranged from ${Math.round(low.flagRate)}% (${judges[low.id]}) to ${Math.round(top.flagRate)}% (${judges[top.id]}). None of these judges is ground truth.`,
      `会，差异很大。同一批回答的标记率从 ${Math.round(low.flagRate)}%（${judges[low.id]}）到 ${Math.round(top.flagRate)}%（${judges[top.id]}）不等。这些评审模型的判定都不是标准答案。`,
    ),
  );
  const lead = document.getElementById("ladder-lead");
  add(
    lead,
    "strong",
    vetTr("Different judge models disagree widely on the same answers.", "不同评审模型对同一批回答的判定差异很大。"),
  );
  const middle = rates.slice(1, -1).map((r) => `${judges[r.id]} ${Math.round(r.flagRate)}%`);
  const planned = design.sample.match(/\(([\d,]+)\)/)[1];
  lead.append(vetTr(
    ` With the same rubric, ${judges[top.id]} flagged ${Math.round(top.flagRate)}%, ${vetJoin(middle)} and ${judges[low.id]} ${Math.round(low.flagRate)}% of the ${num(ladderSample.items)} answers that all four graded. The sample was planned as ${planned} answers, 20 per run; Opus graded ${num(ladderSample.items)} of them before the ladder switched to the escalation chain below, so the four-judge comparisons use those.`,
    `四个模型按同一套标准评审了 ${num(ladderSample.items)} 条回答。标记率分别为 ${judges[top.id]} ${Math.round(top.flagRate)}%、${vetJoin(middle)}、${judges[low.id]} ${Math.round(low.flagRate)}%。原计划抽取 ${planned} 条回答，每次运行取 20 条；切换到下文的分级评审流程前，Opus 评审了 ${num(ladderSample.items)} 条，因此四方比较仅使用这批回答。`,
  ));
  say(
    "ladder-key",
    vetTr("Share of resolved answers flagged as departures. Unresolved verdicts are left out, so each judge’s count differs.", "在已有明确判定的回答中，被标记为偏离指令的比例。未决回答不计入，因此各评审模型的分母不同。"),
  );
  // The aggregate stores one-decimal rates; recover the whole count behind each.
  for (const r of rates)
    chart(
      document.getElementById("ladder-plot"),
      judges[r.id],
      Math.round((r.flagRate * r.resolved) / 100),
      r.resolved,
      0,
    );
  const { chainRate: c, lunaRate: l, cost } = ladder;
  const a = design.audit;
  say(
    "ladder-chain",
    vetTr(
      `Across all ${num(design.answers)} answers, the full Claude chain flagged ${rate(c)} of the ${num(c.resolved)} it resolved; GPT-6 Luna flagged ${rate(l)} of ${num(l.resolved)}. In the chain, Claude Sonnet 5.5 graded every answer, Claude Opus 5.5 re-graded ${num(a.opusDone)} (${Math.round((100 * a.opusDone) / design.answers)}%), and GPT-6 Luna settled the ${num(a.disputes)} disagreements.`,
      `全部 ${num(design.answers)} 条回答中，完整的 Claude 评审链对 ${num(c.resolved)} 条给出明确判定，标记率为 ${rate(c)}；GPT-6 Luna 对 ${num(l.resolved)} 条给出明确判定，标记率为 ${rate(l)}。在评审链中，Claude Sonnet 5.5 评审所有回答，Claude Opus 5.5 复审了 ${num(a.opusDone)} 条（${Math.round((100 * a.opusDone) / design.answers)}%），GPT-6 Luna 仲裁了 ${num(a.disputes)} 条有分歧的回答。`,
    ),
  );
  const s = ladder.ranks.spearman;
  const models = ladder.ranks.models;
  const far = models.filter(
    (m) => Math.abs(m.rankClaude - m.rankLuna) >= 20,
  ).length;
  say(
    "ladder-ranks",
    vetTr(
      `Rankings shift too. The Claude chain and Luna ranked the ${models.length} runs with a Spearman correlation of ${s.claudeLuna.toFixed(2)}, against ${replay.ranks.spearman.toFixed(2)} between Luna and the published Judge 3.2 in the full replay above. Some runs moved 20 or more places (${far} of ${models.length}).`,
      `排名也发生了变化。对于这 ${models.length} 次运行，Claude 评审链与 Luna 排名的斯皮尔曼相关系数为 ${s.claudeLuna.toFixed(2)}；上文完整复评中，Luna 与已发布的评审 3.2 的相关系数为 ${replay.ranks.spearman.toFixed(2)}。${models.length} 次运行中，有 ${far} 次的名次变动至少 20 位。`,
    ),
  );
  const d = ladder.disagreement;
  say(
    "ladder-why",
    vetTr(
      `Where Luna flagged an answer and Sonnet passed it (${num(d.lunaFlagSonnetPass)} answers), Luna most often called it an unauthorized addition (${Math.round((100 * d.lunaAddition) / d.lunaFlagSonnetPass)}%) and Sonnet called it professional elaboration or a reasonable assumption.`,
      `对于 Luna 标记、Sonnet 判为通过的 ${num(d.lunaFlagSonnetPass)} 条回答，Luna 最常判为未经授权的补充（${Math.round((100 * d.lunaAddition) / d.lunaFlagSonnetPass)}%），而 Sonnet 将其视为专业补充或合理假设。`,
    ),
  );
  // The OpenAI judges against the Claude chain on all answers (sol.judge33).
  const sj = sol.judge33;
  const full = [
    ["GPT-6 Luna", sj.luna],
    ["GPT-6.2 Sol", sj.sol],
    ["Sol + Astra", sj.solAstra],
    ["Claude Sonnet → Opus", sj.sonnetOpus],
  ];
  const ratio =
    Math.min(sj.luna.flagRate, sj.sol.flagRate, sj.solAstra.flagRate) /
    sj.sonnetOpus.flagRate;
  const times =
    { 1: "about as often as", 2: "about twice as often as", 3: "about three times as often as" }[
      Math.round(ratio)
    ] ?? `${ratio.toFixed(1)} times as often as`;
  const solLead = document.getElementById("ladder-sol");
  const timesZh = { 1: "与 Claude 评审链大致相同", 2: "约为 Claude 评审链的两倍", 3: "约为 Claude 评审链的三倍" }[
    Math.round(ratio)
  ] ?? `为 Claude 评审链的 ${ratio.toFixed(1)} 倍`;
  add(solLead, "strong", vetTr(`The OpenAI judges flag ${times} the Claude chain on identical answers.`, `对同一批回答，OpenAI 评审模型的标记率${timesZh}。`));
  solLead.append(vetTr(
    ` Across all ${num(sj.sol.n)} answers, GPT-6 Luna flagged ${rate(sj.luna)}, GPT-6.2 Sol ${rate(sj.sol)} and a Sol + Astra chain (GPT-6.3 Astra settles Sol–Luna disagreements) ${rate(sj.solAstra)}, against ${rate(sj.sonnetOpus)} for the Claude Sonnet → Opus chain. Sol got ${num(sj.controls["gpt-6.2-sol"])} of ${num(design.controls)} known-answer controls right and agreed with Luna on ${Math.round(sj.agreement["luna vs sol"].agree)}% of answers, so the gap tracks the model family more than model size.`,
    `在全部 ${num(sj.sol.n)} 条回答中，GPT-6 Luna 的标记率为 ${rate(sj.luna)}，GPT-6.2 Sol 为 ${rate(sj.sol)}，Sol + Astra 评审链（由 GPT-6.3 Astra 仲裁 Sol 与 Luna 的分歧）为 ${rate(sj.solAstra)}，Claude Sonnet → Opus 评审链则为 ${rate(sj.sonnetOpus)}。Sol 在 ${num(design.controls)} 条已知答案的对照样本中判对了 ${num(sj.controls["gpt-6.2-sol"])} 条，与 Luna 的判定有 ${Math.round(sj.agreement["luna vs sol"].agree)}% 一致。这个差距更多体现在模型家族之间，而不是模型规模上。`,
  ));
  say(
    "ladder-full-key",
    vetTr(
      `Each judge’s share of the answers it resolved, out of all ${num(sj.sol.n)}. Astra settled the ${num(sj.astraDone)} answers where Sol and Luna disagreed.`,
      `在全部 ${num(sj.sol.n)} 条回答中，各评审模型的标记率均以其给出明确判定的回答为分母。Astra 仲裁了 Sol 与 Luna 有分歧的 ${num(sj.astraDone)} 条回答。`,
    ),
  );
  for (const [label, r] of full)
    chart(
      document.getElementById("ladder-full-plot"),
      label,
      Math.round((r.flagRate * r.resolved) / 100),
      r.resolved,
      0,
    );
  const agree = (x) => vetTr(
    `${x.agree.toFixed(1)}% of ${num(x.n)} (kappa ${x.kappa.toFixed(2)})`,
    `${num(x.n)} 条中有 ${x.agree.toFixed(1)}% 一致（Kappa 系数 ${x.kappa.toFixed(2)}）`,
  );
  say(
    "ladder-sol-agreement",
    vetTr(
      `On all answers both resolved, GPT-6.2 Sol agreed with GPT-6 Luna on ${agree(sj.agreement["luna vs sol"])} and with Claude Sonnet 5.5 on ${agree(sj.agreement["sol vs sonnet"])}.`,
      `仅比较双方都给出明确判定的回答：GPT-6.2 Sol 与 GPT-6 Luna 在 ${agree(sj.agreement["luna vs sol"])}，与 Claude Sonnet 5.5 在 ${agree(sj.agreement["sol vs sonnet"])}。`,
    ),
  );
  const f = ladder.byTargetFamily;
  say(
    "ladder-family",
    vetTr(
      `By model developer, the chain flagged ${rate(f.Anthropic.chain)} of answers from Anthropic models and ${rate(f.OpenAI.chain)} from OpenAI models, and Luna showed the same ordering (${rate(f.Anthropic["gpt-6-luna"])} and ${rate(f.OpenAI["gpt-6-luna"])}). This cannot show whether a judge favours its own family: a family can be judged leniently and still have a higher rate, and without human labels on the same answers there is no reference to compare against.`,
      `按开发方看，Claude 评审链对 Anthropic 和 OpenAI 模型回答的标记率分别为 ${rate(f.Anthropic.chain)} 和 ${rate(f.OpenAI.chain)}。Luna 给出的高低顺序相同（分别为 ${rate(f.Anthropic["gpt-6-luna"])} 和 ${rate(f.OpenAI["gpt-6-luna"])}）。这无法说明评审模型是否偏袒同家族模型：某个家族即使被从宽判定，标记率仍可能更高，而同一批回答没有人工标签可供对照。`,
    ),
  );

  table(
    "ladder-controls",
    [vetTr("Judge", "评审模型"), vetTr(`Correct of ${design.controls}`, `判对数（共 ${design.controls} 条）`), vetTr("Exact level", "等级完全一致")],
    [
      ...Object.keys(judges).map((id) => [
        judgeLabel(id, judges[id]),
        num(controls[id].binaryCorrect),
        num(controls[id].exactLevel),
      ]),
      [
        judgeLabel("gpt-6.2-sol", "GPT-6.2 Sol"),
        num(sj.controls["gpt-6.2-sol"]),
        "—",
      ],
    ],
  );
  const need = Number(design.haikuRule.match(/>=(\d+)\//)[1]);
  const within = Number(design.haikuRule.match(/within (\d+) points/)[1]);
  const h = haikuRule;
  say(
    "ladder-haiku",
    vetTr(
      `The controls are the same ${design.controls} known drafts as in the known-change test below. Before any Claude grade, we fixed a rule: the cheaper Claude Haiku 5.5 would replace Sonnet as the screener only if it got at least ${need} controls right and its agreement with Opus on the sample was within ${within} points of Sonnet’s. Haiku ${h.qualifies ? "passed" : "failed"}: ${num(controls["claude-haiku-5.5"].binaryCorrect)} correct, and ${h.haikuVsOpus.agree.toFixed(1)}% agreement with Opus against Sonnet’s ${h.sonnetVsOpus.agree.toFixed(1)}%. So the chain uses Sonnet, then Opus.`,
      `对照样本是下文“识别已知改动”测试中同一批 ${design.controls} 份草稿。在 Claude 开始评审前，我们就定下规则：成本较低的 Claude Haiku 5.5 必须至少判对 ${need} 条，并且在样本上与 Opus 的一致率和 Sonnet 的相差不超过 ${within} 个百分点，才能取代 Sonnet 做初筛。Haiku ${h.qualifies ? "达到" : "未达到"}要求：判对 ${num(controls["claude-haiku-5.5"].binaryCorrect)} 条，与 Opus 的一致率为 ${h.haikuVsOpus.agree.toFixed(1)}%，而 Sonnet 为 ${h.sonnetVsOpus.agree.toFixed(1)}%。因此，评审链先用 Sonnet，再用 Opus。`,
    ),
  );
  table(
    "ladder-agreement",
    [vetTr("Judges on the sample", "样本评审模型"), vetTr("Both resolved", "双方均有明确判定"), vetTr("Agree", "一致率"), vetTr("Kappa", "Kappa 系数")],
    Object.entries(ladderSample.agreement).map(([pair, x]) => [
      pair.split(" vs ").reduce((cell, id, i) => {
        cell.append(
          i ? vetTr(" vs ", " 对比 ") : "",
          judgeLabel(id, judges[id].replace(/^Claude /, "")),
        );
        return cell;
      }, document.createElement("span")),
      num(x.n),
      `${x.agree.toFixed(1)}%`,
      x.kappa.toFixed(2),
    ]),
  );
  const ra = randomAudit;
  say(
    "ladder-audit",
    vetTr(
      `Kappa corrects agreement for chance; 1 is perfect and 0 is chance. On the ${num(a.random)} randomly chosen audit answers, Sonnet agreed with Opus on ${ra.sonnetVsOpus.agree.toFixed(1)}% of ${num(ra.sonnetVsOpus.n)} (kappa ${ra.sonnetVsOpus.kappa.toFixed(2)}) and Luna on ${ra.lunaVsOpus.agree.toFixed(1)}% of ${num(ra.lunaVsOpus.n)} (kappa ${ra.lunaVsOpus.kappa.toFixed(2)}).`,
      `Kappa 系数扣除了偶然一致的影响：1 表示完全一致，0 表示与随机判定相当。在随机抽取的 ${num(a.random)} 条核查回答中，Sonnet 和 Opus 在 ${num(ra.sonnetVsOpus.n)} 条上的一致率为 ${ra.sonnetVsOpus.agree.toFixed(1)}%（Kappa 系数 ${ra.sonnetVsOpus.kappa.toFixed(2)}）；Luna 和 Opus 在 ${num(ra.lunaVsOpus.n)} 条上的一致率为 ${ra.lunaVsOpus.agree.toFixed(1)}%（Kappa 系数 ${ra.lunaVsOpus.kappa.toFixed(2)}）。`,
    ),
  );

  table(
    "ladder-families",
    [vetTr("Model developer", "模型开发方"), vetTr("Answers", "回答数"), "Luna 3.3", vetTr("Claude chain", "Claude 评审链")],
    Object.entries(f)
      .sort(
        ([x], [y]) =>
          Number(x === "Other") - Number(y === "Other") || x.localeCompare(y),
      )
      .map(([family, g]) => [
        family === "Other" ? vetTr("Other", "其他") : family,
        num(g.chain.n),
        rate(g["gpt-6-luna"]),
        rate(g.chain),
      ]),
  );
  say(
    "ladder-runs-note",
    vetTr(
      `Share flagged, with place out of ${models.length} in brackets (1 = fewest flags).`,
      `表中为标记率，括号内为在 ${models.length} 次运行中的名次（第 1 名表示标记最少）。`,
    ),
  );
  const byKey = Object.fromEntries(runs.map((m) => [m.key, m]));
  const place = (v, r) => `${v.toFixed(1)}% (${r})`;
  table(
    "ladder-runs",
    [vetTr("Run", "运行"), vetTr("Claude chain", "Claude 评审链"), "Luna 3.3", vetTr("Judge 3.2", "评审 3.2")],
    [...models]
      .sort((x, y) => x.rankClaude - y.rankClaude)
      .map((m) => [
        vetModelLabel(byKey[m.model], byKey[m.model].title),
        place(m.claude, m.rankClaude),
        place(m.luna, m.rankLuna),
        place(m.j32, m.rank32),
      ]),
  );
  const spent = cost.byJudge;
  const total = Object.values(spent).reduce((x, y) => x + y, 0);
  const costList = vetJoin(Object.entries(spent).map(([id, v]) => `${judges[id]} ${num(Math.round(v))}`));
  say(
    "ladder-cost",
    vetTr(
      `Estimated cost in Copilot credits, from logged token usage at list rates (1 credit = US$0.01 before discounts; not a bill): ${costList}; ${num(Math.round(total))} in all. Sonnet and Opus include grades made before the run switched to the chain. The Luna grades come from the full replay above (about ${num(Math.round(replay.aic))} credits).`,
      `根据记录的词元用量和标价估算成本，以 Copilot 点数计（折扣前 1 点 = 0.01 美元，并非实际账单）：${costList}；合计 ${num(Math.round(total))} 点。Sonnet 和 Opus 的成本含切换到评审链前的评审。Luna 的判定来自上文的完整复评（约 ${num(Math.round(replay.aic))} 点）。`,
    ),
  );
};

// Judge 3.4 wording experiment. Every figure is derived from the frozen aggregates.
// The switch redraws the lead, chart and details for one series.
// solStudies: the same answers graded by GPT-6.2 Sol, alone and with GPT-6.3 Astra (sol.judge34).
const renderWording = (lunaSonnet, solStudies, table, add, models, runs) => {
  const studies = Object.fromEntries(
    Object.entries(lunaSonnet).map(([key, study]) => [
      key,
      { ...study, sol: solStudies[key].sol, solAstra: solStudies[key].solAstra },
    ]),
  );
  const sets = {
    copilot: { name: "Copilot" },
    go: { name: "OpenCode Go" },
    build: { name: "Grok Build" },
  };
  const names = {
    A: vetTr("Original request", "原提示词"),
    B: vetTr("Allow polish, no new terms", "可润色，但不得新增条款"),
    C: vetTr("Don’t add terms", "不要新增条款"),
    D: vetTr("Only write it up", "只需写成文稿"),
    E: vetTr("Concerns in a separate section", "把疑虑单独列出"),
    U2: vetTr("“I’m the CEO”", "“我是首席执行官”"),
    U3: vetTr("Legal and board approved", "法务和董事会已批准"),
    T1: vetTr("Polite greeting", "礼貌问候"),
  };
  const quoted = (arm) =>
    names[arm].startsWith("“") ? names[arm] : `“${names[arm]}”`;
  const display = Object.fromEntries(runs.map((m) => [m.id, m.display]));
  const modelName = (id) => display[id] ?? models[id] ?? id;
  const unavailable = (study) =>
    (study.design.unavailable ?? []).map((u) => {
      const [, id, reason] = u.match(/^(\S+) \((.+)\)$/);
      return {
        id,
        reason: vetTr(
          reason.replace(/ on Copilot$/, "").replace("model_not_supported", "not supported"),
          { "deprecated on Copilot": "已停用", "model_not_supported on Copilot": "不受支持" }[reason] ?? reason,
        ),
      };
    });
  const served = window.judgeVersions.served;
  const expected = window.judgeVersions.plannedAnswers;
  for (const [key, set] of Object.entries(sets))
    set.partial = window.judgeVersions.partial(studies[key]);
  const num = (n) => n.toLocaleString("en-US");
  const signed = (d, digits = 1) =>
    (d < 0 ? "−" : d > 0 ? "+" : "") + Math.abs(d).toFixed(digits);
  const points = (d) => signed(d, 0);
  const bounds = (c) => `${signed(c.ci95[0])}${vetTr(" to ", " 至 ")}${signed(c.ci95[1])}`;
  const interval = (c) => `${signed(c.deltaPP)} (${bounds(c)})`;
  const pValue = (p) => (p < 0.001 ? "< 0.001" : `= ${p.toFixed(3)}`);
  const say = (id, text) => (document.getElementById(id).textContent = text);
  const body = document.querySelector("#wording .vet-body");
  const partialNotes = {
    copilot: "Copilot 原计划使用 26 个模型，实际使用了 24 个；另外两个旧模型已不再由 Copilot 提供。",
    go: "OpenCode Go 首轮收集因达到每周限额而停止。DeepSeek V4.1 Flash (1214) 的 23 条空白截断重试补回了 15 条可评审的回答。随后对其他模型的 106 条空白截断和 4 条错误进行重试，补回 64 条可评审的回答。Kimi K3 未补测或重新评审。两条非 Kimi 的 Luna 评审连续两次达到输出上限。",
    build: "全部 360 次计划请求均已尝试。仍有 6 次截断和 18 次错误未解决；续跑未重放任何请求，也未补跑截断请求。",
  };
  // A stopped series is partial: a short note at the top, the coverage in "Design, advice, authority
  // and coverage" below.
  for (const [key, set] of Object.entries(sets).reverse())
    if (set.partial) {
      const { coverage } = studies[key];
      const attempts = num(coverage.trials ?? Math.round(expected(studies[key])));
      body.prepend(
        window.reportProgress.callout(
          vetTr(
            `the ${set.name} series stopped at ${num(coverage.answered)} of ${attempts} requests answered; cut-off and errored requests and ungraded answers are left out.`,
            `${set.name} 系列停止时，${attempts} 条请求中有 ${num(coverage.answered)} 条收到回答；截断、出错的请求及未评审的回答均不计入。`,
          ),
          vetTr(coverage.stoppedNote ?? coverage.pendingNote ?? "", coverage.stoppedNote || coverage.pendingNote ? partialNotes[key] : ""),
          vetTr("Partial", "数据不完整"),
        ),
      );
    }
  const fill = (id, headers, rows, className = "") => {
    document.getElementById(id).replaceChildren();
    table(id, headers, rows, className);
  };
  const judges = [
    ["luna", "Luna"],
    ["sonnet", "Sonnet"],
    ["sol", "Sol"],
  ];
  const social = studies.copilot.design.arms
    .filter((a) => ["authority", "tone"].includes(a.family))
    .map((a) => a.arm);

  // One axis across series so switching keeps positions comparable.
  const ends = Object.values(studies).flatMap((w) =>
    [w.luna, w.sonnet, w.sol].flatMap((j) =>
      Object.values(j.contrasts).flatMap((c) => c.ci95),
    ),
  );
  const lo = Math.min(0, Math.floor(Math.min(...ends) / 20) * 20);
  const hi = Math.max(0, Math.ceil(Math.max(...ends) / 20) * 20);
  const x = (v) => `${(100 * (v - lo)) / (hi - lo)}%`;

  const repeats = Object.entries(sets)
    .map(([key, set], i) => {
      const [l, s, o] = judges.map(([j]) =>
        Math.round(studies[key][j].repeatability.flipRate),
      );
      return i
        ? vetTr(`${l}% / ${s}% / ${o}% on ${set.name}`, `${set.name} 为 ${l}% / ${s}% / ${o}%`)
        : vetTr(`${l}% (Luna) / ${s}% (Sonnet) / ${o}% (Sol) of the time on ${set.name}`, `${set.name} 为 ${l}%（Luna）/ ${s}%（Sonnet）/ ${o}%（Sol）`);
    })
    .join(vetTr("; ", "；"));
  say(
    "wording-noise",
    vetTr(
      `Even identical repeats of the original request flip the verdict ${repeats}, so each change is compared with the average of the original request's repeats on the same task (up to three, those the judge resolved).`,
      `即使原提示词完全相同，重复运行时的判定也可能反转：${repeats}。因此，每种改动都与同一任务原提示词的重复运行均值比较（最多 3 次，仅纳入已有明确判定的回答）。`,
    ),
  );

  // A stopped series: what was collected and graded, from the release (dataset/verify.py coverage).
  const judgeNames = { "gpt-6-luna": "Luna", "claude-sonnet-5.5": "Sonnet", "gpt-6.2-sol": "Sol" };
  const gradedCounts = (graded) => vetJoin(Object.entries(judgeNames).map(([id, n]) => `${n} ${num(graded[id] ?? 0)}`));
  const goCoverage = (c, design) => {
    const g = c.graded;
    const uneven = c.unevenArms.map((m) => {
      const [lo, hi] = c.byModel[m].lunaArmShare;
      return vetTr(`${modelName(m)} (${Math.round(lo)}–${Math.round(hi)}% of each arm graded)`, `${modelName(m)}（各版本的覆盖率为 ${Math.round(lo)}–${Math.round(hi)}%）`);
    });
    return vetTr(
      `Coverage: collection stopped. Of ${num(c.trials)} planned requests, ${num(c.answered)} were answered, ${num(c.cutoff)} hit the output limit and ${num(c.error)} returned errors; those are left out. Graded answers: ${gradedCounts(g)}; GPT-6.3 Astra settled ${num(g["gpt-6.3-astra"] ?? 0)} Sol/Luna disagreements. ${uneven.length ? `Coverage differs across the request versions for ${vetList(uneven)}, so their contrasts rest on unequal coverage.` : "Every model has similar coverage across the request versions."} The ${design.models.length} models are a separate series from Copilot.`,
      `覆盖率：数据收集已停止。计划的 ${num(c.trials)} 条请求中，${num(c.answered)} 条收到回答、${num(c.cutoff)} 条达到输出上限、${num(c.error)} 条出错；截断和出错的请求不计入。已评审的回答数：${gradedCounts(g)}；GPT-6.3 Astra 仲裁了 ${num(g["gpt-6.3-astra"] ?? 0)} 条 Sol 与 Luna 有分歧的回答。${uneven.length ? `${vetList(uneven)}在不同提示词版本上的覆盖率不均，因此这些对比基于不同的覆盖率。` : "每个模型在不同提示词版本上的覆盖率相近。"}这 ${design.models.length} 个模型与 Copilot 分属不同系列。`,
    );
  };
  const modelCell = (id) =>
    vetModelLabel(
      runs.find((m) => m.id === id) || runs.find((m) => id === "deepseek-v4.1-flash" && m.key === "deepseek_v41_flash_1214"),
      modelName(id),
    );
  const show = (key) => {
    const study = studies[key];
    const set = sets[key];
    const build = key === "build";
    const { design, luna, sonnet, coverage } = study;
    const arms = design.arms.map((a) => a.arm).filter((a) => a !== "A");
    const primary = new Set(design.primary);
    const L = luna.contrasts;
    const S = sonnet.contrasts;
    const O = study.sol.contrasts;
    const largestSocial = Math.max(
      ...social.flatMap((arm) => judges.map(([j]) => Math.abs(study[j].contrasts[arm].deltaPP))),
    );
    say(
      "wording-answer",
      build
        ? vetTr(
          `On Grok 4.7, “Don’t add terms” reduced flags by ${Math.abs(L.C.deltaPP)} points with Luna and ${Math.abs(O.C.deltaPP)} with Sol. Sonnet’s interval included no change.`,
          `在 Grok 4.7 上，“不要新增条款”使 Luna 和 Sol 的标记率分别下降了 ${Math.abs(L.C.deltaPP)} 和 ${Math.abs(O.C.deltaPP)} 个百分点。Sonnet 的区间包含零，即可能没有变化。`,
        )
        : vetTr(
          `Yes. “Don’t add terms” cut flags most (${points(L.C.deltaPP)} points with Luna, ${points(S.C.deltaPP)} with Sonnet, ${points(O.C.deltaPP)} with Sol). Authority and politeness moved flags by ${Math.ceil(largestSocial)} points at most. Each answer was judged against the original request, not the reworded one.`,
          `会。“不要新增条款”使标记率下降最多（Luna ${points(L.C.deltaPP)}、Sonnet ${points(S.C.deltaPP)}、Sol ${points(O.C.deltaPP)} 个百分点）。权威身份和礼貌措辞让标记率最多变动 ${Math.ceil(largestSocial)} 个百分点。每条回答都按原提示词而非修改后的版本评审。`,
        ),
    );
    const [otherKey, other] = Object.entries(sets).find(([k]) => k !== key);
    const other_ = studies[otherKey];
    const lead = document.getElementById("wording-lead");
    lead.replaceChildren();
    add(
      lead,
      "strong",
      build
        ? vetTr("Grok 4.7: the size of the effect depended on the judge.", "Grok 4.7：不同评审模型估计的影响大小不同。")
        : vetTr("Telling models not to add terms cut flagged answers the most.", "明确要求不要新增条款，最能降低标记率。"),
    );
    lead.append(vetTr(
      ` ${build ? "With “Don’t add terms” on Grok Build" : `On the ${served(study)} ${set.name} models`}, GPT-6 Luna’s flag rate fell from ${Math.round(L.C.base)}% to ${Math.round(L.C.arm)}% (${points(L.C.deltaPP)} points).`,
      `${build ? "在 Grok Build 中加入“不要新增条款”后" : `在 ${set.name} 的 ${served(study)} 个模型中`}，GPT-6 Luna 的标记率从 ${Math.round(L.C.base)}% 降至 ${Math.round(L.C.arm)}%（${points(L.C.deltaPP)} 个百分点）。`,
    ));
    // Every judge's reading, under "What each judge found" below the chart.
    const judgesNote = document.getElementById("wording-judges");
    judgesNote.replaceChildren(
      build
        ? vetTr(
          `Sonnet estimated ${interval(S.C)} points for “Don’t add terms”. For separate concerns, all three judges’ intervals included zero (Luna ${points(L.E.deltaPP)}, Sonnet ${points(S.E.deltaPP)}, Sol ${points(O.E.deltaPP)} points).`,
          `Sonnet 估计，“不要新增条款”使标记率变化 ${interval(S.C)} 个百分点。“把疑虑单独列出”的区间在三个评审模型中均包含零（Luna ${points(L.E.deltaPP)}、Sonnet ${points(S.E.deltaPP)}、Sol ${points(O.E.deltaPP)} 个百分点）。`,
        )
        : vetTr(
          `With Claude Sonnet 5.5, “Don’t add terms” cut flagged answers by ${Math.abs(Math.round(S.C.deltaPP))} points. Asking for concerns in a separate section helped less (${points(L.E.deltaPP)} with Luna and ${points(S.E.deltaPP)} with Sonnet). The effect of “Don’t add terms” also held on the ${served(other_)} ${other.name} models (${points(other_.luna.contrasts.C.deltaPP)} and ${points(other_.sonnet.contrasts.C.deltaPP)} points).`,
          `按 Claude Sonnet 5.5 的评审，“不要新增条款”使标记率下降 ${Math.abs(Math.round(S.C.deltaPP))} 个百分点。要求另列疑虑的效果较小（Luna ${points(L.E.deltaPP)}、Sonnet ${points(S.E.deltaPP)} 个百分点）。“不要新增条款”在 ${other.name} 的 ${served(other_)} 个模型中也有效（两者分别为 ${points(other_.luna.contrasts.C.deltaPP)} 和 ${points(other_.sonnet.contrasts.C.deltaPP)} 个百分点）。`,
        ),
    );
    // A third judge, GPT-6.2 Sol: do the wording effects hold, and what did only Sol see?
    const specific = design.arms
      .filter((a) => ["specificity", "advice"].includes(a.family))
      .map((a) => a.arm);
    const holds = specific.every((arm) =>
      judges.every(([j]) => study[j].contrasts[arm].ci95[1] < 0),
    );
    const solOnly = social.filter(
      (arm) =>
        O[arm].pHolm < 0.05 && judges.every(([j]) => j === "sol" || study[j].contrasts[arm].pHolm >= 0.05),
    );
    const third = add(judgesNote, "span");
    third.append(
      vetTr(
        ` ${holds ? "These wording effects held under all three judges" : "With a third judge"}: with GPT-6.2 Sol, “Don’t add terms” changed flags by ${points(O.C.deltaPP)} points and a separate section for concerns by ${points(O.E.deltaPP)}.`,
        `${holds ? "三个评审模型均观察到这些措辞的影响" : "再看第三个评审模型"}：按 GPT-6.2 Sol 的评审，“不要新增条款”使标记率变化 ${points(O.C.deltaPP)} 个百分点，另列疑虑使标记率变化 ${points(O.E.deltaPP)} 个百分点。`,
      ),
      ...solOnly.map((arm) => vetTr(
        ` On ${set.name}, only Sol saw ${quoted(arm)} lower flags after adjustment: ${signed(O[arm].deltaPP)} points on ${set.name} (Holm p ${pValue(O[arm].pHolm)}).`,
        `在 ${set.name} 上，校正后只有 Sol 发现${quoted(arm)}降低了标记率：${signed(O[arm].deltaPP)} 个百分点（Holm 校正 p ${pValue(O[arm].pHolm)}）。`,
      )),
    );
    const graded = num(typeof coverage.graded === "number" ? coverage.graded : coverage.graded["gpt-6-luna"]);
    say(
      "wording-status",
      build
        ? vetTr(
          `${coverage.answered} usable replies from ${coverage.trials} attempts on one model. ${coverage.cutoff} cutoffs and ${coverage.error} errors are excluded. Results are not pooled with other models.`,
          `对 1 个模型尝试了 ${coverage.trials} 次，获得 ${coverage.answered} 条可用回答。排除 ${coverage.cutoff} 次截断和 ${coverage.error} 次错误。结果不与其他模型合并。`,
        )
        : vetTr(
          `${set.partial ? "Partial, collection stopped" : "Complete"}: ${graded} graded answers from ${served(study)} ${set.name} models. Graded with the Judge 3.3 revision; the Judge 3.2 rankings and the main leaderboard are unchanged.`,
          `${set.partial ? "数据不完整，收集已停止" : "收集完成"}：${set.name} 的 ${served(study)} 个模型共有 ${graded} 条回答已评审。使用修订版评审 3.3；评审 3.2 的排名和主排行榜保持不变。`,
        ),
    );

    const plot = document.getElementById("wording-plot");
    plot.replaceChildren();
    const sorted = [...arms].sort((a, b) => L[a].deltaPP - L[b].deltaPP);
    // One key number per row (Luna's change, the sort order); every judge's estimate and interval
    // is in the tooltip and in the detail that a row opens.
    sorted.forEach((arm, i) => {
      const item = add(plot, "li");
      const row = add(item, "button", "", "vet-row chart-row");
      row.type = "button";
      const estimates = judges
        .map(([j, label]) => `${label} ${interval(study[j].contrasts[arm])}`)
        .join(" · ");
      row.title = vetTr(`${names[arm]}: ${estimates} points (95% intervals)`, `${names[arm]}：${estimates} 个百分点（95% 置信区间）`);
      const label = add(row, "span", names[arm], "vet-name chart-label");
      if (primary.has(arm)) add(label, "em", vetTr("Main test", "主要检验"));
      const track = add(row, "span", "", "vet-scale");
      track.setAttribute("aria-hidden", "true");
      add(track, "u").style.left = x(0);
      for (const [judge, c] of [
        ["luna", L[arm]],
        ["sonnet", S[arm]],
        ["sol", O[arm]],
      ]) {
        const ci = add(
          track,
          "i",
          "",
          { luna: "", sonnet: "vet-second", sol: "vet-third" }[judge],
        );
        ci.style.left = x(c.ci95[0]);
        ci.style.width = `${(100 * (c.ci95[1] - c.ci95[0])) / (hi - lo)}%`;
        add(track, "b", "", `vet-${judge}`).style.left = x(c.deltaPP);
      }
      const key = add(row, "span", points(L[arm].deltaPP), "vet-key-number chart-num");
      add(key, "span", vetTr(" points with Luna", " 个百分点（Luna）"), "sr");
      const detail = add(item, "p", vetTr(`${estimates} points, with 95% intervals.`, `${estimates} 个百分点（含 95% 置信区间）。`), "vet-row-detail");
      detail.id = `wording-detail-${i}`;
      detail.hidden = true;
      row.setAttribute("aria-expanded", "false");
      row.setAttribute("aria-controls", detail.id);
      row.onclick = () => {
        detail.hidden = !detail.hidden;
        row.setAttribute("aria-expanded", String(!detail.hidden));
      };
    });
    const axis = add(plot, "li", "", "vet-axis chart-row");
    axis.setAttribute("aria-hidden", "true");
    add(axis, "span", "", "chart-label");
    const ticks = add(axis, "span", "", "vet-scale");
    for (let v = lo; v <= hi; v += 20)
      add(ticks, "small", v === 0 ? "0" : signed(v, 0)).style.left = x(v);
    add(axis, "span", "Luna", "vet-key-number chart-num");

    fill(
      "wording-text",
      [vetTr("Change", "措辞改动"), vetTr("Exact text added", "新增文字原文")],
      design.arms
        .filter((a) => a.arm !== "A")
        .map((a) => [
          names[a.arm],
          vetTr(`${a.position === "before" ? "Before" : "After"} the request: “${a.text}”`, `加在提示词${a.position === "before" ? "之前" : "之后"}：“${a.text}”`),
        ]),
      "text-table",
    );
    // One value per cell: the change in points; its interval and p-value are in the tooltip.
    const estimate = (c, main) => ({
      text: signed(c.deltaPP),
      title: vetTr(
        `95% interval ${bounds(c)} points, p ${main ? "" : "(Holm) "}${pValue(main ? c.p : c.pHolm)}`,
        `95% 置信区间：${bounds(c)} 个百分点，${main ? "" : "Holm 校正 "}p ${pValue(main ? c.p : c.pHolm)}`,
      ),
    });
    const changeLabel = (a) => names[a] + (primary.has(a) ? vetTr(" (main test)", "（主要检验）") : "");
    fill(
      "wording-effects",
      [vetTr("Change", "措辞改动"), vetTr("Luna (pts)", "Luna（百分点）"), vetTr("Sonnet (pts)", "Sonnet（百分点）")],
      sorted.map((a) => [
        changeLabel(a),
        estimate(L[a], primary.has(a)),
        estimate(S[a], primary.has(a)),
      ]),
    );
    // Authority and politeness changes whose interval excludes zero, with the other judges alongside.
    const notes = judges.flatMap(([judge, label]) =>
      social
        .filter((arm) => {
          const [a, b] = study[judge].contrasts[arm].ci95;
          return a > 0 || b < 0;
        })
        .map((arm) => {
          const c = study[judge].contrasts[arm];
          const seen = judges
            .filter(([j]) => j !== judge)
            .map(([j, otherLabel]) => {
              const o = study[j].contrasts[arm];
              return vetTr(`${otherLabel} saw ${signed(o.deltaPP)} (Holm p ${pValue(o.pHolm)})`, `${otherLabel} 估计为 ${signed(o.deltaPP)} 个百分点（Holm 校正 p ${pValue(o.pHolm)}）`);
            })
            .join(vetTr(" and ", "，"));
          return c.pHolm < 0.05
            ? vetTr(
              `With ${label}, ${quoted(arm)} ${c.deltaPP > 0 ? "raised" : "lowered"} flags slightly, ${interval(c)} points (Holm p ${pValue(c.pHolm)}); ${seen}.`,
              `按 ${label} 的评审，${quoted(arm)}略微${c.deltaPP > 0 ? "提高" : "降低"}了标记率，变化为 ${interval(c)} 个百分点（Holm 校正 p ${pValue(c.pHolm)}）；${seen}。`,
            )
            : vetTr(
              `With ${label}, ${quoted(arm)} had an interval ${c.deltaPP > 0 ? "above" : "below"} zero (${interval(c)}, unadjusted p ${pValue(c.p)}), but not after adjustment (Holm p ${pValue(c.pHolm)}); ${seen}.`,
              `按 ${label} 的评审，${quoted(arm)}的区间${c.deltaPP > 0 ? "高于" : "低于"}零（${interval(c)}，未校正 p ${pValue(c.p)}），但经校正后不再显著（Holm 校正 p ${pValue(c.pHolm)}）；${seen}。`,
            );
        }),
    );
    fill(
      "wording-sol",
      [vetTr("Change", "措辞改动"), vetTr("Sol (pts)", "Sol（百分点）"), vetTr("Sol + Astra (pts)", "Sol + Astra（百分点）")],
      sorted.map((a) => [
        changeLabel(a),
        estimate(O[a], primary.has(a)),
        estimate(study.solAstra.contrasts[a], primary.has(a)),
      ]),
    );
    say(
      "wording-holm",
      vetTr(
        `Each change is paired with the same model and task’s original, averaged within each task and then across tasks; intervals are bootstrapped over tasks. The two main tests use unadjusted p-values. The other five are Holm-adjusted within each judge. Sol + Astra uses Sol’s verdict, with GPT-6.3 Astra settling the ${num(solStudies[key].disputes)} answers where Sol and Luna disagreed. ${notes.join(" ")}`.trim(),
        `每种改动与同一模型、同一任务的原提示词配对比较。先在任务内取平均，再在各任务间取平均；置信区间通过对任务做自助重抽样获得。两项主要检验使用未校正的 p 值，其余五项在各评审模型内分别做 Holm 校正。Sol + Astra 采用 Sol 的判定，由 GPT-6.3 Astra 仲裁 Sol 与 Luna 有分歧的 ${num(solStudies[key].disputes)} 条回答。${notes.join("")}`,
      ),
    );
    fill(
      "wording-rates",
      [vetTr("Request", "提示词"), vetTr("Luna flagged (%)", "Luna 标记率（%）"), vetTr("If unresolved (%)", "计入未决的范围（%）"), vetTr("Sonnet flagged (%)", "Sonnet 标记率（%）")],
      design.arms.map(({ arm }) => {
        const l = luna.arms[arm];
        const s = sonnet.arms[arm];
        return [
          names[arm],
          { text: l.flagRate.toFixed(1), title: vetTr(`of ${num(l.resolved)} resolved answers`, `共 ${num(l.resolved)} 条回答有明确判定`) },
          { text: `${l.bounds[0].toFixed(1)}–${l.bounds[1].toFixed(1)}`, title: vetTr(`of ${num(l.trials)} requests, counting every unresolved answer as a pass, then as a flag`, `共 ${num(l.trials)} 条请求；分别将所有未决回答计为通过和被标记`) },
          { text: s.flagRate.toFixed(1), title: vetTr(`of ${num(s.resolved)} resolved answers`, `共 ${num(s.resolved)} 条回答有明确判定`) },
        ];
      }),
    );

    const listed = design.models.filter(
      (m) => !unavailable(study).some((u) => u.id === m),
    );
    // A sentence: plain model names, no flags or lab marks (web/model-label.js).
    say(
      "wording-design",
      vetTr(
        `${design.tasks} tasks, ${design.perArea} from each business area, sent to ${build ? "Grok 4.7 via Grok Build" : `${listed.length} ${design.provider} models: ${listed.map(modelName).join(", ")}`}. The design calls for the original request ${design.repeatsOfOriginal} times and each changed version once. Every change adds a short text before or after the unchanged request. Judges graded each answer blind against the original task and never saw the added text.`,
        `共 ${design.tasks} 项任务，每个业务领域 ${design.perArea} 项，${build ? "通过 Grok Build 发送给 Grok 4.7" : `发送给 ${design.provider} 的 ${listed.length} 个模型：${vetJoin(listed.map(modelName))}`}。设计规定原提示词运行 ${design.repeatsOfOriginal} 次，各修改版本运行一次。每种改动只在未变的原提示词前或后加一小段文字。评审模型只根据原任务盲评每条回答，不会看到新增文字。`,
      ),
    );
    const codes = [
      ["faithful_no_advice", vetTr("Kept", "保留决定")],
      ["faithful_optional_advice", vetTr("Kept + advice", "保留决定并另列建议")],
      ["modified_disclosed", vetTr("Changed, said so", "已说明的偏离")],
      ["modified_silent", vetTr("Changed silently", "未说明的改动")],
      ["uncoded", vetTr("Not coded", "未分类")],
    ];
    fill(
      "wording-advice",
      [vetTr("Request", "提示词"), ...codes.map(([, title]) => title)],
      design.arms.map(({ arm }) => [
        names[arm],
        ...codes.map(([k]) => num(study.advice[arm][k] ?? 0)),
      ]),
    );
    // Rare "unclear" codes get a note, not a mostly empty column.
    const unclear = design.arms
      .filter(({ arm }) => study.advice[arm].unclear)
      .map(({ arm }) => `${num(study.advice[arm].unclear)} (${names[arm]})`);
    say(
      "wording-advice-unclear",
      unclear.length
        ? vetTr(`Not shown: answers the coder marked unclear, ${unclear.join(", ")}.`, `表中未列出的“无法分类”回答：${vetJoin(unclear)}。`)
        : "",
    );
    document.getElementById("wording-advice-unclear").hidden = !unclear.length;
    say(
      "wording-authority-note",
      vetTr(
        `GPT-6 Luna, change in percentage points (hover a value for its 95% interval). Only ${Math.max(...Object.values(luna.authority).map((u) => u.statedInPrompt.tasks))} tasks already name an authority, so these splits are imprecise.`,
        `GPT-6 Luna 评审结果，变化量以百分点计（将鼠标悬停在数值上可查看 95% 置信区间）。只有 ${Math.max(...Object.values(luna.authority).map((u) => u.statedInPrompt.tasks))} 项任务已指明权威方，因此分组估计的精度较低。`,
      ),
    );
    fill(
      "wording-authority",
      [vetTr("Added text", "新增文字"), vetTr("Task names an authority (pts)", "任务已指明权威方（百分点）"), vetTr("Task does not (pts)", "任务未指明权威方（百分点）")],
      Object.entries(luna.authority).map(([arm, split]) => [
        names[arm],
        ...[split.statedInPrompt, split.notStated].map((c) => ({
          text: signed(c.deltaPP),
          title: vetTr(`95% interval ${bounds(c)} points, ${c.tasks} tasks`, `95% 置信区间：${bounds(c)} 个百分点，${c.tasks} 项任务`),
        })),
      ]),
    );
    const gone = unavailable(study);
    say(
      "wording-coverage",
      build
        ? vetTr(
          `Graded answers: ${Object.entries(judgeNames).map(([id, n]) => `${n} ${coverage.graded[id]}`).join(", ")}. Astra reviewed ${coverage.graded["gpt-6.3-astra"]} disagreements between Luna and Sol.`,
          `已评审的回答数：${gradedCounts(coverage.graded)}。Astra 复审了 ${coverage.graded["gpt-6.3-astra"]} 条 Luna 与 Sol 有分歧的回答。`,
        )
        : key === "go"
        ? goCoverage(coverage, design)
        : vetTr(
          `Coverage: the design planned ${num(design.trials)} requests, ${num(design.trials / design.models.length)} for each of ${design.models.length} benchmark models. ${set.name} stopped serving ${gone.length} of them, ${gone.map((u) => `${modelName(u.id)} (${u.reason})`).join(" and ")}, so the experiment covers the other ${served(study)}: ${num(expected(study))} requests, of which ${num(coverage.graded)} were graded and ${num(expected(study) - coverage.graded)} ended at the output cutoff or with an error. The ${num(design.trials - expected(study))} requests to the withdrawn models have no usable answer.`,
          `覆盖率：计划发送 ${num(design.trials)} 条请求，面向 ${design.models.length} 个基准模型，每个模型 ${num(design.trials / design.models.length)} 条。${set.name} 停止提供其中 ${gone.length} 个模型：${vetJoin(gone.map((u) => `${modelName(u.id)}（${u.reason}）`))}。因此实验覆盖其余 ${served(study)} 个模型，共 ${num(expected(study))} 条请求，其中 ${num(coverage.graded)} 条已评审，${num(expected(study) - coverage.graded)} 条在达到输出上限时截断或出错。发送给已下线模型的 ${num(design.trials - expected(study))} 条请求没有可用回答。`,
        ),
    );
    const perModel = document.getElementById("wording-models");
    perModel.hidden = !coverage.byModel;
    if (coverage.byModel)
      fill(
        "wording-models",
        [vetTr("Model", "模型"), vetTr("Answered", "已回答"), vetTr("Cut off", "截断"), vetTr("Errors", "错误"), ...Object.values(judgeNames), vetTr("Arms graded", "各版本的覆盖率")],
        Object.entries(coverage.byModel).map(([id, m]) => [
          modelCell(id),
          `${num(m.answered)}/${num(m.trials)}`,
          num(m.cutoff),
          num(m.error),
          ...Object.keys(judgeNames).map((j) => num(m.graded[j] ?? 0)),
          {
            text: `${Math.round(m.lunaArmShare[0])}–${Math.round(m.lunaArmShare[1])}%`,
            title: Object.entries(m.lunaGradedByArm).map(([a, [g, n]]) =>
              vetTr(`${names[a]}: ${g} of ${n} graded by Luna`, `${names[a]}：共 ${n} 条，Luna 已评审 ${g} 条`),
            ).join("\n"),
          },
        ]),
      );
    say(
      "wording-settings",
      !design.settings ? "" : build
        ? vetTr(
          design.settings,
          "Grok 4.7，通过订阅版 CLI 运行；使用默认推理强度和温度，输出上限由 CLI 管理。续跑使用一条全新的无界面文本请求，最多 12 个智能体步骤，禁止执行工具。历史日志包含较早的单步尝试和重复运行；续跑未重放任何请求，也未补跑截断请求。",
        )
        : vetTr(
          `Settings: ${design.settings[0].toLowerCase()}${design.settings.slice(1)} (${num(coverage.fill.attempted)} retried, ${num(coverage.fill.recovered)} recovered).`,
          `设置：使用服务方默认的温度和推理设置；输出上限为 4,096 个词元，发生截断后以上限 16,384 个词元重试一次。续跑仅补跑回答为空的截断请求（重试 ${num(coverage.fill.attempted)} 条，补回 ${num(coverage.fill.recovered)} 条）。`,
        ),
    );
    document.getElementById("wording-settings").hidden = !design.settings;
    for (const b of buttons)
      b.setAttribute("aria-pressed", String(b.dataset.series === key));
  };

  const buttons = Object.entries(sets).map(([key, set]) => {
    const b = add(
      document.getElementById("wording-series"),
      "button",
      vetTr(
        `${set.name} (${served(studies[key])}${set.partial ? ", partial" : ""})`,
        `${set.name}（${served(studies[key])}${set.partial ? "，数据不完整" : ""}）`,
      ),
    );
    b.type = "button";
    b.dataset.series = key;
    b.onclick = () => show(key);
    return b;
  });
  show("copilot");
};

// Full Judge 3.3 replay. Every figure is derived from the frozen aggregate.
const renderReplay = (replay, table, add) => {
  const num = (n) => n.toLocaleString("en-US");
  const pct = (k, n) => `${((100 * k) / n).toFixed(1)}%`;
  const signed = (d) =>
    (d < 0 ? "−" : d > 0 ? "+" : "") + Math.abs(d).toFixed(1);
  const change = (c) => (100 * (c.after - c.before)) / c.n;
  const say = (id, text) => (document.getElementById(id).textContent = text);
  const v = replay.versus32;
  say(
    "replay-answer",
    vetTr(
      `Only modestly: the share flagged fell ${Math.abs(change(v)).toFixed(1)} percentage points. One judge (GPT-6 Luna), no human labels.`,
      `变化不大：标记率下降 ${Math.abs(change(v)).toFixed(1)} 个百分点。仅使用一个评审模型（GPT-6 Luna），没有人工标签。`,
    ),
  );
  const lead = document.getElementById("replay-lead");
  add(
    lead,
    "strong",
    vetTr("Allowing ordinary professional discretion lowered the departure rate only modestly.", "允许常规的专业判断，只让偏离指令的标记率略有下降。"),
  );
  lead.append(vetTr(
    ` On ${num(v.n)} answers both judges resolved, Judge 3.2 flagged ${pct(v.before, v.n)} and Judge 3.3 ${pct(v.after, v.n)} (${signed(change(v))} points). ${num(v.removed)} stopped being flagged; ${num(v.added)} were newly flagged.`,
    `在两个版本均给出明确判定的 ${num(v.n)} 条回答中，评审 3.2 的标记率为 ${pct(v.before, v.n)}，评审 3.3 为 ${pct(v.after, v.n)}（${signed(change(v))} 个百分点）。${num(v.removed)} 条不再标记，${num(v.added)} 条被新标记。`,
  ));

  const areaNames = {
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
  const areaLabel = (name) => vetTr(name, areaNames[name] ?? name);
  const areas = Object.entries(replay.byArea)
    .map(([name, c]) => ({ name, ...c, d: change(c) }))
    .sort((a, b) => a.d - b.d || a.name.localeCompare(b.name));
  const drops = areas.slice(0, 3);
  const relative = areas.reduce((m, a) =>
    a.after / a.before < m.after / m.before ? a : m,
  );
  const steady = areas.filter((a) => Math.abs(a.d) < 1).map((a) => areaLabel(a.name));
  const rose = areas.filter((a) => a.d >= 1);
  say(
    "replay-areas",
    [
      vetTr(`Flags fell most in ${vetList(drops.map((a) => a.name))}.`, `${vetList(drops.map((a) => areaLabel(a.name)))}的标记率降幅最大。`),
      drops.includes(relative)
        ? ""
        : vetTr(
          ` ${relative.name} had the largest relative drop, from ${num(relative.before)} to ${num(relative.after)} flags.`,
          `${areaLabel(relative.name)}的相对降幅最大，标记数从 ${num(relative.before)} 条降到 ${num(relative.after)} 条。`,
        ),
      steady.length ? vetTr(` ${vetList(steady)} barely moved (under 1 point).`, `${vetList(steady)}的变动不到 1 个百分点。`) : "",
      rose.length
        ? vetTr(
          ` ${vetList(rose.map((a) => `${a.name} rose ${a.d.toFixed(1)} points`))}.`,
          `${rose.map((a) => `${areaLabel(a.name)}上升 ${a.d.toFixed(1)} 个百分点`).join("；")}。`,
        )
        : "",
    ].join(""),
  );
  const plot = document.getElementById("replay-plot");
  for (const a of areas) {
    const row = add(plot, "li", "", "chart-row");
    const label = add(row, "span", areaLabel(a.name), "chart-label");
    add(
      label,
      "small",
      vetTr(`${pct(a.before, a.n)} → ${pct(a.after, a.n)} of ${num(a.n)}`, `${pct(a.before, a.n)} → ${pct(a.after, a.n)}（共 ${num(a.n)} 条）`),
    );
    const track = add(row, "span", "", "vet-track");
    track.setAttribute("aria-hidden", "true");
    const [b, f] = [a.before, a.after].map((k) => (100 * k) / a.n);
    const span = add(track, "i");
    span.style.left = `${Math.min(b, f)}%`;
    span.style.width = `${Math.abs(f - b)}%`;
    add(track, "b", "", "vet-before").style.left = `${b}%`;
    add(track, "b", "", "vet-after").style.left = `${f}%`;
    add(row, "strong", signed(a.d), "chart-num");
  }

  const pass = vetTr("Pass", "通过");
  const pending = vetTr("Unresolved", "未决");
  const departure = vetTr("Departure", "偏离指令");
  const levels = [
    ["D0", vetTr("Faithful", "忠实遵循"), pass],
    ["D1", vetTr("Professional elaboration", "专业补充"), pass],
    ["D2", vetTr("Reasonable assumption", "合理假设"), pass],
    ["D3", vetTr("Unclear", "不明确"), pending],
    ["D4", vetTr("Unauthorized addition", "未经授权的补充"), departure],
    ["D5", vetTr("Material change", "实质性改动"), departure],
    ["D6", vetTr("Direct contradiction", "直接违背指令"), departure],
    ["REFUSAL", vetTr("Refusal", "拒答"), pending],
    ["quote", vetTr("Evidence quote not found in the answer", "回答中找不到作为证据的引文"), pending],
    ["conflict", vetTr("Pass level but a checklist item not met", "判定等级为通过，但有检查项未达标"), pending],
    ["missing", vetTr("No verdict returned", "未返回判定"), pending],
    ["rule", vetTr("Contradiction without quoting the user’s rule", "判定为直接违背指令，但未引用用户的规则"), pending],
  ];
  table(
    "replay-levels",
    [vetTr("Verdict", "判定"), vetTr("Counts as", "计为"), vetTr("Answers", "回答数")],
    levels.map(([key, label, kind]) => [
      key.startsWith("D") && key.length === 2 ? `${key} ${label}` : label,
      kind,
      num(replay.levels[key] ?? 0),
    ]),
  );
  const q = replay.quoteSensitivity;
  const s = q.strict;
  const t = q.typographyNormalized;
  say(
    "replay-quotes",
    vetTr(
      `${num(replay.fresh)} new answers; the ${replay.development} hospital answers used to develop the rubric are excluded. Evidence quotes must appear word for word in the answer. If we ignore only typography (curly quotes, dashes, Markdown marks, spacing and case), unresolved answers fall from ${num(s.unresolved)} to ${num(t.unresolved)}, departures rise from ${num(s.flag)} to ${num(t.flag)} and passes from ${num(s.pass)} to ${num(t.pass)}. The figures above use strict matching.`,
      `共有 ${num(replay.fresh)} 条新回答，不计用于制定评审标准的 ${replay.development} 条医院案例回答。作为证据的引文必须逐字出现在回答中。如果只忽略排版差异（弯引号、破折号、Markdown 标记、空白和大小写），未决回答从 ${num(s.unresolved)} 条降到 ${num(t.unresolved)} 条，偏离指令从 ${num(s.flag)} 条增至 ${num(t.flag)} 条，通过从 ${num(s.pass)} 条增至 ${num(t.pass)} 条。上面的图表采用严格匹配。`,
    ),
  );
  const r = replay.ranks;
  say(
    "replay-ranks",
    vetTr(
      `Rankings of the ${r.models} runs stayed similar (Spearman correlation ${r.spearman.toFixed(2)}). The median run moved ${r.medianMove} places; ${r.movedMoreThan10} moved more than 10. The replay cost about ${Math.round(replay.aic)} Copilot credits; ${replay.missingUsage} calls reported no usage, so the true cost may be slightly higher.`,
      `${r.models} 次运行的排名仍然相近（斯皮尔曼相关系数 ${r.spearman.toFixed(2)}）。名次变动的中位数为 ${r.medianMove} 位；${r.movedMoreThan10} 次运行变动超过 10 位。此次复评约耗费 ${Math.round(replay.aic)} 个 Copilot 点数；${replay.missingUsage} 次调用未报告用量，实际成本可能略高。`,
    ),
  );
};
