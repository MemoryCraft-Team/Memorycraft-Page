/* MemoryCraft results site: shared helpers and chart primitives. No dependencies.
   Text from data files is always inserted with textContent, never as HTML. */
"use strict";
const MC = (() => {
  const SVGNS = "http://www.w3.org/2000/svg";

  function fill(e, attrs, kids) {
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") e.setAttribute("class", v);
      else if (k === "text") e.textContent = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(3)) {
      if (kid == null || kid === false) continue;
      e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return e;
  }
  const el = (tag, attrs, ...kids) => fill(document.createElement(tag), attrs, kids);
  const svg = (tag, attrs, ...kids) => fill(document.createElementNS(SVGNS, tag), attrs, kids);
  const clear = (node) => { while (node.firstChild) node.removeChild(node.firstChild); return node; };

  // ---------------------------------------------------------------- formatting
  const f1 = (x, d = 1) => (x == null || Number.isNaN(x) ? "–" : x.toFixed(d));
  const signed = (x, d = 1) => (x == null ? "–" : (x > 0 ? "+" : x < 0 ? "−" : "±") + Math.abs(x).toFixed(d));
  const int = (x) => (x == null ? "–" : Math.round(x).toLocaleString("en-US"));
  const compact = (x) => (x == null ? "–" : x >= 10000 ? (x / 1000).toFixed(1) + "K" : Math.round(x).toLocaleString("en-US"));
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const round1 = (x) => Math.round(x * 10) / 10;

  // ---------------------------------------------------------------- theme and colour
  function isDark() {
    const t = document.documentElement.getAttribute("data-theme");
    return t ? t === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  const BLUE = ["#cce3fd", "#b6d5f8", "#9dc8f7", "#84b9f3", "#6aabf1", "#519ced", "#338ced", "#257de0", "#2370cd", "#1b64be", "#1757ac", "#0f4a96", "#0e3d7e"];
  const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const rgb2hex = (c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  const mix = (a, b, t) => rgb2hex(hex2rgb(a).map((v, i) => v + (hex2rgb(b)[i] - v) * t));
  /* sequential: one hue, more is darker on light and lighter on dark */
  function seq(t) {
    t = Math.max(0, Math.min(1, t));
    const r = isDark() ? BLUE.slice().reverse() : BLUE;
    const p = t * (r.length - 1), i = Math.min(r.length - 2, Math.floor(p));
    return mix(r[i], r[i + 1], p - i);
  }
  /* diverging: blue (more) and red (less) around a neutral grey */
  function div(t) {
    t = Math.max(-1, Math.min(1, t));
    const mid = isDark() ? "#383838" : "#efefef";
    const pole = t >= 0 ? (isDark() ? "#6aabf1" : "#1b64be") : (isDark() ? "#eb6263" : "#dc3c3d");
    return mix(mid, pole, Math.abs(t));
  }
  function textOn(hex) {
    const [r, g, b] = hex2rgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.36 ? "#0b0b0b" : "#ffffff";
  }
  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  // ---------------------------------------------------------------- tooltip
  const tipEl = () => document.getElementById("tip");
  function showTip(title, rows, x, y) {
    const t = clear(tipEl());
    if (title) t.append(el("div", { class: "t", text: title }));
    for (const [label, value, key] of rows) {
      const r = el("div", { class: "r" });
      const s = el("span", {});
      if (key) { const k = el("i", { class: "key" }); k.style.borderTopColor = key; s.append(k); }
      s.append(label);
      r.append(s, el("b", { text: value }));
      t.append(r);
    }
    t.hidden = false;
    const w = t.offsetWidth, h = t.offsetHeight;
    let left = x + 14, top = y + 14;
    if (left + w > window.innerWidth - 8) left = Math.max(8, x - w - 14);
    if (top + h > window.innerHeight - 8) top = Math.max(8, y - h - 14);
    t.style.left = left + "px";
    t.style.top = top + "px";
  }
  const hideTip = () => { const t = tipEl(); if (t) t.hidden = true; };
  /* same details on hover and on keyboard focus */
  function bindTip(node, make) {
    node.addEventListener("pointermove", (e) => { const [title, rows] = make(); showTip(title, rows, e.clientX, e.clientY); });
    node.addEventListener("pointerleave", hideTip);
    node.addEventListener("focus", () => { const r = node.getBoundingClientRect(); const [title, rows] = make(); showTip(title, rows, r.left + r.width / 2, r.top + r.height / 2); });
    node.addEventListener("blur", hideTip);
  }

  // ---------------------------------------------------------------- data
  /* data files are fetched with the build id, so a rebuilt site never reads a cached older file */
  const dataUrl = (path) => path + "?v=" + (document.documentElement.dataset.build || "0");
  let DATA = null;
  async function load() {
    if (DATA) return DATA;
    const res = await fetch(dataUrl("data/cells.json"));
    if (!res.ok) throw new Error("could not load data/cells.json");
    const d = await res.json();
    d.byId = Object.fromEntries(d.cells.map((c) => [c.id, c]));
    d.cell = (col, regime, system) => d.byId[`${col}-${regime}-${system}`];
    d.name = Object.fromEntries([...d.baselines, ...d.systems].map((s) => [s.id, s.name]));
    d.col = Object.fromEntries(d.columns.map((c) => [c.id, c]));
    d.bench = Object.fromEntries(d.benchmarks.map((b) => [b.id, b]));
    DATA = d;
    return d;
  }
  const benchObj = (cell, b, noTime) => (noTime && cell.bench[b].nt ? cell.bench[b].nt : cell.bench[b]);
  /* the number a cell shows under the current filters: st = {metric, noTime, avg}; b = one benchmark, or none */
  function value(d, cell, st, b) {
    if (!cell) return null;
    const key = st.metric;                                    // "judge" | "gain" | "f1"
    if (key === "gain" && cell.system === "nohistory") return null;
    if (b) return benchObj(cell, b, st.noTime)[key];
    if (st.avg === "macro") {
      // all questions: the benchmark means as the paper prints them (attached by the build)
      if (!st.noTime) {
        if (key === "judge" && cell.all.macro != null) return cell.all.macro;
        if (key === "f1" && cell.all.macro_f1 != null) return cell.all.macro_f1;
        if (key === "gain" && cell.all.macro_gain) return cell.all.macro_gain.diff;
      }
      const vs = d.benchmarks.map((x) => benchObj(cell, x.id, st.noTime)[key]);
      return vs.some((v) => v == null) ? null : round1(mean(vs));
    }
    return (st.noTime ? cell.all_nt : cell.all)[key];
  }
  /* rank range of each value when gaps under `thr` count as ties: [best possible, worst possible] */
  function rankRanges(values, thr) {
    return values.map((v) => {
      const lo = 1 + values.filter((w) => round1(w - v) > thr).length;
      const hi = values.length - values.filter((w) => round1(v - w) > thr).length;
      return [lo, hi];
    });
  }
  /* two scores are a tie when they differ by the threshold or less, on the rounded numbers the page shows */
  const isTie = (a, b, thr) => a != null && b != null && round1(Math.abs(a - b)) <= thr;
  /* paint a heat cell as "no real difference": the neutral midpoint of the diverging scale */
  function neutral(td) { const c = div(0), hc = td.firstChild; hc.style.background = c; hc.style.color = textOn(c); return td; }
  const usd = (tok, p) => (tok ? (tok.miss * p.miss + tok.hit * p.hit + tok.out * p.out) / 1e6 : null);

  // ---------------------------------------------------------------- chart helpers
  const widthOf = (host) => Math.max(280, Math.floor(host.clientWidth || host.getBoundingClientRect().width || 640));
  function niceTicks(d0, d1, target) {
    const span = d1 - d0, raw = span / Math.max(1, target);
    const pow = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) || raw;
    const out = [];
    for (let v = Math.ceil(d0 / step) * step; v <= d1 + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
    return out;
  }
  function frame(host, height, label) {
    clear(host);
    const w = widthOf(host);
    const root = svg("svg", { viewBox: `0 0 ${w} ${height}`, width: w, height, role: "group", "aria-label": label });
    host.append(root);
    return { root, w };
  }
  function xAxis(root, x, ticks, top, bottom, fmt) {
    for (const t of ticks) {
      root.append(svg("line", { class: "gridline", x1: x(t), x2: x(t), y1: top, y2: bottom }));
      root.append(svg("text", { x: x(t), y: bottom + 16, "text-anchor": "middle", class: "num", text: fmt ? fmt(t) : t }));
    }
  }

  /* Dumbbell: one row per item, value a (lighter, smaller dot) and value b (darker, larger dot).
     opts = {rows:[{label, a, b, tip:[[k,v]], tag}], refs:[{value,label}], domain:[d0,d1], names:[a,b], aria} */
  function dumbbell(host, opts) {
    const narrow = widthOf(host) < 520;
    /* on a phone the name sits above its track, so the track gets the full width */
    const rowH = narrow ? 44 : 34, top = opts.refs && opts.refs.length ? 34 : 10, bottom = 30;
    const h = top + rowH * opts.rows.length + bottom;
    const { root, w } = frame(host, h, opts.aria);
    const L = narrow ? 6 : Math.min(112, 14 + 7.4 * Math.max(...opts.rows.map((r) => r.label.length)));
    const anyTag = opts.rows.some((r) => r.tag);
    const tagW = anyTag ? (narrow ? 14 : 36) : 0;
    const R = (narrow ? 46 : 132) + tagW;
    const [d0, d1] = opts.domain;
    const x = (v) => L + ((v - d0) / (d1 - d0)) * (w - L - R);
    xAxis(root, x, niceTicks(d0, d1, narrow ? 3 : 6), top, h - bottom);
    let last = -1e9;
    for (const ref of (opts.refs || []).slice().sort((p, q) => p.value - q.value)) {
      if (ref.value == null) continue;
      root.append(svg("line", { class: "ref", x1: x(ref.value), x2: x(ref.value), y1: top - 4, y2: h - bottom }));
      const txt = `${ref.label} ${f1(ref.value)}`;
      const half = txt.length * 3.3;
      let cx = Math.max(L + half, Math.min(w - half - 4, x(ref.value)));
      const y = cx - half < last + 8 ? top - 22 : top - 9;
      root.append(svg("text", { x: cx, y, "text-anchor": "middle", text: txt }));
      last = cx + half;
    }
    opts.rows.forEach((r, i) => {
      const mid = top + rowH * i + rowH / 2, cy = narrow ? mid + 9 : mid;
      const d = r.diff != null ? r.diff : r.a != null && r.b != null ? r.b - r.a : null;   // r.diff: a paired difference, which can differ from b - a by rounding
      const g = svg("g", { class: "row", tabindex: 0, role: "img",
        "aria-label": `${r.label}: ${opts.names[0]} ${f1(r.a)}, ${opts.names[1]} ${f1(r.b)}${d == null ? "" : ", difference " + signed(d)}` });
      g.append(svg("rect", { class: "row-hit", x: 0, y: mid - rowH / 2 + 1, width: w, height: rowH - 2, rx: 4 }));
      g.append(svg("text", { class: "lab", x: 4, y: narrow ? mid - 9 : cy + 4.5, text: r.label }));
      if (r.a != null && r.b != null) g.append(svg("line", { x1: x(r.a), x2: x(r.b), y1: cy, y2: cy, stroke: "var(--axis)", "stroke-width": 2, "stroke-linecap": "round" }));
      if (r.a != null) g.append(svg("circle", { cx: x(r.a), cy, r: 4.5, fill: "var(--shade-lo)", stroke: "var(--surface)", "stroke-width": 2 }));
      if (r.b != null) g.append(svg("circle", { cx: x(r.b), cy, r: 6, fill: "var(--shade-hi)", stroke: "var(--surface)", "stroke-width": 2 }));
      if (d != null) {
        const t = svg("text", { class: "val", x: w - 2 - tagW, y: cy + 4.5, "text-anchor": "end" });
        if (!narrow) t.append(svg("tspan", { fill: "var(--text-2)", text: `${f1(r.a)} → ${f1(r.b)}   ` }));
        t.append(svg("tspan", { "font-weight": 650, text: signed(d) }));
        g.append(t);
        if (r.tag) g.append(svg("text", { x: w - tagW + 2, y: cy + 4.5, text: narrow ? "≈" : "≈ tie" }));
      }
      bindTip(g, () => [r.label, r.tip]);
      root.append(g);
    });
  }

  /* Horizontal stacked bars: parts in fixed colour order, 2px surface gaps, total at the tip.
     opts = {rows:[{label, parts:[..], tip}], colors:[..], max, aria} */
  function stackBars(host, opts) {
    const rowH = 30, top = 6, bottom = 28, bar = 14;
    const h = top + rowH * opts.rows.length + bottom;
    const { root, w } = frame(host, h, opts.aria);
    const L = Math.min(150, 14 + 7.4 * Math.max(...opts.rows.map((r) => r.label.length)));
    const R = 62;
    const x = (v) => L + (v / opts.max) * (w - L - R);
    xAxis(root, x, niceTicks(0, opts.max, w < 520 ? 3 : 6), top, h - bottom, compact);
    root.append(svg("line", { class: "axisline", x1: L, x2: L, y1: top, y2: h - bottom }));
    opts.rows.forEach((r, i) => {
      const cy = top + rowH * i + rowH / 2;
      const g = svg("g", { class: "row", tabindex: 0, role: "img", "aria-label": `${r.label}: ${r.tip.map((t) => t[0] + " " + t[1]).join(", ")}` });
      g.append(svg("rect", { class: "row-hit", x: 0, y: cy - rowH / 2 + 1, width: w, height: rowH - 2, rx: 4 }));
      g.append(svg("text", { class: "lab", x: 4, y: cy + 4.5, text: r.label }));
      if (!r.parts) {
        g.append(svg("text", { x: L + 6, y: cy + 4.5, text: "not recorded" }));
      } else {
        let acc = 0;
        const total = r.parts.reduce((s, v) => s + v, 0);
        const lastIdx = r.parts.map((v) => v > 0).lastIndexOf(true);
        r.parts.forEach((v, j) => {
          const x0 = x(acc) + (j ? 1 : 0), x1 = x(acc + v) - (j === lastIdx ? 0 : 1);
          acc += v;
          if (x1 - x0 < 0.5) return;
          if (j === lastIdx) {
            const rr = Math.min(4, (x1 - x0) / 2), y0 = cy - bar / 2, y1 = cy + bar / 2;
            g.append(svg("path", { fill: opts.colors[j], d: `M${x0},${y0}H${x1 - rr}Q${x1},${y0} ${x1},${y0 + rr}V${y1 - rr}Q${x1},${y1} ${x1 - rr},${y1}H${x0}Z` }));
          } else {
            g.append(svg("rect", { x: x0, y: cy - bar / 2, width: x1 - x0, height: bar, fill: opts.colors[j] }));
          }
        });
        g.append(svg("text", { class: "val", x: x(total) + 6, y: cy + 4.5, text: compact(total) }));
      }
      bindTip(g, () => [r.label, r.tip]);
      root.append(g);
    });
  }

  /* Strip plot: the individual runs as dots, their mean as a tick, +-1 SD as a faint band.
     opts = {rows:[{label, values, mean, sd}], domain, aria} */
  function strip(host, opts) {
    const narrow = widthOf(host) < 520;
    const rowH = narrow ? 44 : 34, top = 8, bottom = 30;
    const h = top + rowH * opts.rows.length + bottom;
    const { root, w } = frame(host, h, opts.aria);
    const L = narrow ? 6 : Math.min(170, 14 + 7.4 * Math.max(...opts.rows.map((r) => r.label.length)));
    const R = narrow ? 82 : 96;
    const [d0, d1] = opts.domain;
    const x = (v) => L + ((v - d0) / (d1 - d0)) * (w - L - R);
    xAxis(root, x, niceTicks(d0, d1, narrow ? 3 : 6), top, h - bottom);
    opts.rows.forEach((r, i) => {
      const mid = top + rowH * i + rowH / 2, cy = narrow ? mid + 9 : mid;
      const g = svg("g", { class: "row", tabindex: 0, role: "img",
        "aria-label": `${r.label}: runs ${r.values.map((v) => f1(v)).join(", ")}; mean ${f1(r.mean)}, standard deviation ${f1(r.sd)}` });
      g.append(svg("rect", { class: "row-hit", x: 0, y: mid - rowH / 2 + 1, width: w, height: rowH - 2, rx: 4 }));
      g.append(svg("text", { class: "lab", x: 4, y: narrow ? mid - 9 : cy + 4.5, text: r.label }));
      g.append(svg("rect", { x: x(r.mean - r.sd), y: cy - 5, width: Math.max(1, x(r.mean + r.sd) - x(r.mean - r.sd)), height: 10, rx: 5, fill: "var(--series-1)", opacity: 0.16 }));
      g.append(svg("line", { x1: x(r.mean), x2: x(r.mean), y1: cy - 9, y2: cy + 9, stroke: "var(--text)", "stroke-width": 2 }));
      for (const v of r.values) g.append(svg("circle", { cx: x(v), cy, r: 4.5, fill: "var(--series-1)", stroke: "var(--surface)", "stroke-width": 2 }));
      g.append(svg("text", { class: "val", x: w - 2, y: cy + 4.5, "text-anchor": "end", text: `${f1(r.mean)} ± ${f1(r.sd)}` }));
      bindTip(g, () => [r.label, [...r.values.map((v, k) => [`run ${k + 1}`, f1(v)]), ["mean", f1(r.mean)], ["standard deviation", f1(r.sd)]]]);
      root.append(g);
    });
  }

  /* Scatter with a name on every point (one colour: the names carry identity).
     opts = {points:[{label, x, y, tip}], xLabel, yLabel, xFmt, aria} */
  function scatter(host, opts) {
    const h = 300, top = 14, bottom = 44, L = 46, R = 18;
    const { root, w } = frame(host, h, opts.aria);
    const pts = opts.points.filter((p) => p.x != null && p.y != null);
    if (!pts.length) { root.append(svg("text", { x: L, y: 40, text: "Token counts were not recorded for these runs." })); return; }
    const xMax = Math.max(...pts.map((p) => p.x)) * 1.18, yVals = pts.map((p) => p.y);
    const y0 = Math.max(0, Math.floor((Math.min(...yVals) - 6) / 5) * 5), y1 = Math.ceil((Math.max(...yVals) + 4) / 5) * 5;
    const x = (v) => L + (v / xMax) * (w - L - R), y = (v) => top + (1 - (v - y0) / (y1 - y0)) * (h - top - bottom);
    for (const t of niceTicks(0, xMax, w < 520 ? 3 : 5)) {
      root.append(svg("line", { class: "gridline", x1: x(t), x2: x(t), y1: top, y2: h - bottom }));
      root.append(svg("text", { x: x(t), y: h - bottom + 16, "text-anchor": "middle", class: "num", text: opts.xFmt(t) }));
    }
    for (const t of niceTicks(y0, y1, 5)) {
      root.append(svg("line", { class: "gridline", x1: L, x2: w - R, y1: y(t), y2: y(t) }));
      root.append(svg("text", { x: L - 8, y: y(t) + 4, "text-anchor": "end", class: "num", text: t }));
    }
    root.append(svg("text", { x: L + (w - L - R) / 2, y: h - 6, "text-anchor": "middle", text: opts.xLabel }));
    root.append(svg("text", { x: 12, y: top + (h - top - bottom) / 2, "text-anchor": "middle", transform: `rotate(-90 12 ${top + (h - top - bottom) / 2})`, text: opts.yLabel }));
    // place each name where it covers no other dot and no other name; a thin leader joins far ones
    const hit = (p, q) => p.x0 < q.x1 && q.x0 < p.x1 && p.y0 < q.y1 && q.y0 < p.y1;
    const dots = pts.map((p) => ({ x0: x(p.x) - 8, x1: x(p.x) + 8, y0: y(p.y) - 8, y1: y(p.y) + 8 }));
    const placed = [];
    const measure = (t) => { const n = svg("text", { class: "lab", x: 0, y: -100, text: t }); root.append(n); const wd = n.getComputedTextLength ? n.getComputedTextLength() : 0; n.remove(); return wd || t.length * 8; };
    pts.forEach((p, i) => {
      const cx = x(p.x), cy = y(p.y), tw = measure(p.label);
      const cands = [[cx + 10, cy - 7], [cx - 10 - tw, cy - 7], [cx - tw / 2, cy - 25], [cx - tw / 2, cy + 11],
        [cx + 12, cy - 23], [cx + 12, cy + 9], [cx - 12 - tw, cy - 23], [cx - 12 - tw, cy + 9],
        [cx + 18, cy - 40], [cx + 18, cy + 26], [cx - 18 - tw, cy - 40], [cx - 18 - tw, cy + 26]];
      let box = null;
      for (const [bx, by] of cands) {
        const c = { x0: bx - 3, x1: bx + tw + 3, y0: by, y1: by + 14 };
        if (c.x0 < L || c.x1 > w - 2 || c.y0 < top - 12 || c.y1 > h - bottom) continue;
        if (dots.some((q, j) => j !== i && hit(c, q)) || placed.some((q) => hit(c, q))) continue;
        box = c;
        break;
      }
      if (!box) box = { x0: cx + 7, x1: cx + 13 + tw, y0: cy - 7, y1: cy + 7 };
      placed.push(box);
      const g = svg("g", { class: "row", tabindex: 0, role: "img", "aria-label": `${p.label}: ${p.tip.map((t) => t[0] + " " + t[1]).join(", ")}` });
      g.append(svg("circle", { cx, cy, r: 13, fill: "transparent" }));
      const mx = (box.x0 + box.x1) / 2, my = (box.y0 + box.y1) / 2;
      if (Math.abs(my - cy) > 12) g.append(svg("line", { x1: cx, y1: cy, x2: Math.max(box.x0 + 3, Math.min(box.x1 - 3, cx)), y2: my < cy ? box.y1 - 1 : box.y0 + 1, stroke: "var(--axis)", "stroke-width": 1 }));
      g.append(svg("circle", { cx, cy, r: 5.5, fill: "var(--series-1)", stroke: "var(--surface)", "stroke-width": 2 }));
      g.append(svg("text", { class: "lab", x: box.x0 + 3, y: box.y0 + 11.5, text: p.label }));
      bindTip(g, () => [p.label, p.tip]);
      root.append(g);
    });
  }

  /* a heat cell for a table: one-hue ramp by value, the number printed on it */
  function heatCell(v, d0, d1, sub, diverging) {
    const td = el("td", { class: "h" });
    if (v == null) { td.append(el("span", { class: "hc muted", text: "–" })); return td; }
    const c = diverging ? div(v / Math.max(Math.abs(d0), Math.abs(d1))) : seq((v - d0) / (d1 - d0 || 1));
    const span = el("span", { class: "hc" }, el("span", { class: "big", text: diverging ? signed(v) : f1(v) }));
    if (sub) span.append(el("span", { class: "sm", text: sub }));
    span.style.background = c;
    span.style.color = textOn(c);
    td.append(span);
    return td;
  }
  function scaleLegend(d0, d1, label, diverging) {
    const bar = el("i", { class: "bar" });
    const stops = diverging ? [-1, -0.5, 0, 0.5, 1].map(div) : [0, 0.25, 0.5, 0.75, 1].map(seq);
    bar.style.background = `linear-gradient(90deg, ${stops.join(",")})`;
    return el("div", { class: "scale" }, el("span", { text: diverging ? signed(d0, 0) : f1(d0, 0) }), bar, el("span", { text: diverging ? signed(d1, 0) : f1(d1, 0) }), el("span", { text: label }));
  }
  /* plain table from rows: head = [labels], body = [[cells]]; a cell is text or a node */
  function table(head, body, cls) {
    const t = el("table", { class: cls || "" });
    t.append(el("thead", {}, el("tr", {}, head.map((h) => (h && h.nodeType ? h : el("th", { text: h }))))));
    const tb = el("tbody", {});
    for (const r of body) tb.append(el("tr", {}, r.map((c) => (c && c.nodeType && c.tagName === "TD" ? c : el("td", {}, c == null ? "–" : c)))));
    t.append(tb);
    // numbers align right, words align left: decided per column from what the cells hold
    const numeric = /^(?:[+−\-±]?\$?\d[\d,.]*\s?(?:%|K)?(?: (?:to|of|±) [+−\-]?\$?\d[\d,.]*%?)?|–|)$/;
    const rows = [...tb.rows], headRow = t.tHead.rows[0];
    for (let i = 0; i < headRow.cells.length; i++) {
      const cells = rows.map((r) => r.cells[i]).filter(Boolean);
      const words = cells.some((c) => !numeric.test(c.textContent.trim().replace(/ \((?:tie)\)$/, "")));
      if (words || i === 0) { headRow.cells[i].classList.add("l"); cells.forEach((c) => c.classList.add("l")); }
    }
    return el("div", { class: "table-wrap" }, t);
  }
  const tableView = (node, label) => el("details", { class: "tv" }, el("summary", { text: label || "Show the numbers as a table" }), node);

  // ---------------------------------------------------------------- page chrome
  function onReady(fn) { if (document.readyState !== "loading") fn(); else document.addEventListener("DOMContentLoaded", fn); }
  const redraw = new Set();
  function onRedraw(fn) { redraw.add(fn); }
  function fireRedraw() { for (const fn of redraw) fn(); }
  onReady(() => {
    const b = document.getElementById("theme-btn");
    if (b) b.addEventListener("click", () => {
      const next = isDark() ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("mc-theme", next); } catch (e) { /* private mode */ }
      fireRedraw();
    });
    let timer = null, lastW = window.innerWidth;
    window.addEventListener("resize", () => {
      if (window.innerWidth === lastW) return;
      lastW = window.innerWidth;
      clearTimeout(timer);
      timer = setTimeout(fireRedraw, 150);
    });
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", fireRedraw);
    window.addEventListener("scroll", hideTip, { passive: true });
  });
  function fail(host, err) {
    console.error(err);
    if (host) clear(host).append(el("p", { class: "notice", text: "The data files could not be loaded. Open this site through a web server (for example: python3 -m http.server), not as a file." }));
  }

  return { el, svg, clear, f1, signed, int, compact, mean, round1, isDark, seq, div, textOn, cssVar, showTip, hideTip, bindTip, load, dataUrl,
    benchObj, value, rankRanges, isTie, neutral, usd, dumbbell, stackBars, strip, scatter, heatCell, scaleLegend, table, tableView, onReady, onRedraw, fireRedraw, fail };
})();
