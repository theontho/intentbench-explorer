// Browser check for the shared layout system (tokens at the top of web/style.css) on the built
// pages. On every page and width it measures:
//   - the content column (.wrap, or the Methods body): same left edge and width on every page,
//     equal to min(--content-max, viewport - 2 × --gutter);
//   - prose: every visible paragraph, lead, note, caption, quote and plain list item has a line
//     length (content-box width) within --measure;
//   - charts: every visible .chart-row starts its label column at the content edge. On wide
//     screens the label column (rank included in ranked lists) is exactly --chart-label wide on
//     every chart and page; on phones it is the full row, or the row less the rate column in a
//     ranked list;
//   - headings: every visible h1, h2 and h3 uses --fs-title, --fs-h2 and --fs-h3;
//   - no horizontal page overflow.
// Every <details> is opened first so folded sections are measured too. Needs a static server and
// Playwright:
//   python3 -m http.server 8851 --directory public &
//   PLAYWRIGHT=/path/to/node_modules/playwright node tests/layout.browser.mjs http://127.0.0.1:8851/
// Prints a JSON report and exits non-zero on any drift or page error.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.PLAYWRIGHT || "playwright");
const base = process.argv[2] || "http://127.0.0.1:8851/";
const browsers = (process.env.BROWSERS || "chromium,webkit").split(",");
const widths = (process.env.WIDTHS || "1340,390").split(",").map(Number);
const pages = ["index.html", "judge32.html", "chinese.html", "politics.html", "methods.html"];

function measure() {
  const px = (value) => {
    const probe = document.createElement("div");
    probe.style.cssText = `position:absolute;visibility:hidden;width:${value}`;
    document.body.append(probe);
    const w = probe.getBoundingClientRect().width;
    probe.remove();
    return w;
  };
  const fontPx = (value) => {
    const probe = document.createElement("span");
    probe.style.cssText = `position:absolute;visibility:hidden;font-size:${value}`;
    document.body.append(probe);
    const size = parseFloat(getComputedStyle(probe).fontSize);
    probe.remove();
    return size;
  };
  const tokens = {
    contentMax: px("var(--content-max)"),
    gutter: px("var(--gutter)"),
    measure: px("var(--measure)"),
    chartLabel: px("var(--chart-label)"),
    chartNum: px("var(--chart-num)"),
    chartGap: px("var(--chart-gap)"),
    h1: fontPx("var(--fs-title)"),
    h2: fontPx("var(--fs-h2)"),
    h3: fontPx("var(--fs-h3)"),
  };
  const visible = (el) => {
    if (!el.getClientRects().length) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
  };
  const box = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const left = r.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
    const right = r.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth);
    return { left, right, width: right - left };
  };
  const describe = (el) => {
    const id = el.id || el.closest("[id]")?.id || "";
    const text = (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 50);
    return `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).join(".") : ""} in #${id}: ${text}`;
  };
  const container = document.querySelector("body > .wrap") || document.body;
  const content = box(container);
  const report = {
    tokens,
    container: { left: Math.round(content.left), width: Math.round(content.width) },
    expectedWidth: Math.round(Math.min(tokens.contentMax, innerWidth - 2 * tokens.gutter)),
    prose: { checked: 0, widest: 0, over: [] },
    charts: { rows: 0, labelWidths: [], offsets: [], drift: [] },
    headings: { sizes: {}, drift: [] },
    overflow: document.documentElement.scrollWidth > innerWidth + 1,
  };
  // Prose: paragraphs, leads, notes, captions, quotes and plain list items.
  const prose = document.querySelectorAll(
    "p, .lead, .note, .fine, .sec-desc, figcaption, blockquote, :is(ul, ol):not([class]) > li",
  );
  for (const el of prose) {
    if (!visible(el) || !el.textContent.trim()) continue;
    if (el.closest("table, .chart-row, #help-popover, .model-tip, [role=tooltip]") || el.querySelector(":scope > .chart-row")) continue;
    report.prose.checked += 1;
    const width = box(el).width;
    report.prose.widest = Math.max(report.prose.widest, Math.round(width));
    if (width > tokens.measure + 1) report.prose.over.push(`${Math.round(width)}px ${describe(el)}`);
  }
  // Charts: label column start and width.
  const phone = innerWidth <= 750;
  for (const row of document.querySelectorAll(".chart-row")) {
    if (!visible(row)) continue;
    const label = row.querySelector(":scope > .chart-label");
    if (!label || !visible(label)) continue;
    const first = row.firstElementChild;
    // An empty rank cell (a run listed under its model) still holds the rank column.
    const start = first.getClientRects().length ? first.getBoundingClientRect().left : label.getBoundingClientRect().left;
    const width = label.getBoundingClientRect().right - start;
    const offset = start - content.left;
    const ranked = row.classList.contains("ranked");
    const rowBox = box(row);
    const expected = !phone
      ? tokens.chartLabel
      : ranked
        ? rowBox.width - tokens.chartNum - tokens.chartGap
        : rowBox.width;
    report.charts.rows += 1;
    if (!report.charts.labelWidths.includes(Math.round(width))) report.charts.labelWidths.push(Math.round(width));
    if (!report.charts.offsets.includes(Math.round(offset))) report.charts.offsets.push(Math.round(offset));
    if (Math.abs(offset) > 1 || Math.abs(width - expected) > 1 || (phone && Math.abs(rowBox.width - content.width) > 1))
      report.charts.drift.push(
        `x ${Math.round(offset)} · label ${Math.round(width)}px (expected ${Math.round(expected)}) · row ${Math.round(rowBox.width)} · ${describe(row)}`,
      );
  }
  // Headings from the type scale.
  for (const level of ["h1", "h2", "h3"]) {
    for (const el of document.querySelectorAll(level)) {
      if (!visible(el)) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      (report.headings.sizes[level] ||= []).includes(size) || report.headings.sizes[level].push(size);
      if (Math.abs(size - tokens[level]) > 0.1) report.headings.drift.push(`${level} ${size}px (scale ${tokens[level]}px) ${describe(el)}`);
    }
  }
  return report;
}

const results = [];
let failures = 0;
for (const name of browsers) {
  const browser = await { chromium, webkit }[name].launch();
  for (const width of widths) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const perPage = [];
    for (const file of pages) {
      await page.goto(base + file, { waitUntil: "load" });
      await page.waitForTimeout(600);
      await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
      await page.waitForTimeout(300);
      const report = await page.evaluate(measure);
      perPage.push({ file, report });
    }
    const first = perPage[0].report.container;
    for (const { file, report } of perPage) {
      const problems = [];
      if (Math.abs(report.container.width - report.expectedWidth) > 1 || Math.abs(report.container.width - first.width) > 1 || Math.abs(report.container.left - first.left) > 1)
        problems.push(`container ${report.container.left}+${report.container.width}, expected ${first.left}+${report.expectedWidth}`);
      if (report.prose.over.length) problems.push(`${report.prose.over.length} prose blocks wider than the measure`);
      if (report.charts.drift.length) problems.push(`${report.charts.drift.length} chart rows off the shared label column`);
      if (report.headings.drift.length) problems.push(`${report.headings.drift.length} headings off the type scale`);
      if (report.overflow) problems.push("horizontal overflow");
      if (errors.length) problems.push(...errors.splice(0));
      if (problems.length) failures += 1;
      results.push({ browser: name, width, file, ok: !problems.length, problems, ...report });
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
