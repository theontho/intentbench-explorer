// Shared by every page. Two pieces, both created only from completeness data, so they disappear
// once a run or release is complete:
// - callout(): an "In progress" note for a section whose whole result is provisional. One short
//   line stays a line; anything with a detail is collapsed behind that line.
// - partialRuns(): one collapsed list at the bottom of a ranking, "Partial runs (N), not ranked",
//   with each run's count and reason (data/in_progress.json). Rows keep their own partial badges.
window.reportProgress = (() => {
  const icon =
    '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 4.5V8l2.4 1.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  const callout = (text, detail = "", label = "In progress") => {
    const line = document.createElement(detail ? "summary" : "p");
    const words = document.createElement("span");
    const title = document.createElement("strong");
    title.textContent = label;
    const cjk = /[\u3400-\u9fff]$/.test(label);
    words.append(title, cjk ? "：" : ": ", text);
    if (!detail) {
      line.append(words);
      const box = document.createElement("div");
      box.className = "in-progress";
      box.setAttribute("role", "note");
      box.innerHTML = icon;
      box.append(line);
      return box;
    }
    line.innerHTML = icon;
    line.append(words);
    const box = document.createElement("details");
    box.className = "in-progress";
    const more = document.createElement("p");
    more.textContent = detail;
    box.append(line, more);
    return box;
  };
  // A collapsed list of [name, text] items under one summary line.
  const disclosure = (title, items) => {
    const box = document.createElement("details");
    box.className = "partial-runs";
    box.id = "partial-runs";
    const summary = document.createElement("summary");
    summary.textContent = title;
    const list = document.createElement("ul");
    for (const [name, text] of items) {
      const item = document.createElement("li");
      const strong = document.createElement("strong");
      strong.textContent = name;
      item.append(strong, `: ${text}`);
      list.append(item);
    }
    box.append(summary, list);
    return box;
  };
  // runs: [{ name, done, planned, note }]. Returns null when every run is complete.
  const runLine = (r) => `${r.done} of ${r.planned} prompts.${r.note ? " " + r.note : ""}`;
  const partialRuns = (runs) =>
    runs.length
      ? disclosure(`Partial runs (${runs.length}), not ranked`, runs.map((r) => [r.name, runLine(r)]))
      : null;
  return { callout, partialRuns, disclosure, runLine };
})();
