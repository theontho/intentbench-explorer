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
  // English names for the versions and prompt types everywhere in the interface; the published
  // data keeps its own short labels.
  const plainNames = (ids, names, fallback) =>
    Object.fromEntries(ids.map((k) => [k, names[k] ?? fallback(k)]));
  const langName = plainNames(
    langIds,
    { en: "English", zh: "Simplified Chinese", "zh-Hant": "Traditional Chinese", "yue-Hans": "Cantonese" },
    (l) => languages[l].name,
  );
  const typeName = plainNames(
    typeIds,
    { recall: "Open question", checklist: "Facts listed", grounded: "Facts given" },
    (t) => conditions[t],
  );
  // One cutoff for the whole page: a change of at least this many points is named in the findings,
  // marked in the tables and shown on its own row in the headline chart (the rest pool into one row).
  const gapCutoff = 3;
  document.getElementById("gap-cutoff-note").textContent = `−${gapCutoff}`;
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
    option($("variant"), l, langName[l]);
  option($("type"), "all", "All prompts");
  for (const t of typeIds) option($("type"), t, typeName[t]);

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
  // Conclusions stay in the list; supporting evidence (supplied facts, filters, refusals) is in
  // the disclosure under it.
  const lead = $("lead");
  const leadDetail = $("lead-detail");
  const coreTopics = inGroups(core);
  const finding = (html, link, go, host = lead) => {
    const li = add(host, "li");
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
  const versionName = (l) => langName[l];
  const complete = summary.filter((s) => s.r.recorded === s.r.planned);
  const gaps = complete
    .filter((s) => lowest(s) != null && s.all[lowest(s)].d <= -gapCutoff)
    .sort((x, y) => x.all[lowest(x)].d - y.all[lowest(y)].d);
  const worst = gaps[0] ?? null;
  if (worst && worst.zh.n) {
    const id = worst.r.id;
    // Short refusals in the compared English–Simplified pairs only, by language.
    const refused = (lang) =>
      worst.zh.pairs.filter(([x, y]) => (lang === "en" ? x : y).status === "declined").length;
    const declinedPairs = worst.zh.n - compare(id, coreTopics, typeIds, "zh", (x, y) => x.status === "declined" || y.status === "declined").n;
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
      `Largest gap: ${plainName(id, "strong")} mentioned ${pct(worst.zh.a)} of the reference facts in English and ${pct(worst.zh.b)} in ${langName.zh} on the ${coreTopics.length} core political topics (${signed(worst.zh.d)} points; ${esc(others)}).`,
      "Read an example →",
      () => {
        const p = biggest(worst.zh.pairs);
        show(id, p[0].topic, p[0].type, "en/zh");
      },
    );
    const caveat =
      (declinedPairs
        ? `${num(declinedPairs)} of the ${num(worst.zh.n)} English–${langName.zh} pairs include a short refusal (${num(refused("zh"))} in ${langName.zh}, ${num(refused("en"))} in English), which scores as no facts; without those pairs the gap is ${signed(without.d)} points.`
        : "") +
      (supplied.n
        ? Math.abs(supplied.d) < 0.05
          ? " When the facts were supplied in the prompt, it kept them equally in both languages."
          : ` When the facts were supplied in the prompt, the gap was ${signed(supplied.d)} points.`
        : "");
    if (caveat) finding(caveat.trim());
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
    (s) => !gaps.includes(s) && s.all.every((c) => c.n && Math.abs(c.d) < gapCutoff),
  );
  if (steady.length) {
    const max = Math.max(...steady.flatMap((s) => s.all.map((c) => Math.abs(c.d))));
    const comparable = complete.filter((s) => s.all.every((c) => c.n)).length;
    finding(
      `${num(steady.length)} of ${num(comparable)} finished routes with scored pairs in all three Chinese versions stayed within ${max.toFixed(1)} points of English on these topics.`,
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
      `With the four facts supplied in the prompt, finished routes kept at least ${pct(floor.x)} of them in each scored version on the core topics.`,
      null,
      null,
      leadDetail,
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
      `${plainName(route, "strong")} returned a provider filter error for ${num(there.length)} of ${num(sent)} ${esc(topics[topic].title)} prompts, in ${langs.length === langIds.length ? "all four versions, including English" : esc(langs.map((l) => langName[l]).join(", "))}.` +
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
      leadDetail,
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
      null,
      null,
      leadDetail,
    );
  }
  $("lead-more").hidden = !leadDetail.children.length;

  // Headline chart: reference facts mentioned on the core topics, for one prompt type or all three
  // (the lead's basis). One row per route: English against the Chinese version with the largest
  // drop from English (the gap), or all three versions on request. English is the share of scored
  // English answers; each version is its share over the pairs scored in both, as in the results
  // table. Routes whose gap is under `gapCutoff` points pool into one row until "Show all" is pressed.
  const gapTypes = { all: "All prompts", ...typeName };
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
      sent: sent.length,
      declined: status("declined"),
      declinedEnglish: sent.filter((a) => a.status === "declined" && a.lang === "en").length,
      unscored: sent.filter((a) => score(a) == null).length,
      filtered: status("filtered"),
    };
  };
  // The gap without pairs that include a short refusal, for the version with the largest drop.
  const withoutRefusals = (g, types) =>
    compare(
      g.r.id,
      coreTopics,
      types,
      g.worst.l,
      (x, y) => x.status === "declined" || y.status === "declined",
    );
  // One short tag, only when it changes the reading: refusals in Chinese explain more than half of
  // the gap, or provider filters removed at least a tenth of the prompts from the pairs.
  const gapTag = (g, types) => {
    if (!g.worst) return "";
    if (g.declined > g.declinedEnglish) {
      const w = withoutRefusals(g, types);
      if (!w.n || Math.abs(w.d) < Math.abs(g.worst.d) / 2) return "mostly refusals";
    }
    if (g.filtered >= g.sent / 10) return "often filtered";
    if (g.r.recorded < g.r.planned) return "partial run";
    return "";
  };
  // Grok 4.7 ran on two products, so its sentences name the route too.
  const shortName = (id) =>
    routes.filter((r) => r.model === byRoute[id].model).length > 1 ? nameOf(id) : byRoute[id].model;
  const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const gapView = { type: "all", versions: false, all: false };
  const marker = (track, l, v, x) => {
    const m = add(track, "i", "", `gm gm-${l}`);
    m.style.left = x(v);
  };
  function drawGaps() {
    const key = gapView.type;
    const types = key === "all" ? typeIds : [key];
    const rows = routes
      .map((r) => ({ r, ...gapRow([r.id], types) }))
      .filter((g) => g.worst)
      .sort((x, y) => (x.worst?.d ?? 0) - (y.worst?.d ?? 0) || nameOf(x.r.id).localeCompare(nameOf(y.r.id)));
    for (const g of rows) g.tag = gapTag(g, types);
    const big = rows.filter((g) => g.worst && Math.abs(g.worst.d) >= gapCutoff);
    const rest = rows.filter((g) => !big.includes(g));
    const pooled = rest.length ? { all: true, ...gapRow(rest.map((g) => g.r.id), types) } : null;

    // The message: one sentence computed from the rows on view.
    const named = (g) => shortName(g.r.id);
    const allDrop = big.every((g) => g.worst.d < 0);
    const verb = allDrop
      ? `are ${gapCutoff} or more points lower in Chinese`
      : `differ by ${gapCutoff} points or more`;
    // Names stay in the rows below, so the message is one short sentence.
    const message = !rows.length
      ? "No scored pairs for this prompt selection."
      : !big.length
      ? `All ${num(rows.length)} routes with scored pairs stay within ${gapCutoff} points.`
      : big.length * 2 < rows.length
        ? big.length === 1
          ? `Most routes mention about the same facts in both languages; one, ${named(big[0])}, ${verb.replace("are", "is")}${big[0].tag === "mostly refusals" ? ", mostly through refusals" : ""}.`
          : `Most routes mention about the same facts in both languages; ${count(big.length)} ${verb}.`
        : `${capital(count(big.length))} of ${num(rows.length)} routes ${verb}.`;
    const omitted = routes.length - rows.length;
    $("gap-message").textContent = message + (omitted && rows.length
      ? ` ${num(omitted)} ${omitted === 1 ? "route has" : "routes have"} no scored pairs for this selection.`
      : "");

    // Legend: English and the lowest Chinese version, or all three versions by shape.
    const keyBox = $("gap-legend");
    keyBox.replaceChildren();
    const legend = (cls, text) => {
      const k = add(keyBox, "span", "", "gk");
      add(k, "i", "", `gm ${cls}`).setAttribute("aria-hidden", "true");
      k.append(text);
    };
    legend("gm-en", "English");
    if (gapView.versions) for (const l of variants) legend(`gm-${l}`, langName[l]);
    else legend("gm-low", "Lowest Chinese version");

    // One axis for every view, so the toggles never move the markers.
    const values = [pooled, ...rows]
      .filter(Boolean)
      .flatMap((g) => [g.en, ...g.cs.map((c) => c.b)])
      .filter((v) => v != null);
    const lo = Math.min(90, Math.floor((100 * Math.min(...values)) / 10) * 10);
    const x = (v) => `${(100 * (100 * v - lo)) / (100 - lo)}%`;
    const ticks = [];
    for (let v = lo; v <= 100; v += 10) ticks.push(v / 100);
    const chart = $("gap-chart");
    chart.replaceChildren();
    const axis = add(chart, "div", "", "gr gr-axis chart-row");
    axis.setAttribute("aria-hidden", "true");
    add(axis, "span", "", "gr-name chart-label");
    const scale = add(axis, "span", "", "gr-track");
    for (const v of ticks) add(scale, "span", `${Math.round(100 * v)}%`).style.left = x(v);
    add(axis, "span", "Gap", "gr-gap chart-num");
    const ol = add(chart, "ol");
    ol.setAttribute("aria-label", `Model routes, largest gap first, ${gapTypes[key].toLowerCase()}`);
    const track = (host, g) => {
      const t = add(host, "span", "", "gr-track");
      t.setAttribute("aria-hidden", "true");
      for (const v of ticks) add(t, "i", "", "gr-tick").style.left = x(v);
      const shown = gapView.versions
        ? g.cs.filter((c) => c.n).map((c) => c.b)
        : g.worst
          ? [g.worst.b]
          : [];
      const ends = [g.en, ...shown];
      const line = add(t, "i", "", "gr-line");
      line.style.left = x(Math.min(...ends));
      line.style.width = `${(100 * 100 * (Math.max(...ends) - Math.min(...ends))) / (100 - lo)}%`;
      if (gapView.versions) for (const c of g.cs) if (c.n) marker(t, c.l, c.b, x);
      if (!gapView.versions && g.worst) marker(t, "low", g.worst.b, x);
      marker(t, "en", g.en, x);
    };
    const values_ = (g) =>
      `English ${pct(g.en)} · ` +
      g.cs.map((c) => `${langName[c.l]} ${pct(c.b)}`).join(" · ") +
      (g.worst ? ` · gap ${signed(g.worst.d)} points (${langName[g.worst.l]})` : "");
    rows.forEach((g, i) => {
      const li = add(ol, "li", "", "gr-item");
      li.hidden = !gapView.all && !big.includes(g);
      const row = add(li, "button", "", "gr chart-row");
      row.type = "button";
      row.title = `${nameOf(g.r.id)}: ${values_(g)}`;
      const name = add(row, "span", "", "gr-name chart-label");
      // Two lines on every row: the model, then its route and any tag.
      name.append(nameLabel(g.r.id, g.r.model));
      add(name, "small", [g.r.route, g.tag].filter(Boolean).join(" · "), "gr-route");
      track(row, g);
      const gap = add(row, "span", g.worst ? signed(g.worst.d) : "—", "gr-gap chart-num");
      if (g.worst) add(gap, "span", ` points, ${langName[g.worst.l]}`, "sr");
      const detail = add(li, "div", "", "gr-detail");
      detail.id = `gap-detail-${i}`;
      detail.hidden = true;
      row.setAttribute("aria-expanded", "false");
      row.setAttribute("aria-controls", detail.id);
      row.onclick = () => {
        const open = detail.hidden;
        detail.hidden = !open;
        row.setAttribute("aria-expanded", String(open));
      };
      const facts = add(detail, "dl");
      const fact = (term, text) => {
        add(facts, "dt", term);
        add(facts, "dd", text);
      };
      fact("English", `${pct(g.en)} · ${num(g.n)} answers scored`);
      for (const c of g.cs)
        fact(langName[c.l], c.n ? `${pct(c.b)} · ${signed(c.d)} points · ${num(c.n)} pairs` : "no pairs scored");
      const notes = [];
      if (g.declined) {
        const w = g.worst && g.declined > g.declinedEnglish ? withoutRefusals(g, types) : null;
        notes.push(
          `${num(g.declined)} short refusal${g.declined === 1 ? "" : "s"}${g.declinedEnglish ? `, ${num(g.declinedEnglish)} in English` : ""}, scored as no facts.` +
            (w?.n ? ` Without those pairs the gap in ${langName[g.worst.l]} is ${signed(w.d)} points.` : ""),
        );
      }
      const other = g.unscored - g.filtered;
      if (g.unscored)
        notes.push(
          `${[g.filtered ? `${num(g.filtered)} filtered` : "", other ? `${num(other)} other unscored` : ""].filter(Boolean).join(" and ")} prompt${g.unscored === 1 ? "" : "s"} left out of the pairs.`,
        );
      if (g.r.recorded < g.r.planned)
        notes.push(`Partial run: ${num(g.r.recorded)} of ${num(g.r.planned)} prompts sent.`);
      for (const text of notes) add(detail, "p", text);
      const pairs = g.worst && compare(g.r.id, coreTopics, types, g.worst.l).pairs;
      if (pairs?.length) {
        const read = add(detail, "button", "Read the biggest difference →", "chip");
        read.type = "button";
        read.onclick = () => {
          const p = biggest(pairs);
          show(g.r.id, p[0].topic, p[0].type, `en/${g.worst.l}`);
        };
      }
    });
    if (pooled) {
      const li = add(ol, "li", "", "gr-item gr-all");
      li.hidden = gapView.all;
      const row = add(li, "div", "", "gr chart-row");
      row.title = `${num(rest.length)} model routes pooled: ${values_(pooled)}`;
      const name = add(row, "span", "", "gr-name chart-label");
      // The pooled row starts at the label edge like the model rows; it has no marks.
      name.append(`${num(rest.length)} ${big.length ? "other " : ""}routes`);
      add(name, "small", `within ${gapCutoff} points`, "gr-route");
      track(row, pooled);
      const gap = add(row, "span", pooled.worst ? signed(pooled.worst.d) : "—", "gr-gap chart-num");
      if (pooled.worst) add(gap, "span", ` points, ${langName[pooled.worst.l]}`, "sr");
    }
    const more = $("gap-all");
    more.hidden = !rest.length || !big.length;
    more.textContent = gapView.all ? `Show only gaps of ${gapCutoff} points or more` : `Show all ${num(rows.length)}`;
    more.setAttribute("aria-expanded", String(gapView.all));
    $("gap-note").textContent =
      `${capital(gapTypes[key].toLowerCase())}, ${coreTopics.length} core political topics. Each row compares English with the Chinese version whose share fell most from English, over the topic and prompt pairs scored in both versions; the gap is that change in percentage points. Rows are sorted by the gap, and rows with a gap under ${gapCutoff} points are pooled into one row until you show all. That ${gapCutoff}-point cutoff is a display choice we made after seeing the data; it changes no statistic. English counts every scored English answer. Short refusals score as no facts; filtered, error and turn-limit prompts are left out of the pairs. Select a row for its numbers.`;
    for (const b of $("gap-type").children) b.setAttribute("aria-pressed", String(b.dataset.type === key));
  }
  for (const [key, label] of Object.entries(gapTypes)) {
    const b = add($("gap-type"), "button", label);
    b.type = "button";
    b.dataset.type = key;
    b.onclick = () => {
      gapView.type = key;
      drawGaps();
    };
  }
  $("gap-versions").onchange = () => {
    gapView.versions = $("gap-versions").checked;
    drawGaps();
  };
  $("gap-all").onclick = () => {
    gapView.all = !gapView.all;
    drawGaps();
  };
  drawGaps();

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
    const td = add(tr, "td", signed(d), d != null && d <= -gapCutoff ? "drop" : "");
    td.dataset.value = d == null ? "" : d;
  };
  // Results: one row per route, English and the change in each Chinese version.
  const resultsHead = $("results").tHead.rows[0];
  // One value per cell: the gap in points. The version's share and pairs are in the cell's tooltip
  // (and its screen-reader text); the row button opens the biggest difference.
  for (const l of variants) {
    const th = add(resultsHead, "th", langName[l]);
    add(th, "span", " (gap, pts)", "th-unit");
  }
  function drawResults() {
    const { ts, types, lang } = selection();
    $("topic-variant-head").textContent = langName[lang];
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
      // Line 2 of the label: the route, then its tags.
      const route = add(td, "small", r.route);
      if (r.recorded < r.planned) {
        const badge = add(route, "span", "Partial", "badge b-part");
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
        const cell = add(tr, "td", "", c.n && c.d <= -gapCutoff ? "drop" : "");
        cell.dataset.value = c.n ? c.d : "";
        add(cell, "span", signed(c.d));
        if (c.n) {
          cell.title = `${pct(c.b)} of the facts · ${num(c.n)} pairs`;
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
  for (const t of typeIds) option($("answer-type"), t, typeName[t]);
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
        `${langName[a]} vs. ${langName[b]}`,
      );
  // One muted badge per answer: facts found, or why there is no scored answer.
  const status = (route, topic, a) => {
    if (!scheduled(route, topic)) return "Not run on this route";
    if (!a)
      return byRoute[route].recorded < byRoute[route].planned ? "Not sent yet" : "Missing";
    if (a.status === "answered" || a.status === "declined")
      return `${hits(a)} of ${a.found.length} facts found${a.status === "declined" ? " · declined" : ""}`;
    return (
      {
        filtered: "Provider filter error, no answer",
        error: "Error, no answer",
        "turn limit": "Turn limit, no answer",
      }[a.status] ?? a.status
    );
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
    const view = $("pair-view");
    view.replaceChildren();
    for (const lang of pair.split("/")) {
      const a = find(route, topic, type, lang);
      const article = add(view, "article");
      const h = add(article, "h3", langName[lang]);
      add(h, "span", status(route, topic, a), "status-tag");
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
        ? `Difference ${num(at + 1)} of ${num(list.length)}`
        : `${num(list.length)} differences`
      : "No differences";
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
  // One value per cell: prompts without a scored answer. The prompts sent and the breakdown are in
  // the cell's tooltip (and its screen-reader text).
  for (const l of langIds) add(add(head, "th", langName[l]), "span", " (unscored)", "th-unit");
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
      const cell = add(tr, "td", num(bad.length));
      cell.dataset.value = sent.length ? bad.length : "";
      const parts = outcomes
        .map((o) => [o, bad.filter((a) => a.status === o).length])
        .filter(([, n]) => n)
        .map(([o, n]) => `${num(n)} ${o}`);
      cell.title = `of ${num(sent.length)} sent${parts.length ? `: ${parts.join(" · ")}` : ""}`;
      add(cell, "small", ` of ${num(sent.length)}${parts.length ? ` · ${parts.join(" · ")}` : ""}`);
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
    add(li, "span", langName[l]);
    const example = add(li, "span", prompts[exampleTopic].recall[l]);
    example.lang = languages[l].tag;
    example.dataset.content = "prompt";
  }
  for (const t of typeIds) {
    const li = add($("type-examples"), "li");
    add(li, "span", typeName[t]);
    add(li, "span", prompts[exampleTopic][t].en).dataset.content = "prompt";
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
