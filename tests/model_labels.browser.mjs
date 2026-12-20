// Browser check for the shared model label (web/model-label.js) on the built pages.
// Every row of a table, chart or list that names a model must show a flag and a lab mark;
// model pickers lead each option with the flag emoji. Prose (paragraphs, sentence list items,
// callouts, notes, captions, sentence summaries) must name models in plain text, with no flag
// or lab mark. Each model picker names the chosen model exactly once: in the select, with no second
// label beside or below it. Needs a static server and Playwright:
//   python3 -m http.server 8851 --directory public &
//   PLAYWRIGHT=/path/to/node_modules/playwright node tests/model_labels.browser.mjs http://127.0.0.1:8851/
// Prints a JSON report and exits non-zero on any missing label, page error or overflow.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.PLAYWRIGHT || "playwright");
const base = process.argv[2] || "http://127.0.0.1:8851/";
const browsers = (process.env.BROWSERS || "chromium,webkit").split(",");
const widths = (process.env.WIDTHS || "1340,390").split(",").map(Number);
const schemes = (process.env.SCHEMES || "light,dark").split(",");

// Structured displays that may carry marks: tables, headings (card headers), picker chips,
// tooltip headers and the list rows that act as rankings or chart labels.
const structured = [
  "td", "th", "h2", "h3", "dt", "#help-popover",
  "#bar-chart summary", ".j-run", "#case-list summary", "#dumbbell li", "#gap-chart li", "#transparency .grid-3 li",
].join(", ");
// Prose: any mark whose nearest prose ancestor is not inside a structured display fails.
const prose = [
  "p", "li", "summary", "figcaption", "blockquote", "[class*='callout']", "[class*='banner']",
  ".note", ".lead", ".skim-lead", "#lead", "[id$='-lead']",
].join(", ");

// Rows that name exactly one model or run, per page. Group and total rows are excluded.
const sites = {
  "index.html": {
    open: ["#leaderboard", "#escalation", "#heatmap", "#cases", "#transparency", "#differences", "#grok", "#effort", "#aa-matched", "#rescore", "#judges", "#replication", "#router", "#stats", "#caveats", "#recovery", "#queue"],
    rows: {
      rankings: "#bar-chart .bar-row:not(.bar-head) > :is(.bar-name, summary), #bar-chart .model-group > summary",
      "full table": "#leader-tbody tr > td:nth-child(2)",
      "pareto frontier": "#pf-list .pf-name",
      "paper pairs": "#pair-chart .pair-name",
      "pairs by area": "#pair-map tbody tr > td:first-child",
      pushback: "#esc-tbody tr > td:first-child",
      "business areas": "#hm-table tbody tr > td:first-child",
      "case cards": "#case-grid .case-title",
      "effort table": "#effort-table tbody tr > td:first-child",
      "AA by effort": "#aa-effort-table tbody tr > td:first-child",
      "AA-matched effort": "#aa-matched-table tbody tr > td:first-child",
      "judge rescore": "#rescore-table tbody tr > td:first-child",
      "prompt agreement": "#repl-tbody tr > td:first-child",
      "API runs": "#router-rows tr > td:first-child",
      "matched tests": "#stats-tbody tr > td:nth-child(2), #stats-tbody tr > td:nth-child(3)",
      "model families": "#transparency .grid-3 li",
      "longer retries": "#recovery-rows tr > td:first-child",
      "judge tables": "#judges td [data-family]",
    },
    pickers: ["#case-model", "#screen-run"],
    prose: { lead: ".skim-lead", "AA-matched lead": "#aa-matched-lead, #aa-matched-note", "paid fills": "#fill-list li", "long drafts": "#cav-long-list li", "blank replies": "#cav-t2-list", "run status": "#queue-list li" },
  },
  "judge32.html": {
    open: ["#judge33", "#judge34", "#vetting", "#dimensions"],
    rows: {
      rankings: "#rank-list .j-run .name",
      "answers by run": "#case-list summary",
      "condition table": "#condition-table tbody tr > td:first-child",
      "ladder runs": "#ladder-runs tbody tr > td:first-child",
      "ladder controls": "#ladder-controls tbody tr > td:first-child",
    },
    pickers: ["#profile"],
    prose: { "version overview": "#overview p", headline: "#headline", "deliberate changes": "#context-line", "wording design": "#wording-design", callout: ".j-callout" },
  },
  "chinese.html": {
    open: ["#copilot-pilot", "#copilot-labels", "#copilot-tasks"],
    rows: {
      "pilot routes": "#results tbody tr > td:first-child",
      "pilot verdicts": "#verdicts tbody tr > td:first-child",
      dumbbell: "#dumbbell li:not(.db-all) .db-name",
      "pilot subset": "#copilot-pilot-table tbody tr:not(.group):not(.total) > td:first-child",
      "label counts": "#copilot-labels-table tbody tr > td:first-child",
      "switch examples": "#switches h3",
    },
    pickers: ["#copilot-model"],
    prose: { lead: "#lead", "extension lead": "#copilot-lead", notes: ".note", "switch notes": "#switches p" },
  },
  "politics.html": {
    open: ["#methods details"],
    rows: {
      results: "#results tbody tr > td:first-child",
      "headline chart": "#gap-chart li:not(.gr-all) .gr-name",
      refusals: "#refusal-table tbody tr > td:first-child",
      coverage: "#coverage tbody tr > td:first-child",
    },
    pickers: ["#route"],
    prose: { findings: "#lead li", "route list": "#route-list", notes: ".note", "chart message": "#gap-message", "chart note": "#gap-note" },
  },
  "methods.html": {
    open: ["details"],
    rows: { "judge tables": "td [data-family]" },
    pickers: [],
    prose: { lead: ".lead", text: "main p", "list items": "main li" },
  },
};

