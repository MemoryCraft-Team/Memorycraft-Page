/* Overview page: the headline dumbbell and the regime-difference grid. */
"use strict";
MC.onReady(async () => {
  const { el, f1, signed } = MC;
  let d;
  try { d = await MC.load(); } catch (e) { MC.fail(document.getElementById("ov-dumbbell"), e); return; }
  const st = { metric: "judge", noTime: false, avg: "macro" };
  const tie = d.meta.tie_points;

  function draw() {
    const col = "ds_oc";
    const diffs = Object.fromEntries(d.regime_diffs.filter((x) => x.col === col).map((x) => [x.system, x]));
    const rows = d.systems.map((s) => {
      const a = d.cell(col, "single", s.id), b = d.cell(col, "multi", s.id), x = diffs[s.id].u;
      return { label: s.name, a: a.all.macro, b: b.all.macro, diff: x.diff, tag: x.tie,
        tip: [["harness-issued", f1(a.all.macro) + "%"], ["agent-issued", f1(b.all.macro) + "%"], ["difference", signed(x.diff)],
          ["95% interval", `${signed(x.lo)} to ${signed(x.hi)}`], ["searches per question", f1(b.searches)], ["turns per question", f1(b.turns)]] };
    });
    const nh = d.cell(col, "single", "nohistory").all.macro, fc = d.cell(col, "single", "fullcontext").all.macro;
    MC.dumbbell(document.getElementById("ov-dumbbell"), { rows, refs: [{ value: nh, label: "No history" }, { value: fc, label: "Full context" }],
      domain: [0, Math.ceil((fc + 4) / 10) * 10], names: ["harness-issued", "agent-issued"],
      aria: "Judge accuracy of five memory systems, harness-issued against agent-issued" });

    const host = MC.clear(document.getElementById("ov-diff"));
    const max = Math.max(...d.regime_diffs.map((x) => Math.abs(x.u.diff)));
    const t = el("table", { class: "heat" });
    t.append(el("thead", {}, el("tr", {}, el("th", { text: "Memory system" }), d.columns.map((c) => el("th", { class: "wrap-cell", style: "text-align:center" }, c.backbone, el("br"), el("span", { class: "muted", text: c.framework }))))));
    const tb = el("tbody", {});
    for (const s of d.systems) {
      const tr = el("tr", {}, el("td", { text: s.name }));
      for (const c of d.columns) {
        const x = d.regime_diffs.find((r) => r.col === c.id && r.system === s.id).u;
        const a = d.cell(c.id, "single", s.id).all.macro, b = d.cell(c.id, "multi", s.id).all.macro;
        const td = MC.heatCell(x.diff, -max, max, `${signed(x.lo)} to ${signed(x.hi)}`, true);
        if (x.tie) MC.neutral(td);
        td.firstChild.setAttribute("tabindex", 0);
        MC.bindTip(td.firstChild, () => [`${s.name} · ${c.label}`, [["harness-issued", f1(a) + "%"], ["agent-issued", f1(b) + "%"], ["difference", signed(x.diff) + (x.tie ? " (tie)" : "")], ["95% interval", `${signed(x.lo)} to ${signed(x.hi)}`]]]);
        tr.append(td);
      }
      tb.append(tr);
    }
    t.append(tb);
    host.append(el("div", { class: "table-wrap" }, t), MC.scaleLegend(-max, max, "points, agent-issued minus harness-issued", true));
  }

  // static pieces
  const lg = document.getElementById("ov-legend");
  const dot = (cls, color) => { const i = el("i", { class: "dot " + cls }); i.style.background = `var(${color})`; return i; };
  lg.append(el("span", { class: "k" }, dot("sm", "--shade-lo"), "harness-issued: the harness searches once"),
    el("span", { class: "k" }, dot("", "--shade-hi"), "agent-issued: the agent searches"),
    el("span", { class: "k" }, el("i", { class: "dash" }), "the two baselines"));
  const diffs = Object.fromEntries(d.regime_diffs.filter((x) => x.col === "ds_oc").map((x) => [x.system, x]));
  document.getElementById("ov-dumbbell-table").append(MC.tableView(MC.table(
    ["", "Harness-issued", "Agent-issued", "Difference", "95% interval"],
    [...d.baselines.map((b) => [b.name, f1(d.cell("ds_oc", "single", b.id).all.macro), "–", "–", "–"]),
      ...d.systems.map((s) => { const x = diffs[s.id].u; return [s.name, f1(d.cell("ds_oc", "single", s.id).all.macro), f1(d.cell("ds_oc", "multi", s.id).all.macro), signed(x.diff) + (x.tie ? " (tie)" : ""), `${signed(x.lo)} to ${signed(x.hi)}`]; })])));
  document.getElementById("ov-what").append(MC.table(["", ""], [
    ["Memory systems", d.systems.map((s) => s.name).join(", ")],
    ["Baselines", "No history (the model sees only the question) and full context (the whole history in the prompt, cut at 60,000 characters)"],
    ["Agent frameworks", [...new Set(d.columns.map((c) => c.framework))].join(", ")],
    ["Models", [...new Set(d.columns.map((c) => c.backbone))].join(", ") + ". The three extra models run on OpenClaw only."],
    ["Benchmarks", d.benchmarks.map((b) => `${b.name} (${b.n} questions)`).join(", ")],
    ["Scores", "LLM judge (claude-haiku-4.5) and token F1 for every answer; tokens by cache status, turns, searches and tool-call success for every agent-issued answer"],
  ].map((r) => [r[0], el("td", { class: "wrap-cell", text: r[1] })])));
  draw();
  MC.onRedraw(draw);
});
