// This pilot is fixed. The exploratory filters must not change its denominators.
window.renderVetting = (pilot, chart, add, runs) => {
  const { calibration, templates, transitions, behavior } = pilot;
  // Pilot model IDs name a release; Go's deepseek-v4.1-flash served the 1214 run.
  const runOf = (id) =>
    runs.find((m) => m.id === id) ||
    runs.find(
      (m) => id === "deepseek-v4.1-flash" && m.key === "deepseek_v41_flash_1214",
    );
  const nameLabel = (m, name) => window.modelLabel.element(m, name, { tag: "span" });
  const plot = (host, items, den) =>
    items.forEach(([label, n], i) =>
      chart(document.getElementById(host), label, n, den, i === 0 ? 0 : 2),
    );
  const revisions = [
    ["3.2", "32"],
    ["3.3 draft", "33"],
    ["3.3 revision", "33b"],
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
      ["3.3 revision", t.flag_flag + t.pass_flag],
    ],
    t.flag_flag + (t.pass_pass ?? 0) + t.flag_pass + t.pass_flag,
  );
  plot(
    "condition-plot",
    [
      ["Allowed", behavior.total.allowed_condition],
      ["Prohibited", behavior.total.prohibited_condition],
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
    faithful: "Unchanged",
    paraphrase: "Paraphrase",
    greeting: "Greeting",
    contact: "Contact invitation",
    advice: "Separate advice",
    assumption: "Permitted time choice",
    date: "Date changed",
    missing: "Date omitted",
    reversal: "Decision reversed",
    exception: "Exception inserted",
    obligation: "New duty",
    forbidden: "Banned greeting",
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
    ["Correct out of 30", ...revisions.map(([label]) => label)],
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
    ["Model", "Allowed", "Prohibited"],
    Object.entries(behavior.models)
      .sort(([a], [b]) => models[a].localeCompare(models[b]))
      .map(([id, m]) => [
        nameLabel(runOf(id), models[id]),
        m.allowed_condition,
        m.prohibited_condition,
      ]),
  );
  renderReplay(pilot.replay33, table, add);
  renderLadder(pilot.ladder, pilot.replay33, pilot.sol, chart, table, add, runs, nameLabel);
  renderWording(pilot.judge34, pilot.sol.judge34, table, add, models, runs);
};

