// Browser check for the shared layout system (tokens at the top of web/style.css) on the built
// pages, at phone, landscape, foldable and desktop sizes. On every page and viewport it measures:
//   - the content column (.wrap, or the Methods body): same left edge and width on every page,
//     equal to min(--content-max, viewport - 2 × --gutter);
//   - prose: every visible paragraph, lead, note, caption, quote and plain list item has a line
//     length (content-box width) within --measure;
//   - charts: every visible .chart-row starts its label column at the content edge. A list stacked
//     by its own width (data-layout="stacked") follows the phone rules. Otherwise above 750 px
//     the label column (rank included in ranked lists) is exactly --chart-label wide on every
//     chart and page; on phones (750 px and below) it is the full row, or the row less the rate
//     column in a ranked list (the full row when the rate sits on the line below the name);
//   - headings: every visible h1, h2 and h3 uses --fs-title, --fs-h2 and --fs-h3;
//   - even rows: in every .even-rows list or table (rows: table body rows, the data-rows selector or
//     .chart-row), all rows have the same height (±1 px) and each column uses one font size and
//     weight (group headers, totals and pooled rows excepted);
//   - tap targets: every visible button, picker, toggle and disclosure summary is at least
//     44 × 44 px (a checkbox or radio counts with its label; a small inline control counts with its
//     invisible ::before hit area; Pareto plot markers excepted);
//   - density (above 750 px): data rows in tables and .even-rows lists are at most --row-max
//     (52 px) tall, and no table column has more than 64 px of width that no row uses (tables of
//     wording, .text-table, excepted; the 13-column heatmap, .wide-grid, from 1100 px);
//   - markers and badges: Pareto dots are 14 px (22 px ranked, also in the frontier list) and no
//     inline badge, run toggle, legend key, chip or sort header has a 44 px minimum size;
//   - legends and sort controls: a bar legend key (.paper-key, .live-key) is plain text, not a
//     control, with a swatch of at most 16 × 8 px and visible text; every sort control shows its
//     text (a non-empty text box that no swatch or other element covers);
//   - text: no visible content text below 12 px, and no cut-off model name (above 340 px wide);
//   - table cells: no text, flag or logo in a table row overlaps another cell of that row (text an
//     ancestor clips, such as an ellipsis, counts only where it is visible);
//   - scrolling: no nested vertical scroller, and a horizontal scroller only when it is a labelled
//     region (role="region" with an accessible name);
//   - sticky chrome: on phones and short landscape screens (750 px wide or 500 px high and below)
//     nothing is fixed or sticky to the top or bottom;
//   - header and axes: the title, WIP badge, page actions, tabs and Jump to… never overlap, the
//     tabs neither overflow nor clip, and chart axis labels never overlap;
//   - no horizontal page overflow.
// Every <details> is opened first so folded sections are measured too. Viewports are
// WIDTHxHEIGHT (or a width, at 900 px high); the default set covers iPhone portrait (320, 375,
// 390, 430) and landscape (844 × 390, 932 × 430), the Duo foldable folded, half-open and unfolded
// (382, 594, 951), the 691–750 band, a narrow window (790) and desktop. Needs a static server and Playwright:
//   python3 -m http.server 8851 --directory public &
//   PLAYWRIGHT=/path/to/node_modules/playwright node tests/layout.browser.mjs http://127.0.0.1:8851/
// Prints a JSON report and exits non-zero on any drift or page error.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.PLAYWRIGHT || "playwright");
const base = process.argv[2] || "http://127.0.0.1:8851/";
const browsers = (process.env.BROWSERS || "chromium,webkit").split(",");
const viewports = (
  process.env.WIDTHS ||
  "1340x900,951x585,932x430,844x390,790x900,750x900,720x900,691x900,594x368,430x932,390x844,382x580,375x667,320x568"
)
  .split(",")
  .map((v) => v.split("x").map(Number))
  .map(([width, height]) => ({ width, height: height || 900 }));
