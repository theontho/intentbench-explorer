// Shared by the report and methods page. Keep rows and their tooltips intact.
window.reportSort = (() => {
  const states = new WeakMap();
  const collator = new Intl.Collator(document.documentElement.lang, {
    numeric: true,
    sensitivity: "base",
  });
  function value(cell) {
    if (!cell) return null;
    if (cell.dataset.value !== undefined)
      return cell.dataset.value === "" ? null : Number(cell.dataset.value);
    // Sort a model column by its name, not the flag emoji or fallback initials.
    const source = cell.querySelector("strong") || cell;
    let label = source.textContent;
    for (const marks of source.querySelectorAll(".model-marks"))
      label = label.replace(marks.textContent, "");
    const text = label.trim().replaceAll("−", "-");
    if (!text || /^(?:—|–|-|n\/a)$/i.test(text)) return null;
    if (text === "∞") return Infinity;
    const raw = text.replaceAll(",", "").replace(/^(?:\$|\[)/, "");
    const fraction = raw.match(/^([\d.]+)\s*\/\s*([\d.]+)/);
    if (fraction) return +fraction[2] ? +fraction[1] / +fraction[2] : null;
    const number = raw.match(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i);
    return number ? Number(number[0]) : text;
  }
  function bind(root, columns, getRows, read, display) {
    if (!root) return;
    const update = () => {
      const state = states.get(root);
      for (const [header, key] of columns) {
        const direction = state?.key === key ? state.direction : null;
        if (direction) header.dataset.order = direction;
        else delete header.dataset.order;
        if (header.tagName === "TH") {
          if (direction) header.setAttribute("aria-sort", direction);
          else header.removeAttribute("aria-sort");
        }
      }
      if (!state) return;
      const sign = state.direction === "ascending" ? 1 : -1;
      const rows = getRows().map((row) => ({ row, v: read(row, state.key) }));
      rows.sort(({ v: a }, { v: b }) => {
        if (a == null || b == null)
          return Number(a == null) - Number(b == null);
        return (
          sign *
          (typeof a === "number" && typeof b === "number"
            ? a - b
            : collator.compare(String(a), String(b)))
        );
      });
      display(rows.map((r) => r.row));
    };
    for (const [header, key] of columns) {
      header.classList.add("sortable");
      let control = header;
      if (header.tagName === "TH") {
        header.scope = "col";
        header.removeAttribute("tabindex");
        control = header.querySelector(":scope > button");
        if (!control) {
          control = document.createElement("button");
          control.type = "button";
          control.append(...header.childNodes);
          header.append(control);
        }
      } else {
        control.tabIndex = 0;
        control.setAttribute("role", "button");
        control.onkeydown = (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            control.click();
          }
        };
      }
      header.onclick = () => {
        window.reportHelp?.hide();
        const prior = states.get(root);
        const current = getRows()
          .map((r) => read(r, key))
          .filter((v) => v != null);
        const numeric = typeof current[0] === "number";
        const alreadyDescending =
          numeric && current.every((v, i) => i === 0 || v <= current[i - 1]);
        const alreadyAscending =
          !numeric &&
          current.every(
            (v, i) => i === 0 || collator.compare(v, current[i - 1]) >= 0,
          );
        const ascending =
          prior?.key === key
            ? prior.direction === "descending"
            : numeric
              ? alreadyDescending
              : !alreadyAscending;
        states.set(root, {
          key,
          direction: ascending ? "ascending" : "descending",
        });
        update();
      };
    }
    update();
  }
  function table(table, extra = []) {
    if (!table?.tHead || !table.tBodies.length) return;
    const body = table.tBodies[0];
    const headers = [...table.tHead.rows[0].cells].map((h, i) => [h, i]);
    // Expanded per-run rows (.run-child) follow their model row when sorting.
    const children = new Map();
    let parent = null;
    for (const row of body.rows) {
      if (row.classList.contains("run-child") && parent)
        children.get(parent).push(row);
      else children.set((parent = row), []);
    }
    const primary = [...children.keys()];
    const bars = extra.length ? document.getElementById("bar-chart") : null;
    const linked = bars
      ? new Map(primary.map((r, i) => [r, bars.children[i]]))
      : null;
    bind(
      table,
      headers.concat(extra),
      () => [...body.rows].filter((r) => children.has(r)),
      (row, key) => value(row.cells[key]),
      (rows) => {
        body.append(...rows.flatMap((r) => [r, ...children.get(r)]));
        if (linked) bars.append(...rows.map((r) => linked.get(r)));
      },
    );
  }
  function chart(root, headers, selector, values) {
    const rows = [...root.querySelectorAll(selector)];
    if (!rows.length) return;
    const data = new Map(rows.map((r, i) => [r, values[i]]));
    bind(
      root,
      [...headers].map((h, i) => [h, i]),
      () => [...root.querySelectorAll(selector)],
      (r, i) => data.get(r)[i],
      (sorted) => root.append(...sorted),
    );
  }
  return { table, chart, reset: (root) => states.delete(root) };
})();
