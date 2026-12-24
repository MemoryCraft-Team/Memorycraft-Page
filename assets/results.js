/* Results explorer. One filter row scopes every chart and table on the page. */
"use strict";
MC.onReady(async () => {
  const { el, f1, signed, int, compact } = MC;
  const $ = (id) => document.getElementById(id);
  let d;
  try { d = await MC.load(); } catch (e) { MC.fail($("grid"), e); return; }

  const METRIC = { judge: "Judge accuracy (%)", gain: "Gain over no history (points)", f1: "Token F1 (%)" };
  const st = { col: "ds_oc", metric: "judge", noTime: false, avg: "macro", price: { ...d.meta.price } };
  const tie = d.meta.tie_points;
  const conds = [...d.baselines, ...d.systems];
  const REG = { single: "harness-issued", multi: "agent-issued" };

  // ---------------------------------------------------------------- state in the address, so a view can be shared
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    if (d.col[p.get("col")]) st.col = p.get("col");
    if (METRIC[p.get("metric")]) st.metric = p.get("metric");
    st.noTime = p.get("time") === "out";
    st.avg = p.get("avg") === "micro" ? "micro" : "macro";
  }
  function writeHash() {
    const p = new URLSearchParams({ col: st.col, metric: st.metric });
    if (st.noTime) p.set("time", "out");
    if (st.avg === "micro") p.set("avg", "micro");
    history.replaceState(null, "", "#" + p.toString());
  }
  const val = (cell, b) => MC.value(d, cell, st, b);
  const show = (v) => (st.metric === "gain" ? signed(v) : f1(v));
  const colLabel = () => d.col[st.col].label;
  // judge accuracy of a cell under the chosen average, for the tables that show it beside other things
  const acc = (c) => MC.value(d, c, { metric: "judge", noTime: false, avg: st.avg });
  // the paper's statistics apply to the default view: benchmark mean, all questions, judge or F1
  const paperView = () => st.avg === "macro" && !st.noTime && st.metric !== "gain";

  // ---------------------------------------------------------------- filter row
  function select(label, options, get, set) {
    const s = el("select", { onchange: (e) => { set(e.target.value); update(); } }, options.map(([v, t]) => el("option", { value: v, text: t })));
    s.value = get();
    return el("label", {}, label, s);
  }
  function buildFilters() {
    const host = MC.clear($("filters"));
    host.append(
      select("Model and framework", d.columns.map((c) => [c.id, c.label]), () => st.col, (v) => { st.col = v; }),
      select("Score", Object.entries(METRIC), () => st.metric, (v) => { st.metric = v; }),
      select("Average over", [["macro", "the five benchmarks, equally (as in the paper)"], ["micro", "all 1,209 questions"]], () => st.avg, (v) => { st.avg = v; }));
    const cb = el("input", { type: "checkbox", onchange: (e) => { st.noTime = e.target.checked; update(); } });
    cb.checked = st.noTime;
    host.append(el("label", { class: "check" }, cb, "Leave out time questions"));
    const price = (key, text) => {
      const i = el("input", { type: "number", min: 0, step: "0.001", value: st.price[key], onchange: (e) => { st.price[key] = Math.max(0, parseFloat(e.target.value) || 0); update(); } });
      return el("label", {}, text, i);
    };
    host.append(price("miss", "$ per million: uncached input"), price("hit", "cached input"), price("out", "output"));
  }

  // ---------------------------------------------------------------- the grid of all cells
  function cellTip(c) {
    const a = st.noTime ? c.all_nt : c.all;
    const rows = [["judge accuracy, mean of the five benchmarks", f1(a.macro) + "%"]];
    if (!st.noTime && a.macro_gain) rows.push(["gain over no history", `${signed(a.macro_gain.diff)} (${signed(a.macro_gain.lo)} to ${signed(a.macro_gain.hi)})`]);
    if (!st.noTime && a.macro_f1 != null) rows.push(["token F1, mean of the five benchmarks", f1(a.macro_f1) + "%"]);
    rows.push(["judge accuracy over all questions", `${f1(a.judge)}% (${f1(a.lo)} to ${f1(a.hi)})`]);
    if (c.system !== "nohistory") rows.push(["gain over no history, all questions", signed(a.gain)]);
    rows.push(["token F1 over all questions", f1(a.f1) + "%"], ["questions answered", `${int(a.answered)} of ${int(a.n)}`]);
    if (c.regime === "multi") rows.push(["turns per question", f1(c.turns)], ["searches per question", f1(c.searches)]);
    if (c.mem0) rows.push(["Mem0 server check", { guarded: "rerun with the guard", fresh: "fresh server, no guard", checked: "not rerun, checked", "not-rerun": "NOT rerun" }[c.mem0]]);
    return [`${d.name[c.system]} · ${c.backbone} · ${c.framework} · ${REG[c.regime]}`, rows];
  }
  const MARK = { checked: "†", fresh: "†", "not-rerun": "‡" };
  function drawGrid() {
    const host = MC.clear($("grid"));
    const all = d.cells.map((c) => val(c)).filter((v) => v != null);
    const d0 = Math.floor(Math.min(...all) / 5) * 5, d1 = Math.ceil(Math.max(...all) / 5) * 5;
    const t = el("table", { class: "heat" });
    const h1 = el("tr", {}, el("th", { rowspan: 2, text: "" }));
    const h2 = el("tr", {});
    for (const c of d.columns) {
      const b = el("button", { type: "button", title: "Show this column below", onclick: () => { st.col = c.id; buildFilters(); update(); } }, c.backbone, el("br"), el("span", { class: "muted", text: c.framework }));
      h1.append(el("th", { class: "grp" + (c.id === st.col ? " sel" : ""), colspan: 2 }, b));
      h2.append(el("th", { class: c.id === st.col ? "sel-sub" : "", style: "text-align:center", text: "harness" }), el("th", { class: c.id === st.col ? "sel-sub" : "", style: "text-align:center", text: "agent" }));
    }
    t.append(el("thead", {}, h1, h2));
    const tb = el("tbody", {});
    for (const s of conds) {
      const tr = el("tr", {}, el("td", { text: s.name }));
      for (const c of d.columns) {
        for (const regime of ["single", "multi"]) {
          const cell = d.cell(c.id, regime, s.id);
          if (!cell) { tr.append(el("td", { class: "h" }, el("span", { class: "hc muted", text: "" }))); continue; }
          const a = st.noTime ? cell.all_nt : cell.all;
          const sub = st.metric === "judge" ? (s.id === "nohistory" ? "floor" : signed(MC.value(d, cell, { metric: "gain", noTime: st.noTime, avg: st.avg }))) : `judge ${f1(MC.value(d, cell, { metric: "judge", noTime: st.noTime, avg: st.avg }))}`;
          const td = MC.heatCell(val(cell), d0, d1, sub);
          const hc = td.firstChild;
          if (cell.mem0 && MARK[cell.mem0]) hc.querySelector(".big").append(MARK[cell.mem0]);
          hc.setAttribute("tabindex", 0);
          MC.bindTip(hc, () => cellTip(cell));
          tr.append(td);
        }
      }
      tb.append(tr);
    }
    t.append(tb);
    host.append(el("div", { class: "table-wrap" }, t), MC.scaleLegend(d0, d1, METRIC[st.metric]));
    $("grid-sub").textContent = `${METRIC[st.metric]}, ${st.avg === "macro" ? "mean of the five benchmarks" : "over all questions"}${st.noTime ? ", time questions left out" : ""}. ` +
      (st.metric === "judge" ? "Small print: gain over the same model and framework's no-history run, in points. " : "Small print: judge accuracy. ") +
      "Darker is higher. Select a column head to see that model and framework in detail below.";
    $("grid-notes").textContent = "Mem0 cells: unmarked cells were rerun with the server guard. † run without the guard, with evidence that the server fault did not touch it (a fresh server, or a matching rebuild). ‡ run before the guard existed and not rerun: treat with caution. Details on the method page.";
  }

  // ---------------------------------------------------------------- regime dumbbell and ranking
  function drawRegime() {
    const diffs = Object.fromEntries(d.regime_diffs.filter((x) => x.col === st.col).map((x) => [x.system, st.noTime ? x.nt : x]));
    const paper = paperView();
    const useTie = st.metric !== "f1";
    const rows = d.systems.map((s) => {
      const a = d.cell(st.col, "single", s.id), b = d.cell(st.col, "multi", s.id), va = val(a), vb = val(b), x = diffs[s.id];
      const u = paper ? (st.metric === "f1" ? x.u_f1 : x.u) : null;       // the paper's difference and interval
      const tip = [["harness-issued", show(va)], ["agent-issued", show(vb)], ["difference", signed(u ? u.diff : vb - va)]];
      if (u) tip.push(["95% interval", `${signed(u.lo)} to ${signed(u.hi)}`]);
      else if (st.metric === "judge" && st.avg === "micro") tip.push(["95% interval", `${signed(x.lo)} to ${signed(x.hi)}`]);
      tip.push(["searches per question", f1(b.searches)], ["turns per question", f1(b.turns)]);
      return { label: s.name, a: va, b: vb, diff: u ? u.diff : null, tag: u ? u.tie : useTie && MC.isTie(va, vb, tie), tip };
    });
    const nh = val(d.cell(st.col, "single", "nohistory")), fc = val(d.cell(st.col, "single", "fullcontext"));
    const hi = Math.max(fc || 0, ...rows.map((r) => Math.max(r.a, r.b)));
    MC.dumbbell($("regime-chart"), { rows, refs: [{ value: nh, label: "No history" }, { value: fc, label: "Full context" }],
      domain: [0, Math.ceil((hi + 4) / 10) * 10], names: ["harness-issued", "agent-issued"], aria: `${METRIC[st.metric]}: harness-issued against agent-issued, ${colLabel()}` });
    $("regime-title").textContent = `Harness-issued against agent-issued · ${colLabel()}`;
    $("regime-sub").textContent = `${METRIC[st.metric]}, ${st.avg === "macro" ? "mean of the five benchmarks" : "over all questions"}${st.noTime ? ", time questions left out" : ""}. ` +
      (paper ? "A difference whose 95% interval includes 0 is marked “≈ tie”, as in the paper. " : useTie ? `Differences of ${f1(tie)} points or less are within run-to-run noise and marked “≈ tie”. ` : "") +
      (st.metric === "f1" ? "Token F1 falls with answer length, and agent-issued answers are longer, so read F1 differences between regimes with care." : "");
    if (paper && st.metric === "judge") {
      // the paper's order of the five systems, with the gap to the next one and its interval
      const P = d.paper.orders[st.col], gap = (g) => (g ? `${signed(g.diff)} (${signed(g.lo)} to ${signed(g.hi)})${g.tie ? " ≈ tie" : ""}` : "");
      const half = (regime, i) => { const o = P[regime], s = o.order[i]; return [d.name[s], f1(val(d.cell(st.col, regime, s))), gap(o.gaps[i])]; };
      MC.clear($("rank")).append(MC.table(["Place", "Harness-issued", "Score", "Gap to the next (95% interval)", "Agent-issued", "Score", "Gap to the next (95% interval)"],
        P.single.order.map((_, i) => [String(i + 1), ...half("single", i), ...half("multi", i)])));
      $("rank-sub").textContent = `The five systems in order of judge accuracy. A gap to the next system is a tie when its 95% interval includes 0, so these runs cannot order the two. Kendall's τ between the harness-issued and the agent-issued order: ${P.tau.toFixed(2)}.`;
      return;
    }
    // ranking with ties
    const sv = d.systems.map((s) => val(d.cell(st.col, "single", s.id))), mv = d.systems.map((s) => val(d.cell(st.col, "multi", s.id)));
    const thr = useTie ? tie : 0;
    const rs = MC.rankRanges(sv, thr), rm = MC.rankRanges(mv, thr);
    const rk = (r) => (r[0] === r[1] ? String(r[0]) : `${r[0]}–${r[1]}`);
    const order = d.systems.map((s, i) => i).sort((p, q) => sv[q] - sv[p]);
    // the paired difference where the paper has one (it can differ from the difference of the two rounded scores by 0.1)
    const pd = (i) => { const x = diffs[d.systems[i].id], u = paper ? (st.metric === "f1" ? x.u_f1 : x.u) : null; return u ? u.diff : mv[i] - sv[i]; };
    MC.clear($("rank")).append(MC.table(["", "Harness-issued", "Rank", "Agent-issued", "Rank", "Difference"],
      order.map((i) => [d.systems[i].name, show(sv[i]), rk(rs[i]), show(mv[i]), rk(rm[i]), signed(pd(i)) + (useTie && MC.isTie(sv[i], mv[i], tie) ? " (tie)" : "")])));
    $("rank-sub").textContent = useTie
      ? `A rank like “1–3” means the system is within ${f1(tie)} points of the systems in those places, so these runs cannot order them.`
      : "Ranks by token F1; the tie threshold was measured for judge accuracy and is not applied here.";
  }

  // ---------------------------------------------------------------- by benchmark
  function drawBench() {
    const host = MC.clear($("bench"));
    const vals = [];
    for (const s of conds) for (const r of ["single", "multi"]) { const c = d.cell(st.col, r, s.id); if (c) for (const b of d.benchmarks) { const v = val(c, b.id); if (v != null) vals.push(v); } }
    const d0 = Math.floor(Math.min(...vals) / 5) * 5, d1 = Math.ceil(Math.max(...vals) / 5) * 5;
    const t = el("table", { class: "heat" });
    const h1 = el("tr", {}, el("th", { rowspan: 2, text: "" })), h2 = el("tr", {});
    for (const b of d.benchmarks) {
      const n = st.noTime && b.n_time ? b.n - b.n_time : b.n;
      h1.append(el("th", { class: "grp", colspan: 2 }, b.name, el("br"), el("span", { class: "muted small", text: `${n} questions${st.noTime && b.n_time ? ", no time questions" : ""}` })));
      h2.append(el("th", { style: "text-align:center", text: "harness" }), el("th", { style: "text-align:center", text: "agent" }));
    }
    t.append(el("thead", {}, h1, h2));
    const tb = el("tbody", {});
    for (const s of conds) {
      const tr = el("tr", {}, el("td", { text: s.name }));
      for (const b of d.benchmarks) for (const r of ["single", "multi"]) {
        const c = d.cell(st.col, r, s.id);
        if (!c) { tr.append(el("td", { class: "h" }, el("span", { class: "hc muted", text: "" }))); continue; }
        const o = MC.benchObj(c, b.id, st.noTime);
        const td = MC.heatCell(val(c, b.id), d0, d1);
        td.firstChild.setAttribute("tabindex", 0);
        MC.bindTip(td.firstChild, () => [`${s.name} · ${b.name} · ${REG[r]}`, [["judge accuracy", f1(o.judge) + "%"], ["95% interval", `${f1(o.lo)} to ${f1(o.hi)}`],
          ...(s.id === "nohistory" ? [] : [["gain over no history", signed(o.gain)]]), ["token F1", f1(o.f1) + "%"], ["questions", int(o.judged)]]]);
        tr.append(td);
      }
      tb.append(tr);
    }
    t.append(tb);
    host.append(el("div", { class: "table-wrap" }, t), MC.scaleLegend(d0, d1, METRIC[st.metric]));
    $("bench-title").textContent = `By benchmark · ${colLabel()}`;
    $("bench-sub").textContent = `${METRIC[st.metric]}. Benchmarks differ a lot in size and difficulty, so a benchmark with ${d.bench.locomo.n} questions has wide intervals: about ±7 points on LoCoMo, ±9 on LongMemEval and MemBench.`;

    // time questions against the rest
    const tt = MC.clear($("bench-time"));
    const head = ["", "LoCoMo time, harness", "agent", "LoCoMo other, harness", "agent", "LongMemEval time, harness", "agent", "LongMemEval other, harness", "agent"];
    const body = conds.map((s) => {
      const row = [s.name];
      for (const b of ["locomo", "longmemeval"]) for (const part of ["t", "nt"]) for (const r of ["single", "multi"]) {
        const c = d.cell(st.col, r, s.id);
        row.push(c ? f1(c.bench[b][part].judge) : "");
      }
      return row;
    });
    tt.append(el("p", { class: "small muted", text: `Judge accuracy (%). Time questions: ${d.bench.locomo.n_time} in LoCoMo, ${d.bench.longmemeval.n_time} in LongMemEval. Full context sees the session dates; the memory systems never received them.` }), MC.table(head, body));

    // question types
    const ty = MC.clear($("bench-types"));
    const types = d.cell(st.col, "single", "nohistory").types.map((x) => [x[0], x[1], x[2]]);
    const lookup = (c) => Object.fromEntries(c.types.map((x) => [x[0] + "|" + x[1], x[3]]));
    const cols = [];
    for (const s of conds) for (const r of ["single", "multi"]) { const c = d.cell(st.col, r, s.id); if (c) cols.push([`${s.name}, ${r === "single" ? "harness" : "agent"}`, lookup(c)]); }
    ty.append(el("p", { class: "small muted", text: "Judge accuracy (%) by the benchmark's own question type. Small groups (under about 30 questions) are too noisy to compare." }),
      MC.table(["Benchmark", "Question type", "Questions", ...cols.map((c) => c[0])],
        types.map(([b, t, n]) => [d.bench[b].name, t.replace(/_/g, " "), int(n), ...cols.map((c) => f1(c[1][b + "|" + t]))])));
  }

  // ---------------------------------------------------------------- how the agents used memory
  function drawUse() {
    $("use-title").textContent = `How the agents used memory · ${colLabel()}`;
    MC.clear($("use")).append(MC.table(
      ["", "Turns per question", "Searches per question", "Answers given without any search", "Tool calls that worked", "Characters returned per search (median)", "Judge accuracy"],
      d.systems.map((s) => { const c = d.cell(st.col, "multi", s.id); return [s.name, f1(c.turns), f1(c.searches), `${int(c.no_search)} of ${int(c.all.answered)}`, f1(c.tool_success) + "%", int(c.chars_per_search_median), f1(acc(c)) + "%"]; })));
  }

  // ---------------------------------------------------------------- cost
  function drawCost() {
    $("cost-title").textContent = `Cost per question · ${colLabel()}`;
    const colors = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];
    const lg = MC.clear($("cost-legend"));
    ["uncached input tokens", "cached input tokens", "output tokens"].forEach((t, i) => { const sw = el("i", { class: "sw" }); sw.style.background = colors[i]; lg.append(el("span", { class: "k" }, sw, t)); });
    const per1k = (c) => { const u = MC.usd(c.tokens, st.price); return u == null ? "–" : "$" + (u * 1000).toFixed(2); };
    const row = (c, label) => {
      const k = c.tokens;
      return { label, parts: k ? [k.miss, k.hit, k.out] : null, tip: k
        ? [["uncached input", int(k.miss)], ["cached input", int(k.hit)], ["output", int(k.out)], ["share of input cached", f1(k.hit_share) + "%"], ["cost per 1,000 questions", per1k(c)], ["judge accuracy", f1(acc(c)) + "%"]]
        : [["tokens", "not recorded"]] };
    };
    const multi = d.systems.map((s) => row(d.cell(st.col, "multi", s.id), s.name));
    const single = conds.map((s) => row(d.cell(st.col, "single", s.id), s.name));
    const max = Math.max(...[...multi, ...single].filter((r) => r.parts).map((r) => r.parts.reduce((a, b) => a + b, 0))) * 1.02;
    MC.stackBars($("cost-multi"), { rows: multi, colors, max, aria: "Tokens per question by cache status, agent-issued" });
    if (single.some((r) => r.parts)) MC.stackBars($("cost-single"), { rows: single, colors, max, aria: "Tokens per question by cache status, harness-issued" });
    else MC.clear($("cost-single")).append(el("p", { class: "small muted", text: "Harness-issued runs of this column did not record token counts. They are available for DeepSeek V4 Flash on OpenClaw." }));
    MC.scatter($("cost-scatter"), { points: d.systems.map((s) => { const c = d.cell(st.col, "multi", s.id); const u = MC.usd(c.tokens, st.price);
      return { label: s.name, x: u == null ? null : u * 1000, y: val(c), tip: [["cost per 1,000 questions", per1k(c)], [METRIC[st.metric], show(val(c))], ["turns per question", f1(c.turns)]] }; }),
      xLabel: "cost per 1,000 questions ($), at the prices set above", yLabel: METRIC[st.metric], xFmt: (v) => "$" + (v < 10 ? v.toFixed(1) : Math.round(v)), aria: "Cost against accuracy, agent-issued" });
    const body = [];
    for (const r of ["single", "multi"]) for (const s of conds) {
      const c = d.cell(st.col, r, s.id);
      if (!c || !c.tokens) continue;
      body.push([s.name, REG[r], int(c.tokens.miss), int(c.tokens.hit), int(c.tokens.out), f1(c.tokens.hit_share) + "%", per1k(c), f1(c.turns), f1(acc(c)) + "%"]);
    }
    MC.clear($("cost-table")).append(MC.tableView(MC.table(["", "Regime", "Uncached input", "Cached input", "Output", "Input cached", "Cost per 1,000 questions", "Turns", "Judge accuracy"], body)));
    const hs = d.ingest && d.ingest.hindsight, m0 = d.ingest && d.ingest["mem0 (guarded E16 run)"];
    $("ingest-note").textContent = hs && m0
      ? `Two systems call a model while they build their store. Mem0 used ${(m0.tokens_in / 1e6).toFixed(1)} million input and ${(m0.tokens_out / 1e6).toFixed(1)} million output tokens of its extraction model for all ${m0.instances_logged} histories. Hindsight used ${(hs.tokens_in / 1e6).toFixed(0)} million input and ${(hs.tokens_out / 1e6).toFixed(0)} million output tokens on the ${hs.instances_logged} histories that were metered (the others were ingested before metering started, so its total is higher). Supermemory, MemOS and MemGPT make no model call at ingest. These two figures do not cover the same histories; read them as orders of magnitude.`
      : "Write-side token counts are not part of this build.";
  }

  // ---------------------------------------------------------------- run-to-run spread
  function drawNoise() {
    const rows = d.repeats.map((r) => ({ label: `${d.name[r.system]} · ${REG[r.regime]}`, values: r.judge, mean: r.judge_mean, sd: r.judge_sd }));
    const all = rows.flatMap((r) => r.values);
    MC.strip($("noise"), { rows, domain: [Math.floor(Math.min(...all) / 5) * 5 - 5, Math.ceil(Math.max(...all) / 5) * 5 + 5], aria: "Judge accuracy of three repeated runs per condition" });
    const lg = MC.clear($("noise-legend"));
    const dot = el("i", { class: "dot" }); dot.style.background = "var(--series-1)";
    lg.append(el("span", { class: "k" }, dot, "one run (judge accuracy, %)"), el("span", { class: "k" }, el("i", { class: "tick" }), "mean of the three runs"));
  }

  // ---------------------------------------------------------------- reference points
  function drawMore() {
    MC.clear($("matched")).append(MC.table(st.avg === "macro" ? ["", "Shared search tool", "Own tools", "Difference (95% interval)", "Searches per question"] : ["", "Shared search tool", "95% interval", "Own tools", "Difference", "Searches per question"],
      d.matched_tool.slice().sort((a, b) => (st.avg === "macro" ? b.macro - a.macro : b.judge - a.judge)).map((m) => { const own = d.cell("ds_oc", "multi", m.system);
        return st.avg === "macro"
          ? [d.name[m.system], f1(m.macro) + "%", f1(own.all.macro) + "%", `${signed(m.u.diff)} (${signed(m.u.lo)} to ${signed(m.u.hi)})${m.u.tie ? " ≈ tie" : ""}`, f1(m.searches)]
          : [d.name[m.system], f1(m.judge) + "%", `${f1(m.lo)} to ${f1(m.hi)}`, f1(own.all.judge) + "%", signed(m.judge - own.all.judge), f1(m.searches)]; })));
    const o = d.oracle;
    MC.clear($("oracle")).append(MC.table(["", "Questions", "No history", "Full context", "Gold evidence given"],
      [["All three", int(o.n), f1(o.nohistory) + "%", f1(o.fullcontext) + "%", f1(o.oracle) + "%"],
        ...Object.entries(o.bench).map(([b, x]) => [d.bench[b].name, int(x.n), f1(x.nohistory) + "%", f1(x.fullcontext) + "%", f1(x.oracle) + "%"])]));
    $("ret-title").textContent = `Did the right evidence come back? · ${colLabel()}`;
    const get = (regime, s) => d.retrieval.find((x) => x.col === st.col && x.regime === regime && x.system === s);
    const ret = MC.clear($("retrieval"));
    ret.append(MC.table(
      ["", "Evidence retrieved, harness-issued", "Wrong answers with no evidence, harness-issued", "Evidence retrieved, agent-issued", "Wrong answers with no evidence, agent-issued"],
      d.systems.map((s) => { const a = get("single", s.id), b = get("multi", s.id); const p = (x, k) => (x ? f1(x[k]) + "%" : "not available");
        return [s.name + (s.id === "mem0" || s.id === "hindsight" ? " (rough test)" : ""), p(a, "retrieved"), p(a, "wrong_missed"), p(b, "retrieved"), p(b, "wrong_missed")]; })));
    // the build leaves a column out when its saved retrieval is from a run that a guarded Mem0 rerun replaced
    if (d.systems.some((s) => !get("single", s.id) || !get("multi", s.id)))
      ret.append(el("p", { class: "small muted", text: "“Not available”: the retrieved items of the guarded Mem0 reruns were not extracted, and the earlier runs they replace are not shown on this site." }));
  }

  // ---------------------------------------------------------------- every cell
  const ALL = [
    ["Model", (c) => c.backbone], ["Framework", (c) => c.framework], ["Regime", (c) => REG[c.regime]], ["System", (c) => d.name[c.system]],
    ["Judge, benchmark mean", (c) => c.all.macro], ["Gain, benchmark mean", (c) => c.all.macro_gain && c.all.macro_gain.diff], ["F1, benchmark mean", (c) => c.all.macro_f1],
    ["Judge, all questions", (c) => c.all.judge], ["Low", (c) => c.all.lo], ["High", (c) => c.all.hi], ["Gain, all questions", (c) => c.all.gain], ["F1, all questions", (c) => c.all.f1],
    ["Judge, all questions, no time questions", (c) => c.all_nt.judge], ["Turns", (c) => c.turns], ["Searches", (c) => c.searches],
    ["Tool success", (c) => c.tool_success], ["Uncached input", (c) => c.tokens && c.tokens.miss], ["Cached input", (c) => c.tokens && c.tokens.hit],
    ["Output", (c) => c.tokens && c.tokens.out], ["Answered", (c) => c.all.answered], ["Failed rows", (c) => c.failed], ["Full context cut", (c) => (c.system === "fullcontext" ? c.truncated : null)],
    ["Mem0 server check", (c) => c.mem0 || ""], ["Framework build", (c) => c.framework_version],
  ];
  let sortKey = null, sortDir = 1;
  function drawAll() {
    const host = MC.clear($("all"));
    const rows = d.cells.slice();
    if (sortKey != null) {
      const f = ALL[sortKey][1];
      rows.sort((a, b) => { const x = f(a), y = f(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (typeof x === "number" ? x - y : String(x).localeCompare(String(y))) * sortDir; });
    }
    const head = ALL.map(([h], i) => el("th", { class: "sortable", tabindex: 0, "aria-sort": sortKey === i ? (sortDir > 0 ? "ascending" : "descending") : "none", text: h + (sortKey === i ? (sortDir > 0 ? " ↑" : " ↓") : ""),
      onclick: () => { sortDir = sortKey === i ? -sortDir : (i > 3 ? -1 : 1); sortKey = i; drawAll(); },
      onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.target.click(); } } }));
    host.append(MC.table(head, rows.map((c) => ALL.map(([, f]) => { const v = f(c); return v == null || v === "" ? "" : typeof v === "number" ? (Number.isInteger(v) && v > 100 ? int(v) : f1(v)) : v; }))));
  }
  $("csv").addEventListener("click", (e) => {
    e.preventDefault();
    const q = (v) => (v == null ? "" : /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
    const csv = [ALL.map(([h]) => q(h)).join(","), ...d.cells.map((c) => ALL.map(([, f]) => q(f(c))).join(","))].join("\n");
    const a = el("a", { href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })), download: "memorycraft_cells_v1.csv" });
    document.body.append(a); a.click(); a.remove();
  });

  function update() {
    writeHash();
    drawGrid(); drawRegime(); drawBench(); drawUse(); drawCost(); drawNoise(); drawMore(); drawAll();
  }
  readHash();
  buildFilters();
  update();
  MC.onRedraw(update);
  window.addEventListener("hashchange", () => { readHash(); buildFilters(); update(); });
});
