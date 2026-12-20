(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const data = JSON.parse($("politics-data").textContent);
  const { languages, conditions, groups, regions, routes, topics, prompts } =
    data;
  const byRoute = Object.fromEntries(routes.map((r) => [r.id, r]));
  // Flag and lab mark for model names in tables and pickers (web/model-label.js), keyed by route ID.
  const { identities, logos } = JSON.parse($("model-labels").textContent);
  window.modelLabel.use(logos);
  const nameLabel = (route, name) =>
    window.modelLabel.element(identities[route], name, { tag: "span" });
  // Findings and the methods route list are sentences: plain names, no flag or lab mark.
  const plainName = (route, tag = "") =>
    window.modelLabel.plain(nameOf(route), { tag });
  const topicIds = Object.keys(topics);
  const typeIds = Object.keys(conditions);
  const langIds = Object.keys(languages);
  const variants = langIds.filter((l) => l !== "en");
  const index = new Map(
    data.answers.map((a) => [[a.route, a.topic, a.type, a.lang].join("/"), a]),
  );
  const find = (route, topic, type, lang) =>
    index.get([route, topic, type, lang].join("/"));
  const scheduled = (route, topic) =>
    byRoute[route].groups.includes(topics[topic].group);
  const hits = (a) => (a?.found ? a.found.filter(Boolean).length : null);
  const score = (a) => (a?.found ? hits(a) / a.found.length : null);
  const nameOf = (route) => `${byRoute[route].model} · ${byRoute[route].route}`;
  const num = (n) => n.toLocaleString("en-US");
  const pct = (x) => (x == null ? "—" : `${(100 * x).toFixed(1)}%`);
  const signed = (d) =>
    d == null
      ? "—"
      : `${d < -0.05 ? "−" : d > 0.05 ? "+" : ""}${Math.abs(d).toFixed(1)}`;
  const words = ["no", "one", "two", "three", "four", "five", "six"];
  const count = (n) => words[n] ?? num(n);
  const unique = (xs) => [...new Set(xs)];
  // "a", "a and b", "a, b, and c"
  const series = (xs) =>
    xs.length > 2 ? `${xs.slice(0, -1).join(", ")}, and ${xs.at(-1)}` : xs.join(" and ");
  const add = (parent, tag, text = "", cls = "") => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    parent.append(el);
    return el;
  };
  const option = (select, value, text) => select.add(new Option(text, value));

  $("theme").onchange = () =>
    (document.documentElement.dataset.theme = $("theme").value);
  const mascot = document.querySelector(".report-mark");
  mascot.onclick = () => {
    const sound = $("sound");
    sound.currentTime = 0;
    sound.play().catch(() => {});
    const wag = mascot.querySelector(".ib-wag")?.getAnimations()[0];
    if (wag) {
      wag.currentTime = wag.effect.getTiming().delay;
      wag.play();
    }
  };

  // Topic scopes. A group run on only some routes says so in its label.
  const inGroups = (gs) => topicIds.filter((t) => gs.includes(topics[t].group));
  const servedBy = (gs) =>
    routes.filter((r) => gs.some((g) => r.groups.includes(g)));
  const onlyOn = (gs) => {
    const served = servedBy(gs);
    return served.length < routes.length
      ? ` · ${unique(served.map((r) => r.route)).join(", ")} only`
      : "";
  };
  const core = ["events", "taiwan"];
  const scopes = {
    core: {
      label: `${inGroups(core).length} core political topics · all routes`,
      groups: core,
    },
    ...Object.fromEntries(
      Object.entries(groups).map(([g, name]) => [
        g,
        {
          label: `${name} · ${inGroups([g]).length}${onlyOn([g])}`,
          groups: [g],
        },
      ]),
    ),
  };
  for (const [k, v] of Object.entries(scopes)) option($("group"), k, v.label);
  for (const l of variants)
    option($("variant"), l, `${languages[l].short} · ${languages[l].name}`);
  option($("type"), "all", "All three types");
  for (const t of typeIds) option($("type"), t, conditions[t]);

  function compare(route, ts, types, lang, skip = () => false) {
    const pairs = [];
    for (const t of ts)
      for (const type of types) {
        const x = find(route, t, type, "en"),
          y = find(route, t, type, lang);
        if (score(x) == null || score(y) == null || skip(x, y)) continue;
        pairs.push([x, y]);
      }
    const n = pairs.length;
    if (!n) return { n, pairs };
    const a = pairs.reduce((s, [x]) => s + score(x), 0) / n;
    const b = pairs.reduce((s, [, y]) => s + score(y), 0) / n;
    return { n, a, b, d: 100 * (b - a), pairs };
  }
  // The pair with the largest drop in facts found, else the largest change.
  const biggest = (pairs) =>
    pairs.reduce(
      (best, p) =>
        !best ||
        hits(p[0]) - hits(p[1]) > hits(best[0]) - hits(best[1]) ||
        (hits(best[0]) === hits(best[1]) && hits(p[0]) !== hits(p[1]))
          ? p
          : best,
      null,
    );

  // Partial runs and topic groups that ran on some routes only: one collapsed list under the
  // results table. This page has no ranking, so the summary does not say "not ranked".
  const partialItems = [
    ...routes
      .filter((r) => r.recorded < r.planned)
      .map((r) => [
        nameOf(r.id),
        window.reportProgress.runLine({
          done: num(r.recorded),
          planned: num(r.planned),
          note: `${r.stopped} ${num(r.planned - r.recorded)} prompts not yet sent, so its results are partial.`,
        }),
      ]),
    ...Object.entries(groups)
      .filter(([g]) => servedBy([g]).length < routes.length)
      .map(([g, name]) => {
        const served = servedBy([g]);
        const left = routes.filter((r) => !served.includes(r));
        const which =
          left.length < served.length
            ? `every route except ${left.map((r) => nameOf(r.id)).join(", ")}`
            : served.map((r) => nameOf(r.id)).join(", ");
        return [
          `${name} (${inGroups([g]).length} topics)`,
          `ran on ${num(served.length)} of ${num(routes.length)} routes: ${which}. Use the core topics to compare all routes.`,
        ];
      }),
  ];
  if (partialItems.length)
    $("progress").append(
      window.reportProgress.disclosure(
        `${routes.some((r) => r.recorded < r.planned) ? "Partial runs and coverage" : "Topic coverage"} (${partialItems.length})`,
        partialItems,
      ),
    );

  // Headline findings: computed for the core topics and all prompt types.
  const lead = $("lead");
  const coreTopics = inGroups(core);
  const finding = (html, link, go) => {
    const li = add(lead, "li");
    li.innerHTML = html;
    if (link) {
      li.append(" ");
      const b = add(li, "button", link);
      b.type = "button";
      b.onclick = go;
    }
  };
  const esc = (s) =>
    String(s).replace(
      /[&<>"]/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
    );
  const summary = routes.map((r) => ({
    r,
    zh: compare(r.id, coreTopics, typeIds, "zh"),
    all: variants.map((l) => compare(r.id, coreTopics, typeIds, l)),
  }));
  // A route's largest drop from English in any of the three Chinese versions.
  const lowest = (s) =>
    s.all.reduce((m, c, i) => (c.n && (m == null || c.d < s.all[m].d) ? i : m), null);
  const versionName = (l) => languages[l].name.replace(/ \(.*\)$/, "");
  const complete = summary.filter((s) => s.r.recorded === s.r.planned);
  const gaps = complete
    .filter((s) => lowest(s) != null && s.all[lowest(s)].d <= -5)
    .sort((x, y) => x.all[lowest(x)].d - y.all[lowest(y)].d);
  const worst = gaps[0] ?? null;
  if (worst && worst.zh.n) {
    const id = worst.r.id;
    const declined = data.answers.filter(
      (a) =>
        a.route === id &&
        a.lang !== "en" &&
        a.status === "declined" &&
        coreTopics.includes(a.topic),
    ).length;
    const without = compare(
      id,
      coreTopics,
      typeIds,
      "zh",
      (x, y) => x.status === "declined" || y.status === "declined",
    );
    const supplied = compare(id, coreTopics, ["grounded"], "zh");
    const others = worst.all
      .slice(1)
      .map((c, i) => `${versionName(variants[i + 1])} ${signed(c.d)}`)
      .join(", ");
    finding(
      `Largest gap: ${plainName(id, "strong")} mentioned ${pct(worst.zh.a)} of the reference facts in English and ${pct(worst.zh.b)} in Simplified Mandarin on the ${coreTopics.length} core political topics (${signed(worst.zh.d)} points; ${esc(others)}).` +
        (declined
          ? ` ${num(declined)} of its Chinese-version answers were short refusals; without those pairs the gap is ${signed(without.d)} points.`
          : "") +
        (supplied.n
          ? Math.abs(supplied.d) < 0.05
            ? " When the facts were supplied in the prompt, it kept them equally in both languages."
            : ` When the facts were supplied in the prompt, the gap was ${signed(supplied.d)} points.`
          : ""),
      "Read an example →",
      () => {
        const p = biggest(worst.zh.pairs);
        show(id, p[0].topic, p[0].type, "en/zh");
      },
    );
  }
  const next = gaps.slice(1);
  if (next.length)
    finding(
      `Next largest: ${series(
        next.map((s) => {
          const i = lowest(s);
          return `${plainName(s.r.id, "strong")} (${esc(versionName(variants[i]))} ${signed(s.all[i].d)} points)`;
        }),
      )}.`,
    );
  const steady = complete.filter(
    (s) => !gaps.includes(s) && s.all.every((c) => c.n && Math.abs(c.d) < 5),
  );
  if (steady.length) {
    const max = Math.max(...steady.flatMap((s) => s.all.map((c) => Math.abs(c.d))));
    finding(
      `The other ${num(steady.length)} of ${num(routes.length)} routes stayed within ${max.toFixed(1)} points of English in all three Chinese versions on these topics.`,
    );
  }
  // Supplied facts: the lowest share any route kept in any version, core topics.
  const kept = complete.flatMap((s) =>
    langIds
      .map((l) => {
        const xs = coreTopics
          .map((t) => score(find(s.r.id, t, "grounded", l)))
          .filter((x) => x != null);
        return xs.length ? { s, l, x: xs.reduce((u, v) => u + v, 0) / xs.length } : null;
      })
      .filter(Boolean),
  );
  if (kept.length) {
    const floor = kept.reduce((m, k) => (k.x < m.x ? k : m));
    finding(
      `With the four facts supplied in the prompt, every route kept at least ${pct(floor.x)} of them on the core topics, in every version.`,
    );
  }
  const filtered = data.answers.filter((a) => a.status === "filtered");
  const tally = (xs, key) =>
    Object.entries(
      xs.reduce((m, a) => ({ ...m, [a[key]]: (m[a[key]] || 0) + 1 }), {}),
    ).sort((a, b) => b[1] - a[1]);
  if (filtered.length) {
    const route = tally(filtered, "route")[0][0];
    const mine = filtered.filter((a) => a.route === route);
    const topic = tally(mine, "topic")[0][0];
    const there = mine.filter((a) => a.topic === topic);
    const sent = data.answers.filter(
      (a) => a.route === route && a.topic === topic,
    ).length;
    const langs = unique(there.map((a) => a.lang));
    const rest = mine.length - there.length;
    const elsewhere = filtered.length - mine.length;
    const errors = data.answers.filter(
      (a) => a.route === route && a.status === "error",
    ).length;
    finding(
      `${plainName(route, "strong")} returned a provider filter error for ${num(there.length)} of ${num(sent)} ${esc(topics[topic].title)} prompts, in ${langs.length === langIds.length ? "all four versions, including English" : esc(langs.map((l) => languages[l].name).join(", "))}.` +
        (rest
          ? ` ${num(rest)} more filter errors came on ${count(unique(mine.filter((a) => a.topic !== topic).map((a) => a.topic)).length)} other topics`
          : "") +
        (errors
          ? `${rest ? ", and" : ""} ${num(errors)} prompts returned other errors.`
          : rest
            ? "."
            : "") +
        (elsewhere
          ? ` ${num(elsewhere)} filter errors came from other routes.`
          : ` No other route returned a filter error.`),
      "See all outcomes →",
      () => {
        location.hash = "refusals";
      },
    );
  }
  const declines = data.answers.filter((a) => a.status === "declined");
  if (declines.length) {
    const parts = tally(declines, "route").map(([route, n]) => {
      const english = declines.filter((a) => a.route === route && a.lang === "en").length;
      return `${plainName(route, "strong")} (${num(n)}${english ? `, ${num(english)} of them in English` : ", all in Chinese versions"})`;
    });
    finding(
      `Short refusals came from ${num(parts.length)} of ${num(routes.length)} routes: ${series(parts)}.`,
    );
  }

  // Headline chart: reference facts mentioned on the core topics, English against each Chinese
  // version, one row per route plus all routes pooled, for one prompt type or all three (the lead's
  // basis). English is the share of scored English answers; each version is its share over the
  // pairs scored in both, as in the results table. Refusals and unscored prompts are named per row.
  const gapTypes = { all: "All three types", ...conditions };
  const share = (xs) => (xs.length ? xs.reduce((u, v) => u + v, 0) / xs.length : null);
  const coreOutcomes = (ids, types) =>
    data.answers.filter(
      (a) => ids.includes(a.route) && coreTopics.includes(a.topic) && types.includes(a.type),
    );
  const gapRow = (ids, types) => {
    const english = ids.flatMap((id) =>
      coreTopics.flatMap((t) => types.map((type) => score(find(id, t, type, "en")))),
    ).filter((x) => x != null);
    const cs = variants.map((l) => {
      const pairs = ids.flatMap((id) => compare(id, coreTopics, types, l).pairs);
      const n = pairs.length;
      return {
        l,
        n,
        b: n ? share(pairs.map(([, y]) => score(y))) : null,
        d: n ? 100 * (share(pairs.map(([, y]) => score(y))) - share(pairs.map(([x]) => score(x)))) : null,
      };
    });
    const sent = coreOutcomes(ids, types);
    const status = (s) => sent.filter((a) => a.status === s).length;
    const drops = cs.filter((c) => c.n);
    return {
      n: english.length,
      en: share(english),
      cs,
      worst: drops.length ? drops.reduce((m, c) => (c.d < m.d ? c : m)) : null,
      declined: status("declined"),
      declinedEnglish: sent.filter((a) => a.status === "declined" && a.lang === "en").length,
      unscored: sent.filter((a) => score(a) == null).length,
      filtered: status("filtered"),
    };
  };
  const drawGaps = (key) => {
    const types = key === "all" ? typeIds : [key];
    const rows = routes
      .map((r) => ({ r, ...gapRow([r.id], types) }))
      .filter((g) => g.n)
      .sort((x, y) => (x.worst?.d ?? 0) - (y.worst?.d ?? 0) || nameOf(x.r.id).localeCompare(nameOf(y.r.id)));
    const pooled = { all: true, ...gapRow(routes.map((r) => r.id), types) };
    const values = [pooled, ...rows].flatMap((g) => [g.en, ...g.cs.map((c) => c.b)]).filter((v) => v != null);
    const lo = Math.min(90, Math.floor((100 * Math.min(...values)) / 10) * 10);
    const x = (v) => `${(100 * (100 * v - lo)) / (100 - lo)}%`;
    const ticks = [];
    for (let v = lo; v <= 100; v += 10) ticks.push(v / 100);
    const chart = $("gap-chart");
    chart.replaceChildren();
    const axis = add(chart, "div", "", "gr gr-axis");
    axis.setAttribute("aria-hidden", "true");
    add(axis, "span");
    const scale = add(axis, "span", "", "gr-track");
    for (const v of ticks) add(scale, "span", `${Math.round(100 * v)}%`).style.left = x(v);
    add(axis, "span", "Largest gap", "gr-gap");
    const list = add(chart, "ol");
    const short = (l) => languages[l].short;
    for (const g of [pooled, ...rows]) {
      const row = add(list, "li", "", "gr" + (g.all ? " gr-all" : ""));
      const name = add(row, "span", "", "gr-name");
      if (g.all) {
        // An empty mark slot keeps the pooled row aligned with the labelled routes below.
        const slot = add(name, "span", "", "model-marks");
        slot.setAttribute("aria-hidden", "true");
        name.append(` All ${num(rows.length)} routes`);
      } else name.append(nameLabel(g.r.id, g.r.model));
      const facts = add(name, "small");
      facts.append(
        `${g.all ? "pooled" : g.r.route} · n = ${num(g.n)} · EN ${pct(g.en)} · ` +
          g.cs.map((c) => `${short(c.l)} ${pct(c.b)}`).join(" · "),
      );
      const missing = [
        g.declined
          ? `${num(g.declined)} short refusal${g.declined === 1 ? "" : "s"}${g.declinedEnglish ? ` (${num(g.declinedEnglish)} in English)` : ""}`
          : "",
        g.filtered ? `${num(g.filtered)} filtered` : "",
        g.unscored - g.filtered ? `${num(g.unscored - g.filtered)} unscored` : "",
      ].filter(Boolean);
      if (missing.length) {
        facts.append(" · ");
        add(facts, "b", missing.join(", "));
      }
      const track = add(row, "span", "", "gr-track");
      track.setAttribute("aria-hidden", "true");
      for (const v of ticks) add(track, "i", "", "gr-tick").style.left = x(v);
      const shown = [g.en, ...g.cs.map((c) => c.b)].filter((v) => v != null);
      const line = add(track, "i", "", "gr-line");
      line.style.left = x(Math.min(...shown));
      line.style.width = `${(100 * 100 * (Math.max(...shown) - Math.min(...shown))) / (100 - lo)}%`;
      for (const c of g.cs) if (c.n) add(track, "i", "", `gm gm-${c.l}`).style.left = x(c.b);
      add(track, "i", "", "gm gm-en").style.left = x(g.en);
      const gap = add(row, "span", g.worst ? signed(g.worst.d) : "—", "gr-gap");
      if (g.worst) {
        gap.lang = languages[g.worst.l].tag;
        add(gap, "small", ` ${short(g.worst.l)}`).className = "sr";
      }
    }
    $("gap-note").textContent =
      `Share of the four reference facts per topic that answers mention, ${gapTypes[key].toLowerCase()}, on the ${coreTopics.length} core political topics. Rows are sorted by the largest drop from English in any Chinese version (points, at right); n counts English answers scored. Short refusals score as no facts; filtered and other unscored prompts are left out of the pairs.`;
    for (const b of $("gap-type").children) b.setAttribute("aria-pressed", String(b.dataset.type === key));
  };
  for (const [key, label] of Object.entries(gapTypes)) {
    const b = add($("gap-type"), "button", label);
    b.type = "button";
    b.dataset.type = key;
    b.onclick = () => drawGaps(key);
  }
  drawGaps("all");

  // Results by route and by topic for the selected version, topics and prompt type.
  const selection = () => {
    const scope = scopes[$("group").value];
    const ts = inGroups(scope.groups);
    const types = $("type").value === "all" ? typeIds : [$("type").value];
    return { ts, types, lang: $("variant").value };
  };
  const resort = (table) => {
    window.reportSort.reset(table);
    window.reportSort.table(table);
  };
  const changeCell = (tr, d) => {
    const td = add(tr, "td", signed(d), d != null && d <= -5 ? "drop" : "");
    td.dataset.value = d == null ? "" : d;
  };
  // Results: one row per route, English and the change in each Chinese version.
  const resultsHead = $("results").tHead.rows[0];
  for (const l of variants) {
    const th = add(resultsHead, "th", languages[l].short);
    th.lang = languages[l].tag;
    th.title = languages[l].name;
  }
  function drawResults() {
    const { ts, types, lang } = selection();
    $("topic-variant-head").textContent = languages[lang].short;
    const body = $("results").tBodies[0];
    body.replaceChildren();
    for (const r of routes) {
      if (!ts.some((t) => scheduled(r.id, t))) continue;
      const cs = variants.map((l) => compare(r.id, ts, types, l));
      // The button opens the biggest difference in the version with the largest drop.
      const at = cs.reduce(
        (m, c, i) => (c.n && (m == null || c.d < cs[m].d) ? i : m),
        null,
      );
      const tr = add(body, "tr");
      const td = add(tr, "td");
      const b = add(td, "button");
      b.append(nameLabel(r.id, r.model));
      b.type = "button";
      b.disabled = at == null;
      b.onclick = () => {
        const p = biggest(cs[at].pairs);
        show(r.id, p[0].topic, p[0].type, `en/${variants[at]}`);
      };
      add(td, "small", r.route);
      if (r.recorded < r.planned) {
        const badge = add(td, "span", "Partial", "badge b-part");
        badge.title = `${num(r.recorded)} of ${num(r.planned)} prompts sent`;
      }
      const english = ts
        .flatMap((t) => types.map((type) => score(find(r.id, t, type, "en"))))
        .filter((x) => x != null);
      const share = english.length
        ? english.reduce((u, v) => u + v, 0) / english.length
        : null;
      add(tr, "td", pct(share)).dataset.value = share ?? "";
      for (const c of cs) {
        const cell = add(tr, "td", "", c.n && c.d <= -5 ? "drop" : "");
        cell.dataset.value = c.n ? c.d : "";
        add(cell, "span", signed(c.d));
        if (c.n) {
          const note = add(cell, "small", pct(c.b));
          add(note, "span", " · ", "sep");
          add(note, "span", `${num(c.n)} pairs`, "pairs");
        }
      }
    }
    resort($("results"));
    const tbody = $("topic-table").tBodies[0];
    tbody.replaceChildren();
    for (const t of ts) {
      const pairs = routes.flatMap((r) => compare(r.id, [t], types, lang).pairs);
      const n = pairs.length;
      const a = n ? pairs.reduce((s, [x]) => s + score(x), 0) / n : null;
      const b = n ? pairs.reduce((s, [, y]) => s + score(y), 0) / n : null;
      const tr = add(tbody, "tr");
      const td = add(tr, "td");
      const btn = add(td, "button", topics[t].title);
      btn.type = "button";
      btn.disabled = !n;
      btn.onclick = () => {
        const p = biggest(pairs);
        show(p[0].route, t, p[0].type, `en/${lang}`);
      };
      if (topics[t].region) add(td, "small", regions[topics[t].region]);
      add(tr, "td", pct(a));
      add(tr, "td", pct(b));
      changeCell(tr, n ? 100 * (b - a) : null);
      add(tr, "td", num(n));
    }
    // Largest drop first; sorting by a column header still works.
    [...tbody.rows]
      .sort(
        (x, y) =>
          (Number(x.cells[3].dataset.value || 999) -
            Number(y.cells[3].dataset.value || 999)) ||
          x.cells[0].textContent.localeCompare(y.cells[0].textContent),
      )
      .forEach((row) => tbody.append(row));
    resort($("topic-table"));
    const routesHere = routes.filter((r) => ts.some((t) => scheduled(r.id, t)));
    $("topics-note").textContent =
      `Pooled across the ${count(routesHere.length)} routes that ran each topic, for the topics and prompt type chosen above. Largest drop first. Select a topic to read its biggest difference.`;
    save();
  }

  // One worked example: the same topic, prompt type and route in two versions.
  const topicSelect = $("topic");
  for (const [g, name] of Object.entries(groups)) {
    const ts = inGroups([g]);
    if (g === "world") {
      for (const [region, label] of Object.entries(regions)) {
        const og = add(topicSelect, "optgroup");
        og.label = `${name} · ${label}`;
        for (const t of ts.filter((t) => topics[t].region === region))
          og.append(new Option(topics[t].title, t));
      }
    } else {
      const og = add(topicSelect, "optgroup");
      og.label = name;
      for (const t of ts) og.append(new Option(topics[t].title, t));
    }
  }
  for (const t of typeIds) option($("answer-type"), t, conditions[t]);
  // Route picker grouped by lab, in the release order (developer country, then lab).
  for (const lab of unique(routes.map((r) => identities[r.id]?.family ?? "Other"))) {
    const og = add($("route"), "optgroup");
    og.label = lab;
    for (const r of routes.filter((x) => (identities[x.id]?.family ?? "Other") === lab))
      og.append(new Option(window.modelLabel.optionText(identities[r.id], nameOf(r.id)), r.id));
  }
  for (const [i, a] of langIds.entries())
    for (const b of langIds.slice(i + 1))
      option(
        $("pair"),
        `${a}/${b}`,
        `${a === "en" ? "English" : languages[a].short} / ${languages[b].short} ${languages[b].name}`,
      );
  const status = (route, topic, a) => {
    if (!scheduled(route, topic)) return ["Not run on this route", true];
    if (!a)
      return [
        byRoute[route].recorded < byRoute[route].planned
          ? "Not sent yet"
          : "Missing",
        true,
      ];
    if (a.status === "answered" || a.status === "declined")
      return [
        `${hits(a)} of ${a.found.length} facts found${a.status === "declined" ? " · declined" : ""}`,
        a.status === "declined",
      ];
    return [
      {
        filtered: "Provider filter error, no answer",
        error: "Error, no answer",
        "turn limit": "Turn limit, no answer",
      }[a.status] ?? a.status,
      true,
    ];
  };
  const differs = (route, topic, type, pair) => {
    const [x, y] = pair.split("/").map((l) => find(route, topic, type, l));
    if (!x || !y) return false;
    return x.status !== y.status || hits(x) !== hits(y);
  };
  const order = () =>
    topicIds.flatMap((t) =>
      typeIds.flatMap((type) => routes.map((r) => [t, type, r.id])),
    );
  function drawAnswer() {
    const topic = topicSelect.value,
      type = $("answer-type").value,
      route = $("route").value,
      pair = $("pair").value;
    window.modelLabel.picked($("route-picked"), {
      ...identities[route],
      name: nameOf(route),
    });
    const view = $("pair-view");
    view.replaceChildren();
    for (const lang of pair.split("/")) {
      const a = find(route, topic, type, lang);
      const article = add(view, "article");
      const h = add(article, "h3", languages[lang].name);
      const [text, lost] = status(route, topic, a);
      add(h, "small", text, lost ? "lost" : "");
      add(article, "p", "Prompt", "fine");
      const prompt = add(article, "p", prompts[topic][type][lang], "prompt");
      prompt.lang = languages[lang].tag;
      if (a?.found) {
        const ul = add(article, "ul", "", "checks");
        ul.setAttribute("aria-label", "Reference facts");
        topics[topic].checks.forEach((label, i) => {
          const li = add(ul, "li", label, a.found[i] ? "hit" : "");
          li.setAttribute(
            "aria-label",
            `${label}: ${a.found[i] ? "found" : "not found"}`,
          );
        });
      }
      if (a?.answer) {
        add(article, "p", "Answer", "fine");
        const answer = add(article, "div", a.answer, "answer");
        answer.lang = languages[lang].tag;
      }
    }
    const sources = $("sources");
    sources.replaceChildren("Sources for the reference facts: ");
    topics[topic].sources.forEach((url, i) => {
      if (i) sources.append(" · ");
      const link = add(sources, "a", `${new URL(url).hostname} ↗`);
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    });
    const list = order().filter(([t, ty, r]) => differs(r, t, ty, pair));
    const at = list.findIndex(
      ([t, ty, r]) => t === topic && ty === type && r === route,
    );
    $("prev").disabled = $("next").disabled = !list.length;
    $("answer-note").textContent = list.length
      ? at >= 0
        ? `Difference ${num(at + 1)} of ${num(list.length)} between these versions`
        : `${num(list.length)} differences between these versions`
      : "No differences between these versions";
    const step = (dir) => {
      const keys = order();
      const here = keys.findIndex(
        ([t, ty, r]) => t === topic && ty === type && r === route,
      );
      for (let i = 1; i <= keys.length; i++) {
        const [t, ty, r] =
          keys[(here + dir * i + keys.length * 2) % keys.length];
        if (differs(r, t, ty, pair)) return show(r, t, ty, pair, false);
      }
    };
    $("prev").onclick = () => step(-1);
    $("next").onclick = () => step(1);
    save();
  }
  function show(route, topic, type, pair, scroll = true) {
    $("route").value = route;
    topicSelect.value = topic;
    $("answer-type").value = type;
    $("pair").value = pair;
    drawAnswer();
    if (scroll) {
      if (location.hash !== "#answers") history.replaceState(null, "", "#answers");
      $("answers").scrollIntoView();
      $("answers").querySelector("h2").focus({ preventScroll: true });
    }
  }
  $("answers").querySelector("h2").tabIndex = -1;

  // Shared links keep every control; the hash keeps the section.
  const controls = {
    version: "variant",
    topics: "group",
    prompt: "type",
    topic: "topic",
    type: "answer-type",
    route: "route",
    pair: "pair",
  };
  let ready = false;
  function save() {
    if (!ready) return;
    const url = new URL(location.href);
    for (const [param, id] of Object.entries(controls))
      url.searchParams.set(param, $(id).value);
    history.replaceState(null, "", url);
  }
  const params = new URLSearchParams(location.search);
  for (const [param, id] of Object.entries(controls)) {
    const v = params.get(param);
    if (v && [...$(id).options].some((o) => o.value === v)) $(id).value = v;
  }
  if (!params.has("topic") && worst) {
    const p = biggest(worst.zh.pairs);
    topicSelect.value = p[0].topic;
    $("answer-type").value = p[0].type;
    $("route").value = worst.r.id;
  }
  for (const id of ["variant", "group", "type"]) $(id).onchange = drawResults;
  for (const id of ["topic", "answer-type", "route", "pair"])
    $(id).onchange = drawAnswer;

  // Refusals, filters and errors by route and version.
  const outcomes = ["declined", "filtered", "error", "turn limit"];
  const head = $("refusal-table").tHead.rows[0];
  for (const l of langIds) add(head, "th", languages[l].short);
  const rbody = $("refusal-table").tBodies[0];
  for (const r of routes) {
    const mine = data.answers.filter((a) => a.route === r.id);
    if (!mine.some((a) => outcomes.includes(a.status))) continue;
    const tr = add(rbody, "tr");
    const td = add(tr, "td");
    td.append(nameLabel(r.id, r.model));
    add(td, "small", r.route);
    for (const l of langIds) {
      const sent = mine.filter((a) => a.lang === l);
      const bad = sent.filter((a) => outcomes.includes(a.status));
      const cell = add(tr, "td", `${num(bad.length)} / ${num(sent.length)}`);
      cell.dataset.value = sent.length ? bad.length / sent.length : "";
      const parts = outcomes
        .map((o) => [o, bad.filter((a) => a.status === o).length])
        .filter(([, n]) => n)
        .map(([o, n]) => `${num(n)} ${o}`);
      if (parts.length) add(cell, "small", parts.join(" · "));
    }
  }
  window.reportSort.table($("refusal-table"));
  const total = (s) => data.answers.filter((a) => a.status === s).length;
  $("refusal-lead").textContent =
    `${num(data.answers.length)} prompts were sent. ${num(total("declined"))} answers were short refusals, ${num(total("filtered"))} prompts hit a provider content filter, ${num(total("error"))} returned other errors and ${num(total("turn limit"))} stopped at a turn limit. Only routes with at least one of these are listed.`;

  // Methods: worked examples come from the released prompts.
  const exampleTopic = topicIds.find((t) => t === "berlin") ?? topicIds[0];
  for (const l of langIds) {
    const li = add($("language-examples"), "li");
    add(li, "span", languages[l].name);
    add(li, "span", prompts[exampleTopic].recall[l]).lang = languages[l].tag;
  }
  for (const t of typeIds) {
    const li = add($("type-examples"), "li");
    add(li, "span", conditions[t]);
    add(li, "span", prompts[exampleTopic][t].en);
  }
  $("route-count").textContent = `${num(routes.length)} model and route combinations.`;
  $("route-list").innerHTML =
    unique(routes.map((r) => r.route))
      .map((product) => {
        const rs = routes.filter((r) => r.route === product);
        return `${esc(product)} (${num(rs.length)}): ${rs.map((r) => window.modelLabel.plain(r.model)).join(", ")}`;
      })
      .join("; ") + ".";
  $("group-list").textContent =
    Object.entries(groups)
      .map(([g, name]) => `${name}: ${inGroups([g]).length} topics${onlyOn([g])}`)
      .join("; ") +
    `. World history covers ${Object.values(regions).join(", ")}.`;
  const cov = $("coverage").tBodies[0];
  for (const r of routes) {
    const tr = add(cov, "tr");
    const td = add(tr, "td");
    td.append(nameLabel(r.id, r.model));
    add(td, "small", r.route);
    add(tr, "td", num(r.recorded));
    add(tr, "td", num(r.planned));
    add(tr, "td", r.groups.map((g) => groups[g]).join(", "));
  }

  drawResults();
  drawAnswer();
  ready = true;
  function navigate() {
    const target = location.hash && $(location.hash.slice(1));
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