// Every view a reader can switch to: the index page shows one path at a time (#differences opens
// the Reproduction path; every other Jump to… target is in the Model explorer path).
// Chart and table tops: from the heading to the first data row, in the default state (no disclosure or
// Options panel open). head: the chart's heading; header: where the data starts (axis or column
// header row); first: the first data row.
const TOPS = [
  { page: /^index\.html$/, name: "rankings", head: "#leaderboard h2", header: "#chart-view .bar-head, #bar-chart", first: "#bar-chart > :first-child" },
  { page: /^index\.html$/, name: "Pareto", head: "#pareto h2", header: "#pareto .pf-frame", first: "#pf-points" },
  { page: /^index\.html#differences$/, name: "paper pairs", head: "#differences h2", header: "#differences .pair-head, #pair-chart", first: "#pair-chart > :first-child" },
  { page: /^judge32\.html/, name: "Judge 3.2 rankings", head: "#rank-title", header: "#ranking-head, #rank-list", first: "#rank-list > :first-child" },
  { page: /^chinese\.html/, name: "dumbbell", head: "#copilot h2", header: "#dumbbell > .db-axis", first: "#dumbbell li" },
  { page: /^politics\.html/, name: "facts chart", head: "#gap-title", header: "#gap-chart > .gr-axis", first: "#gap-chart li" },
];
// Heading to first data row, at most: above 750 px wide, and on phones.
const TOP_MAX = { wide: 260, phone: 360 };

// Run before any disclosure is opened: the height of each chart top, its control rows (controls in a
// legend or a disclosure summary excepted; a segmented group counts once) and whether two visible
// controls offer the same choice (the same option or data value).
function chartTops(tops) {
  // Content of a closed disclosure can still report boxes; it is not on screen.
  const shut = (el) => {
    const d = el.parentElement?.closest("details:not([open])");
    return !!d && !d.querySelector(":scope > summary")?.contains(el);
  };
  const visible = (el) => {
    if (!el.getClientRects().length || el.closest("[hidden]") || shut(el)) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
  };
  const first = (selector) => [...document.querySelectorAll(selector)].find(visible);
  const out = [];
  for (const top of tops) {
    const head = first(top.head), header = first(top.header), row = first(top.first);
    if (!head || !header || !row) {
      out.push({ name: top.name, missing: true, height: 0, controlRows: 0, duplicates: [] });
      continue;
    }
    const y0 = head.getBoundingClientRect().bottom, y1 = header.getBoundingClientRect().top;
    const controls = [...document.querySelectorAll("select, input:not([type=hidden]), button, [role=group]")]
      .filter((el) => visible(el) && !el.closest("summary, .legend, #pf-legend, .j-header, .bar-head")
        && !(el.parentElement?.closest("[role=group]")))
      .filter((el) => { const r = el.getBoundingClientRect(); return r.top >= y0 - 1 && r.bottom <= y1 + 1; })
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .sort((a, b) => a.r.top - b.r.top);
    let rows = 0, bottom = -Infinity;
    for (const { r } of controls) {
      if (r.top >= bottom - 2) rows += 1;
      bottom = Math.max(bottom, r.bottom);
    }
    const offers = new Map();
    const duplicates = [];
    for (const { el } of controls) {
      const values = el.tagName === "SELECT" ? [...el.options].map((o) => o.value).filter(Boolean)
        : [el, ...el.querySelectorAll("button")].flatMap((b) => Object.values(b.dataset ?? {}));
      for (const v of new Set(values)) {
        if (offers.has(v) && offers.get(v) !== el) duplicates.push(`"${v}" offered by two controls`);
        else offers.set(v, el);
      }
    }
    out.push({ name: top.name, height: Math.round(row.getBoundingClientRect().top - head.getBoundingClientRect().top), controlRows: rows, duplicates });
  }
  return out;
}

const routes = ["index.html", "judge32.html", "chinese.html", "politics.html", "methods.html", "index.html#differences"];
const pages = process.env.PAGES?.split(",") ?? [...routes, ...routes.map(route => route.replace(".html", ".html?lang=zh"))];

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
    rowMax: px("var(--row-max)"),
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
    evenRows: { lists: 0, uneven: [], mixedFonts: [] },
    tapTargets: { checked: 0, small: [] },
    markers: { checked: 0, wrong: [] },
    legends: { keys: 0, sorters: 0, wrong: [] },
    density: { rows: 0, tall: [], tables: 0, slack: [] },
    smallText: [],
    truncated: [],
    cellOverlaps: [],
    scrollers: [],
    sticky: [],
    header: [],
    numbers: [],
    overflow: document.documentElement.scrollWidth > innerWidth + 1,
  };
  // Numbers: in the rankings (chart rows and the full table), every number uses one font family and
  // each column one colour, capability scores included. Paper references are muted on purpose.
  for (const rows of [
    [...document.querySelectorAll("#bar-chart .bar-row:not(.paper-reference), #bar-chart .model-group > summary")],
    [...document.querySelectorAll("#leader-tbody tr")],
  ]) {
    const styles = {};
    const families = new Set();
    for (const row of rows) {
      if (!visible(row) || row.closest("[data-layout=stacked]")) continue;
      [...row.children].forEach((cell, i) => {
        const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (!/^[\d.,%−+–-]+$/.test(n.textContent.trim()) || !/\d/.test(n.textContent) || n.parentElement.closest(".model-tip, .sr, .badge, .val-tag")) continue;
          const cs = getComputedStyle(n.parentElement);
          (styles[i] ??= new Set()).add(cs.color);
          families.add(cs.fontFamily.split(",")[0]);
          break;
        }
      });
    }
    for (const [i, set] of Object.entries(styles))
      if (set.size > 1) report.numbers.push(`column ${Number(i) + 1} of ${rows[0]?.closest("[id]")?.id}: ${[...set].join(" | ")}`);
    if (families.size > 1) report.numbers.push(`numbers in ${rows[0]?.closest("[id]")?.id} use ${[...families].join(" and ")}`);
  }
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
    // A component may stack its rows by its own width (the rankings, data-layout="stacked"); its
    // rows follow the phone rules at any viewport width.
    const stacked = phone || !!row.closest("[data-layout=stacked]");
    const rowBox = box(row);
    const rateBelow = ranked && stacked && Math.abs(label.getBoundingClientRect().right - rowBox.right) <= 1;
    const expected = !stacked
      ? tokens.chartLabel
      : ranked && !rateBelow
        ? rowBox.width - tokens.chartNum - tokens.chartGap
        : rowBox.width;
    report.charts.rows += 1;
    if (!report.charts.labelWidths.includes(Math.round(width))) report.charts.labelWidths.push(Math.round(width));
    if (!report.charts.offsets.includes(Math.round(offset))) report.charts.offsets.push(Math.round(offset));
    if (Math.abs(offset) > 1 || Math.abs(width - expected) > 1 || (stacked && Math.abs(rowBox.width - content.width) > 1))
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
  // Even rows: one row height per list or table and one font per column.
  const primaryText = (cell) => {
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!n.textContent.trim() || el.closest(".sr, .model-marks, .model-tip, [role=tooltip]") || !visible(el)) continue;
      const cs = getComputedStyle(el);
      return `${cs.fontSize} ${cs.fontWeight}`;
    }
    return null;
  };
  for (const list of document.querySelectorAll(".even-rows")) {
    if (!visible(list)) continue;
    // Rows: a table's body rows, a list's data-rows selector, or its chart rows.
    const rows = (list.tagName === "TABLE"
      ? [...list.querySelectorAll(":scope > tbody > tr")]
      : [...list.querySelectorAll(list.dataset.rows || ".chart-row")]
    ).filter((r) => visible(r) && !r.matches(".group, [aria-hidden=true], .bar-head, .db-axis, .gr-axis"));
    if (rows.length < 2) continue;
    report.evenRows.lists += 1;
    const heights = rows.map((r) => r.getBoundingClientRect().height);
    const [lo, hi] = [Math.min(...heights), Math.max(...heights)];
    if (hi - lo > 1) {
      const tall = rows[heights.indexOf(hi)], short = rows[heights.indexOf(lo)];
      report.evenRows.uneven.push(`${Math.round(lo)}–${Math.round(hi)}px in #${list.id || list.closest("[id]")?.id}: tallest ${describe(tall)} · shortest ${describe(short)}`);
    }
    const fonts = {};
    for (const r of rows) {
      if (r.closest(".total, .db-all, .gr-all")) continue;
      [...r.children].forEach((cell, i) => {
        const font = visible(cell) && primaryText(cell);
        if (font) (fonts[i] ||= new Set()).add(font);
      });
    }
    for (const [i, set] of Object.entries(fonts))
      if (set.size > 1) report.evenRows.mixedFonts.push(`column ${Number(i) + 1} in #${list.id || list.closest("[id]")?.id}: ${[...set].join(" | ")}`);
  }
  // Density on desktop (above 750 px): every data row (body rows of a table, or the rows of an
  // .even-rows list) is at most --row-max tall, and no table column has dead space: in each column
  // some row (the header included) uses all but MAX_SLACK px of the cell width. Tables of wording
  // (.text-table) wrap and are exempt.
  if (innerWidth > 750) {
    const MAX_SLACK = 64;
    const extent = (cell) => {
      const rects = [];
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (n.nodeType === 3) {
          if (!n.textContent.trim() || n.parentElement.closest(".sr, [role=tooltip], .model-tip")) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          rects.push(...[...range.getClientRects()].filter((r) => r.width > 0));
        } else if (n.matches("img, svg, .origin, .lab-logo, .aa-track, .mini-track")) {
          // Images, marks and in-cell chart tracks are content too.
          const r = n.getBoundingClientRect();
          if (r.width) rects.push(r);
        }
      }
      return rects.length ? Math.max(...rects.map((r) => r.right)) - Math.min(...rects.map((r) => r.left)) : 0;
    };
    const lists = new Set([...document.querySelectorAll(".even-rows, table:not(.text-table)")]);
    for (const list of lists) {
      // The business-area heatmap (.wide-grid, 13 columns) fits single-line rows from 1100 px.
      if (!visible(list) || list.closest(".text-table") || (list.matches(".wide-grid") && innerWidth < 1100)) continue;
      const rows = (list.tagName === "TABLE"
        ? [...list.querySelectorAll(":scope > tbody > tr")]
        : [...list.querySelectorAll(list.dataset.rows || ".chart-row")]
      ).filter((r) => visible(r) && !r.matches(".group, [aria-hidden=true], .bar-head, .db-axis, .gr-axis, .vet-axis"));
      for (const r of rows) {
        // A table that turns its rows into cards at this width, or a list stacked by its own width,
        // is not a row layout.
        if ((r.tagName === "TR" && getComputedStyle(r).display !== "table-row") || r.closest("[data-layout=stacked]")) continue;
        report.density.rows += 1;
        const h = r.getBoundingClientRect().height;
        if (h > tokens.rowMax + 0.5 && report.density.tall.length < 20) report.density.tall.push(`${Math.round(h)} px ${describe(r)}`);
      }
      // Dead space applies to tables laid out as rows, not to rows shown as cards or stacked.
      const tableRows = rows.filter((r) => r.tagName === "TR" && getComputedStyle(r).display === "table-row" && !r.closest("[data-layout=stacked]"));
      if (list.tagName !== "TABLE" || !tableRows.length) continue;
      report.density.tables += 1;
      const slack = {};
      for (const row of [...list.tHead?.rows ?? [], ...tableRows.slice(0, 80)])
        [...row.cells].forEach((cell, i) => {
          if (cell.colSpan > 1 || !visible(cell)) return;
          slack[i] = Math.min(slack[i] ?? Infinity, cell.getBoundingClientRect().width - extent(cell));
        });
      for (const [i, s] of Object.entries(slack))
        if (Number.isFinite(s) && s > MAX_SLACK) report.density.slack.push(`column ${Number(i) + 1} has ${Math.round(s)} px of dead space in #${list.id || list.closest("[id]")?.id}`);
    }
  }
  // Tap targets: buttons, pickers, toggles and disclosure summaries.
  // Pareto plot markers are exempt: each plotted run is also a full-size row in the frontier list
  // and the rankings.
  for (const el of document.querySelectorAll("button:not(.pf-point), select, summary, [role=button], input[type=checkbox], input[type=radio]")) {
    const target = el.matches("input") ? el.closest("label") || el : el;
    if (!visible(target) || target.closest(".sr")) continue;
    // Above 750 px a row label that opens details (a button in a table cell, or a chart row) is
    // part of its row: the row is the hit area, at least 32 px tall, not 44.
    if (innerWidth > 750 && target.matches("td > button, button.chart-row")) {
      report.tapTargets.checked += 1;
      if (target.getBoundingClientRect().height < 31.5) report.tapTargets.small.push(`row ${describe(target)}`);
      continue;
    }
    report.tapTargets.checked += 1;
    const r = target.getBoundingClientRect();
    // A small inline control (chip, legend key, sort header, run toggle, WIP badge) keeps its
    // visual size and passes through its invisible ::before hit area (web/style.css).
    const hit = getComputedStyle(target, "::before");
    const area = hit.content !== "none" && hit.position === "absolute"
      ? [Math.max(r.width, parseFloat(hit.width) || 0), Math.max(r.height, parseFloat(hit.height) || 0)]
      : [r.width, r.height];
    if (area[0] < 43.5 || area[1] < 43.5) report.tapTargets.small.push(`${Math.round(r.width)}×${Math.round(r.height)} ${describe(target)}`);
  }
  // Markers and inline badges keep their own size; the 44 px tap-target minimum never inflates
  // them: Pareto dots are 14 px (22 px when ranked), and badges, run toggles, legend keys, chips and
  // sort headers get no minimum height or width of their own.
  for (const el of document.querySelectorAll("#pf-points .pf-point:not(.pf-logo), .pf-entry b")) {
    if (!visible(el)) continue;
    report.markers.checked += 1;
    const r = el.getBoundingClientRect();
    const size = el.matches(".pf-best, .pf-entry b") ? 22 : 14;
    if (Math.abs(r.width - size) > 1 || Math.abs(r.height - size) > 1) report.markers.wrong.push(`${Math.round(r.width)}×${Math.round(r.height)}, expected ${size} px: ${describe(el)}`);
  }
  for (const el of document.querySelectorAll(".wip-badge, .run-toggle, .badge, .legend button, #legend button, .sortable > button, .sortable[role=button], .chip:not(.j-controls .chip, .judge .chip, .step)")) {
    if (!visible(el)) continue;
    report.markers.checked += 1;
    const cs = getComputedStyle(el);
    if (parseFloat(cs.minHeight) >= 40 || parseFloat(cs.minWidth) >= 40)
      report.markers.wrong.push(`min ${cs.minWidth} × ${cs.minHeight} inflated: ${describe(el)}`);
  }
  // Model names are never cut off. Only on the narrowest phones (340 px and below) may a name on
  // a row's first line end in an ellipsis, with the full name in its title.
  for (const el of document.querySelectorAll(".model-name, .lb-name, .pf-name")) {
    if (!visible(el)) continue;
    const cut = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
    if (cut && (innerWidth > 340 || !el.closest("[title]")) && report.truncated.length < 20) report.truncated.push(describe(el));
  }
  // Table cells: the visible text boxes (text, flags, logos and images) of each cell stay clear of
  // every other cell in the row. A box is first clipped by any ancestor inside the cell that hides
  // its overflow (an ellipsis), so only what the reader sees counts.
  const cellBoxes = (cell) => {
    const boxes = [];
    const clip = (r, from) => {
      let { left, right, top, bottom } = r;
      for (let el = from; el && el !== cell.parentElement; el = el.parentElement) {
        if (getComputedStyle(el).overflowX === "visible") continue;
        const c = el.getBoundingClientRect();
        left = Math.max(left, c.left);
        right = Math.min(right, c.right);
        top = Math.max(top, c.top);
        bottom = Math.min(bottom, c.bottom);
      }
      return right - left > 0.5 && bottom - top > 0.5 ? { left, right, top, bottom } : null;
    };
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 3) {
        const el = n.parentElement;
        if (!n.textContent.trim() || el.closest(".sr, .th-unit, [role=tooltip], .model-tip") || !visible(el)) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) if (r.width > 0) boxes.push(clip(r, el));
      } else if (n.matches("img, svg, .origin, .lab-logo") && visible(n)) {
        boxes.push(clip(n.getBoundingClientRect(), n.parentElement));
      }
    }
    return boxes.filter(Boolean);
  };
  for (const row of document.querySelectorAll("tr")) {
    if (!visible(row)) continue;
    const cells = [...row.cells].filter(visible);
    if (cells.length < 2) continue;
    const rects = cells.map((c) => c.getBoundingClientRect());
    cells.forEach((cell, i) => {
      const hit = new Set();
      for (const b of cellBoxes(cell))
        rects.forEach((r, j) => {
          if (j === i || hit.has(j)) return;
          const w = Math.min(b.right, r.right) - Math.max(b.left, r.left);
          const h = Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top);
          if (w <= 1 || h <= 1) return;
          hit.add(j);
          if (report.cellOverlaps.length < 20)
            report.cellOverlaps.push(`column ${i + 1} text over column ${j + 1} by ${Math.round(w)} px: ${describe(cell)}`);
        });
    });
  }
  // Content text of at least 12 px.
  const textWalker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = textWalker.nextNode(); n; n = textWalker.nextNode()) {
    const el = n.parentElement;
    if (!n.textContent.trim() || !el || el.closest(".sr, script, style, svg") || !visible(el)) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 11.95 && report.smallText.length < 20) report.smallText.push(`${size}px ${describe(el)}`);
  }
  // Scrolling: no nested vertical scroller; a horizontal scroller is a labelled region.
  for (const el of document.querySelectorAll("body *")) {
    if (!visible(el)) continue;
    const cs = getComputedStyle(el);
    const scrollsY = /auto|scroll/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1;
    const scrollsX = /auto|scroll/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1;
    const labelled = el.getAttribute("role") === "region" && (el.getAttribute("aria-label") || el.getAttribute("aria-labelledby"));
    if (scrollsY && !el.matches("select, textarea")) report.scrollers.push(`vertical ${describe(el)}`);
    else if (scrollsX && !labelled) report.scrollers.push(`unlabelled horizontal ${describe(el)}`);
  }
  // Sticky chrome on phones and short landscape screens.
  if (innerWidth <= 750 || innerHeight <= 500)
    for (const el of document.querySelectorAll("body *")) {
      const cs = getComputedStyle(el);
      if (!/fixed|sticky/.test(cs.position) || !visible(el)) continue;
      if (cs.top === "auto" && cs.bottom === "auto") continue;
      report.sticky.push(`${cs.position} ${describe(el)}`);
    }
  // Chart axes: tick labels never overlap.
  for (const axis of document.querySelectorAll("#bar-scale, .db-axis .db-track, .gr-axis .gr-track")) {
    const ticks = [...axis.children].filter(visible).map((t) => t.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    for (let i = 1; i < ticks.length; i++)
      if (ticks[i].left < ticks[i - 1].right - 0.5) {
        report.header.push(`axis labels overlap: ${describe(axis)}`);
        break;
      }
  }
  // Header: no overlaps among its parts; tabs neither overflow nor clip.
  const parts = [...document.querySelectorAll(".hero-title > *, .report-actions > *, nav.tabs > *, .report-mark")].filter(visible);
  for (let i = 0; i < parts.length; i++)
    for (let j = i + 1; j < parts.length; j++) {
      if (parts[i].contains(parts[j]) || parts[j].contains(parts[i])) continue;
      const a = parts[i].getBoundingClientRect(), b = parts[j].getBoundingClientRect();
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 1 && h > 1) report.header.push(`overlap: ${describe(parts[i])} × ${describe(parts[j])}`);
    }
  const tabs = document.querySelector("nav.tabs");
  if (tabs && visible(tabs)) {
    if (tabs.scrollWidth > tabs.clientWidth + 1) report.header.push("tabs overflow");
    const edge = tabs.getBoundingClientRect();
    for (const t of tabs.children)
      if (visible(t) && (t.getBoundingClientRect().right > edge.right + 1 || t.getBoundingClientRect().left < edge.left - 1)) report.header.push(`tab clipped: ${describe(t)}`);
  }
  // Legend keys and sort controls. A key's swatch is its ::before; it stays a small swatch and
  // the key's text stays visible. A sort control's text box is non-empty and, scrolled into view,
  // is the topmost element at its centre; no painted pseudo-element of the control or a
  // descendant (a swatch) larger than 16 × 8 px lies over it.
  const textRects = (el) => {
    const rects = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim() || n.parentElement.closest(".sr") || !visible(n.parentElement)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      rects.push(...[...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5));
    }
    return rects;
  };
  const painted = (cs) => cs.content !== "none" && cs.content !== "normal" && !/rgba\(.*,\s*0\)|transparent/.test(cs.backgroundColor) && cs.display !== "none";
  for (const key of document.querySelectorAll(".paper-key, .live-key")) {
    if (!visible(key)) continue;
    report.legends.keys += 1;
    const swatch = getComputedStyle(key, "::before");
    const [w, h] = [parseFloat(swatch.width) || 0, parseFloat(swatch.height) || 0];
    if (w > 16.5 || h > 8.5) report.legends.wrong.push(`legend swatch ${Math.round(w)}×${Math.round(h)} px: ${describe(key)}`);
    if (!textRects(key).length) report.legends.wrong.push(`legend text hidden: ${describe(key)}`);
    if (key.closest(".sortable, button, [role=button], [tabindex]")) report.legends.wrong.push(`legend key is a control: ${describe(key)}`);
  }
  // A visually hidden header (clipped to 1 px, e.g. a table shown as cards on phones) is skipped.
  const clippedAway = (el) => {
    for (let a = el; a; a = a.parentElement) {
      const r = a.getBoundingClientRect();
      if (getComputedStyle(a).clipPath !== "none" && r.width <= 1 && r.height <= 1) return true;
    }
    return false;
  };
  const sorters = [...document.querySelectorAll(".sortable > button, .sortable[role=button]")].filter((el) => visible(el) && !clippedAway(el));
  const scrolled = [...document.querySelectorAll(".tbl-wrap")].map((el) => [el, el.scrollLeft]);
  const [pageX, pageY] = [scrollX, scrollY];
  for (const control of sorters) {
    report.legends.sorters += 1;
    const covered = [control, ...control.querySelectorAll("*")].some((el) =>
      ["::before", "::after"].some((p) => {
        const cs = getComputedStyle(el, p);
        return painted(cs) && (parseFloat(cs.width) || 0) * (parseFloat(cs.height) || 0) > 16 * 8 + 1;
      }),
    );
    if (covered) {
      report.legends.wrong.push(`sort control covered by a painted swatch: ${describe(control)}`);
      continue;
    }
    control.scrollIntoView({ block: "center", inline: "end" });
    // In a sideways-scrolling table, scroll the label clear of the pinned first column.
    const own = control.closest("th, td");
    const pinned = control.closest("tr")?.cells[0];
    const region = control.closest(".tbl-wrap");
    if (region && pinned && pinned !== own && getComputedStyle(pinned).position === "sticky") {
      const first = textRects(control)[0];
      const edge = pinned.getBoundingClientRect().right;
      if (first && first.left < edge + 2) region.scrollLeft -= edge + 4 - first.left;
    }
    const rects = textRects(control);
    // A narrow layout may draw the label as generated text (content: "Shared prompts ↕").
    const generated = ["::before", "::after"].some((p) => {
      const cs = getComputedStyle(control, p);
      return /^".*\p{L}.*"$/u.test(cs.content) && parseFloat(cs.fontSize) > 0 && cs.display !== "none";
    });
    if (!rects.length && generated) continue;
    if (!rects.length) {
      report.legends.wrong.push(`sort control without visible text: ${describe(control)}`);
      continue;
    }
    const r = rects[0];
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (top && !control.contains(top) && !top.contains(control))
      report.legends.wrong.push(`sort control text covered by ${describe(top)}: ${describe(control)}`);
  }
  for (const [el, left] of scrolled) el.scrollLeft = left;
  scrollTo(pageX, pageY);
  return report;
}

