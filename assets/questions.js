/* Per-question drill-down. The index is small; answers and retrieved items load one file at a time. */
"use strict";
MC.onReady(async () => {
  const { el, f1, int } = MC;
  const $ = (id) => document.getElementById(id);
  const gated = document.documentElement.dataset.access === "contributors";
  const KEY = "mc-access-key";
  let d, ix;
  try { d = await MC.load(); } catch (e) { MC.fail($("q-detail"), e); return; }

  /* how a data file is read: plain JSON when the page is public, decrypted with the access key when it is
     for contributors (the build encrypts every per-question file; see seal() in build.py) */
  let open = (url) => fetch(MC.dataUrl(url)).then((r) => { if (!r.ok) throw new Error(url); return r.json(); });

  async function decryptingLoader(pass, acc) {
    const salt = Uint8Array.from(atob(acc.salt), (c) => c.charCodeAt(0));
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveBits"]);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: acc.iter }, base, 512));
    const encKey = await crypto.subtle.importKey("raw", bits.slice(0, 32), { name: "AES-CBC" }, false, ["decrypt"]);
    const macKey = await crypto.subtle.importKey("raw", bits.slice(32), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    return async (url) => {
      const r = await fetch(MC.dataUrl(url.replace(/\.json$/, ".enc")));
      if (!r.ok) throw new Error(url);
      const u = new Uint8Array(await r.arrayBuffer());
      const body = u.slice(0, u.length - 32), tag = u.slice(u.length - 32);
      if (!(await crypto.subtle.verify("HMAC", macKey, tag, body))) throw new Error("wrong key");
      const plain = await crypto.subtle.decrypt({ name: "AES-CBC", iv: body.slice(3, 19) }, encKey, body.slice(19));
      return JSON.parse(new TextDecoder().decode(plain));
    };
  }

  /* resolves once a key has opened the question index; until then only the key form is on the page */
  function gate() {
    return new Promise((resolve) => {
      const box = $("q-gate"), msg = $("q-gate-msg"), input = $("q-key"), button = $("q-open");
      (async () => {
        if (!window.crypto || !crypto.subtle) { box.hidden = false; msg.textContent = "This page needs a secure (https) connection to open the contributors' data."; return; }
        let acc;
        try { acc = await fetch(MC.dataUrl("data/access.json")).then((r) => { if (!r.ok) throw new Error("access.json"); return r.json(); }); }
        catch (e) { box.hidden = false; MC.fail(box, e); return; }
        const attempt = async (pass) => { const load = await decryptingLoader(pass, acc); const index = await load("data/questions.json"); return { load, index }; };
        let saved = null;
        try { saved = sessionStorage.getItem(KEY) || localStorage.getItem(KEY); } catch (e) { /* storage blocked */ }
        if (saved) { try { resolve(await attempt(saved)); return; } catch (e) { try { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); } catch (e2) { /* ignore */ } } }
        box.hidden = false;
        $("q-gate-form").addEventListener("submit", async (ev) => {
          ev.preventDefault();
          const pass = input.value.trim();
          if (!pass) return;
          button.disabled = true;
          msg.textContent = "Checking…";
          try {
            const got = await attempt(pass);
            try { sessionStorage.setItem(KEY, pass); if ($("q-remember").checked) localStorage.setItem(KEY, pass); } catch (e) { /* storage blocked */ }
            input.value = "";
            box.hidden = true;
            resolve(got);
          } catch (e) {
            msg.textContent = e.message === "wrong key" ? "That key did not open the data. Check it and try again." : "The data could not be loaded. Try again in a moment.";
            button.disabled = false;
          }
        });
      })();
    });
  }

  if (gated) {
    $("q-app").hidden = true;
    const got = await gate();
    open = got.load;
    ix = got.index;
    $("q-app").hidden = false;
    const forget = el("button", { class: "theme-btn", type: "button", text: "Lock this page again", onclick: () => { try { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); } catch (e) { /* ignore */ } location.reload(); } });
    $("q-app").prepend(el("p", { class: "small muted" }, "Contributors' view. ", forget));
  } else {
    try { ix = await open("data/questions.json"); } catch (e) { MC.fail($("q-detail"), e); return; }
  }

  const cellAt = Object.fromEntries(ix.cells.map((c, i) => [c, i]));
  const conds = [...d.baselines, ...d.systems];
  const REG = { single: "harness-issued", multi: "agent-issued" };
  const st = { bench: "", type: "", col: "ds_oc", show: "all", text: "", q: null, limit: 150 };
  const cache = {};
  const getJSON = (url) => (cache[url] = cache[url] || open(url));
  const hasText = (b) => ix.text[b] === "full";

  // licence notice
  const hidden = d.benchmarks.filter((b) => !hasText(b.id)).map((b) => b.name);
  if (hidden.length) $("q-licence").append(el("strong", { text: "Text is not shown for " + hidden.join(" and ") + ". " }),
    "Their data licence does not clearly allow republishing questions and answers, so those questions appear with their dataset id, verdicts and scores only. Use the id to look the question up in the benchmark itself. ",
    el("a", { href: "method.html#licences", text: "Licences" }));
  else $("q-licence").remove();

  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    if (p.get("q")) st.q = p.get("q");
    if (d.col[p.get("col")]) st.col = p.get("col");
  }
  function writeHash() {
    const p = new URLSearchParams({ col: st.col });
    if (st.q) p.set("q", st.q);
    history.replaceState(null, "", "#" + p.toString());
  }

  // the cells of the selected column, in display order
  const colCells = () => { const out = []; for (const r of ["single", "multi"]) for (const s of conds) { const i = cellAt[`${st.col}-${r}-${s.id}`]; if (i != null) out.push({ i, regime: r, sys: s }); } return out; };
  const memCells = () => colCells().filter((c) => d.systems.some((s) => s.id === c.sys.id));

  function matches(it) {
    const b = ix.benchmarks[it[1]];
    if (st.bench && b !== st.bench) return false;
    if (st.type && it[2] !== st.type) return false;
    if (st.text) {
      const t = st.text.toLowerCase();
      if (!it[0].toLowerCase().includes(t) && !(it[6] || "").toLowerCase().includes(t)) return false;
    }
    if (st.show !== "all") {
      const v = memCells().map((c) => it[4][c.i]);
      const right = v.filter((x) => x === "1").length;
      if (st.show === "disagree" && (right === 0 || right === v.length)) return false;
      if (st.show === "none" && right !== 0) return false;
      if (st.show === "every" && right !== v.length) return false;
    }
    return true;
  }

  function buildFilters() {
    const host = MC.clear($("q-filters"));
    const sel = (label, options, key, after) => {
      const s = el("select", { onchange: (e) => { st[key] = e.target.value; if (after) after(); st.limit = 150; drawList(); if (key === "col") { writeHash(); drawDetail(); } } }, options.map(([v, t]) => el("option", { value: v, text: t })));
      s.value = st[key];
      return el("label", {}, label, s);
    };
    const types = [...new Set(ix.items.filter((it) => !st.bench || ix.benchmarks[it[1]] === st.bench).map((it) => it[2]))].sort();
    if (!types.includes(st.type)) st.type = "";
    host.append(
      sel("Benchmark", [["", "All five"], ...d.benchmarks.map((b) => [b.id, `${b.name} (${b.n})`])], "bench", buildFilters),
      sel("Question type", [["", "All types"], ...types.map((t) => [t, t.replace(/_/g, " ")])], "type"),
      sel("Model and framework", d.columns.map((c) => [c.id, c.label]), "col"),
      sel("Show", [["all", "all questions"], ["disagree", "memory systems disagree"], ["none", "no memory system right"], ["every", "every memory system right"]], "show"));
    const inp = el("input", { type: "search", placeholder: "word or id", value: st.text, oninput: (e) => { st.text = e.target.value.trim(); st.limit = 150; drawList(); } });
    host.append(el("label", {}, "Search the question text", inp));
  }

  function drawList() {
    const host = MC.clear($("q-list"));
    const items = ix.items.filter(matches);
    $("q-count").textContent = `${int(items.length)} of ${int(ix.items.length)} questions. The count on each row is how many of this column's ${colCells().length} runs answered it correctly.`;
    const cc = colCells();
    for (const it of items.slice(0, st.limit)) {
      const b = ix.benchmarks[it[1]];
      const right = cc.filter((c) => it[4][c.i] === "1").length;
      host.append(el("button", { class: "q-item", type: "button", "aria-current": it[0] === st.q ? "true" : null, onclick: () => { st.q = it[0]; writeHash(); drawList(); drawDetail(); if (window.innerWidth < 900) $("q-detail").scrollIntoView({ behavior: "smooth", block: "start" }); } },
        el("span", { class: "meta" }, el("span", { text: `${it[0]} · ${it[2].replace(/_/g, " ")}` }), el("span", { class: "num", text: `${right}/${cc.length} right` })),
        el("span", { class: "txt", text: it[6] || `${d.bench[b].name} question (text not shown)` })));
    }
    if (items.length > st.limit) host.append(el("div", { class: "q-more" }, el("button", { class: "btn", type: "button", text: `Show ${Math.min(150, items.length - st.limit)} more`, onclick: () => { st.limit += 150; drawList(); } })));
    if (!items.length) host.append(el("p", { class: "muted", style: "padding:12px", text: "No question matches these filters." }));
  }

  const VERD = { "1": ["✓", "v1", "correct"], "0": ["✗", "v0", "wrong"], x: ["–", "vx", "no answer (run failed on this question)"], "?": ["?", "vx", "no verdict"] };
  const mark = (v) => el("span", { class: VERD[v][1], title: VERD[v][2], "aria-label": VERD[v][2], text: VERD[v][0] });

  function retrievedBlock(rv, regime, sysId) {
    const box = el("div", {});
    const s = rv[regime][sysId];
    const x = s.shared || (s.cols && s.cols[st.col]);
    if (!x) { box.append(el("p", { class: "muted", text: "Not available for this run: its retrieved items were not extracted (a rerun replaced the run they came from)." })); return box; }
    const proxy = sysId === "mem0" || sysId === "hindsight";
    let line = rv.unanswerable ? "This question has no answer in the history, so there is no evidence to find." : x.got ? "Gold evidence retrieved: yes" : "Gold evidence retrieved: no";
    if (!rv.unanswerable) {
      if (!proxy && x.of != null) line += ` (${x.found} of ${x.of} evidence turns)`;
      else if (x.coverage != null) line += ` (${Math.round(100 * x.coverage)}% of the gold answer's content words are in the retrieved text; rough test)`;
    }
    box.append(el("p", { class: x.got ? "ok" : rv.unanswerable ? "" : "bad", text: line }));
    if (regime === "multi" && x.queries) {
      box.append(el("p", { class: "small muted", text: `${x.searches} search${x.searches === 1 ? "" : "es"}, ${x.n} items returned in all. Queries:` }));
      box.append(el("ul", { class: "small" }, x.queries.map((q) => el("li", { text: q }))));
    }
    if (x.items && x.items.length) {
      const shown = x.items.length, total = x.n != null ? x.n : shown;
      box.append(el("p", { class: "small muted", text: (regime === "multi" ? `First ${shown} of ${total} retrieved items` : `${shown} of ${total} retrieved items`) + " (green edge: contains gold evidence):" }));
      for (const [text, hit] of x.items) box.append(el("div", { class: "ret-item" + (hit ? " hit" : ""), text }));
    } else if (x.items === null) {
      box.append(el("p", { class: "small muted", text: `${x.n != null ? x.n : "The"} retrieved items are not shown for this benchmark (licence).` }));
    } else {
      box.append(el("p", { class: "small muted", text: "Nothing was retrieved." }));
    }
    return box;
  }

  function answerCard(q, c, rvShard, qid, bench) {
    const a = q.a[c.i], v = a[0];
    const card = el("div", { class: "ans" });
    card.append(el("h4", {}, el("span", { text: REG[c.regime] }), el("span", {}, mark(v), " ", VERD[v][2].split(" (")[0])));
    if (a[2] != null) card.append(el("div", { class: "a", text: a[2] || "(empty answer)" }));
    if (a[3]) card.append(el("div", { class: "why", text: "Judge: " + a[3] }));
    const stats = [`token F1 ${a[1].toFixed(2)}`];
    if (a.length > 4 && a[4] != null) stats.push(`${a[4]} turn${a[4] === 1 ? "" : "s"}`, `${a[5]} search${a[5] === 1 ? "" : "es"}`, `tokens: ${int(a[6])} uncached + ${int(a[7])} cached in, ${int(a[8])} out`);
    card.append(el("div", { class: "stats", text: stats.join(" · ") }));
    if (rvShard && d.systems.some((s) => s.id === c.sys.id)) {
      const det = el("details", {}, el("summary", { text: "What was retrieved" }));
      det.addEventListener("toggle", async () => {
        if (!det.open || det.dataset.done) return;
        det.dataset.done = "1";
        try { const rv = (await getJSON(`data/rv/${rvShard}.json`))[qid]; det.append(rv ? retrievedBlock(rv, c.regime, c.sys.id) : el("p", { class: "muted", text: "No retrieval record for this question." })); }
        catch (e) { det.append(el("p", { class: "muted", text: "Could not load the retrieval record." })); }
      });
      card.append(det);
    }
    return card;
  }

  async function drawDetail() {
    const host = $("q-detail");
    if (!st.q) return;
    const it = ix.items.find((x) => x[0] === st.q);
    if (!it) { MC.clear(host).append(el("p", { class: "muted", text: `No question with the id ${st.q}.` })); return; }
    const bench = ix.benchmarks[it[1]];
    host.style.opacity = 0.6;
    let q;
    try { q = (await getJSON(`data/q/${it[5]}.json`))[st.q]; } catch (e) { MC.fail(host, e); host.style.opacity = 1; return; }
    if (st.q !== it[0]) return;
    MC.clear(host);
    host.style.opacity = 1;
    const rvShard = ix.rv_shards.includes(it[5]) ? it[5] : null;
    host.append(el("h2", {}, `${it[0]} · ${d.bench[bench].name} `, el("span", { class: "tag", text: it[2].replace(/_/g, " ") }),
      it[3] ? el("span", { class: "tag warn", style: "margin-left:6px", text: "time question" }) : null,
      q.unanswerable ? el("span", { class: "tag", style: "margin-left:6px", text: "no answer in the history: declining is correct" }) : null));
    if (q.q != null) {
      host.append(el("p", { style: "font-size:17px", text: q.q }));
      host.append(el("div", { class: "q-gold" }, el("div", { class: "small muted", text: "Gold answer" }), q.gold.map((g) => el("div", { text: g }))));
    } else {
      host.append(el("p", { class: "notice", text: `The text of this question and its answers is not shown: ${d.bench[bench].name}'s data licence does not clearly allow republishing. Verdicts and scores are below.` }));
    }
    host.append(el("p", { class: "small muted" }, "Dataset id: ", el("code", { text: q.uid }), " / ", el("code", { text: q.qa_id })));
    if (it[3]) host.append(el("p", { class: "small muted", text: "Time question: the memory systems were never given session dates, so they can rarely answer this. Full context sees the dates." }));
    if (rvShard && q.q != null) {
      const det = el("details", { class: "tv" }, el("summary", { text: "Gold evidence in the history" }));
      det.addEventListener("toggle", async () => {
        if (!det.open || det.dataset.done) return;
        det.dataset.done = "1";
        try { const rv = (await getJSON(`data/rv/${rvShard}.json`))[st.q];
          if (rv && rv.evidence && rv.evidence.length) { det.append(el("p", { class: "small muted", text: `${rv.n_evidence} evidence ${rv.level}${rv.n_evidence === 1 ? "" : "s"} labelled by the benchmark${rv.n_evidence > rv.evidence.length ? `; first ${rv.evidence.length} shown` : ""}.` })); for (const e of rv.evidence) det.append(el("div", { class: "ret-item hit" }, el("span", { class: "muted small", text: `${e[0]} ${e[1]}  ` }), e[2])); }
          else det.append(el("p", { class: "muted", text: rv && rv.unanswerable ? "None: the history does not contain the answer." : "No evidence text for this question." })); }
        catch (e) { det.append(el("p", { class: "muted", text: "Could not load." })); }
      });
      host.append(det);
    }
    // every run at a glance
    const t = el("table", { class: "matrix" });
    const h1 = el("tr", {}, el("th", { rowspan: 2, text: "" })), h2 = el("tr", {});
    for (const c of d.columns) {
      h1.append(el("th", { colspan: 2, class: c.id === st.col ? "selcol" : "" }, el("button", { type: "button", class: "theme-btn", style: "border:none", title: "Show this column's answers", text: c.backbone.split(" ")[0] + (c.framework === "Hermes" ? " · Hermes" : ""), onclick: () => { st.col = c.id; writeHash(); buildFilters(); drawList(); drawDetail(); } })));
      h2.append(el("th", { text: "harness" }), el("th", { text: "agent" }));
    }
    t.append(el("thead", {}, h1, h2));
    const tb = el("tbody", {});
    for (const s of conds) {
      const tr = el("tr", {}, el("td", { text: s.name }));
      for (const c of d.columns) for (const r of ["single", "multi"]) { const i = cellAt[`${c.id}-${r}-${s.id}`]; tr.append(el("td", {}, i == null ? "" : mark(q.a[i][0]))); }
      tb.append(tr);
    }
    t.append(tb);
    host.append(el("h3", { text: "Every run at a glance" }), el("div", { class: "table-wrap" }, t),
      el("p", { class: "small muted", text: "✓ correct, ✗ wrong, – the run failed on this question and it is left out of that run's score. Select a model to read its answers." }));
    // answers of the selected column
    host.append(el("h3", { text: `Answers · ${d.col[st.col].label}` }));
    const cc = colCells();
    for (const s of conds) {
      const mine = cc.filter((c) => c.sys.id === s.id);
      host.append(el("div", { class: "sys-block" }, el("h3", { text: s.name }), el("div", { class: "ans-grid" }, mine.map((c) => answerCard(q, c, rvShard, st.q, bench)))));
    }
  }

  readHash();
  buildFilters();
  if (!st.q) st.q = ix.items[0][0];
  drawList();
  drawDetail();
  window.addEventListener("hashchange", () => { readHash(); buildFilters(); drawList(); drawDetail(); });
});
