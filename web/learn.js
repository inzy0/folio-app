// Folio: Ask the library, Study deck, research-check rendering, meaning-based neighbours.
// Uses the helpers defined in app.js ($, api, post, route, esc, modal, toast, lensPanel, showAnalysis…).

// ------------------------------------------------------------ shared bits
function hitRow(h, opts = {}) {
  const why = [h.kw_rank ? `keyword #${h.kw_rank}` : "", h.sem_rank ? `meaning #${h.sem_rank}` : "", h.sim != null ? `similarity ${h.sim.toFixed(2)}` : ""].filter(Boolean).join(" · ");
  return `<div class="it hit" data-go="${esc(h.key)}"><div class="muted tiny">${opts.book !== false ? esc(h.book) + " · " : ""}${esc(h.chapter)} · p${h.page}${why ? ` · <span title="Why it is here">${why}</span>` : ""}</div>
    <div style="font:15px/1.6 var(--serif)">${esc(h.text.length > 420 ? h.text.slice(0, 420) + "…" : h.text)}</div></div>`;
}
function bindHits(el) { $$("[data-go]", el).forEach(i => i.onclick = () => goPassage(i.dataset.go)); }
const modeNote = r => r.mode === "hybrid" ? `<span class="pill ok" title="Keyword (BM25) and meaning (embedding) rankings fused">keyword + meaning</span>`
  : `<span class="pill warn" title="${esc(r.note || "")}">keyword only</span>${r.note ? ` <span class="tiny muted">${esc(r.note)}</span>` : ""}`;

function researchHtml(a) {
  const n = a.note || {};
  const papers = n.papers || [];
  const used = new Set(n.pmids_cited || []);
  const bad = n.pmids_missing || [];
  return `<div class="label"><span class="pill ${bad.length ? "warn" : "ok"}" title="PMIDs in the reading checked against the papers that were fetched">${used.size}/${papers.length} papers cited${bad.length ? ` · ${bad.length} PMID(s) not fetched` : ""}</span>
      <span class="muted tiny">Europe PMC · peer-reviewed, last 10 years · abstracts only</span></div>
    <details class="small" style="margin:4px 0 8px"><summary>Searches and ${papers.length} papers</summary>
      <ul class="tiny">${(n.search_log || []).map(l => `<li>${esc(l)}</li>`).join("")}</ul>
      <ol class="papers">${papers.map(p => `<li class="${used.has(p.pmid) ? "" : "muted"}"><a href="https://pubmed.ncbi.nlm.nih.gov/${esc(p.pmid)}/" target="_blank" rel="noopener">${esc(p.title)}</a>
        <div class="tiny muted">${esc(p.journal)} · ${esc(p.year)} · ${esc((p.types || []).slice(0, 2).join(", "))} · PMID ${esc(p.pmid)}${p.cited_by ? ` · cited by ${p.cited_by}` : ""}${used.has(p.pmid) ? "" : " · not used"}</div></li>`).join("")}</ol></details>`;
}

