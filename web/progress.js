// "In progress" callout shared by every page: one icon, one line and an optional pending detail.
// Pages create it only from completeness data, so it disappears once a run or release is complete.
window.reportProgress = (() => {
  const icon =
    '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 4.5V8l2.4 1.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  const callout = (text, detail = "", label = "In progress") => {
    const box = document.createElement("div");
    box.className = "in-progress";
    box.setAttribute("role", "note");
    box.innerHTML = icon;
    const line = document.createElement("p");
    const title = document.createElement("strong");
    title.textContent = label;
    const cjk = /[\u3400-\u9fff]$/.test(label);
    line.append(title, cjk ? "：" : ": ", text);
    if (detail) {
      const more = document.createElement("span");
      more.textContent = " " + detail;
      line.append(more);
    }
    box.append(line);
    return box;
  };
  return { callout };
})();
