// This pilot is fixed. The exploratory filters must not change its denominators.
window.renderVetting = (pilot, chart, add) => {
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