// ------------------------------------------------------------ Ask the library
route("ask", async arg => {
  const books = await api("/api/books");
  const sc = S.askScope || "all";
  const hist = (await api("/api/analyses")).filter(r => r.target.startsWith("q:"));
  app.innerHTML = `
    <h1>Ask the library</h1>
    <p class="muted small">Ask anything. Folio finds the passages by keyword <i>and</i> by meaning across every book (instant, no AI), then the local model can answer from them with every sentence cited, or check them against recent research.</p>
    <div class="card">
      <div class="row"><input id="aq" class="grow" style="font-size:16px;padding:9px 12px" placeholder="e.g. Why does the heart rate rise when blood pressure falls?" value="${esc(arg || "")}">
        <select id="asc"><option value="all">All books</option>${books.map(b => `<option value="${esc(b.id)}" ${sc === b.id ? "selected" : ""}>${esc(b.title.slice(0, 50))}</option>`).join("")}</select>
        <button id="afind">Find passages</button><button class="primary" id="aans">Answer with citations</button><button id="ares" title="Recent peer-reviewed reviews from Europe PMC / PubMed">Check vs research</button></div>
      <div class="row small" style="margin-top:8px"><label title="DeepSeek-R1 14B: slower, thinks first"><input type="checkbox" id="arsn"> reasoning model</label><span class="grow"></span><span id="amode"></span></div>
    </div>
    <div class="cols2" style="margin-top:14px">
      <div class="card" id="aout"><h3 style="margin-top:0">Answer</h3><div class="hist"></div><div class="anout"><p class="muted small">Ask a question, then press <b>Answer with citations</b>.</p></div></div>
      <div class="card"><h3 style="margin-top:0">Passages found <span class="tiny muted" id="an"></span></h3><div id="ahits" class="list"><p class="muted small">Passages appear here as soon as you search.</p></div></div>
    </div>
    <div class="card" style="margin-top:14px"><h3 style="margin-top:0">Earlier questions</h3>
      <table class="t">${hist.slice(0, 40).map(h => `<tr><td class="tiny">${esc(h.created.slice(0, 16))}</td><td><a href="#/an/${h.id}">${esc(lensTitle(h.lens))}</a></td><td class="tiny muted">${esc(h.model || "")}</td></tr>`).join("") || `<tr><td class="muted small">None yet.</td></tr>`}</table></div>`;
  const out = $("#aout");
  const q = () => $("#aq").value.trim();
  const target = () => "q:" + ($("#asc").value || "all");
  $("#asc").onchange = () => { S.askScope = $("#asc").value; };
  const find = async () => {
    if (!q()) return;
    history.replaceState(null, "", "#/ask/" + encodeURIComponent(q()));
    $("#ahits").innerHTML = `<p class="muted small">Searching…</p>`;
    const r = await api(`/api/retrieve?k=24&q=${encodeURIComponent(q())}${$("#asc").value !== "all" ? "&book=" + encodeURIComponent($("#asc").value) : ""}`);
    $("#amode").innerHTML = modeNote(r);
    $("#an").textContent = `${r.hits.length} passages`;
    $("#ahits").innerHTML = r.hits.map(h => hitRow(h)).join("") || `<p class="muted small">Nothing found.</p>`;
    bindHits($("#ahits"));
  };
  const runLens = async lens => {
    if (!q()) return toast("Type a question first");
    find();
    out._target = target();
    out._hist = [];
    const r = await post("/api/lens", { target: target(), lens, question: q(), role: $("#arsn").checked ? "reasoning" : "text" });
    toast(lens === "research" ? "Checking against recent research: finding claims, searching Europe PMC, comparing…" : "Answering from the passages…");
    waitJob(r.job, out);
  };
  $("#afind").onclick = find;
  $("#aans").onclick = () => runLens("ask");
  $("#ares").onclick = () => runLens("research");
  $("#aq").onkeydown = e => { if (e.key === "Enter") { e.ctrlKey ? runLens("ask") : find(); } };
  out._hist = []; out._target = target();
  if (arg) find();
  $("#aq").focus();
});

