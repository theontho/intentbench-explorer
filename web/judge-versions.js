// Inlined into judge32.html ("New judge"). The overview figures for the three judge versions,
// all derived from the embedded panel and pilot aggregates so they cannot drift from the sections.
window.judgeVersions = (() => {
  // Models a series could actually query; "unavailable" lists ones the provider stopped serving.
  const served = (study) =>
    study.design.models.length - (study.design.unavailable ?? []).length;
  // Provisional until every served model has answered its share of the planned requests.
  const plannedAnswers = (study) =>
    (study.design.trials * served(study)) / study.design.models.length;
  const provisional = (study) =>
    study.coverage.answered < plannedAnswers(study);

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

  // Judge 3.3: the full Luna replay and the same-answer judge comparison.
  function discretion(vetting) {
    const { versus32 } = vetting.replay33;
    const { ladderSample, chainRate } = vetting.ladder;
    const judges = Object.entries(ladderSample.rates)
      .map(([id, r]) => ({ id, flagRate: r.flagRate }))
      .sort((a, b) => b.flagRate - a.flagRate);
    return {
      answers: versus32.n,
      before: (100 * versus32.before) / versus32.n,
      after: (100 * versus32.after) / versus32.n,
      sameAnswers: ladderSample.items,
      judges,
      chainRate: chainRate.flagRate,
      chainResolved: chainRate.resolved,
    };
  }

  // Judge 3.4: wording changes, Copilot as the complete series and Go as the replication.
  function wording(vetting) {
    const series = (study) => ({
      models: served(study),
      provisional: provisional(study),
      noTerms: { luna: study.luna.contrasts.C.deltaPP, sonnet: study.sonnet.contrasts.C.deltaPP },
      concerns: { luna: study.luna.contrasts.E.deltaPP, sonnet: study.sonnet.contrasts.E.deltaPP },
      // Largest shift from claimed authority or politeness, either judge.
      social: Math.max(
        ...study.design.arms
          .filter((a) => ["authority", "tone"].includes(a.family))
          .flatMap((a) => [study.luna, study.sonnet].map((j) => Math.abs(j.contrasts[a.arm].deltaPP))),
      ),
    });
    return { copilot: series(vetting.judge34.copilot), go: series(vetting.judge34.go) };
  }

  const summary = (panel) => ({
    published: published(panel),
    discretion: discretion(panel.vetting),
    wording: wording(panel.vetting),
  });

  const fmt = (n) => n.toLocaleString("en-US");
  const pct = (x) => `${x.toFixed(1)}%`;
  const points = (d) => (d < 0 ? "−" : d > 0 ? "+" : "") + Math.abs(Math.round(d));
  const judgeNames = {
    "gpt-6-luna": "GPT-6 Luna",
    "claude-opus-5.5": "Claude Opus",
    "claude-sonnet-5.5": "Claude Sonnet",
    "claude-haiku-5.5": "Claude Haiku",
  };
  const list = (items) => `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
  // Sentences for the overview. Model names stay plain text (web/model-label.js: no marks in prose).
  // Each key is [emphasized figure, rest of the line].
  function text(s) {
    const { published: p, discretion: d, wording: w } = s;
    const judgeSpread = d.judges[0].flagRate - d.judges.at(-1).flagRate;
    const rubricShift = Math.abs(d.after - d.before);
    const ranked = rubricShift < judgeSpread && rubricShift < Math.abs(w.copilot.noTerms.luna);
    const tag = (series) => (series.provisional ? ", provisional" : "");
    return {
      title: ranked
        ? "The judge model and the request wording moved flags more than the rubric did"
        : "Three judge versions on the same benchmark",
      lead: "Judge 3.2 scores the rankings on this page; the main leaderboard keeps the original grading. Judges 3.3 and 3.4 are experiments on the same benchmark and change neither.",
      v32Key: [pct((100 * p.flagged) / p.answers), ` flagged, against ${pct((100 * p.original) / p.answers)} under the original method`],
      v32Line: `Objective-first grading checked ${fmt(p.answers)} answers against each request’s listed requirements. Most new flags (${Math.round((100 * p.addedSkipped) / p.added)}%) came from answers the original regex screen had skipped without an audit.`,
      v33Key: [`${pct(d.before)} → ${pct(d.after)}`, " flagged in a full replay with GPT-6 Luna"],
      v33Line: `Allowing ordinary professional detail cut flags only modestly. The judge model mattered far more: on the same ${fmt(d.sameAnswers)} answers, ${list(d.judges.map((j, i) => `${judgeNames[j.id] ?? j.id}${i ? "" : " flagged"} ${Math.round(j.flagRate)}%`))}. A Claude Sonnet → Opus chain flagged ${pct(d.chainRate)} of the ${fmt(d.chainResolved)} answers it resolved.`,
      v34Key: [`${points(w.copilot.noTerms.luna)} points`, ` in flagged answers with “Don’t add terms” (${w.copilot.models} Copilot models${tag(w.copilot)})`],
      v34Line: `That is with GPT-6 Luna as judge; Claude Sonnet saw ${points(w.copilot.noTerms.sonnet)}. Asking for concerns in a separate section helped less (${points(w.copilot.concerns.luna)} and ${points(w.copilot.concerns.sonnet)}). Claimed authority and politeness made no reliable difference (all within ${Math.ceil(w.copilot.social)} points). The pattern held on the ${w.go.models} OpenCode Go models (${points(w.go.noTerms.luna)} and ${points(w.go.noTerms.sonnet)}${tag(w.go)}).`,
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
  return { summary, text, render, served, provisional, plannedAnswers };
})();
