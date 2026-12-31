// Folio: working with the text. Select words in a passage to highlight, comment, ask, link, attach, look up the meaning,
// simplify or correct them. Notes page, attachments, plain-language view, practice plans.
// Uses the helpers defined in app.js ($, $$, api, post, route, esc, toast, modal, closeModal, fmtN, BASE, KEY, LOCAL,
// authHeaders, goPassage, pickRef, newNode, waitJob, showAnalysis, drawHist, render, MD).

const NOTES = (() => {
  const COLORS = ["yellow", "green", "blue", "pink", "purple"];
  const KIND_ICON = { highlight: "🖍", comment: "💬", question: "❓", link: "🔗" };
  const attUrl = id => `${BASE}/att/${id}${LOCAL ? "" : "?k=" + encodeURIComponent(KEY())}`;
  const sizeTxt = n => n > 1 << 30 ? (n / (1 << 30)).toFixed(1) + " GB" : n > 1 << 20 ? (n / (1 << 20)).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  let ctx = null;                                        // {ch, anns, atts, mode}

  // ---------------------------------------------------------- text nodes of a passage (not the margin labels)
  const SKIP = ".k,.play,.sim,.src,.lk,.pbadge,.psimp";
  function bodyNodes(p) {
    const out = [], w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    for (let n; (n = w.nextNode());) out.push(n);
    return out;
  }
  const bodyText = p => bodyNodes(p).map(n => n.textContent).join("");
  function offsetOf(p, node, off) {
    let pos = 0;
    for (const n of bodyNodes(p)) { if (n === node) return pos + off; pos += n.textContent.length; }
    return -1;
  }
  function wrap(p, a, b, make) {                         // wrap body characters [a, b) in elements made by make()
    let pos = 0;
    for (const n of bodyNodes(p)) {
      const len = n.textContent.length, s = Math.max(a, pos), e = Math.min(b, pos + len);
      if (s < e) {
        let t = n;
        if (s > pos) t = t.splitText(s - pos);
        if (e < pos + len) t.splitText(e - s);
        const m = make(); t.parentNode.insertBefore(m, t); m.appendChild(t);
      }
      pos += len;
    }
  }
  function placeMark(p, ann) {
    const txt = bodyText(p);
    if (!ann.quote) return false;
    let best = -1, i = txt.indexOf(ann.quote);
    while (i >= 0) { if (best < 0 || Math.abs(i - ann.start) < Math.abs(best - ann.start)) best = i; i = txt.indexOf(ann.quote, i + 1); }
    if (best < 0) return false;
    wrap(p, best, best + ann.quote.length, () => { const m = document.createElement("mark"); m.className = `hl c-${ann.color} k-${ann.kind}`; m.dataset.ann = ann.id; m.title = (KIND_ICON[ann.kind] || "") + " " + (ann.note || ann.kind); return m; });
    return true;
  }

  // ---------------------------------------------------------- reader
  async function attach(ch) {
    ctx = { ch, anns: [], atts: [], mode: localStorage.getItem("folio-plain") || "off" };
    const tools = $("#chtools");
    if (tools) {
      tools.insertAdjacentHTML("beforeend", `<label class="small" title="Show each passage in plainer words (made by the local model; numbers are checked)">Plain language
        <select id="plainsel"><option value="off">off</option><option value="plain">plain</option><option value="simple">very simple</option></select></label>
        <button class="small" id="chatt" title="Attach an image, document, video or audio file to this chapter">📎 Attach</button>`);
      $("#plainsel").value = ctx.mode;
      $("#plainsel").onchange = e => { ctx.mode = e.target.value; localStorage.setItem("folio-plain", ctx.mode); applyPlain(); };
      $("#chatt").onclick = () => pickFile("ch:" + ch.id, () => refresh());
    }
    const right = $(".reader .right");
    if (right && !$("#mynotes")) { const c = document.createElement("div"); c.className = "card"; c.id = "mynotes"; c.style.marginTop = "12px"; right.insertBefore(c, right.children[1] || null); }
    ch.chunks.filter(k => k.edited).forEach(k => { const p = document.getElementById(k.key); if (p) p.insertAdjacentHTML("beforeend", `<span class="pbadge" data-hist="${esc(k.key)}" title="You corrected this passage; click to see the original">✎ edited</span>`); });
    $$(".pbadge[data-hist]").forEach(b => b.onclick = e => { e.stopPropagation(); editPassage(b.dataset.hist); });
    await refresh();
    applyPlain();
  }
  async function refresh() {
    if (!ctx) return;
    const cid = ctx.ch.id;
    [ctx.anns, ctx.atts] = await Promise.all([api("/api/annotations?chapter=" + encodeURIComponent(cid)), api("/api/attachments?chapter=" + encodeURIComponent(cid))]);
    $$(".text mark.hl").forEach(m => { const par = m.parentNode; while (m.firstChild) par.insertBefore(m.firstChild, m); par.removeChild(m); par.normalize(); });
    $$(".text .pcount").forEach(x => x.remove());
    const lost = [];
    for (const a of ctx.anns) { const p = document.getElementById(a.key); if (!p) continue; if (a.quote && !placeMark(p, a)) lost.push(a.id); }
    const per = {};
    ctx.anns.forEach(a => per[a.key] = (per[a.key] || 0) + 1);
    ctx.atts.filter(t => !t.ref.startsWith("ann:") && !t.ref.startsWith("ch:")).forEach(t => per[t.ref] = (per[t.ref] || 0) + 1);
    Object.entries(per).forEach(([k, n]) => { const p = document.getElementById(k); if (p) p.insertAdjacentHTML("beforeend", `<span class="pcount lk" data-k="${esc(k)}" title="Your notes and files on this passage">✎ ${n}</span>`); });
    $$(".text mark.hl").forEach(m => m.onclick = e => { e.stopPropagation(); focusNote(+m.dataset.ann); });
    $$(".text .pcount").forEach(c => c.onclick = e => { e.stopPropagation(); const a = ctx.anns.find(x => x.key === c.dataset.k); if (a) focusNote(a.id); else { const el = $("#mynotes"); if (el) el.scrollIntoView({ block: "start" }); } });
    drawCard(lost);
  }
  function attHtml(t) {
    const u = attUrl(t.id);
    const body = t.kind === "image" ? `<a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="${esc(t.caption || t.name)}" loading="lazy"></a>`
      : t.kind === "video" ? `<video src="${u}" controls preload="metadata"></video>` : t.kind === "audio" ? `<audio src="${u}" controls preload="metadata"></audio>`
      : `<a href="${u}" target="_blank" rel="noopener">📄 ${esc(t.name)}</a>`;
    const readable = /\.(pdf|epub|mobi|fb2|xps|cbz|txt|md|mp4|webm|mov|m4v|mkv|mp3|m4a|wav|ogg|opus|flac|aac)$/i.test(t.name);
    return `<div class="att" data-att="${t.id}">${body}<div class="tiny muted row">${esc(t.caption || t.name)} · ${sizeTxt(t.size)}<span class="grow"></span>
      ${readable ? `<a href="javascript:void 0" data-readatt="${t.id}" title="Add it to the library and read it like a book or video">read as a source</a>` : ""}
      <a href="javascript:void 0" data-delatt="${t.id}" title="Remove (kept in history)">✕</a></div></div>`;
  }
  function bindAtts(el, after) {
    $$("[data-delatt]", el).forEach(a => a.onclick = async () => { await post("/api/attachment/" + a.dataset.delatt, { status: "deleted" }, "PATCH"); after(); });
    $$("[data-readatt]", el).forEach(a => a.onclick = async () => { try { const r = await post(`/api/attachment/${a.dataset.readatt}/read`); toast(r.new ? "Added to the library; reading it in the background" : "Already in the library"); } catch (e) { toast(e.message, 7000); } });
  }
  function noteHtml(a, lost) {
    const ans = a.answer;
    return `<div class="nitem c-${a.color}" id="note-${a.id}">
      <div class="row tiny muted"><span>${KIND_ICON[a.kind] || ""} ${esc(a.kind)}</span><a href="javascript:void 0" data-goto="${esc(a.key)}">${esc(a.key.split(":").slice(1).join(":"))}</a>
        ${lost ? `<span class="pill warn" title="The words are no longer in the passage (it was corrected)">text changed</span>` : ""}<span class="grow"></span>
        ${COLORS.map(c => `<span class="cdot c-${c}" data-col="${c}" title="${c}"></span>`).join("")}
        <a href="javascript:void 0" data-del="${a.id}" title="Delete (kept in history)">✕</a></div>
      ${a.quote ? `<div class="nquote">“${esc(a.quote.length > 280 ? a.quote.slice(0, 278) + "…" : a.quote)}”</div>` : ""}
      <textarea class="nnote" rows="${a.note ? 2 : 1}" placeholder="${a.kind === "question" ? "Your question…" : "Your note…"}">${esc(a.note || "")}</textarea>
      ${a.kind === "link" || a.url ? `<input class="nurl" placeholder="https://…" value="${esc(a.url || "")}">${a.url ? ` <a class="tiny" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">open ↗</a>` : ""}` : ""}
      <div class="row tiny" style="margin-top:4px"><a href="javascript:void 0" data-attach="${a.id}">📎 attach</a>
        <a href="javascript:void 0" data-mk="${a.id}" title="Make it a thought on your map, linked to this passage">→ thought</a>
        ${a.kind === "question" ? (ans && ans.analysis ? `<a href="#/an/${ans.analysis}">answer from the book ✓</a> <a href="javascript:void 0" data-ask="${a.id}">ask again</a>` : ans && !["failed", "cancelled"].includes(ans.status) ? `<span class="muted">answering… ${esc(ans.message || "")}</span>` : `<a href="javascript:void 0" data-ask="${a.id}">answer from the book (AI)</a>`) : ""}
        <span class="grow"></span><span class="muted">${esc((a.updated || "").slice(0, 16))}</span></div>
      <div class="atts">${(a.attachments || []).map(attHtml).join("")}</div></div>`;
  }
  function drawCard(lost = []) {
    const el = $("#mynotes"); if (!el || !ctx) return;
    const chAtts = ctx.atts.filter(t => t.ref === "ch:" + ctx.ch.id || (!t.ref.startsWith("ann:") && !t.ref.startsWith("ch:")));
    el.innerHTML = `<div class="row"><h3 class="grow" style="margin:0">Your notes here <span class="muted tiny">${ctx.anns.length}</span></h3><a class="small" href="#/notes/${esc(ctx.ch.book_id)}">all notes →</a></div>
      <p class="tiny muted" style="margin:4px 0 8px">Select words in the text to highlight, comment, ask, link, attach, look up or simplify them.</p>
      ${ctx.anns.map(a => noteHtml(a, lost.includes(a.id))).join("") || `<p class="small muted">No notes on this chapter yet.</p>`}
      ${chAtts.length ? `<h3>Files on this chapter</h3><div class="atts">${chAtts.map(attHtml).join("")}</div>` : ""}`;
    $$(".nitem", el).forEach(it => {
      const id = +it.id.slice(5), a = ctx.anns.find(x => x.id === id);
      const save = async f => { await post("/api/annotation/" + id, f, "PATCH"); };
      $(".nnote", it).onchange = e => save({ note: e.target.value }).then(() => toast("Saved"));
      $(".nnote", it).oninput = e => { e.target.rows = Math.min(10, Math.max(2, e.target.value.split("\n").length + Math.floor(e.target.value.length / 45))); };
      const u = $(".nurl", it); if (u) u.onchange = e => save({ url: e.target.value }).then(() => toast("Saved")).catch(err => toast(err.message));
      $$("[data-col]", it).forEach(d => d.onclick = () => save({ color: d.dataset.col }).then(refresh));
      $("[data-del]", it).onclick = async () => { if (confirm("Delete this note? It stays in the history.")) { await save({ status: "deleted" }); refresh(); } };
      $("[data-goto]", it).onclick = () => { const p = document.getElementById(a.key); if (p) { p.scrollIntoView({ block: "center" }); p.classList.add("flash"); setTimeout(() => p.classList.remove("flash"), 1500); } };
      $("[data-attach]", it).onclick = () => pickFile("ann:" + id, refresh);
      $("[data-mk]", it).onclick = () => newNode({ kind: a.kind === "question" ? "question" : "thought", title: (a.note || a.quote || "").slice(0, 120), body: (a.quote ? `“${a.quote}”\n\n` : "") + (a.note || ""), links: [{ ref: a.key, type: "evidence" }] });
      const ask = $("[data-ask]", it); if (ask) ask.onclick = async () => { await post(`/api/annotation/${id}/ask`); toast("Answering from the book in the background"); refresh(); pollAnswers(); };
    });
    bindAtts(el, refresh);
  }
  let polling = false;
  async function pollAnswers() {
    if (polling) return; polling = true;
    for (let i = 0; i < 300 && ctx && ctx.anns.some(a => a.answer && !a.answer.analysis && !["failed", "cancelled"].includes(a.answer.status)); i++) {
      await new Promise(r => setTimeout(r, 4000));
      if (!$("#mynotes")) break;
      await refresh();
    }
    polling = false;
  }
  function focusNote(id) {
    const n = document.getElementById("note-" + id); if (!n) return;
    n.scrollIntoView({ block: "center", behavior: "smooth" }); n.classList.add("flash"); setTimeout(() => n.classList.remove("flash"), 1500);
    const t = $(".nnote", n); if (t) t.focus();
  }

  // ---------------------------------------------------------- plain-language view
  async function applyPlain() {
    if (!ctx) return;
    $$(".text .psimp").forEach(x => x.remove());
    $$(".text .p.plainmode").forEach(p => p.classList.remove("plainmode"));
    const bar = $("#plainbar"); if (bar) bar.remove();
    if (ctx.mode === "off") return;
    const got = await api(`/api/simplified?chapter=${encodeURIComponent(ctx.ch.id)}&level=${ctx.mode}`);
    const paras = $$(".text .p");
    let have = 0;
    paras.forEach(p => {
      const s = got[p.dataset.key]; if (!s) return; have++;
      p.classList.add("plainmode");
      p.insertAdjacentHTML("beforeend", `<div class="psimp"><span class="tiny muted">${ctx.mode === "simple" ? "very simple" : "plain"} version · ${esc(s.model || "")}${s.missing.length ? ` · <b style="color:var(--warn)">check: ${s.missing.map(esc).join(", ")} not in the rewrite</b>` : ""} · hover to see the original</span><div>${esc(s.text)}</div></div>`);
    });
    const text = $(".reader .text h2.ch");
    if (text && have < paras.length) {
      text.insertAdjacentHTML("afterend", `<div id="plainbar" class="note small">${have} of ${paras.length} passages have a ${ctx.mode === "simple" ? "very simple" : "plain"} version. <button class="small" id="mkplain">Make the rest</button> <span class="muted tiny">runs in the background with the local model; numbers the rewrite drops are flagged</span></div>`);
      $("#mkplain").onclick = async () => { const r = await post("/api/simplify", { target: "ch:" + ctx.ch.id, level: ctx.mode }); toast(`Queued job ${r.job}`); waitAndApply(r.job); };
    }
  }
  async function waitAndApply(jid) {
    for (let i = 0; i < 900; i++) {
      await new Promise(r => setTimeout(r, 4000));
      const j = (await api("/api/jobs")).find(x => x.id === jid);
      if (!j || !$("#chtools")) return;
      const b = $("#plainbar"); if (b) b.firstChild.textContent = `${j.status}: ${j.message || ""} · `;
      if (["done", "failed", "cancelled"].includes(j.status)) { applyPlain(); if (j.status !== "done") toast(j.message, 6000); return; }
      if (i % 4 === 3) applyPlain();
    }
  }

  // ---------------------------------------------------------- selection toolbar
  let selInfo = null;
  function hideTool() { const t = $("#seltool"); if (t) t.remove(); }
  document.addEventListener("mousedown", e => { if (!e.target.closest("#seltool")) hideTool(); });
  document.addEventListener("mouseup", e => {
    if (e.target.closest("#seltool")) return;
    setTimeout(() => {
      const s = getSelection();
      if (!s || s.isCollapsed || !s.rangeCount) return;
      const r = s.getRangeAt(0);
      const p1 = r.startContainer.parentElement && r.startContainer.parentElement.closest(".text .p");
      const p2 = r.endContainer.parentElement && r.endContainer.parentElement.closest(".text .p");
      if (!p1 || p1 !== p2 || !p1.dataset.key) return;
      if (r.startContainer.nodeType !== 3 || r.endContainer.nodeType !== 3) return;
      const a = offsetOf(p1, r.startContainer, r.startOffset), b = offsetOf(p1, r.endContainer, r.endOffset);
      if (a < 0 || b <= a) return;
      const quote = bodyText(p1).slice(a, b);
      if (!quote.trim()) return;
      const lead = quote.length - quote.trimStart().length;
      selInfo = { key: p1.dataset.key, start: a + lead, quote: quote.trim(), p: p1 };
      showTool(r.getBoundingClientRect());
    }, 0);
  });
  function showTool(rect) {
    hideTool();
    const t = document.createElement("div");
    t.id = "seltool";
    t.innerHTML = `${COLORS.map(c => `<button class="cdot c-${c}" data-hl="${c}" title="Highlight ${c}"></button>`).join("")}<span class="sep"></span>
      <button data-a="comment" title="Comment">💬</button><button data-a="question" title="Ask a question about it">❓</button><button data-a="link" title="Add a web link">🔗</button>
      <button data-a="attach" title="Attach an image, document or video">📎</button><span class="sep"></span>
      <button data-a="meaning" title="What does it mean? The book's own definition, Wikipedia, and an AI explanation in context">🔎 Meaning</button>
      <button data-a="simplify" title="This passage in plain words">✨ Simplify</button><button data-a="connect" title="Link this passage to a topic, note, chapter or passage">↔ Connect</button>
      <button data-a="edit" title="Correct the passage text (the original is kept)">✎ Edit</button><button data-a="cite" title="Copy the words with their reference">⧉</button>`;
    document.body.appendChild(t);
    const top = rect.top + scrollY - t.offsetHeight - 8, left = Math.min(Math.max(8, rect.left + scrollX + rect.width / 2 - t.offsetWidth / 2), innerWidth - t.offsetWidth - 8);
    t.style.top = (top < scrollY + 4 ? rect.bottom + scrollY + 8 : top) + "px"; t.style.left = left + "px";
    $$("[data-hl]", t).forEach(b => b.onclick = () => addAnn("highlight", { color: b.dataset.hl }));
    $$("[data-a]", t).forEach(b => b.onclick = () => act(b.dataset.a));
  }
  async function addAnn(kind, extra = {}) {
    const si = selInfo; hideTool(); getSelection().removeAllRanges();
    try {
      const a = await post("/api/annotation", Object.assign({ key: si.key, quote: si.quote, start: si.start, kind }, extra));
      await refresh();
      if (kind !== "highlight") focusNote(a.id);
      return a;
    } catch (e) { toast(e.message, 6000); }
  }
  async function act(what) {
    const si = selInfo;
    if (what === "comment" || what === "question") return addAnn(what);
    if (what === "link") { const u = prompt("Web address to link to these words:", "https://"); if (u && u.length > 8) addAnn("link", { url: u.trim() }); return; }
    if (what === "attach") { const a = await addAnn("comment"); if (a) pickFile("ann:" + a.id, refresh); return; }
    hideTool();
    if (what === "meaning") return meaning(si);
    if (what === "simplify") return simplifyPassage(si.key);
    if (what === "connect") return pickRef(async (ref, type, note) => { await post("/api/links", { src: si.key, dst: ref, type, note: note || `“${si.quote.slice(0, 200)}”` }); toast("Linked"); render(); }, "Connect this passage to…");
    if (what === "edit") return editPassage(si.key, si.quote);
    if (what === "cite") { const t = `“${si.quote}” [${si.key}]`; navigator.clipboard.writeText(t).then(() => toast("Copied with its reference"), () => prompt("Copy:", t)); }
  }

  // ---------------------------------------------------------- meaning: the book, Wikipedia, AI in context
  async function meaning(si) {
    const term = si.quote.length <= 80 ? si.quote : "";
    const sh = modal(`<h2>Meaning</h2><div class="nquote">“${esc(si.quote.length > 400 ? si.quote.slice(0, 398) + "…" : si.quote)}”</div>
      <div id="mbook" class="small muted">${term ? "looking in your book…" : "Select fewer words (a term or phrase) to look it up; the AI explanation below works for any length."}</div>
      <div id="mwiki" class="small"></div>
      <h3>Explained in context <span class="muted tiny">AI · local model · cites the passage</span></h3>
      <div class="row"><select id="mstyle"><option value="plain">in plain words</option><option value="simple">very simply, with an everyday example</option><option value="deep">in depth, with what it implies</option></select><button class="primary" id="mgo">Explain</button></div>
      <div id="mai" style="margin-top:8px"><div class="hist"></div><div class="anout"></div></div>`, true);
    const el = $("#mai", sh); el._target = "sel:" + si.key; el._hist = [];
    $("#mgo", sh).onclick = async () => {
      const how = { plain: "Explain in plain words", simple: "Explain very simply, with one everyday example", deep: "Explain in depth, including what it implies and why it matters here" }[$("#mstyle", sh).value];
      const r = await post("/api/lens", { target: "sel:" + si.key, lens: "ask", question: `${how}: what does "${si.quote.slice(0, 600)}" mean in this passage?` });
      waitJob(r.job, el);
    };
    if (!term) return;
    const d = await api(`/api/define?term=${encodeURIComponent(term)}&book=${encodeURIComponent(ctx ? ctx.ch.book_id : "")}`).catch(e => ({ error: e.message }));
    const mb = $("#mbook", sh); if (!mb) return;
    mb.innerHTML = d.error ? esc(d.error) : (d.book || []).length ? `<h3>In your book</h3>${d.book.map(t => `<div class="it"><b>${esc(t.term)}</b>: ${esc(t.sentence)} <a href="javascript:void 0" data-go="${esc(t.key)}">passage</a></div>`).join("")}` : `<span class="muted">The book does not define “${esc(term)}” in a sentence Folio recognises.</span>`;
    $("#mwiki", sh).innerHTML = (d.wiki || []).filter(w => w.extract).map(w => `<div class="it"><b>${esc(w.title)}</b>${w.description ? ` <span class="muted">${esc(w.description)}</span>` : ""}<div>${esc(w.extract.slice(0, 600))}${w.extract.length > 600 ? "…" : ""}</div><div class="tiny muted">Wikipedia, ${esc(w.licence)} · <a href="${esc(w.url)}" target="_blank" rel="noopener">read ↗</a></div></div>`).join("");
    $$("[data-go]", sh).forEach(a => a.onclick = () => { closeModal(); goPassage(a.dataset.go); });
  }

  // ---------------------------------------------------------- simplify one passage, correct one passage
  async function simplifyPassage(key) {
    const sh = modal(`<h2>In plain words</h2><div class="row"><select id="slev"><option value="plain">plain</option><option value="simple">very simple</option></select><button class="primary" id="sgo">Rewrite</button><span class="muted tiny">local model · numbers it drops are flagged</span></div><div id="sout" style="margin-top:10px"></div>`, true);
    const go = async redo => {
      const lev = $("#slev", sh).value;
      const have = (await api(`/api/simplified?chapter=${encodeURIComponent(ctx.ch.id)}&level=${lev}`))[key];
      if (have && !redo) return show(have);
      $("#sout", sh).innerHTML = `<span class="muted small">rewriting…</span>`;
      const r = await post("/api/simplify", { target: key, level: lev, redo: !!redo });
      for (let i = 0; i < 300; i++) {
        await new Promise(res => setTimeout(res, 2000));
        const j = (await api("/api/jobs")).find(x => x.id === r.job);
        if (!j || !$("#sout")) return;
        if (j.status === "done") return show((await api(`/api/simplified?chapter=${encodeURIComponent(ctx.ch.id)}&level=${lev}`))[key]);
        if (["failed", "cancelled"].includes(j.status)) { $("#sout", sh).innerHTML = `<span class="pill bad">${j.status}</span> ${esc(j.message)}`; return; }
        $("#sout", sh).innerHTML = `<span class="muted small">${esc(j.status)}: ${esc(j.message || "")}</span>`;
      }
    };
    const show = s => { if (!s) return; $("#sout", sh).innerHTML = `<div class="out" style="font:16px/1.7 var(--serif)">${esc(s.text)}</div><div class="tiny muted">${esc(s.model || "")}${s.missing.length ? ` · <b style="color:var(--warn)">check: ${s.missing.map(esc).join(", ")} from the original are not in the rewrite</b>` : " · every number of the original is kept"} · <a href="javascript:void 0" id="sredo">rewrite again</a></div>`; $("#sredo", sh).onclick = () => go(true); };
    $("#sgo", sh).onclick = () => go(false);
    go(false);
  }
  async function editPassage(key, quote) {
    const k = ctx.ch.chunks.find(x => x.key === key); if (!k) return;
    const hist = await api("/api/correction/history?key=" + encodeURIComponent(key)).catch(() => []);
    const sh = modal(`<h2>Correct this passage</h2><p class="small muted">Fix a transcription slip, a typo or a scanning error. Your version is shown in the reader and used by every AI reading; the original is kept and can be restored at any time.</p>
      <textarea id="etext" rows="10" style="width:100%;font:15px/1.6 var(--serif)">${esc(k.text)}</textarea>
      <input id="enote" placeholder="Why (optional), e.g. 'denosine' should be 'adenosine'" style="width:100%;margin-top:6px">
      ${k.edited ? `<details style="margin-top:8px" open><summary class="small">Original text</summary><div class="small" style="font-family:var(--serif)">${esc(k.original)}</div></details>` : ""}
      ${hist.length ? `<details style="margin-top:6px"><summary class="small">${hist.length} earlier version(s)</summary>${hist.map(h => `<div class="tiny muted">${esc(h.ts)} ${esc(h.note || "")}</div><div class="small">${esc(h.text.slice(0, 400))}</div>`).join("")}</details>` : ""}
      <div class="row" style="margin-top:12px">${k.edited ? `<button id="erest">Restore the original</button>` : ""}<span class="grow"></span><button id="ecan">Cancel</button><button class="primary" id="esave">Save correction</button></div>`, true);
    if (quote) { const ta = $("#etext", sh), i = ta.value.indexOf(quote); if (i >= 0) { ta.focus(); ta.setSelectionRange(i, i + quote.length); } }
    $("#ecan", sh).onclick = closeModal;
    $("#esave", sh).onclick = async () => { await post("/api/correct", { key, text: $("#etext", sh).value, note: $("#enote", sh).value }); closeModal(); sessionStorage.setItem("folio-flash", key); toast("Saved; the original is kept"); render(); };
    const rs = $("#erest", sh); if (rs) rs.onclick = async () => { await post("/api/correct", { key, text: "" }); closeModal(); sessionStorage.setItem("folio-flash", key); render(); };
  }

  // ---------------------------------------------------------- attaching files
  function pickFile(ref, after) {
    const inp = document.createElement("input");
    inp.type = "file"; inp.multiple = true;
    inp.accept = "image/*,video/*,audio/*,.pdf,.txt,.md,.csv,.docx,.xlsx,.pptx,.odt,.rtf,.epub,.json";
    inp.onchange = async () => {
      for (const f of inp.files) {
        toast(`Attaching ${f.name}…`, 60000);
        try {
          const r = await fetch(BASE + "/api/attach", { method: "POST", headers: authHeaders({ "X-Filename": encodeURIComponent(f.name), "X-Ref": encodeURIComponent(ref) }), body: f }).then(r => r.json());
          if (r.error) throw new Error(r.error);
          toast(`${f.name} attached`);
        } catch (e) { toast(`${f.name}: ${e.message}`, 8000); }
      }
      after && after();
    };
    inp.click();
  }

  // ---------------------------------------------------------- Notes page
  route("notes", async book => {
    const [books, rows] = await Promise.all([api("/api/books"), api("/api/annotations?limit=5000" + (book ? "&book=" + encodeURIComponent(book) : ""))]);
    const st = { kind: "", q: "" };
    app.innerHTML = `<div class="row"><h1 class="grow">Notes</h1>
        <select id="nbook"><option value="">All books and videos</option>${books.map(b => `<option value="${esc(b.id)}" ${b.id === book ? "selected" : ""}>${esc(b.title)}</option>`).join("")}</select>
        <select id="nkind"><option value="">every kind</option><option value="highlight">🖍 highlights</option><option value="comment">💬 comments</option><option value="question">❓ questions</option><option value="link">🔗 web links</option></select>
        <input id="nq" placeholder="search your notes"><button id="nexp">⬇ Export Markdown</button></div>
      <p class="muted small">Everything you marked in the text, with the words and where they are. Click a reference to open the passage.</p><div id="nlist"></div>`;
    const draw = () => {
      const f = rows.filter(r => (!st.kind || r.kind === st.kind) && (!st.q || (r.note + " " + r.quote).toLowerCase().includes(st.q)));
      let html = "", cb = null, cc = null;
      for (const r of f) {
        if (r.book_title !== cb) { cb = r.book_title; cc = null; html += `<h2>${esc(cb)}</h2>`; }
        if (r.chapter_title !== cc) { cc = r.chapter_title; html += `<h3><a href="#/ch/${esc(r.chapter_id)}">${esc(cc)}</a></h3>`; }
        html += `<div class="nitem c-${r.color}"><div class="tiny muted">${KIND_ICON[r.kind] || ""} ${esc(r.kind)} · <a href="javascript:void 0" data-go="${esc(r.key)}">${esc(r.key.split(":").slice(1).join(":"))}</a> · ${esc((r.updated || "").slice(0, 16))}</div>
          ${r.quote ? `<div class="nquote">“${esc(r.quote)}”</div>` : ""}${r.note ? `<div style="white-space:pre-wrap">${esc(r.note)}</div>` : ""}
          ${r.url ? `<div class="small"><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.url)}</a></div>` : ""}
          ${r.answer && r.answer.analysis ? `<div class="small"><a href="#/an/${r.answer.analysis}">answer from the book →</a></div>` : ""}
          <div class="atts">${r.attachments.map(attHtml).join("")}</div></div>`;
      }
      $("#nlist").innerHTML = html || `<p class="muted">No notes${rows.length ? " match" : " yet: select words in any chapter to start"}.</p>`;
      $$("[data-go]").forEach(a => a.onclick = () => goPassage(a.dataset.go));
      bindAtts($("#nlist"), render);
    };
    $("#nbook").onchange = e => location.hash = "#/notes" + (e.target.value ? "/" + encodeURIComponent(e.target.value) : "");
    $("#nkind").onchange = e => { st.kind = e.target.value; draw(); };
    $("#nq").oninput = e => { st.q = e.target.value.toLowerCase(); draw(); };
    $("#nexp").onclick = () => TOOLS.download("/api/notes/export" + (book ? "?book=" + encodeURIComponent(book) : ""), "folio_notes.md");
    draw();
  });

  // ---------------------------------------------------------- practice plans
  const DISCLAIM = `Built from your books by the local model, each step cited. It is a study aid, not a prescription: for health, training or treatment decisions, check with a qualified professional.`;
  route("plans", async () => {
    const ps = await api("/api/plans");
    app.innerHTML = `<div class="row"><h1 class="grow">Practice</h1></div>
      <p class="muted small">Plans you saved from the <b>Practice plan</b> lens: run it on a chapter, section or selection, then press "Save as a practice plan". ${DISCLAIM}</p>
      <div class="grid">${ps.map(p => `<a class="card book" href="#/plan/${p.id}"><div class="t">${esc(p.title)}</div><div class="small muted">${esc(p.goal || "")}</div>
        <div class="stats"><span><b>${p.today}</b> of ${p.n_items} done today</span><span><b>${p.active_days}</b> active days</span></div></a>`).join("") || `<p class="muted">No plans yet.</p>`}</div>`;
  });
  route("plan", async id => {
    const p = await api("/api/plan/" + id);
    const t = today();
    const done = (i, d) => p.log.some(l => l.item === i && l.day === d && l.done);
    const cite = arr => (arr || []).map(k => `<a href="javascript:void 0" class="cite" data-go="${esc(k)}">${esc(k.split(":").slice(1).join(":"))}</a>`).join(" ");
    app.innerHTML = `<div class="small"><a href="#/plans">Practice</a></div>
      <div class="row"><h1 class="grow" contenteditable="true" id="ptitle" title="Click to rename">${esc(p.title)}</h1><button id="patt">📎 Attach</button><button id="parch">Archive</button></div>
      <p>${esc(p.goal || "")}</p><p class="note small">${DISCLAIM}</p>
      <div class="card"><h2 style="margin-top:0">Today · ${t}</h2>
        ${p.items.map((it, i) => `<div class="pitem"><label class="row"><input type="checkbox" data-tick="${i}" ${done(i, t) ? "checked" : ""}> <b class="grow">${esc(it.action)}</b>
          ${it.dose ? `<span class="pill">${esc(it.dose)}</span>` : ""}${it.when ? `<span class="pill">${esc(it.when)}</span>` : ""}${flags(it)}</label>
          <div class="small" style="margin-left:26px">${esc(it.how)}${it.why ? ` <span class="muted">Why: ${esc(it.why)}</span>` : ""} ${cite(it.cite)}</div></div>`).join("")}</div>
      <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Last 14 days</h3><table class="t pgridt"><tr><th></th>${p.days.map(d => `<th class="tiny">${d.slice(8)}</th>`).join("")}</tr>
        ${p.items.map((it, i) => `<tr><td class="small">${esc(it.action)}</td>${p.days.map(d => `<td data-cell="${i}|${d}" class="${done(i, d) ? "on" : ""}" title="${d}">${done(i, d) ? "●" : "·"}</td>`).join("")}</tr>`).join("")}</table></div>
      ${p.cautions.length ? `<div class="card" style="margin-top:12px"><h3 style="margin-top:0">Cautions the text states</h3><ul>${p.cautions.map(c => `<li>${esc(c.text)} ${cite(c.cite)}</li>`).join("")}</ul></div>` : ""}
      <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Files</h3><div class="atts">${p.attachments.map(attHtml).join("") || `<span class="muted small">Attach photos of your form, logs, videos of a session…</span>`}</div></div>
      <p class="small muted">From <a href="#/an/${p.analysis_id}">this reading</a>.</p>`;
    const tick = async (i, d, v) => { await post(`/api/plan/${id}/tick`, { item: i, day: d, done: v }); render(); };
    $$("[data-tick]").forEach(c => c.onchange = () => tick(+c.dataset.tick, t, c.checked));
    $$("[data-cell]").forEach(c => c.onclick = () => { const [i, d] = c.dataset.cell.split("|"); tick(+i, d, !c.classList.contains("on")); });
    $$("[data-go]").forEach(a => a.onclick = () => goPassage(a.dataset.go));
    $("#ptitle").onblur = e => post("/api/plan/" + id, { title: e.target.textContent.trim() }, "PATCH");
    $("#patt").onclick = () => pickFile("plan:" + id, render);
    $("#parch").onclick = async () => { if (confirm("Archive this plan?")) { await post("/api/plan/" + id, { status: "archived" }, "PATCH"); location.hash = "#/plans"; } };
    bindAtts(app, render);
  });
  const flags = st => `${st._auto || st.auto ? ` <span class="pill" title="The model cited the wrong passage; Folio matched the one that says this">source matched by Folio</span>` : ""}${(st._bad_nums || st.check || []).length ? ` <span class="pill warn" title="Computed: these numbers are not written in the cited passage">check: ${(st._bad_nums || st.check).map(esc).join(", ")} not in the text</span>` : ""}${st._ok === false && !(st.cite || []).length || st.unsupported && !(st.check || []).length ? ` <span class="pill bad" title="No passage shown to the model says this">not found in the text</span>` : ""}`;
  function practiceHtml(a, c) {
    const s = a.structured;
    const v = (a.note || {}).visual_check;
    if (!(s.steps || []).length) return `<p class="muted">${esc(s.goal || "Nothing in this text can be practised.")}</p>`;
    return `<h3>${esc(s.title || "Practice plan")}</h3><p>${esc(s.goal || "")}</p>
      ${v ? `<p class="small"><span class="pill ${v.supported === v.steps ? "ok" : "warn"}">${v.supported} of ${v.steps} steps checked against their passage</span> <span class="pill">${v.numbers_ok} of ${v.numbers} numbers found in the text</span>${v.auto_cited ? ` <span class="pill">${v.auto_cited} source(s) matched by Folio</span>` : ""}</p>` : ""}
      <ol class="cards">${s.steps.map(st => `<li><b>${esc(st.action)}</b>${st.dose ? ` <span class="pill">${esc(st.dose)}</span>` : ""}${st.when ? ` <span class="pill">${esc(st.when)}</span>` : ""}${flags(st)}<div>${esc(st.how || "")}${st.why ? ` <span class="muted">Why: ${esc(st.why)}</span>` : ""} ${c(st.cite)}</div></li>`).join("")}</ol>
      ${(s.cautions || []).length ? `<h3>Cautions</h3><ul>${s.cautions.map(x => `<li>${esc(x.text)}${flags(x)} ${c(x.cite)}</li>`).join("")}</ul>` : ""}<p class="note tiny">${DISCLAIM}</p>`;
  }

  return { attach, refresh, pickFile, practiceHtml, attHtml };
})();