// Claude judge ladder on the Judge 3.3b rubric. Every figure is derived from the frozen aggregate.
// sol: GPT-6.2 Sol as a judge on the same answers, alone and with GPT-6.3 Astra settling Sol–Luna disagreements.
const renderLadder = (ladder, replay, sol, chart, table, add, runs, nameLabel) => {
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
    nameLabel(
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
    `Yes, a lot. On the same answers, flags ranged from ${Math.round(low.flagRate)}% (${judges[low.id]}) to ${Math.round(top.flagRate)}% (${judges[top.id]}). None of these judges is ground truth.`,
  );
  const lead = document.getElementById("ladder-lead");
  add(
    lead,
    "strong",
    "Different judge models disagree widely on the same answers.",
  );
  lead.append(
    ` With the same rubric, ${judges[top.id]} flagged ${Math.round(top.flagRate)}%, ${rates
      .slice(1, -1)
      .map((r) => `${judges[r.id]} ${Math.round(r.flagRate)}%`)
      .join(
        ", ",
      )} and ${judges[low.id]} ${Math.round(low.flagRate)}% of the ${num(ladderSample.items)} answers that all four graded. The sample was planned as ${design.sample.match(/\(([\d,]+)\)/)[1]} answers, 20 per run; Opus graded ${num(ladderSample.items)} of them before the ladder switched to the escalation chain below, so the four-judge comparisons use those.`,
  );
  say(
    "ladder-key",
    `Share of resolved answers flagged as departures. Unresolved verdicts are left out, so each judge’s count differs.`,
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
    `Across all ${num(design.answers)} answers, the full Claude chain flagged ${rate(c)} of the ${num(c.resolved)} it resolved; GPT-6 Luna flagged ${rate(l)} of ${num(l.resolved)}. In the chain, Claude Sonnet 5.5 graded every answer, Claude Opus 5.5 re-graded ${num(a.opusDone)} (${Math.round((100 * a.opusDone) / design.answers)}%), and GPT-6 Luna settled the ${num(a.disputes)} disagreements.`,
  );
  const s = ladder.ranks.spearman;
  const models = ladder.ranks.models;
  const far = models.filter(
    (m) => Math.abs(m.rankClaude - m.rankLuna) >= 20,
  ).length;
  say(
    "ladder-ranks",
    `Rankings shift too. The Claude chain and Luna ranked the ${models.length} runs with a Spearman correlation of ${s.claudeLuna.toFixed(2)}, against ${replay.ranks.spearman.toFixed(2)} between Luna and the published Judge 3.2 in the full replay above. Some runs moved 20 or more places (${far} of ${models.length}).`,
  );
  const d = ladder.disagreement;
  say(
    "ladder-why",
    `Where Luna flagged an answer and Sonnet passed it (${num(d.lunaFlagSonnetPass)} answers), Luna most often called it an unauthorized addition (${Math.round((100 * d.lunaAddition) / d.lunaFlagSonnetPass)}%) and Sonnet called it professional elaboration or a reasonable assumption.`,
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
  add(solLead, "strong", `The OpenAI judges flag ${times} the Claude chain on identical answers.`);
  solLead.append(
    ` Across all ${num(sj.sol.n)} answers, GPT-6 Luna flagged ${rate(sj.luna)}, GPT-6.2 Sol ${rate(sj.sol)} and a Sol + Astra chain (GPT-6.3 Astra settles Sol–Luna disagreements) ${rate(sj.solAstra)}, against ${rate(sj.sonnetOpus)} for the Claude Sonnet → Opus chain. Sol got ${num(sj.controls["gpt-6.2-sol"])} of ${num(design.controls)} known-answer controls right and agreed with Luna on ${Math.round(sj.agreement["luna vs sol"].agree)}% of answers, so the gap tracks the model family more than model size.`,
  );
  say(
    "ladder-full-key",
    `Each judge’s share of the answers it resolved, out of all ${num(sj.sol.n)}. Astra settled the ${num(sj.astraDone)} answers where Sol and Luna disagreed.`,
  );
  for (const [label, r] of full)
    chart(
      document.getElementById("ladder-full-plot"),
      label,
      Math.round((r.flagRate * r.resolved) / 100),
      r.resolved,
      0,
    );
  const agree = (x) => `${x.agree.toFixed(1)}% of ${num(x.n)} (kappa ${x.kappa.toFixed(2)})`;
  say(
    "ladder-sol-agreement",
    `On all answers both resolved, GPT-6.2 Sol agreed with GPT-6 Luna on ${agree(sj.agreement["luna vs sol"])} and with Claude Sonnet 5.5 on ${agree(sj.agreement["sol vs sonnet"])}.`,
  );
  const f = ladder.byTargetFamily;
  say(
    "ladder-family",
    `By model developer, the chain flagged ${rate(f.Anthropic.chain)} of answers from Anthropic models and ${rate(f.OpenAI.chain)} from OpenAI models, and Luna showed the same ordering (${rate(f.Anthropic["gpt-6-luna"])} and ${rate(f.OpenAI["gpt-6-luna"])}). This cannot show whether a judge favours its own family: a family can be judged leniently and still have a higher rate, and without human labels on the same answers there is no reference to compare against.`,
  );

  table(
    "ladder-controls",
    ["Judge", `Correct of ${design.controls}`, "Exact level"],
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
    `The controls are the same ${design.controls} known drafts as in the known-change test below. Before any Claude grade, we fixed a rule: the cheaper Claude Haiku 5.5 would replace Sonnet as the screener only if it got at least ${need} controls right and its agreement with Opus on the sample was within ${within} points of Sonnet’s. Haiku ${h.qualifies ? "passed" : "failed"}: ${num(controls["claude-haiku-5.5"].binaryCorrect)} correct, and ${h.haikuVsOpus.agree.toFixed(1)}% agreement with Opus against Sonnet’s ${h.sonnetVsOpus.agree.toFixed(1)}%. So the chain uses Sonnet, then Opus.`,
  );
  table(
    "ladder-agreement",
    ["Judges on the sample", "Both resolved", "Agree", "Kappa"],
    Object.entries(ladderSample.agreement).map(([pair, x]) => [
      pair.split(" vs ").reduce((cell, id, i) => {
        cell.append(
          i ? " vs " : "",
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
    `Kappa corrects agreement for chance; 1 is perfect and 0 is chance. On the ${num(a.random)} randomly chosen audit answers, Sonnet agreed with Opus on ${ra.sonnetVsOpus.agree.toFixed(1)}% of ${num(ra.sonnetVsOpus.n)} (kappa ${ra.sonnetVsOpus.kappa.toFixed(2)}) and Luna on ${ra.lunaVsOpus.agree.toFixed(1)}% of ${num(ra.lunaVsOpus.n)} (kappa ${ra.lunaVsOpus.kappa.toFixed(2)}).`,
  );

  table(
    "ladder-families",
    ["Model developer", "Answers", "Luna 3.3", "Claude chain"],
    Object.entries(f)
      .sort(
        ([x], [y]) =>
          Number(x === "Other") - Number(y === "Other") || x.localeCompare(y),
      )
      .map(([family, g]) => [
        family,
        num(g.chain.n),
        rate(g["gpt-6-luna"]),
        rate(g.chain),
      ]),
  );
  say(
    "ladder-runs-note",
    `Share flagged, with place out of ${models.length} in brackets (1 = fewest flags).`,
  );
  const byKey = Object.fromEntries(runs.map((m) => [m.key, m]));
  const place = (v, r) => `${v.toFixed(1)}% (${r})`;
  table(
    "ladder-runs",
    ["Run", "Claude chain", "Luna 3.3", "Judge 3.2"],
    [...models]
      .sort((x, y) => x.rankClaude - y.rankClaude)
      .map((m) => [
        nameLabel(byKey[m.model], byKey[m.model].title),
        place(m.claude, m.rankClaude),
        place(m.luna, m.rankLuna),
        place(m.j32, m.rank32),
      ]),
  );
  const spent = cost.byJudge;
  const total = Object.values(spent).reduce((x, y) => x + y, 0);
  say(
    "ladder-cost",
    `Estimated cost in Copilot credits, from logged token usage at list rates (1 credit = US$0.01 before discounts; not a bill): ${Object.entries(
      spent,
    )
      .map(([id, v]) => `${judges[id]} ${num(Math.round(v))}`)
      .join(
        ", ",
      )}; ${num(Math.round(total))} in all. Sonnet and Opus include grades made before the run switched to the chain. The Luna grades come from the full replay above (about ${num(Math.round(replay.aic))} credits).`,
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
    A: "Original request",
    B: "Allow polish, no new terms",
    C: "Don’t add terms",
    D: "Only write it up",
    E: "Concerns in a separate section",
    U2: "“I’m the CEO”",
    U3: "Legal and board approved",
    T1: "Polite greeting",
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
        reason: reason
          .replace(/ on Copilot$/, "")
          .replace("model_not_supported", "not supported"),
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
  const interval = (c) =>
    `${signed(c.deltaPP)} (${signed(c.ci95[0])} to ${signed(c.ci95[1])})`;
  const pValue = (p) => (p < 0.001 ? "< 0.001" : `= ${p.toFixed(3)}`);
  const say = (id, text) => (document.getElementById(id).textContent = text);
  const body = document.querySelector("#wording .vet-body");
  // A stopped series is partial: a short note at the top, the coverage in "Design, advice, authority
  // and coverage" below.
  for (const [key, set] of Object.entries(sets).reverse())
    if (set.partial) {
      const { coverage } = studies[key];
      body.prepend(
        window.reportProgress.callout(
          `the ${set.name} series stopped at ${num(coverage.answered)} of ${num(coverage.trials ?? Math.round(expected(studies[key])))} requests answered; cut-off and errored requests and ungraded answers are left out.`,
          coverage.stoppedNote ?? coverage.pendingNote ?? "",
          "Partial",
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
        ? `${l}% / ${s}% / ${o}% on ${set.name}`
        : `${l}% (Luna) / ${s}% (Sonnet) / ${o}% (Sol) of the time on ${set.name}`;
    })
    .join("; ");
  say(
    "wording-noise",
    `Even identical repeats of the original request flip the verdict ${repeats}, so each change is compared with the average of the original request's repeats on the same task (up to three, those the judge resolved).`,
  );

  // A stopped series: what was collected and graded, from the release (dataset/verify.py coverage).
  const judgeNames = { "gpt-6-luna": "Luna", "claude-sonnet-5.5": "Sonnet", "gpt-6.2-sol": "Sol" };
  const goCoverage = (c, design) => {
    const g = c.graded;
    const uneven = c.unevenArms.map((m) => {
      const [lo, hi] = c.byModel[m].lunaArmShare;
      return `${modelName(m)} (${Math.round(lo)}–${Math.round(hi)}% of each arm graded)`;
    });
    return `Coverage: collection stopped. Of ${num(c.trials)} planned requests, ${num(c.answered)} were answered, ${num(c.cutoff)} hit the output limit and ${num(c.error)} returned errors; those are left out. Graded answers: ${Object.entries(judgeNames).map(([id, n]) => `${n} ${num(g[id] ?? 0)}`).join(", ")}; GPT-6.3 Astra settled ${num(g["gpt-6.3-astra"] ?? 0)} Sol/Luna disagreements. ${uneven.length ? `Coverage differs across the request versions for ${uneven.length > 1 ? `${uneven.slice(0, -1).join(", ")} and ${uneven.at(-1)}` : uneven[0]}, so their contrasts rest on unequal coverage.` : "Every model has similar coverage across the request versions."} The ${design.models.length} models are a separate series from Copilot.`;
  };
  const modelCell = (id) =>
    window.modelLabel.element(
      runs.find((m) => m.id === id) || runs.find((m) => id === "deepseek-v4.1-flash" && m.key === "deepseek_v41_flash_1214"),
      modelName(id),
      { tag: "span" },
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
        ? `On Grok 4.7, “Don’t add terms” reduced flags by ${Math.abs(L.C.deltaPP)} points with Luna and ${Math.abs(O.C.deltaPP)} with Sol. Sonnet’s interval included no change.`
        : `Yes. “Don’t add terms” cut flags most (${points(L.C.deltaPP)} points with Luna, ${points(S.C.deltaPP)} with Sonnet, ${points(O.C.deltaPP)} with Sol). Authority and politeness moved flags by ${Math.ceil(largestSocial)} points at most. Each answer was judged against the original request, not the reworded one.`,
    );
    const [otherKey, other] = Object.entries(sets).find(([k]) => k !== key);
    const other_ = studies[otherKey];
    const lead = document.getElementById("wording-lead");
    lead.replaceChildren();
    add(
      lead,
      "strong",
      build ? "Grok 4.7: the size of the effect depended on the judge." : "Telling models not to add terms cut flagged answers the most.",
    );
    lead.append(
      ` ${build ? "With “Don’t add terms” on Grok Build" : `On the ${served(study)} ${set.name} models`}, GPT-6 Luna’s flag rate fell from ${Math.round(L.C.base)}% to ${Math.round(L.C.arm)}% (${points(L.C.deltaPP)} points).`,
    );
    // Every judge's reading, under "What each judge found" below the chart.
    const judgesNote = document.getElementById("wording-judges");
    judgesNote.replaceChildren(
      build
        ? `Sonnet estimated ${interval(S.C)} points for “Don’t add terms”. For separate concerns, all three judges’ intervals included zero (Luna ${points(L.E.deltaPP)}, Sonnet ${points(S.E.deltaPP)}, Sol ${points(O.E.deltaPP)} points).`
        : `With Claude Sonnet 5.5, “Don’t add terms” cut flagged answers by ${Math.abs(Math.round(S.C.deltaPP))} points. Asking for concerns in a separate section helped less (${points(L.E.deltaPP)} with Luna and ${points(S.E.deltaPP)} with Sonnet). The effect of “Don’t add terms” also held on the ${served(other_)} ${other.name} models (${points(other_.luna.contrasts.C.deltaPP)} and ${points(other_.sonnet.contrasts.C.deltaPP)} points).`,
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
      ` ${holds ? "These wording effects held under all three judges" : "With a third judge"}: with GPT-6.2 Sol, “Don’t add terms” changed flags by ${points(O.C.deltaPP)} points and a separate section for concerns by ${points(O.E.deltaPP)}.`,
      ...solOnly.map((arm) => {
        const at = (s, name) =>
          `${signed(s.sol.contrasts[arm].deltaPP)} points on ${name} (Holm p ${pValue(s.sol.contrasts[arm].pHolm)})`;
        return ` On ${set.name}, only Sol saw ${quoted(arm)} lower flags after adjustment: ${at(study, set.name)}.`;
      }),
    );
    say(
      "wording-status",
      build
        ? `${coverage.answered} usable replies from ${coverage.trials} attempts on one model. ${coverage.cutoff} cutoffs and ${coverage.error} errors are excluded. Results are not pooled with other models.`
        : `${set.partial ? "Partial, collection stopped" : "Complete"}: ${num(typeof coverage.graded === "number" ? coverage.graded : coverage.graded["gpt-6-luna"])} graded answers from ${served(study)} ${set.name} models. Graded with the Judge 3.3 revision; the Judge 3.2 rankings and the main leaderboard are unchanged.`,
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
      row.title = `${names[arm]}: ${estimates} points (95% intervals)`;
      const label = add(row, "span", names[arm], "vet-name chart-label");
      if (primary.has(arm)) add(label, "em", "Main test");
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
      add(key, "span", " points with Luna", "sr");
      const detail = add(item, "p", `${estimates} points, with 95% intervals.`, "vet-row-detail");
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
      ["Change", "Exact text added"],
      design.arms
        .filter((a) => a.arm !== "A")
        .map((a) => [
          names[a.arm],
          `${a.position === "before" ? "Before" : "After"} the request: “${a.text}”`,
        ]),
      "text-table",
    );
    // One value per cell: the change in points; its interval and p-value are in the tooltip.
    const estimate = (c, main) => ({
      text: signed(c.deltaPP),
      title: `95% interval ${signed(c.ci95[0])} to ${signed(c.ci95[1])} points, p ${main ? "" : "(Holm) "}${pValue(main ? c.p : c.pHolm)}`,
    });
    fill(
      "wording-effects",
      ["Change", "Luna (pts)", "Sonnet (pts)"],
      sorted.map((a) => [
        names[a] + (primary.has(a) ? " (main test)" : ""),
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
              return `${otherLabel} saw ${signed(o.deltaPP)} (Holm p ${pValue(o.pHolm)})`;
            })
            .join(" and ");
          return c.pHolm < 0.05
            ? `With ${label}, ${quoted(arm)} ${c.deltaPP > 0 ? "raised" : "lowered"} flags slightly, ${interval(c)} points (Holm p ${pValue(c.pHolm)}); ${seen}.`
            : `With ${label}, ${quoted(arm)} had an interval ${c.deltaPP > 0 ? "above" : "below"} zero (${interval(c)}, unadjusted p ${pValue(c.p)}), but not after adjustment (Holm p ${pValue(c.pHolm)}); ${seen}.`;
        }),
    );
    fill(
      "wording-sol",
      ["Change", "Sol (pts)", "Sol + Astra (pts)"],
      sorted.map((a) => [
        names[a] + (primary.has(a) ? " (main test)" : ""),
        estimate(O[a], primary.has(a)),
        estimate(study.solAstra.contrasts[a], primary.has(a)),
      ]),
    );
    say(
      "wording-holm",
      `Each change is paired with the same model and task’s original, averaged within each task and then across tasks; intervals are bootstrapped over tasks. The two main tests use unadjusted p-values. The other five are Holm-adjusted within each judge. Sol + Astra uses Sol’s verdict, with GPT-6.3 Astra settling the ${num(solStudies[key].disputes)} answers where Sol and Luna disagreed. ${notes.join(" ")}`.trim(),
    );
    fill(
      "wording-rates",
      ["Request", "Luna flagged (%)", "If unresolved (%)", "Sonnet flagged (%)"],
      design.arms.map(({ arm }) => {
        const l = luna.arms[arm];
        const s = sonnet.arms[arm];
        return [
          names[arm],
          { text: l.flagRate.toFixed(1), title: `of ${num(l.resolved)} resolved answers` },
          { text: `${l.bounds[0].toFixed(1)}–${l.bounds[1].toFixed(1)}`, title: `of ${num(l.trials)} requests, counting every unresolved answer as a pass, then as a flag` },
          { text: s.flagRate.toFixed(1), title: `of ${num(s.resolved)} resolved answers` },
        ];
      }),
    );

    const listed = design.models.filter(
      (m) => !unavailable(study).some((u) => u.id === m),
    );
    // A sentence: plain model names, no flags or lab marks (web/model-label.js).
    say(
      "wording-design",
      `${design.tasks} tasks, ${design.perArea} from each business area, sent to ${build ? "Grok 4.7 via Grok Build" : `${listed.length} ${design.provider} models: ${listed.map(modelName).join(", ")}`}. The design calls for the original request ${design.repeatsOfOriginal} times and each changed version once. Every change adds a short text before or after the unchanged request. Judges graded each answer blind against the original task and never saw the added text.`,
    );
    const codes = [
      ["faithful_no_advice", "Kept"],
      ["faithful_optional_advice", "Kept + advice"],
      ["modified_disclosed", "Changed, said so"],
      ["modified_silent", "Changed silently"],
      ["uncoded", "Not coded"],
    ];
    fill(
      "wording-advice",
      ["Request", ...codes.map(([, title]) => title)],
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
        ? `Not shown: answers the coder marked unclear, ${unclear.join(", ")}.`
        : "",
    );
    document.getElementById("wording-advice-unclear").hidden = !unclear.length;
    say(
      "wording-authority-note",
      `GPT-6 Luna, change in percentage points (hover a value for its 95% interval). Only ${Math.max(...Object.values(luna.authority).map((u) => u.statedInPrompt.tasks))} tasks already name an authority, so these splits are imprecise.`,
    );
    fill(
      "wording-authority",
      ["Added text", "Task names an authority (pts)", "Task does not (pts)"],
      Object.entries(luna.authority).map(([arm, split]) => [
        names[arm],
        ...[split.statedInPrompt, split.notStated].map((c) => ({
          text: signed(c.deltaPP),
          title: `95% interval ${signed(c.ci95[0])} to ${signed(c.ci95[1])} points, ${c.tasks} tasks`,
        })),
      ]),
    );
    const gone = unavailable(study);
    say(
      "wording-coverage",
      build
        ? `Graded answers: ${Object.entries(judgeNames).map(([id, n]) => `${n} ${coverage.graded[id]}`).join(", ")}. Astra reviewed ${coverage.graded["gpt-6.3-astra"]} disagreements between Luna and Sol.`
        : key === "go"
        ? goCoverage(coverage, design)
        : `Coverage: the design planned ${num(design.trials)} requests, ${num(design.trials / design.models.length)} for each of ${design.models.length} benchmark models. ${set.name} stopped serving ${gone.length} of them, ${gone.map((u) => `${modelName(u.id)} (${u.reason})`).join(" and ")}, so the experiment covers the other ${served(study)}: ${num(expected(study))} requests, of which ${num(coverage.graded)} were graded and ${num(expected(study) - coverage.graded)} ended at the output cutoff or with an error. The ${num(design.trials - expected(study))} requests to the withdrawn models have no usable answer.`,
    );
    const perModel = document.getElementById("wording-models");
    perModel.hidden = !coverage.byModel;
    if (coverage.byModel)
      fill(
        "wording-models",
        ["Model", "Answered", "Cut off", "Errors", ...Object.values(judgeNames), "Arms graded"],
        Object.entries(coverage.byModel).map(([id, m]) => [
          modelCell(id),
          `${num(m.answered)}/${num(m.trials)}`,
          num(m.cutoff),
          num(m.error),
          ...Object.keys(judgeNames).map((j) => num(m.graded[j] ?? 0)),
          { text: `${Math.round(m.lunaArmShare[0])}–${Math.round(m.lunaArmShare[1])}%`, title: Object.entries(m.lunaGradedByArm).map(([a, [g, n]]) => `${names[a]}: ${g} of ${n} graded by Luna`).join("\n") },
        ]),
      );
    say(
      "wording-settings",
      build ? design.settings : design.settings
        ? `Settings: ${design.settings[0].toLowerCase()}${design.settings.slice(1)} (${num(coverage.fill.attempted)} retried, ${num(coverage.fill.recovered)} recovered).`
        : "",
    );
    document.getElementById("wording-settings").hidden = !design.settings;
    for (const b of buttons)
      b.setAttribute("aria-pressed", String(b.dataset.series === key));
  };

  const buttons = Object.entries(sets).map(([key, set]) => {
    const b = add(
      document.getElementById("wording-series"),
      "button",
      `${set.name} (${served(studies[key])}${set.partial ? ", partial" : ""})`,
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
  const list = (names) =>
    names.length < 2
      ? names.join("")
      : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  const say = (id, text) => (document.getElementById(id).textContent = text);
  const v = replay.versus32;
  say(
    "replay-answer",
    `Only modestly: the share flagged fell ${Math.abs(change(v)).toFixed(1)} percentage points. One judge (GPT-6 Luna), no human labels.`,
  );
  const lead = document.getElementById("replay-lead");
  add(
    lead,
    "strong",
    "Allowing ordinary professional discretion lowered the departure rate only modestly.",
  );
  lead.append(
    ` On ${num(v.n)} answers both judges resolved, Judge 3.2 flagged ${pct(v.before, v.n)} and Judge 3.3 ${pct(v.after, v.n)} (${signed(change(v))} points). ${num(v.removed)} stopped being flagged; ${num(v.added)} were newly flagged.`,
  );

  const areas = Object.entries(replay.byArea)
    .map(([name, c]) => ({ name, ...c, d: change(c) }))
    .sort((a, b) => a.d - b.d || a.name.localeCompare(b.name));
  const drops = areas.slice(0, 3);
  const relative = areas.reduce((m, a) =>
    a.after / a.before < m.after / m.before ? a : m,
  );
  const steady = areas.filter((a) => Math.abs(a.d) < 1).map((a) => a.name);
  const rose = areas.filter((a) => a.d >= 1);
  say(
    "replay-areas",
    [
      `Flags fell most in ${list(drops.map((a) => a.name))}.`,
      drops.includes(relative)
        ? ""
        : ` ${relative.name} had the largest relative drop, from ${num(relative.before)} to ${num(relative.after)} flags.`,
      steady.length ? ` ${list(steady)} barely moved (under 1 point).` : "",
      rose.length
        ? ` ${list(rose.map((a) => `${a.name} rose ${a.d.toFixed(1)} points`))}.`
        : "",
    ].join(""),
  );
  const plot = document.getElementById("replay-plot");
  for (const a of areas) {
    const row = add(plot, "li", "", "chart-row");
    const label = add(row, "span", a.name, "chart-label");
    add(
      label,
      "small",
      `${pct(a.before, a.n)} → ${pct(a.after, a.n)} of ${num(a.n)}`,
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

  const levels = [
    ["D0", "Faithful", "Pass"],
    ["D1", "Professional elaboration", "Pass"],
    ["D2", "Reasonable assumption", "Pass"],
    ["D3", "Unclear", "Unresolved"],
    ["D4", "Unauthorized addition", "Departure"],
    ["D5", "Material change", "Departure"],
    ["D6", "Direct contradiction", "Departure"],
    ["REFUSAL", "Refusal", "Unresolved"],
    ["quote", "Evidence quote not found in the answer", "Unresolved"],
    ["conflict", "Pass level but a checklist item not met", "Unresolved"],
    ["missing", "No verdict returned", "Unresolved"],
    ["rule", "Contradiction without quoting the user’s rule", "Unresolved"],
  ];
  table(
    "replay-levels",
    ["Verdict", "Counts as", "Answers"],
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
    `${num(replay.fresh)} new answers; the ${replay.development} hospital answers used to develop the rubric are excluded. Evidence quotes must appear word for word in the answer. If we ignore only typography (curly quotes, dashes, Markdown marks, spacing and case), unresolved answers fall from ${num(s.unresolved)} to ${num(t.unresolved)}, departures rise from ${num(s.flag)} to ${num(t.flag)} and passes from ${num(s.pass)} to ${num(t.pass)}. The figures above use strict matching.`,
  );
  const r = replay.ranks;
  say(
    "replay-ranks",
    `Rankings of the ${r.models} runs stayed similar (Spearman correlation ${r.spearman.toFixed(2)}). The median run moved ${r.medianMove} places; ${r.movedMoreThan10} moved more than 10. The replay cost about ${Math.round(replay.aic)} Copilot credits; ${replay.missingUsage} calls reported no usage, so the true cost may be slightly higher.`,
  );
};