// ------------------------------------------------------------ Study deck (spaced repetition)
route("study", async () => {
  const [st, due] = await Promise.all([api("/api/study/stats"), api("/api/study/due?limit=200")]);
  const pct = x => x == null ? "–" : (x * 100).toFixed(1) + "%";
  app.innerHTML = `
    <div class="row"><h1 class="grow">Study</h1><button id="allc">All cards</button><button id="expc" title="Tab-separated file: imports into Anki or a spreadsheet">Export</button><button id="newc">+ New card</button></div>
    <p class="muted small">Flashcards tied to the book's own passages, scheduled by spaced repetition (SM-2): cards you know come back less often, cards you miss come back sooner. Make cards with the <b>Flashcards</b> lens on any chapter, or select passages and press <b>Make a flashcard</b>.</p>
    <div class="stats" style="margin:8px 0 14px"><span><b>${fmtN(st.due)}</b> due now</span><span><b>${fmtN(st.cards)}</b> cards</span><span><b>${fmtN(st.new)}</b> new</span><span><b>${fmtN(st.mature)}</b> mature (≥21 days)</span>
      <span><b>${fmtN(st.reviewed_today)}</b> reviewed today</span><span>recall, 30 days <b>${pct(st.recall_30d)}</b> of ${fmtN(st.reviews_30d)}</span><span>streak <b>${st.streak_days}</b> day${st.streak_days === 1 ? "" : "s"}</span></div>
    <div id="deck"></div>
    ${st.ahead.length ? `<div class="card" style="margin-top:14px"><h3 style="margin-top:0">Coming up</h3><div class="stats">${st.ahead.map(d => `<span>${esc(d.d.slice(5))} <b>${d.n}</b></span>`).join("")}</div></div>` : ""}`;
  $("#newc").onclick = () => cardEditor({});
  $("#allc").onclick = () => allCards();
  $("#expc").onclick = async () => {
    const r = await fetch(BASE + "/api/study/export", { headers: authHeaders() });
    const u = URL.createObjectURL(await r.blob()), a = document.createElement("a");
    a.href = u; a.download = "folio-cards.txt"; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  };
  const deck = $("#deck");
  let i = 0, shown = false, session = { n: 0, ok: 0 };
  const draw = () => {
    if (i >= due.length) {
      deck.innerHTML = `<div class="card"><h2 style="margin-top:0">${due.length ? "Done for now" : "Nothing due"}</h2><p class="muted">${due.length ? `You reviewed ${session.n} card${session.n === 1 ? "" : "s"} this session; ${session.ok} recalled (Good or Easy).` : "No cards are due. Make some with the Flashcards lens on a chapter."}</p></div>`;
      return;
    }
    const c = due[i];
    deck.innerHTML = `<div class="card flash-card">
      <div class="row tiny muted"><span>${i + 1} / ${due.length}</span>${c.origin === "ai" ? `<span class="pill ai" title="Made by ${esc(c.model || "the local model")}; check it against the passage">AI card</span>` : `<span class="pill manual">yours</span>`}<span>${c.reps ? `seen ${c.reps}× · interval ${c.interval} d` : "new"}</span><span class="grow"></span><button class="ghost small" id="cedit">Edit</button><button class="ghost small" id="csus" title="Stop showing this card">Suspend</button></div>
      <div class="fq">${esc(c.q)}</div>
      <div id="back" class="${shown ? "" : "hidden"}">
        <div class="fa">${esc(c.a)}</div>
        ${c.evidence.length ? `<div class="ev">${c.evidence.map(e => `<div class="it" data-go="${esc(e.key)}"><div class="tiny muted">The book · ${esc(e.chapter || "")} · p${e.page}</div><div style="font:14.5px/1.6 var(--serif)">${esc(e.text.length > 600 ? e.text.slice(0, 600) + "…" : e.text)}</div></div>`).join("")}</div>` : ""}
      </div>
      <div class="row" style="margin-top:14px">${shown
        ? `<button data-g="0" class="g0">Again <span class="tiny">1</span></button><button data-g="1">Hard <span class="tiny">2</span></button><button data-g="2" class="primary">Good <span class="tiny">3</span></button><button data-g="3">Easy <span class="tiny">4</span></button>`
        : `<button class="primary" id="show">Show answer <span class="tiny">space</span></button>`}</div></div>`;
    bindHits(deck);
    if (!shown) $("#show").onclick = () => { shown = true; draw(); };
    $$("[data-g]", deck).forEach(b => b.onclick = () => grade(+b.dataset.g));
    $("#cedit").onclick = () => cardEditor(c, () => render());
    $("#csus").onclick = async () => { await post("/api/card/" + c.id, { status: "suspended" }, "PATCH"); toast("Suspended"); i++; shown = false; draw(); };
  };
  const grade = async g => {
    const c = due[i];
    await post("/api/study/review", { id: c.id, grade: g });
    session.n++; if (g >= 2) session.ok++;
    if (g === 0) due.push(c);                        // missed: once more before the session ends
    i++; shown = false; draw();
  };
  const key = e => {
    if (!document.body.contains(deck)) return document.removeEventListener("keydown", key);
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || !$("#modal").classList.contains("hidden")) return;
    if (e.key === " " && !shown && i < due.length) { e.preventDefault(); shown = true; draw(); }
    else if (shown && "1234".includes(e.key)) grade(+e.key - 1);
  };
  document.addEventListener("keydown", key);
  draw();
});
function cardEditor(c, done) {
  const sh = modal(`<h2>${c.id ? "Edit card" : "New card"}</h2>
    <label class="pf">Question<textarea id="cq" style="min-height:60px">${esc(c.q || "")}</textarea></label>
    <label class="pf">Answer<textarea id="ca">${esc(c.a || "")}</textarea></label>
    ${(c.keys || []).length ? `<p class="small muted">Tied to ${c.keys.length} passage(s): ${c.keys.map(k => esc(k.split(":").slice(1).join(":"))).join(", ")}</p>` : `<p class="small muted">Tip: select passages in the reader first, so the card shows the book's own words with the answer.</p>`}
    <div class="row"><span class="grow"></span><button id="cc">Cancel</button><button class="primary" id="cs">Save</button></div>`);
  $("#cc", sh).onclick = closeModal;
  $("#cs", sh).onclick = async () => {
    const q = $("#cq", sh).value.trim(), a = $("#ca", sh).value.trim();
    if (!q || !a) return toast("A card needs a question and an answer");
    if (c.id) await post("/api/card/" + c.id, { q, a }, "PATCH"); else await post("/api/cards", { q, a, keys: c.keys || [] });
    closeModal(); toast("Saved"); if (done) done(); else if (location.hash.startsWith("#/study")) render();
  };
  $("#cq", sh).focus();
}
async function allCards() {
  const cs = await api("/api/study/cards");
  const sh = modal(`<h2>All cards (${cs.length})</h2><table class="t"><tr><th>Question</th><th>Due</th><th>Interval</th><th>Seen</th><th></th></tr>
    ${cs.map(c => `<tr><td>${esc(c.q)} ${c.origin === "ai" ? `<span class="pill ai">AI</span>` : ""}</td><td class="tiny">${esc(c.due)}</td><td class="tiny">${c.interval} d</td><td class="tiny">${c.reps} · lapses ${c.lapses}</td>
      <td><button class="small" data-e="${c.id}">Edit</button> <button class="small" data-x="${c.id}" title="Archive (kept, not shown)">✕</button> <button class="small danger" data-xd="${c.id}" title="Delete for good">Delete</button></td></tr>`).join("")}</table>`, true);
  $$("[data-e]", sh).forEach(b => b.onclick = () => cardEditor(cs.find(c => c.id === +b.dataset.e), () => allCards()));
  $$("[data-x]", sh).forEach(b => b.onclick = async () => { await post("/api/card/" + b.dataset.x, {}, "DELETE"); b.closest("tr").remove(); });
  $$("[data-xd]", sh).forEach(b => b.onclick = async () => { if (await deleteItem("card", b.dataset.xd, "flashcard")) b.closest("tr").remove(); });
}

// ------------------------------------------------------------ reader: close in meaning
async function relatedCard(el, cid) {
  el.innerHTML = `<h3 style="margin-top:0">Close in meaning, elsewhere <span class="muted tiny">computed · no AI call</span></h3><div class="list small rl"><span class="muted">finding…</span></div>`;
  const rs = await api("/api/related?k=8&ch=" + encodeURIComponent(cid)).catch(() => []);
  $(".rl", el).innerHTML = rs.length ? rs.map(h => hitRow(h)).join("")
    : `<span class="muted">The meaning index is not built for this book yet (book page → Meaning index).</span>`;
  bindHits(el);
}
async function similarModal(key) {
  const sh = modal(`<h2>Close in meaning</h2><p class="small muted">Passages in other chapters and books that say something similar to <b>${esc(key.split(":").slice(1).join(":"))}</b> (embedding similarity, no AI call).</p><div class="list" id="sml"><span class="muted">finding…</span></div>`, true);
  const rs = await api("/api/similar?k=10&key=" + encodeURIComponent(key)).catch(() => []);
  $("#sml", sh).innerHTML = rs.map(h => hitRow(h)).join("") || `<span class="muted">No neighbours: the meaning index is not built yet.</span>`;
  $$("[data-go]", sh).forEach(i => i.onclick = () => { closeModal(); goPassage(i.dataset.go); });
}
async function meaningIndexCard(el, bookId) {
  const draw = async () => {
    const s = await api("/api/semantic?book=" + encodeURIComponent(bookId));
    const job = (s.jobs || [])[0];
    el.innerHTML = `<h2 style="margin-top:0">Meaning index</h2>
      <p class="small muted">One embedding per passage (local model ${esc(s.model)}), so search and "Ask the library" find passages that say the same thing in other words, and the reader can show what is close in meaning elsewhere.</p>
      <div class="row"><div class="bar grow"><i style="width:${(s.share * 100).toFixed(1)}%"></i></div><span class="small"><b>${fmtN(s.done)}</b> / ${fmtN(s.total)} passages (${(s.share * 100).toFixed(1)}%)</span>
        ${job ? `<span class="pill warn">${esc(job.status)}: ${esc(job.message || "")}</span>` : s.done < s.total ? `<button class="primary" id="mib">Build</button>` : `<span class="pill ok">complete</span>`}</div>`;
    const b = $("#mib", el); if (b) b.onclick = async () => { const r = await post("/api/semantic/build", { book: bookId }); toast(`Queued job ${r.job}: meaning index`); draw(); };
  };
  await draw();
  S.onJobsChange = draw;
}

// ------------------------------------------------------------ Explore: one search across your books, your map, Wikipedia and research
route("explore", async arg => {
  app.innerHTML = `<h1>Explore</h1>
    <p class="muted small">One search across <b>your books</b> (keyword + meaning), <b>your map</b>, <b>Wikipedia</b> (background, CC BY-SA) and <b>recent peer-reviewed research</b> (Europe PMC / PubMed). Tick what belongs together and press <b>Connect</b> to make it one topic on your map. Only the words you type are sent to Wikipedia and Europe PMC.</p>
    <div class="card"><div class="row"><input id="xq" class="grow" style="font-size:16px;padding:9px 12px" placeholder="e.g. baroreceptor reflex" value="${esc(arg || "")}"><button class="primary" id="xgo">Explore</button><button id="xcon" disabled>Connect selected → topic</button></div></div>
    <div id="xout" style="margin-top:14px"></div>`;
  const go = async () => {
    const q = $("#xq").value.trim(); if (!q) return;
    history.replaceState(null, "", "#/explore/" + encodeURIComponent(q));
    $("#xout").innerHTML = `<p class="muted">Searching your books, your map, Wikipedia and Europe PMC…</p>`;
    const xo = $("#xout");
    const d = await api("/api/explore?q=" + encodeURIComponent(q));
    if (!document.body.contains(xo)) return;            // the page changed while searching
    S.explore = d;
    const err = k => d.errors[k] ? `<div class="small" style="color:var(--bad)">unavailable: ${esc(d.errors[k])}</div>` : "";
    $("#xout").innerHTML = `
      <div class="xgrid">
        <div class="card"><h3 style="margin-top:0">Your books ${modeNote(d.library)}</h3>${err("library")}
          <div class="list">${d.library.hits.map((h, i) => `<div class="it"><label class="row" style="align-items:flex-start;gap:8px"><input type="checkbox" data-pk="${esc(h.key)}" ${i < 3 ? "checked" : ""}>
            <span class="grow" data-go="${esc(h.key)}"><span class="muted tiny">${esc(h.chapter)} · p${h.page}</span><br><span style="font:14.5px/1.55 var(--serif)">${esc(h.text.slice(0, 320))}${h.text.length > 320 ? "…" : ""}</span></span></label></div>`).join("") || `<p class="muted small">Nothing in your books.</p>`}</div>
          <div id="xtrend" style="margin-top:10px"></div></div>
        <div>
          <div class="card"><h3 style="margin-top:0">Wikipedia <span class="tiny muted">background · CC BY-SA 4.0</span></h3>${err("wikipedia")}
            ${d.wikipedia.map((w, i) => `<div class="xw"><label class="row" style="align-items:flex-start;gap:8px"><input type="checkbox" data-wk="${i}" ${i === 0 ? "checked" : ""}>
              <span class="grow"><a href="${esc(w.url)}" target="_blank" rel="noopener"><b>${esc(w.title)}</b></a> <span class="muted tiny">${esc(w.description)}</span>
              <div class="small" style="margin-top:4px">${esc(w.extract.slice(0, 500))}${w.extract.length > 500 ? "…" : ""}</div></span>
              ${w.thumbnail ? `<img src="${esc(w.thumbnail)}" alt="" style="width:64px;height:64px;object-fit:cover;border-radius:6px">` : ""}</label></div>`).join("") || `<p class="muted small">No article.</p>`}</div>
          <div class="card" style="margin-top:14px"><h3 style="margin-top:0">Recent research <span class="tiny muted">peer-reviewed, last 10 years${d.research_words ? ` · title/abstract: “${esc(d.research_words)}”` : ""}</span></h3>${err("research")}
            <ol class="papers">${d.research.map((p, i) => `<li><label class="row" style="align-items:flex-start;gap:8px"><input type="checkbox" data-rk="${i}">
              <span class="grow"><a href="https://pubmed.ncbi.nlm.nih.gov/${esc(p.pmid)}/" target="_blank" rel="noopener">${esc(p.title)}</a>
              <div class="tiny muted">${esc(p.journal)} · ${esc(p.year)} · ${esc((p.types || []).slice(0, 2).join(", "))} · PMID ${esc(p.pmid)}</div>
              <details class="tiny"><summary>abstract</summary>${esc(p.abstract)}</details></span></label></li>`).join("") || `<li class="muted small">None found.</li>`}</ol></div>
          <div class="card" style="margin-top:14px"><h3 style="margin-top:0">Already on your map</h3>
            ${d.map.map(n => `<div>${kindDot(n.kind)}<a href="#/topic/${encodeURIComponent(n.id)}">${esc(n.title)}</a> <span class="muted tiny">${esc(n.kind)}</span> ${originPill(n.origin)}</div>`).join("") || `<p class="muted small">Nothing yet.</p>`}</div>
        </div></div>`;
    $$("#xout [data-go]").forEach(i => i.onclick = ev => { ev.preventDefault(); goPassage(i.dataset.go); });
    $("#xcon").disabled = false;
    api("/api/term_trend?q=" + encodeURIComponent(q)).then(t => { if ($("#xtrend")) $("#xtrend").innerHTML = `<h3>Where “${esc(q)}” appears in the book <span class="tiny muted">computed</span></h3>` + VIZ.termTrend(t); }).catch(() => {});
  };
  $("#xgo").onclick = go;
  $("#xq").onkeydown = ev => { if (ev.key === "Enter") go(); };
  $("#xcon").onclick = () => {
    const d = S.explore; if (!d) return;
    const keys = $$("[data-pk]").filter(c => c.checked).map(c => c.dataset.pk);
    const wiki = $$("[data-wk]").filter(c => c.checked).map(c => d.wikipedia[+c.dataset.wk]);
    const papers = $$("[data-rk]").filter(c => c.checked).map(c => d.research[+c.dataset.rk]);
    const body = [
      ...wiki.map(w => `Wikipedia, “${w.title}”: ${w.extract}\n(source: ${w.url} · CC BY-SA 4.0)`),
      ...(papers.length ? ["Recent research:", ...papers.map(p => `- ${p.title} (${p.journal}, ${p.year}) PMID ${p.pmid}`)] : [])].join("\n\n");
    newNode({ kind: "topic", title: d.query, body,
      links: keys.map(k => ({ ref: k, type: "evidence" })),
      onDone: async id => {
        if (wiki.length || papers.length) await post("/api/node/" + encodeURIComponent(id), { meta: { aliases: [], wikipedia: wiki.map(w => w.url), pmids: papers.map(p => p.pmid) } }, "PATCH");
        toast(`Connected: topic with ${keys.length} passage link(s)${wiki.length ? ", Wikipedia background" : ""}${papers.length ? `, ${papers.length} paper(s)` : ""}`);
        location.hash = "#/topic/" + encodeURIComponent(id);
      } });
  };
  if (arg) go(); else $("#xq").focus();
});

// ------------------------------------------------------------ thought checks: badges + setting
async function thoughtBadges(root) {
  const [ck, st] = await Promise.all([api("/api/thoughtchecks"), api("/api/settings")]);
  $$("[data-nid]", root).forEach(card => {
    const c = ck[card.dataset.nid]; if (!c) return;
    card.insertAdjacentHTML("beforeend", `<div class="row tiny" style="gap:4px" title="Last check against your books, ${esc(c.created)}">
      ${c.supported ? `<span class="pill ok">${c.supported} supported</span>` : ""}${c.partly ? `<span class="pill warn">${c.partly} partly</span>` : ""}
      ${c.contradicted ? `<span class="pill bad">${c.contradicted} contradicted</span>` : ""}${c.not_addressed ? `<span class="pill">${c.not_addressed} not in books</span>` : ""}</div>`);
  });
  const t = $("#autock");
  if (t) { t.checked = st.auto_check_thoughts; t.onchange = async () => { await post("/api/settings", { auto_check_thoughts: t.checked }); toast(t.checked ? "New and edited thoughts are checked against your books automatically" : "Automatic checking off"); }; }
}