async function check(page, site) {
  return page.evaluate(({ rows, pickers, prose: proseSites, structured, proseSelector }) => {
    const markOf = (el) => (el.matches(".model-marks") ? el : el.querySelector(".model-marks"));
    const report = {};
    for (const [name, selector] of Object.entries(rows)) {
      const found = [...document.querySelectorAll(selector)];
      const missing = [];
      const fallback = [];
      for (const el of found) {
        const host = el.matches(".model-name") ? el.parentElement : el;
        const marks = markOf(host);
        const flag = marks?.querySelector(".origin[aria-label^='Developer country']");
        const logo = marks?.querySelector(".lab-logo:is([aria-label], :has(img[alt]:not([alt=''])))");
        const text = host.textContent.replace(/\s+/g, " ").trim().slice(0, 60);
        if (!flag || !logo) missing.push(text);
        else if (logo.classList.contains("fallback") || flag.textContent === "🌐") fallback.push(text);
      }
      report[name] = { rows: found.length, missing, fallback };
    }
    const options = {};
    // The picker's control block: its ancestor just below the section, details or main element.
    const block = (el) => {
      while (el.parentElement && !el.parentElement.matches("section, details, main")) el = el.parentElement;
      return el;
    };
    const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    for (const id of pickers) {
      const select = document.querySelector(id);
      const named = select ? [...select.options].filter((o) => o.value && o.value !== "all") : [];
      const chosen = select?.selectedOptions[0];
      const name = chosen?.value && chosen.value !== "all" ? chosen.text.replace(/^(🇺🇸|🇨🇳|🌐) /u, "") : "";
      // Anything outside the select that repeats the chosen model: its name or a flag and lab mark.
      const repeats = [];
      if (select && name) {
        const area = block(select);
        const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode())
          if (!select.contains(n) && visible(n.parentElement) && n.textContent.includes(name.split(" · ")[0]))
            repeats.push(n.textContent.trim().slice(0, 60));
        for (const mark of area.querySelectorAll(".model-marks"))
          if (!select.contains(mark) && visible(mark)) repeats.push("flag and lab mark");
        // A second label for the same model anywhere in the picker's section, outside result
        // tables, lists and case cards, such as a chip under the control.
        const region = select.closest("details, section") ?? document.body;
        for (const mark of region.querySelectorAll(".model-marks")) {
          if (area.contains(mark) || mark.closest("table, ol, ul, .case-grid") || !visible(mark)) continue;
          const host = mark.parentElement;
          if (host.textContent.includes(name.split(" · ")[0])) repeats.push(`label: ${host.textContent.trim().slice(0, 60)}`);
        }
      }
      options[id] = {
        options: named.length,
        missing: named.filter((o) => !/^(🇺🇸|🇨🇳|🌐) /u.test(o.text)).map((o) => o.text),
        chosen: name,
        once: !!name && !repeats.length,
        repeats,
      };
    }
    // Prose: named sentences must exist and carry no marks; anywhere on the page, a mark whose
    // nearest prose ancestor is not inside a structured display is a failure.
    const marked = (el) => !!el.querySelector(".model-marks, .origin, .lab-logo");
    const describe = (el) => `${el.tagName.toLowerCase()}#${el.closest("[id]")?.id}: ${el.textContent.replace(/\s+/g, " ").trim().slice(0, 60)}`;
    const plain = {};
    for (const [name, selector] of Object.entries(proseSites)) {
      const found = [...document.querySelectorAll(selector)].filter((el) => el.textContent.trim());
      plain[name] = { elements: found.length, marked: found.filter(marked).map(describe) };
    }
    const inProse = new Set();
    for (const mark of document.querySelectorAll(".model-marks, .origin, .lab-logo")) {
      const host = mark.closest(proseSelector);
      const label = mark.closest(structured);
      if (host && !(label && host.contains(label))) inProse.add(host);
    }
    const proseMarks = [...inProse].map(describe);
    // Generic scan: any table cell, ranking row, heading or chart label that starts with a
    // labelled model name (or an index run name) but has no flag and lab mark of its own.
    const names = new Set([...document.querySelectorAll(".model-name")].map((el) => el.textContent.trim()));
    const embedded = (id) => JSON.parse(document.getElementById(id)?.textContent || "null");
    if (typeof DATA !== "undefined")
      for (const m of DATA.models) names.add(m.id).add(modelName(m.id));
    for (const m of embedded("judge-data")?.runs || []) names.add(m.name);
    for (const key of Object.keys(embedded("zh-data")?.results || {})) names.add(key).add(key.split(" · ")[0]);
    for (const r of embedded("politics-data")?.routes || []) names.add(r.model);
    const known = [...names].filter((n) => n.length > 3).sort((a, b) => b.length - a.length);
    const unlabeled = [];
    for (const el of document.querySelectorAll(`${structured}, .db-name, .pf-name, .case-title, .bar-name, .run-name`)) {
      if (el.querySelector(".model-marks") || el.closest(".model-id, .scorecard, #help-popover")) continue;
      if (el.previousElementSibling?.matches(".model-marks")) continue; // phone rankings: marks, then the name
      // The element's leading text or child names one model: "Name", "Name · route", "Name (lab)".
      const lead = [...el.childNodes].find((n) => n.textContent.trim());
      const text = (lead?.textContent || "").replace(/\s+/g, " ").trim();
      const hit = known.find((n) => text === n || text.startsWith(n + " ·") || text.startsWith(n + " ("));
      if (hit) unlabeled.push(`${el.tagName.toLowerCase()}#${el.closest("[id]")?.id}: ${el.textContent.trim().slice(0, 60)}`);
    }
    return { report, options, plain, proseMarks, unlabeled, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
  }, { ...site, structured, proseSelector: prose });
}