const results = [];
let failures = 0;
for (const name of browsers) {
  const browser = await { chromium, webkit }[name].launch();
  for (const { width, height } of viewports) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const perPage = [];
    for (const file of pages) {
      await page.goto(base + file, { waitUntil: "load" });
      await page.waitForTimeout(600);
      const route = file.replace("?lang=zh", "");
      const tops = await page.evaluate(chartTops, TOPS.filter((t) => t.page.test(route)).map(({ page: _, ...t }) => t));
      await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
      await page.waitForTimeout(300);
      const report = await page.evaluate(measure);
      report.tops = tops;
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
      if (report.evenRows.uneven.length) problems.push(`${report.evenRows.uneven.length} lists or tables with uneven rows`);
      if (report.evenRows.mixedFonts.length) problems.push(`${report.evenRows.mixedFonts.length} columns with mixed fonts`);
      if (report.tapTargets.small.length) problems.push(`${report.tapTargets.small.length} tap targets under 44 × 44 px`);
      if (report.markers.wrong.length) problems.push(`${report.markers.wrong.length} markers or badges at the wrong size`);
      if (report.legends.wrong.length) problems.push(`${report.legends.wrong.length} legend keys or sort controls with hidden text or oversized swatches`);
      if (report.density.tall.length) problems.push(`${report.density.tall.length} data rows taller than --row-max`);
      if (report.density.slack.length) problems.push(`${report.density.slack.length} table columns with dead space`);
      if (report.smallText.length) problems.push(`${report.smallText.length} text elements under 12 px`);
      if (report.truncated.length) problems.push(`${report.truncated.length} truncated model names`);
      if (report.cellOverlaps.length) problems.push(`${report.cellOverlaps.length} table cells whose text overlaps another cell`);
      if (report.scrollers.length) problems.push(`${report.scrollers.length} nested or unlabelled scrollers`);
      if (report.sticky.length) problems.push(`${report.sticky.length} sticky elements on a small screen`);
      if (report.header.length) problems.push(`${report.header.length} header problems`);
      if (report.overflow) problems.push("horizontal overflow");
      const limit = width > 750 ? TOP_MAX.wide : TOP_MAX.phone;
      for (const t of report.tops) {
        if (t.missing) problems.push(`${t.name}: heading, header or first row not found`);
        if (t.height > limit) problems.push(`${t.name}: ${t.height} px from heading to first row (max ${limit})`);
        if (t.controlRows > 1) problems.push(`${t.name}: ${t.controlRows} control rows before the data`);
        if (t.duplicates.length) problems.push(`${t.name}: two controls for one state (${t.duplicates.join("; ")})`);
      }
      if (report.numbers.length) problems.push(`${report.numbers.length} number columns with mixed fonts or colours`);
      if (errors.length) problems.push(...errors.splice(0));
      if (problems.length) failures += 1;
      results.push({ browser: name, width, height, file, ok: !problems.length, problems, ...report });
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
