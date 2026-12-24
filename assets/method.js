/* Method page: the tables that come from the data (checks, tools, Mem0 cells, time questions, licences). */
"use strict";
MC.onReady(async () => {
  const { el, f1, int } = MC;
  const $ = (id) => document.getElementById(id);
  let d;
  try { d = await MC.load(); } catch (e) { MC.fail($("m-checks"), e); return; }
  const REG = { single: "harness-issued", multi: "agent-issued" };
  const wrap = (t) => el("td", { class: "wrap-cell", text: t });

  $("m-bench").append(MC.table(["Benchmark", "Questions in set v1", "Of them, about time"],
    [...d.benchmarks.map((b) => [b.name, int(b.n), b.n_time ? int(b.n_time) : "–"]), ["All five", int(d.meta.n_questions), int(d.benchmarks.reduce((s, b) => s + b.n_time, 0))]]));

  $("m-checks").append(MC.table(["Check", "Measured", "Required", ""],
    d.checks.map((c) => [wrap(c.check), wrap(c.measured), wrap(c.limit), el("span", { class: c.ok ? "ok" : "bad", text: c.ok ? "passed" : "failed" })])));

  // tools offered, per framework and system (the same in every model column of a framework)
  const seen = {};
  for (const t of d.tools) {
    const c = d.byId[t.id];
    const key = c.framework + "|" + c.system;
    const s = (seen[key] = seen[key] || { framework: c.framework, system: c.system, offered: new Set(), other: 0, refused: 0 });
    t.offered.forEach((x) => s.offered.add(x));
    s.other += Object.values(t.other_calls).reduce((a, b) => a + b, 0);
    s.refused += Object.values(t.refused_calls).reduce((a, b) => a + b, 0);
  }
  $("m-tools").append(MC.table(["Framework", "System", "Tools offered in agent-issued", "Calls to the framework's own tool", "Calls to tools not offered (refused)"],
    Object.values(seen).map((s) => [s.framework, d.name[s.system], wrap([...s.offered].sort().join(", ")), int(s.other), int(s.refused)])),
    el("p", { class: "small muted", text: "The framework's own tool is session_status on OpenClaw and memory on Hermes (Hermes's built-in notes, switched off, so it holds nothing). “Refused” calls are attempts to use a shell, file or search tool that was not there; they count as failed tool calls." }));

  // time questions, DeepSeek on OpenClaw
  const conds = [...d.baselines, ...d.systems];
  const body = conds.map((s) => {
    const row = [s.name];
    for (const b of ["locomo", "longmemeval"]) for (const part of ["t", "nt"]) for (const r of ["single", "multi"]) { const c = d.cell("ds_oc", r, s.id); row.push(c ? f1(c.bench[b][part].judge) : ""); }
    return row;
  });
  $("m-time").append(MC.tableView(MC.table(["", "LoCoMo time, harness", "agent", "LoCoMo other, harness", "agent", "LongMemEval time, harness", "agent", "LongMemEval other, harness", "agent"], body),
    "Time questions against all other questions (judge accuracy, DeepSeek V4 Flash, OpenClaw)"));

  // Mem0 cells and the guard
  const LABEL = { guarded: "Rerun with the guard", fresh: "Fresh server, no guard", checked: "Not rerun; checked", "not-rerun": "NOT rerun: treat with caution" };
  $("m-mem0").append(MC.table(["Model", "Framework", "Regime", "Judge accuracy", "Status", ""],
    d.cells.filter((c) => c.system === "mem0").map((c) => [c.backbone, c.framework, REG[c.regime], f1(c.all.judge) + "%",
      el("span", { class: "tag" + (c.mem0 === "not-rerun" ? " warn" : ""), text: LABEL[c.mem0] }), wrap(d.meta.mem0_status[c.mem0])])));

  // licences
  const LIC = {
    locomo: ["Maharana et al., ACL 2024", "https://github.com/snap-research/locomo", "CC BY-NC 4.0", "Attribution, non-commercial use only."],
    longmemeval: ["Wu et al., ICLR 2025", "https://github.com/xiaowu0162/LongMemEval", "MIT", "Keep the copyright and licence notice."],
    membench: ["Tan et al., 2025", "https://github.com/import-myself/Membench", "No licence file; data licence not stated", "Unclear, so text is withheld."],
    memoryagentbench: ["Hu, Wang and McAuley, 2025", "https://github.com/HUST-AI-HYZ/MemoryAgentBench", "MIT, as declared by its authors", "It repackages other datasets, some with stricter or unstated licences, so text is withheld until that is settled."],
    ama_bench: ["AMA-Bench Team, 2026", "https://github.com/AMA-Bench/AMA-Bench", "MIT", "Keep the copyright and licence notice."],
  };
  $("m-licences").append(MC.table(["Benchmark", "Source", "Licence", "Conditions", "The Questions page shows"],
    d.benchmarks.map((b) => { const l = LIC[b.id]; return [b.name, el("a", { href: l[1], text: l[0] }), wrap(l[2]), wrap(l[3]),
      wrap((d.meta.questions_access === "contributors" ? "to contributors only: " : "") + (d.meta.text[b.id] === "full" ? "questions, gold answers, model answers, retrieved passages" : "dataset ids, verdicts and scores"))]; })));
});
