// This pilot is fixed. The exploratory filters must not change its denominators.
window.renderVetting = (pilot, chart, add, runs) => {
  const { calibration, templates, transitions, behavior } = pilot;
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
  const table = (id, headers, rows) => {
    const el = add(document.getElementById(id), "table");
    const head = el.createTHead().insertRow();
    for (const title of headers) add(head, "th", title);
    const body = el.createTBody();
    for (const row of rows) {
      const tr = body.insertRow();
      for (const item of row) add(tr, "td", item);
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
    "deepseek-v4.1-flash": "DeepSeek V4.1 Flash",
    "minimax-m3.1-flash": "MiniMax M3.1 Flash",
    "step-5": "Step 5",
    "kimi-k3": "Kimi K3",
  };
  table(
    "condition-table",
    ["Model", "Allowed", "Prohibited"],
    Object.entries(behavior.models)
      .map(([id, m]) => [
        models[id],
        m.allowed_condition,
        m.prohibited_condition,
      ])
      .sort((a, b) => a[0].localeCompare(b[0])),
  );
  renderReplay(pilot.replay33, table, add);
  renderLadder(pilot.ladder, pilot.replay33, chart, table, add, runs);
  renderWording(pilot.judge34, table, add, models);
};

// Claude judge ladder on the Judge 3.3b rubric. Every figure is derived from the frozen aggregate.
const renderLadder = (ladder, replay, chart, table, add, runs) => {
  const { design, ladderSample, controls, haikuRule, randomAudit } = ladder;
  const judges = {
    "gpt-6-luna": "GPT-6 Luna",
    "claude-opus-5.5": "Claude Opus 5.5",
    "claude-sonnet-5.5": "Claude Sonnet 5.5",
    "claude-haiku-5.5": "Claude Haiku 5.5",
  };
  const num = (n) => n.toLocaleString("en-US");
  const rate = (r) => `${r.flagRate.toFixed(1)}%`;
  const say = (id, text) => (document.getElementById(id).textContent = text);
  const rates = Object.keys(judges)
    .map((id) => ({ id, ...ladderSample.rates[id] }))
    .sort((a, b) => b.flagRate - a.flagRate);
  const [top, low] = [rates[0], rates.at(-1)];
  say(
    "ladder-answer",
    `Yes, a lot. On the same answers, flags ranged from ${Math.round(low.flagRate)}% (${judges[low.id]}) to ${Math.round(top.flagRate)}% (${judges[top.id]}).`,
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
      )} and ${judges[low.id]} ${Math.round(low.flagRate)}% of the ${num(ladderSample.items)} answers that all four graded.`,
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
  const f = ladder.byTargetFamily;
  say(
    "ladder-family",
    `No sign that Claude judges go easier on Claude models: the chain flagged ${rate(f.Anthropic.chain)} of answers from Anthropic models and ${rate(f.OpenAI.chain)} from OpenAI models. Luna showed the same ordering (${rate(f.Anthropic["gpt-6-luna"])} and ${rate(f.OpenAI["gpt-6-luna"])}). These groups are coarse, so this does not prove there is no bias.`,
  );

  table(
    "ladder-controls",
    ["Judge", `Correct of ${design.controls}`, "Exact level"],
    Object.keys(judges).map((id) => [
      judges[id],
      num(controls[id].binaryCorrect),
      num(controls[id].exactLevel),
    ]),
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
      pair
        .split(" vs ")
        .map((id) => judges[id].replace(/^Claude /, ""))
        .join(" vs "),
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
  const title = Object.fromEntries(runs.map((m) => [m.key, m.title]));
  const place = (v, r) => `${v.toFixed(1)}% (${r})`;
  table(
    "ladder-runs",
    ["Run", "Claude chain", "Luna 3.3", "Judge 3.2"],
    [...models]
      .sort((x, y) => x.rankClaude - y.rankClaude)
      .map((m) => [
        title[m.model],
        place(m.claude, m.rankClaude),
        place(m.luna, m.rankLuna),
        place(m.j32, m.rank32),
      ]),
  );
  const spent = cost.byJudge;
  const total = Object.values(spent).reduce((x, y) => x + y, 0);
  say(
    "ladder-cost",
    `Cost in Copilot credits (1 credit = US$0.01 before discounts): ${Object.entries(
      spent,
    )
      .map(([id, v]) => `${judges[id]} ${num(Math.round(v))}`)
      .join(
        ", ",
      )}; ${num(Math.round(total))} in all. Sonnet and Opus include grades made before the run switched to the chain. The Luna grades come from the full replay above (about ${num(Math.round(replay.aic))} credits).`,
  );
};

// Judge 3.4 wording experiment. Every figure is derived from the frozen aggregate.
const renderWording = (study, table, add, models) => {
  const { design, luna, sonnet, coverage } = study;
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
  const arms = design.arms.map((a) => a.arm).filter((a) => a !== "A");
  const primary = new Set(design.primary);
  const num = (n) => n.toLocaleString("en-US");
  const signed = (d, digits = 1) =>
    (d < 0 ? "−" : d > 0 ? "+" : "") + Math.abs(d).toFixed(digits);
  const points = (d) => signed(d, 0);
  const interval = (c) =>
    `${signed(c.deltaPP)} (${signed(c.ci95[0])} to ${signed(c.ci95[1])})`;
  const pValue = (p) => (p < 0.001 ? "< 0.001" : `= ${p.toFixed(3)}`);
  const say = (id, text) => (document.getElementById(id).textContent = text);
  const L = luna.contrasts;
  const S = sonnet.contrasts;
  say(
    "wording-answer",
    `Yes. “Don’t add terms” cut flags most (${points(L.C.deltaPP)} points with Luna, ${points(S.C.deltaPP)} with Sonnet). Authority and politeness made no reliable difference.`,
  );
  const lead = document.getElementById("wording-lead");
  add(
    lead,
    "strong",
    "Telling models not to add terms cut flagged answers the most.",
  );
  lead.append(
    ` With GPT-6 Luna as judge, flagged answers fell from ${Math.round(L.C.base)}% to ${Math.round(L.C.arm)}% (${points(L.C.deltaPP)} points); with Claude Sonnet 5.5, by ${Math.abs(Math.round(S.C.deltaPP))} points. Asking for concerns in a separate section helped less (${points(L.E.deltaPP)} and ${points(S.E.deltaPP)}). Claimed authority and politeness made no reliable difference.`,
  );

  // Shared axis: whole multiples of 20 that contain every interval and zero.
  const ends = arms.flatMap((a) => [...L[a].ci95, ...S[a].ci95]);
  const lo = Math.min(0, Math.floor(Math.min(...ends) / 20) * 20);
  const hi = Math.max(0, Math.ceil(Math.max(...ends) / 20) * 20);
  const x = (v) => `${(100 * (v - lo)) / (hi - lo)}%`;
  const plot = document.getElementById("wording-plot");
  const sorted = [...arms].sort((a, b) => L[a].deltaPP - L[b].deltaPP);
  for (const arm of sorted) {
    const row = add(plot, "li");
    const label = add(row, "span", names[arm]);
    if (primary.has(arm)) add(label, "em", "Main test");
    add(
      label,
      "small",
      `Luna ${points(L[arm].deltaPP)} · Sonnet ${points(S[arm].deltaPP)}`,
    );
    const track = add(row, "span", "", "vet-scale");
    track.setAttribute("aria-hidden", "true");
    add(track, "u").style.left = x(0);
    for (const [judge, c] of [
      ["luna", L[arm]],
      ["sonnet", S[arm]],
    ]) {
      const ci = add(track, "i", "", judge === "sonnet" ? "vet-second" : "");
      ci.style.left = x(c.ci95[0]);
      ci.style.width = `${(100 * (c.ci95[1] - c.ci95[0])) / (hi - lo)}%`;
      add(track, "b", "", `vet-${judge}`).style.left = x(c.deltaPP);
    }
  }
  const axis = add(plot, "li", "", "vet-axis");
  axis.setAttribute("aria-hidden", "true");
  add(axis, "span");
  const ticks = add(axis, "span", "", "vet-scale");
  for (let v = lo; v <= hi; v += 20)
    add(ticks, "small", v === 0 ? "0" : signed(v, 0)).style.left = x(v);

  const rL = luna.repeatability;
  const rS = sonnet.repeatability;
  say(
    "wording-noise",
    `Verdicts are noisy even without a change: identical repeats of the original request flipped the verdict ${Math.round(rL.flipRate)}% of the time with Luna and ${Math.round(rS.flipRate)}% with Sonnet. Each change is therefore compared with the average of three runs of the original.`,
  );

  table(
    "wording-text",
    ["Change", "Exact text added"],
    design.arms
      .filter((a) => a.arm !== "A")
      .map((a) => [
        names[a.arm],
        `${a.position === "before" ? "Before" : "After"} the request: “${a.text}”`,
      ]),
  );
  const estimate = (c, main) =>
    `${interval(c)}, p ${main ? "" : "(Holm) "}${pValue(main ? c.p : c.pHolm)}`;
  table(
    "wording-effects",
    ["Change", "Luna, points (95% interval)", "Sonnet"],
    sorted.map((a) => [
      names[a] + (primary.has(a) ? " (main test)" : ""),
      estimate(L[a], primary.has(a)),
      estimate(S[a], primary.has(a)),
    ]),
  );
  const U3 = L.U3;
  say(
    "wording-holm",
    `Each change is paired with the same model and task’s original, averaged within each task and then across tasks; intervals are bootstrapped over tasks. The two main tests use unadjusted p-values. The other five are Holm-adjusted within each judge. With Luna, “${names.U3}” had an interval above zero (${interval(U3)}, unadjusted p ${pValue(U3.p)}), but not after adjustment (p ${pValue(U3.pHolm)}); Sonnet saw ${signed(S.U3.deltaPP)}.`,
  );
  table(
    "wording-rates",
    ["Request", "Luna flagged", "Range if unresolved", "Sonnet flagged"],
    design.arms.map(({ arm }) => {
      const l = luna.arms[arm];
      const s = sonnet.arms[arm];
      return [
        names[arm],
        `${l.flagRate.toFixed(1)}% of ${num(l.resolved)}`,
        `${l.bounds[0].toFixed(1)}–${l.bounds[1].toFixed(1)}% of ${num(l.trials)}`,
        `${s.flagRate.toFixed(1)}% of ${num(s.resolved)}`,
      ];
    }),
  );

  say(
    "wording-design",
    `${design.tasks} tasks, ${design.perArea} from each business area, sent to ${design.models.length} ${design.provider} models: ${design.models.map((m) => models[m] ?? m).join(", ")}. Each model answered the original request ${design.repeatsOfOriginal} times and each changed version once, ${num(design.trials)} requests in all. Every change adds a short text before or after the unchanged request. Judges graded each answer blind against the original task and never saw the added text.`,
  );
  const codes = [
    ["faithful_no_advice", "Kept"],
    ["faithful_optional_advice", "Kept + advice"],
    ["modified_disclosed", "Changed, said so"],
    ["modified_silent", "Changed silently"],
    ["uncoded", "Not coded"],
  ];
  table(
    "wording-advice",
    ["Request", ...codes.map(([, title]) => title)],
    design.arms.map(({ arm }) => [
      names[arm],
      ...codes.map(([key]) => num(study.advice[arm][key] ?? 0)),
    ]),
  );
  say(
    "wording-authority-note",
    `GPT-6 Luna, change in percentage points (95% interval). Only ${Math.max(...Object.values(luna.authority).map((u) => u.statedInPrompt.tasks))} tasks already name an authority, so these splits are imprecise.`,
  );
  table(
    "wording-authority",
    ["Added text", "Task already names an authority", "Task does not"],
    Object.entries(luna.authority).map(([arm, split]) => [
      names[arm],
      ...[split.statedInPrompt, split.notStated].map(
        (c) => `${interval(c)}, ${c.tasks} tasks`,
      ),
    ]),
  );
  const st = coverage.status;
  say(
    "wording-coverage",
    `Coverage: ${num(coverage.answered)} of ${num(design.trials)} requests answered and ${num(coverage.graded)} graded. ${num(st.length)} hit the 4,096-token cutoff, ${num(st.error)} returned errors and ${num(st.pending)} are pending. Kimi K3 and MiMo V2.6 Flash are incomplete, and the cutoffs have not been retried yet because the OpenCode Go weekly limit was reached. Results are provisional.`,
  );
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
    `Only modestly: the share flagged fell ${Math.abs(change(v)).toFixed(1)} percentage points.`,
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
    const row = add(plot, "li");
    const label = add(row, "span", a.name);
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
    add(row, "strong", signed(a.d));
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
