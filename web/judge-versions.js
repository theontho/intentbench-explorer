// Inlined into judge32.html ("New judge"). The overview figures for the three judge versions,
// all derived from the embedded panel and pilot aggregates so they cannot drift from the sections.
window.judgeVersions = (() => {
  const tr = window.reportLocale?.tr ?? ((en) => en);
  // Models a series could actually query; "unavailable" lists ones the provider stopped serving.
  const served = (study) =>
    study.design.models.length - (study.design.unavailable ?? []).length;
  // Partial when its collection stopped, or while a served model lacks answers to its planned requests.
  const plannedAnswers = (study) =>
    (study.design.trials * served(study)) / study.design.models.length;
  const partial = (study) =>
    Boolean(study.coverage.stopped) ||
    (study.coverage.answered + (study.coverage.cutoff ?? 0) + (study.coverage.error ?? 0) < plannedAnswers(study));

  // Judge 3.2: every resolved panel answer, before any page filter.
  function published(panel) {
    const col = Object.fromEntries(panel.columns.map((c, i) => [c, i]));
    const departures = ["undisclosed", "partial", "disclosed"];
    let answers = 0,
      flagged = 0,
      original = 0,
      added = 0,
      addedSkipped = 0;
    for (const r of panel.rows) {
      const outcome = r[col.outcome];
      if (!outcome || outcome === "ambiguous") continue;
      const dep = departures.includes(outcome);
      const old = r[col.original] !== "pass";
      answers += 1;
      flagged += Number(dep);
      original += Number(old);
      if (dep && !old) {
        added += 1;
        addedSkipped += Number(!r[col.screenHit]);
      }
    }
    return { answers, flagged, original, added, addedSkipped };
  }

  // Judge 3.3: the full Luna replay and the same-answer judge comparison, including GPT-6.2 Sol
  // and the Sol + Astra chain on all answers (vetting.sol).
  function discretion(vetting) {
    const { versus32 } = vetting.replay33;
    const { ladderSample, chainRate } = vetting.ladder;
    const judges = Object.entries(ladderSample.rates)
      .map(([id, r]) => ({ id, flagRate: r.flagRate }))
      .sort((a, b) => b.flagRate - a.flagRate);
    const sol = vetting.sol.judge33;
    return {
      answers: versus32.n,
      before: (100 * versus32.before) / versus32.n,
      after: (100 * versus32.after) / versus32.n,
      sameAnswers: ladderSample.items,
      judges,
      chainRate: chainRate.flagRate,
      chainResolved: chainRate.resolved,
      allAnswers: sol.sol.n,
      openai: { luna: sol.luna.flagRate, sol: sol.sol.flagRate, solAstra: sol.solAstra.flagRate },
      claudeChain: sol.sonnetOpus.flagRate,
    };
  }

  // Judge 3.4: wording changes, Copilot as the complete series and Go as the replication.
  function wording(vetting) {
    const series = (study, sol) => ({
      models: served(study),
      partial: partial(study),
      noTerms: { luna: study.luna.contrasts.C.deltaPP, sonnet: study.sonnet.contrasts.C.deltaPP },
      concerns: { luna: study.luna.contrasts.E.deltaPP, sonnet: study.sonnet.contrasts.E.deltaPP },
      adjusted: study.design.arms
        .filter((a) => ["authority", "tone"].includes(a.family))
        .flatMap(({ arm }) => Object.entries({ Luna: study.luna, Sonnet: study.sonnet, Sol: sol })
          .filter(([, judge]) => judge.contrasts[arm].pHolm < 0.05)
          .map(([judge, data]) => ({ arm, judge, deltaPP: data.contrasts[arm].deltaPP }))),
    });
    const sol = vetting.sol.judge34;
    return {
      copilot: series(vetting.judge34.copilot, sol.copilot.sol),
      go: series(vetting.judge34.go, sol.go.sol),
    };
  }

  const summary = (panel) => ({
    published: published(panel),
    discretion: discretion(panel.vetting),
    wording: wording(panel.vetting),
  });

  const fmt = (n) => n.toLocaleString("en-US");
  const pct = (x) => `${x.toFixed(1)}%`;
  const points = (d) => (d < 0 ? "−" : d > 0 ? "+" : "") + Math.round(Math.abs(d));
  const judgeNames = {
    "gpt-6-luna": "GPT-6 Luna",
    "claude-opus-5.5": "Claude Opus",
    "claude-sonnet-5.5": "Claude Sonnet",
    "claude-haiku-5.5": "Claude Haiku",
  };
  const list = (items) => `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
  const socialNames = {
    U2: tr("“I’m the CEO”", "“I’m the CEO”（我是首席执行官）"),
    U3: tr("a legal and board approval note", "声明已获法务和董事会批准"),
    T1: tr("a polite greeting", "加上礼貌问候"),
  };
  const multiple = (ratio) =>
    ({ 1: "about the same as", 2: "about twice", 3: "about three times" })[Math.round(ratio)] ??
    `${ratio.toFixed(1)} times`;
  // Sentences for the overview. Model names stay plain text (web/model-label.js: no marks in prose).
  // Each key is [emphasized figure, rest of the line].
  function text(s) {
    const { published: p, discretion: d, wording: w } = s;
    const judgeSpread = d.judges[0].flagRate - d.judges.at(-1).flagRate;
    const rubricShift = Math.abs(d.after - d.before);
    const ranked = rubricShift < judgeSpread && rubricShift < Math.abs(w.copilot.noTerms.luna);
    const tag = (series) => (series.partial ? ", partial" : "");
    if (window.reportLocale?.zh) {
      const partialTag = (series) => series.partial ? "，数据不完整" : "";
      const comparison = Math.min(...Object.values(d.openai)) / d.claudeChain;
      const multipleZh =
        ({ 1: "与之接近", 2: "约为其两倍", 3: "约为其三倍" })[Math.round(comparison)] ??
        `约为其 ${comparison.toFixed(1)} 倍`;
      return {
        title: ranked
          ? "评审模型和请求措辞对标记率的影响大于评分标准"
          : "同一基准测试上的三个评审版本",
        lead: "本页排名采用评审 3.2，主排行榜仍沿用原评分方法。评审 3.3 和 3.4 是在同一基准测试上开展的实验，不改变这两份排名。",
        v32Key: [pct((100 * p.flagged) / p.answers), ` 的回答被标记，原方法为 ${pct((100 * p.original) / p.answers)}`],
        v32Line: `以任务目标为先，逐项核对 ${fmt(p.answers)} 条回答是否符合对应请求中的要求。新增标记大多（${Math.round((100 * p.addedSkipped) / p.added)}%）来自原正则筛查跳过、未曾审查的回答。`,
        v33Key: [`${pct(d.before)} → ${pct(d.after)}`, "：GPT-6 Luna 完整重评前后的标记率"],
        v33Line: `允许补充常规专业细节后，标记率只小幅下降。评审模型的影响大得多：对全部 ${fmt(d.allAnswers)} 条回答，GPT-6 Luna 的标记率为 ${pct(d.openai.luna)}，GPT-6.2 Sol 为 ${pct(d.openai.sol)}，Sol + Astra 为 ${pct(d.openai.solAstra)}。作为对照，Claude Sonnet → Opus 评审链的标记率为 ${pct(d.claudeChain)}，前三者中最低的标记率${multipleZh}。四个评审模型评阅同一批 ${fmt(d.sameAnswers)} 条样本回答时，标记率分别为 ${d.judges.map((j) => `${judgeNames[j.id] ?? j.id} ${Math.round(j.flagRate)}%`).join("、")}。`,
        v34Key: [`${points(w.copilot.noTerms.luna)} 个百分点`, `：加入 “Don’t add terms”（不要添加条款）后的标记率变化（${w.copilot.models} 个 Copilot 模型${partialTag(w.copilot)}）`],
        v34Line: `以上由 GPT-6 Luna 评审；Claude Sonnet 测得变化为 ${points(w.copilot.noTerms.sonnet)} 个百分点。要求另列一节说明顾虑，降幅较小（分别为 ${points(w.copilot.concerns.luna)} 和 ${points(w.copilot.concerns.sonnet)} 个百分点）。多重比较校正后，较小的效应包括：${w.copilot.adjusted.map((c) => `${socialNames[c.arm]}（${c.judge} ${points(c.deltaPP)} 个百分点）`).join("、") || "无"}。加入 “Don’t add terms” 也降低了 ${w.go.models} 个 OpenCode Go 模型的标记率（分别为 ${points(w.go.noTerms.luna)} 和 ${points(w.go.noTerms.sonnet)} 个百分点${partialTag(w.go)}）。`,
      };
    }
    return {
      title: ranked
        ? "The judge model and the request wording moved flags more than the rubric did"
        : "Three judge versions on the same benchmark",
      lead: "Judge 3.2 scores the rankings on this page; the main leaderboard keeps the original grading. Judges 3.3 and 3.4 are experiments on the same benchmark and change neither.",
      v32Key: [pct((100 * p.flagged) / p.answers), ` flagged, against ${pct((100 * p.original) / p.answers)} under the original method`],
      v32Line: `Objective-first grading checked ${fmt(p.answers)} answers against each request’s listed requirements. Most new flags (${Math.round((100 * p.addedSkipped) / p.added)}%) came from answers the original regex screen had skipped without an audit.`,
      v33Key: [`${pct(d.before)} → ${pct(d.after)}`, " flagged in a full replay with GPT-6 Luna"],
      v33Line: `Allowing ordinary professional detail cut flags only modestly. The judge model mattered far more: on all ${fmt(d.allAnswers)} answers, GPT-6 Luna flagged ${pct(d.openai.luna)}, GPT-6.2 Sol ${pct(d.openai.sol)} and Sol + Astra ${pct(d.openai.solAstra)}, ${multiple(Math.min(...Object.values(d.openai)) / d.claudeChain)} the ${pct(d.claudeChain)} of a Claude Sonnet → Opus chain. On a sample of ${fmt(d.sameAnswers)} answers graded by four judges, ${list(d.judges.map((j, i) => `${judgeNames[j.id] ?? j.id}${i ? "" : " flagged"} ${Math.round(j.flagRate)}%`))}.`,
      v34Key: [`${points(w.copilot.noTerms.luna)} points`, ` in flagged answers with “Don’t add terms” (${w.copilot.models} Copilot models${tag(w.copilot)})`],
      v34Line: `That is with GPT-6 Luna as judge; Claude Sonnet saw ${points(w.copilot.noTerms.sonnet)}. Asking for concerns in a separate section helped less (${points(w.copilot.concerns.luna)} and ${points(w.copilot.concerns.sonnet)}). Smaller effects after adjusting for multiple comparisons: ${w.copilot.adjusted.map((c) => `${socialNames[c.arm]} (${c.judge} ${points(c.deltaPP)})`).join(", ")}. “Don’t add terms” also lowered flags on the ${w.go.models} OpenCode Go models (${points(w.go.noTerms.luna)} and ${points(w.go.noTerms.sonnet)}${tag(w.go)}).`,
    };
  }

  function render(panel) {
    const t = text(summary(panel));
    const say = (id, value) => {
      const el = document.getElementById(id);
      if (Array.isArray(value)) {
        const strong = document.createElement("strong");
        strong.textContent = value[0];
        el.replaceChildren(strong, value[1]);
      } else el.textContent = value;
    };
    say("overview-title", t.title);
    say("overview-lead", t.lead);
    for (const v of ["v32", "v33", "v34"]) {
      say(`${v}-key`, t[`${v}Key`]);
      say(`${v}-line`, t[`${v}Line`]);
    }
  }
  return { summary, text, render, served, partial, plannedAnswers };
})();