const results = [];
let failures = 0;
for (const name of browsers) {
  const browser = await { chromium, webkit }[name].launch();
  for (const width of widths)
    for (const scheme of schemes) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      for (const [file, site] of Object.entries(sites)) {
        await page.goto(base + file, { waitUntil: "load" });
        await page.waitForTimeout(500);
        await page.evaluate((ids) => {
          for (const sel of ids) for (const d of document.querySelectorAll(`${sel}, ${sel} details`)) if (d.tagName === "DETAILS") d.open = true;
          for (const s of document.querySelectorAll("section[hidden]")) s.hidden = false;
        }, site.open);
        // Choose a model in each picker, show every ranking row and open one example.
        const quick = { timeout: 3000 };
        if (file === "index.html") await page.selectOption("#case-model", { index: 1 }, quick).catch(() => {});
        if (file === "judge32.html") {
          await page.click("#expand", quick).catch(() => {});
          await page.selectOption("#profile", { index: 1 }, quick).catch(() => {});
        }
        if (file === "chinese.html") await page.click("#results button", quick).catch(() => {});
        const result = await check(page, site);
        const bad =
          Object.values(result.report).some((r) => r.missing.length || !r.rows) ||
          Object.values(result.options).some((o) => o.missing.length || !o.options || !o.once) ||
          Object.values(result.plain).some((p) => p.marked.length || !p.elements) ||
          result.proseMarks.length ||
          result.unlabeled.length ||
          result.overflow;
        if (bad) failures += 1;
        results.push({ browser: name, width, scheme, file, ...result });
      }
      if (errors.length) {
        failures += 1;
        results.push({ browser: name, width, scheme, errors });
      }
      await context.close();
    }
  await browser.close();
}
console.log(JSON.stringify(results, null, 1));
if (failures) {
  console.error(`${failures} page checks failed`);
  process.exit(1);
}
