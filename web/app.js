// Folio web app
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => MD.esc(String(s ?? ""));
const app = $("#app");
const S = { status: null, sel: new Set(), map: null, lastJobs: "" };

// Where the Folio server is. Served by the server itself: same place. Opened from the
// GitHub page: the server on this PC, with the access key the local page hands over.
const LOCAL = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) && location.protocol === "http:";
(() => { const m = location.hash.match(/[#&]key=([\w-]+)/); if (m) { localStorage.setItem("folio-key", m[1]); history.replaceState(null, "", location.pathname + "#/library"); } })();
const BASE = LOCAL ? "" : (localStorage.getItem("folio-base") || "http://127.0.0.1:5095");
const KEY = () => LOCAL ? "" : (localStorage.getItem("folio-key") || "");
const figUrl = img => `${BASE}/fig/${encodeURI(img)}${LOCAL ? "" : "?k=" + encodeURIComponent(KEY())}`;
const pageUrl = (bid, p) => `${BASE}/page/${encodeURIComponent(bid)}/${p}.png${LOCAL ? "" : "?k=" + encodeURIComponent(KEY())}`;
function authHeaders(h = {}) { if (!LOCAL) h["X-Folio-Key"] = KEY(); return h; }

async function api(path, opt = {}) {
  const init = Object.assign({}, opt, { headers: authHeaders(Object.assign({ "Content-Type": "application/json" }, opt.headers || {})) });
  if (opt.body && typeof opt.body !== "string" && !(opt.body instanceof Blob)) init.body = JSON.stringify(opt.body);
  let r;
  try { r = await fetch(BASE + path, init); }
  catch (e) { if (!LOCAL) showConnect("offline"); throw new Error("Can't reach the Folio server on this PC"); }
  if (r.status === 401 && !LOCAL) { showConnect("key"); throw new Error("Access key needed"); }
  const j = await r.json().catch(() => ({ error: "bad response" }));
  if (!r.ok || (j && !Array.isArray(j) && j.error)) throw new Error(j.error || r.statusText);
  return j;
}
const post = (p, b, m = "POST") => api(p, { method: m, body: b || {} });
function toast(msg, ms = 3200) { const t = $("#toast"); t.textContent = msg; t.classList.remove("hidden"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.add("hidden"), ms); }
function modal(html, wide) { const m = $("#modal"), sh = $("#sheet"); sh.className = "sheet" + (wide ? " wide" : ""); sh.innerHTML = html; m.classList.remove("hidden"); return sh; }
function closeModal() { $("#modal").classList.add("hidden"); }
$("#modal").addEventListener("mousedown", e => { if (e.target.id === "modal") closeModal(); });
document.addEventListener("keydown", e => {
  if (e.key === "Escape") closeModal();
  if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); $("#q").focus(); }
});
const kindDot = k => `<span class="kind" style="background:var(--k-${esc(k)})"></span>`;
const originPill = o => !o ? "" : o.startsWith("ai") ? `<span class="pill ai" title="Made by the local model${o === "ai+edited" ? ", then edited by you" : ""}">AI${o === "ai+edited" ? " · edited" : ""}</span>` : o === "manual" ? `<span class="pill manual">yours</span>` : "";
const lensTitle = l => (S.status && S.status.lenses[l] ? S.status.lenses[l].title : l);
const fmtN = n => (n ?? 0).toLocaleString();
const hasDepth = l => ["explain", "summary", "listen"].includes(l);

// ------------------------------------------------------------ theme + status
document.documentElement.dataset.theme = localStorage.getItem("folio-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
$("#theme").onclick = () => { const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = t; localStorage.setItem("folio-theme", t); };

async function pollStatus() {
  try {
    const s = await api("/api/status"); S.status = s;
    const l = s.llm || {}; const loaded = (l.models || []).filter(m => m.loaded).map(m => m.key);
    const jobs = s.jobs_active || [];
    const lease = s.gpu_lease && !String(s.gpu_lease.owner || "").startsWith("Folio") ? s.gpu_lease : null;
    $("#status").innerHTML =
      `<span class="dot ${l.reachable ? "ok" : "bad"}"></span>${l.reachable ? (loaded.length ? esc(loaded.join(", ")) : "LM Studio ready") : "LM Studio offline"}` +
      (lease ? ` · <span class="dot warn"></span>GPU: ${esc(lease.owner)}` : "") +
      (jobs.length ? ` · <a href="#/activity">${jobs.length} job${jobs.length > 1 ? "s" : ""}: ${esc(jobs[0].message || jobs[0].status)}${jobs[0].progress ? " " + Math.round(jobs[0].progress * 100) + "%" : ""}</a>` : "");
    const db = $("#duebadge"); if (db) { db.textContent = s.study_due || ""; db.classList.toggle("hidden", !s.study_due); }
    const sig = jobs.map(j => j.id + j.status).join();
    if (sig !== S.lastJobs) { const had = S.lastJobs; S.lastJobs = sig; if (had !== "" && S.onJobsChange) S.onJobsChange(); }
  } catch (e) { $("#status").innerHTML = `<span class="dot bad"></span>server offline`; }
}
setInterval(pollStatus, 3000);

// ------------------------------------------------------------ router
const routes = {};
const route = (name, fn) => { routes[name] = fn; };
async function render() {
  const h = location.hash.replace(/^#\/?/, "") || "library";
  const [name, ...rest] = h.split("/");
  const arg = decodeURIComponent(rest.join("/"));
  const navOf = { book: "library", ch: "library", topic: "topics", an: "readings", search: "", glossary: "library", quiz: "progress", talk: "library", plan: "plans" };
  $$("#nav a").forEach(a => a.classList.toggle("on", a.dataset.r === (navOf[name] ?? name)));
  S.onJobsChange = null;
  window.scrollTo(0, 0);
  for (let i = 0; i < 6 && !S.status; i++) { await pollStatus(); if (!S.status) await new Promise(r => setTimeout(r, 1000)); }   // server still starting
  document.body.classList.toggle("fitpage", name === "ch");
  try { await (routes[name] || routes.library)(arg); }
  catch (e) { app.innerHTML = `<div class="card"><h2>Something went wrong</h2><p class="muted">${esc(e.message)}</p></div>`; console.error(e); }
}
window.addEventListener("hashchange", render);
const setHdr = () => document.documentElement.style.setProperty("--hdr", $("header.top").offsetHeight + "px");
new ResizeObserver(setHdr).observe($("header.top"));
addEventListener("resize", setHdr);
setHdr();
$("#gsearch").onsubmit = e => { e.preventDefault(); const q = $("#q").value.trim(); if (q) location.hash = "#/search/" + encodeURIComponent(q); };

// ------------------------------------------------------------ library
route("library", async () => {
  const books = await api("/api/books");
  app.innerHTML = `
    <div class="row"><h1 class="grow">Library</h1><button id="scan">Scan inbox folder</button></div>
    <p class="muted small">Your books stay on this computer. Originals are kept byte-for-byte (SHA-256 checked) in <code>library/books</code>; everything else is built from them.</p>
    <div class="drop" id="drop"><b>Drop books here</b> or <label style="color:var(--accent);cursor:pointer">choose files<input type="file" id="file" multiple hidden accept=".pdf,.epub,.mobi,.fb2,.xps,.cbz,.txt,.md,.mp4,.mkv,.webm,.mov,.avi,.m4v,.mp3,.m4a,.wav,.ogg,.opus,.flac,.aac"></label><br>
      <span class="small">PDF, EPUB, MOBI, FB2, XPS, CBZ, TXT, MD, or a video/audio file · or copy files into <code>${esc(S.status ? S.status.inbox : "inbox")}</code> and press Scan</span></div>
    <div class="card" id="vadd" style="margin-top:12px"></div>
    <div class="grid" id="books">${books.map(bookCard).join("") || `<p class="muted">No books yet.</p>`}</div>`;
  const drop = $("#drop");
  ["dragover", "dragenter"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", e => upload([...e.dataTransfer.files]));
  $("#file").onchange = e => upload([...e.target.files]);
  $("#scan").onclick = async () => { const r = await post("/api/inbox/scan"); toast(r.length ? r.map(x => x.error ? `${x.file}: ${x.error}` : `${x.file}: ${x.new ? "added" : "already in library"}`).join(" · ") : "Inbox is empty"); render(); };
  VIDEO.addCard($("#vadd"));
  S.onJobsChange = render;
});
function bookCard(b) {
  const s = b.stats || {};
  const busy = b.status === "ingesting" || b.status === "queued";
  return `<div class="card book" onclick="location.hash='#/book/${esc(b.id)}'">
    <div class="t">${esc(b.title)}</div><div class="muted small">${esc(b.author || "")}</div>
    <div class="stats">${b.fmt === "video" ? `<span class="pill">▶ video</span><span><b>${s.duration ? VIDEO.fmt(s.duration) : fmtN(b.pages) + " min"}</b></span><span><b>${fmtN(s.chapters)}</b> sections</span><span><b>${fmtN(s.figures)}</b> frames</span>` : `<span><b>${fmtN(b.pages)}</b> pages</span><span><b>${fmtN(s.chapters)}</b> chapters</span><span><b>${fmtN(s.figures)}</b> figures</span>`}<span><b>${fmtN(s.words)}</b> words</span></div>
    <div class="row small" style="margin-top:auto">${b.status === "ready" ? `<span class="pill ok">ready</span>` : b.status === "failed" ? `<span class="pill bad" title="${esc(b.note)}">failed</span>` : `<span class="pill warn">${esc(b.status)}</span>`}
    ${b.n_analyses ? `<span class="pill ai">${b.n_analyses} readings</span>` : ""}<span class="muted tiny">added ${esc((b.added || "").slice(0, 10))}</span></div>
    ${busy ? `<div class="bar"><i style="width:30%"></i></div>` : ""}</div>`;
}
async function upload(files) {
  for (const f of files) {
    toast(`Uploading ${f.name}…`, 60000);
    try {
      const r = await fetch(BASE + "/api/upload", { method: "POST", headers: authHeaders({ "X-Filename": encodeURIComponent(f.name) }), body: f }).then(r => r.json());
      if (r.error) throw new Error(r.error);
      toast(r.new ? `${f.name} added; reading it now` : `${f.name} is already in the library`);
    } catch (e) { toast(`${f.name}: ${e.message}`, 8000); }
  }
  render();
}

// ------------------------------------------------------------ book overview
route("book", async id => {
  const b = await api("/api/book/" + encodeURIComponent(id));
  const s = b.stats || {};
  const lensOpts = Object.entries(S.status.lenses).filter(([k]) => !["ask", "connections", "compare"].includes(k)).map(([k, v]) => `<option value="${k}">${esc(v.title)}</option>`).join("");
  app.innerHTML = `
    <div class="row"><div class="grow"><a href="#/library" class="small">← Library</a><h1>${esc(b.title)}</h1>
      <div class="muted">${esc(b.author || "")} · ${esc(b.orig_name)} · <span class="tiny">SHA-256 ${esc(b.sha256.slice(0, 16))}…</span></div></div>
      <a class="btn" href="#/glossary/${esc(b.id)}" title="Terms the book defines, in its own words">Glossary</a><button id="edit">Edit details</button><button id="verify">Verify intact</button>${b.fmt !== "video" ? `<button id="rex" title="Read the book again with the newest text extraction; your links, notes and AI readings move with it">Re-extract text</button>` : ""}</div>
    ${VIDEO.bookInfo(b)}
    <div class="stats" style="margin:10px 0 16px"><span><b>${fmtN(b.pages)}</b> ${b.fmt === "video" ? "minutes" : "pages"}</span><span><b>${fmtN(s.chapters)}</b> chapters</span><span><b>${fmtN(s.passages)}</b> passages</span>
      <span><b>${fmtN(s.figures)}</b> figures &amp; tables (${fmtN(s.figures_with_image)} cropped)</span><span><b>${fmtN(s.words)}</b> words</span>
      ${(s.pages_without_text || []).length ? `<span title="Image-only pages: no text layer">${s.pages_without_text.length} pages without text</span>` : ""}<span>status <b>${esc(b.status)}</b></span></div>
    <div class="two">
      <div class="card pane"><h3 style="margin-top:0">Chapters</h3><div class="toc">${tocHtml(b.chapters)}</div></div>
      <div>
        <div class="card"><h2 style="margin:0 0 6px">Whole-book readings</h2>
          <p class="small muted">Run a lens on every chapter in the background (one model at a time; it waits if another job holds the GPU), or on the whole book from its chapter summaries.</p>
          <div class="row"><select id="blens">${lensOpts}</select>
            <label class="small">depth <select id="bdepth"><option>0</option><option selected>1</option><option>2</option><option>3</option></select></label>
            <button id="batch" class="primary">Every chapter</button><button id="whole">Whole book</button><button id="figs">Read all figures (vision)</button></div>
          <div class="hist" style="margin-top:10px">${b.analyses.map(a => `<a href="#/an/${a.id}">${esc(lensTitle(a.lens))} · d${a.depth} · ${esc(a.created.slice(5, 16))}</a>`).join("")}</div></div>
        <div class="card" style="margin-top:14px" id="mindex"></div>
        <div class="card" style="margin-top:14px"><h2 style="margin-top:0">Chapter-to-chapter diff</h2>
          <p class="small muted">Computed, no AI. <b>Novelty</b> = share of a chapter's key terms never seen in earlier chapters. <b>Recap</b> = share of its paragraphs whose words all appeared earlier. High recap with low novelty often means review or filler.</p>
          <div id="diff" class="muted small">computing…</div></div>
        <div class="card" style="margin-top:14px"><h2 style="margin-top:0">Uniqueness against your other books</h2><div id="uniq" class="small muted">computing…</div></div>
      </div>
    </div>`;
  $("#edit").onclick = () => {
    const sh = modal(`<h2>Book details</h2><div class="kv"><label>Title</label><input id="et" value="${esc(b.title)}"><label>Author</label><input id="ea" value="${esc(b.author)}"><label>Tags</label><input id="eg" value="${esc(b.tags || "")}"></div>
      <div class="row" style="margin-top:14px"><button id="arch">Archive (hide)</button><button id="bdel" class="danger">Delete for good</button><span class="grow"></span><button id="ec">Cancel</button><button class="primary" id="es">Save</button></div>`);
    $("#ec", sh).onclick = closeModal;
    $("#es", sh).onclick = async () => { await post("/api/book/" + id, { title: $("#et").value, author: $("#ea").value, tags: $("#eg").value }, "PATCH"); closeModal(); render(); };
    $("#arch", sh).onclick = async () => { if (confirm("Hide this book from the library? Nothing is deleted.")) { await post("/api/book/" + id, { status: "archived" }, "PATCH"); closeModal(); location.hash = "#/library"; } };
    $("#bdel", sh).onclick = () => deleteBook(b);
  };
  if ($("#rex")) $("#rex").onclick = async () => { if (!confirm("Read this book again with the newest text extraction? Your links, notes, highlights and AI readings are moved to the new passages. It runs in the background.")) return; const r = await post(`/api/book/${encodeURIComponent(id)}/reingest`); toast(`Re-extracting (job ${r.job}); see Activity`, 5000); };
  $("#verify").onclick = async () => { const v = (await api("/api/verify"))[id]; toast(v.ok ? `Intact: the original matches its SHA-256, all ${fmtN(v.passages)} passages are indexed, every figure image is present.` : `Problem: ${JSON.stringify(v)}`, 7000); };
  $("#batch").onclick = async () => { const r = await post("/api/batch", { book: id, lens: $("#blens").value, depth: +$("#bdepth").value }); toast(`Queued job ${r.job}: every chapter`); };
  $("#whole").onclick = async () => { const r = await post("/api/lens", { target: "book:" + id, lens: $("#blens").value, depth: +$("#bdepth").value }); toast(`Queued job ${r.job}`); };
  $("#figs").onclick = async () => { if (confirm(`Read ${s.figures_with_image} figures with the vision model? This runs in the background and takes a while.`)) { const r = await post("/api/figures/read", { target: "book:" + id }); toast(`Queued job ${r.job}`); } };
  meaningIndexCard($("#mindex"), id);
  api(`/api/book/${id}/diff`).then(d => {
    $("#diff").innerHTML = `<table class="t"><tr><th>Chapter</th><th>Novelty</th><th>Recap</th><th>First introduces</th></tr>${d.filter(r => r.terms > 5).map(r => `
      <tr><td><a href="#/ch/${esc(r.chapter_id)}">${esc(r.title)}</a></td>
      <td style="white-space:nowrap"><span class="spark" style="width:${Math.round((r.novelty || 0) * 60)}px"></span> ${r.novelty == null ? "–" : (r.novelty * 100).toFixed(1) + "%"}</td>
      <td style="white-space:nowrap">${r.recap_share == null ? "–" : (r.recap_share * 100).toFixed(1) + "%"} <span class="muted tiny">${r.recap_paras}/${r.paras}</span></td>
      <td class="tiny">${r.new_terms.slice(0, 8).map(esc).join(", ")}</td></tr>`).join("")}</table>`;
  });
  api(`/api/unique?book=${id}`).then(u => {
    $("#uniq").innerHTML = !u.computable ? esc(u.reason) : `<p>Compared with ${u.other_books} other book(s). Method: ${esc(u.method)}.</p>
      <h3>Only in this book</h3><div class="chips">${u.only_here.map(t => `<span class="chip" data-t="${esc(t.term)}">${esc(t.term)} · ${t.n}</span>`).join("") || "none"}</div>
      <h3>Shared most with other books</h3><div class="chips">${u.shared.slice(0, 30).map(t => `<span class="chip" data-t="${esc(t.term)}">${esc(t.term)} · ${t.books} book${t.books > 1 ? "s" : ""}</span>`).join("")}</div>`;
    $$("#uniq .chip").forEach(c => c.onclick = () => location.hash = "#/search/" + encodeURIComponent(c.dataset.t));
  });
});
function tocHtml(chs, cur) {
  return chs.map(c => `<a class="l${Math.min(c.level, 3)} ${c.id === cur ? "on" : ""}" href="#/ch/${esc(c.id)}" title="${esc(c.title)}">${c.analyses ? `<span class="badge" title="${c.analyses} AI readings">●${c.analyses}</span>` : ""}${esc(c.title)}</a>`).join("");
}

// ------------------------------------------------------------ chapter reader
route("ch", async cid => {
  const ch = await api("/api/chapter/" + encodeURIComponent(cid));
  const book = await api("/api/book/" + encodeURIComponent(ch.book_id));
  const figsByPage = {}, figByCite = {}, figText = {};
  const paraKeys = new Set(ch.chunks.filter(k => k.kind === "para").map(k => k.key));
  ch.figures.forEach(f => {
    const first = (f.context || "").split(",").find(k => paraKeys.has(k));
    if (first && f.label) (figByCite[first] = figByCite[first] || []).push(f);
    else (figsByPage[f.page] = figsByPage[f.page] || []).push(f);
  });
  ch.chunks.forEach(k => { if (k.kind === "figtext" && k.meta && k.meta.fig) (figText[k.meta.fig] = figText[k.meta.fig] || []).push(k.text); });
  const X = READER.xrefs(ch, book);
  const hasPages = Object.keys(ch.page_size || {}).length > 0;
  let lastPage = null, body = "";
  const placed = new Set();
  const linked = new Set(ch.links.map(l => l.other.ref));
  const heads = [];
  const chNorm = READER.norm(ch.title);
  const flushHeads = () => {
    if (heads.length >= 3 && heads.every(k => !(k.meta || {}).size)) body += `<div class="cap" style="font-family:var(--sans)"><b>In this chapter:</b> ${heads.filter(k => !/^[\divxlc.\s]+$/i.test(k.text)).map(k => `<span id="${esc(k.key)}">${esc(k.text.replace(/^[\u2022\u00b7]\s*/, "").replace(/\n[\u2022\u00b7]\s*/g, " · "))}</span>`).join(" · ")}</div>`;
    else heads.forEach(k => {
      const m = k.meta || {}, lv = m.lv || 4;
      if (lv === 1 && chNorm.includes(READER.norm(k.text))) { body += `<a id="${esc(k.key)}"></a>`; return; }   // already the page title
      body += `<div class="hd l${lv}" id="${esc(k.key)}" role="heading" aria-level="${Math.min(6, lv + 1)}">${m.label ? `<span class="lab">${esc(m.label)}</span>` : ""}${esc(k.text)}</div>`;
    });
    heads.splice(0, heads.length);
  };
  const shown = ch.chunks.filter(k => ["para", "heading", "byline"].includes(k.kind));
  for (const k of shown) {
    if (k.kind !== "heading") flushHeads();
    if (lastPage !== null && k.page !== lastPage) {
      flushHeads(); body += figHtml(figsByPage[lastPage], placed, figText);
      if (hasPages && !ch.video) body += `<div class="pgm"><button class="pgbtn" data-page="${k.page}" title="See page ${k.page} of the original">page ${k.page}</button></div>`;
    }
    lastPage = k.page;
    if (k.kind === "heading") heads.push(k);
    else if (k.kind === "byline") body += `<p class="byline" id="${esc(k.key)}">${esc(k.text)}</p>`;
    else {
      const m = k.meta || {};
      body += `<p class="p${m.list ? " list" : ""}" id="${esc(k.key)}" data-key="${esc(k.key)}">${VIDEO.label(ch, k) || `<span class="k" title="Click to select · ${esc(k.key)}">p${k.page}</span>`}<span class="sim" title="Close in meaning elsewhere">≈</span>${hasPages && (m.bb || []).length ? `<span class="src" title="See this passage on the original page">⧉</span>` : ""}${READER.body(k, X)}</p>`;
      if (figByCite[k.key]) body += figHtml(figByCite[k.key], placed, figText);
    }
  }
  flushHeads();
  body += figHtml(figsByPage[lastPage], placed, figText);
  ch.figures.forEach(f => { if (!placed.has(f.key)) body += figHtml([f], placed, figText); });
  app.innerHTML = `
    <div class="small"><a href="#/library">Library</a> / <a href="#/book/${esc(ch.book_id)}">${esc(ch.book.title)}</a></div>
    <div class="reader fit">
      <div class="pane card toc">${tocHtml(book.chapters, cid)}</div>
      <div>
        <div class="text">
          <h2 class="ch">${esc(ch.title)}</h2>
          <div class="row" id="chtools" style="font-family:var(--sans);margin:-4px 0 8px"><button class="small" id="readch" title="Read this chapter aloud from the first passage (or from a selected one)">🔊 Read aloud</button></div>
          <div class="muted small" style="font-family:var(--sans);margin-bottom:14px">${ch.video ? (() => { const ts = Object.values(ch.times || {}); return ts.length ? `${VIDEO.fmt(Math.min(...ts.map(t => t[0])))}–${VIDEO.fmt(Math.max(...ts.map(t => t[1])))} · ${ts.length} passages · ${ch.figures.length} scene frames · ▶ plays from that passage; click a time to select the passage · <a href="#/talk/${esc(ch.book_id)}">Talk map</a>` : ""; })() : `pages ${ch.page_start}–${ch.page_end} · ${ch.chunks.filter(k => k.kind === "para").length} passages · ${ch.figures.length} figures/tables · click a passage's page number (left margin) to select it`}</div>
          ${ch.children.length ? `<div class="contains small"><b>Contains ${ch.children.length}:</b> ${ch.children.map(c => `<a href="#/ch/${esc(c.id)}" title="${esc(c.title)}">${esc(c.title.length > 70 ? c.title.slice(0, 68).trim() + "…" : c.title)}</a>`).join("")}</div>` : ""}
          ${body || `<p class="muted">No text on these pages.</p>`}
          <div class="row" style="font-family:var(--sans);margin-top:20px">${ch.prev ? `<a href="#/ch/${esc(ch.prev.id)}">← ${esc(ch.prev.title)}</a>` : ""}<span class="grow"></span>${ch.next ? `<a href="#/ch/${esc(ch.next.id)}">${esc(ch.next.title)} →</a>` : ""}</div>
        </div>
      </div>
      <div class="pane right">
        <div class="card" id="lens"></div>
        <div class="card" style="margin-top:12px"><div class="row"><h3 class="grow" style="margin:0">Links</h3><button class="small" id="addlink">+ Link</button><button class="small" id="addthought">+ Thought</button></div>
          <div id="links" class="small" style="margin-top:8px">${linksHtml(ch.links)}</div></div>
        <div class="card" style="margin-top:12px" id="gdefs"></div>
        <div class="card" style="margin-top:12px" id="related"></div>
        <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Key terms <span class="muted tiny">computed · click to make a topic</span></h3>
          <div class="chips">${ch.terms.map(t => `<span class="chip" data-t="${esc(t.term)}" title="${t.n}×">${esc(t.term)}</span>`).join("")}</div></div>
      </div>
    </div>`;
  $$(".p .k").forEach(k => k.onclick = e => { e.stopPropagation(); toggleSel(k.parentElement.dataset.key, k.parentElement); });
  $$(".p .sim").forEach(k => k.onclick = e => { e.stopPropagation(); similarModal(k.parentElement.dataset.key); });
  $$(".p .src").forEach(k => k.onclick = e => { e.stopPropagation(); READER.preview(ch, book, k.parentElement.dataset.key); });
  $$(".pgbtn").forEach(b => b.onclick = () => READER.preview(ch, book, null, +b.dataset.page));
  $$(".xref[data-go]").forEach(a => a.onclick = e => { e.preventDefault(); e.stopPropagation(); const el = document.getElementById(a.dataset.go); if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1900); } });
  relatedCard($("#related"), cid);
  TOOLS.chapterButtons($("#chtools"), ch);
  TOOLS.chapterCard($("#gdefs"), ch);
  TOOLS.trackReading(cid);
  VIDEO.attach(ch);
  NOTES.attach(ch);
  { const on = $(".reader .toc a.on"), pane = on && on.closest(".pane"); if (pane) pane.scrollTop = on.offsetTop - pane.offsetTop - pane.clientHeight / 3; }
  $("#readch").onclick = () => {
    const ps = $$(".text .p, .text .hd");
    ps.forEach(p => { const c = p.cloneNode(true); c.querySelectorAll(".k,.sim,.src,.lk,.play,.pbadge,.psimp,.lab").forEach(x => x.remove()); p.dataset.say = c.textContent.trim(); });
    const startKey = [...S.sel][0], from = Math.max(0, ps.findIndex(p => p.dataset.key === startKey));
    AUDIO.readPassages(ps.slice(from), ch.title);
  };
  $$(".p").forEach(p => { if (S.sel.has(p.dataset.key)) p.classList.add("sel"); if (linked.has(p.dataset.key)) p.insertAdjacentHTML("beforeend", `<span class="lk">● linked</span>`); });
  $$("figure img").forEach(i => i.onclick = () => modal(`<img src="${i.src}" style="max-width:100%">`, true));
  $$("[data-readfig]").forEach(b => b.onclick = async () => { const r = await post("/api/figures/read", { target: b.dataset.readfig, redo: 1 }); toast(`Reading the figure (job ${r.job}); it appears here when done`); b.disabled = true; });
  $$(".chip[data-t]").forEach(c => c.onclick = () => newNode({ kind: "topic", title: c.dataset.t, links: [{ ref: "ch:" + cid, type: "covered_in" }] }));
  $("#addlink").onclick = () => pickRef(async (ref, type, note) => { await post("/api/links", { src: "ch:" + cid, dst: ref, type, note }); render(); });
  $("#addthought").onclick = () => newNode({ kind: "thought", links: [{ ref: "ch:" + cid, type: "related" }] });
  bindLinks($("#links"));
  lensPanel($("#lens"), "ch:" + cid, ch.analyses);
  updateSelbar();
  const flash = sessionStorage.getItem("folio-flash");
  if (flash) { sessionStorage.removeItem("folio-flash"); const el = document.getElementById(flash); if (el) { el.scrollIntoView({ block: "center" }); el.classList.add("flash"); } }
});
function figHtml(figs, placed, figText = {}) {
  if (!figs) return "";
  return figs.filter(f => !placed.has(f.key)).map(f => { placed.add(f.key); return `
    <figure id="${esc(f.key)}">${f.image ? `<img loading="lazy" src="${esc(figUrl(f.image))}" alt="${esc(f.caption || "figure")}">` : `<div class="muted small">(no image crop: the caption is kept as text)</div>`}
      <figcaption>${f.caption ? READER.caption(f.caption) : f.label ? `<span class="muted">${esc(f.label)}</span>` : `<span class="muted">Image on p${f.page} without a caption</span>`} <span class="muted tiny">p${f.page}</span></figcaption>
      ${(figText[f.key] || []).length ? `<details class="ftext"><summary>Words in this ${f.kind === "table" ? "table" : "figure"} (${figText[f.key].length})</summary><div>${figText[f.key].map(t => `<span>${esc(t)}</span>`).join("")}</div></details>` : ""}
      ${f.reading ? `<div class="reading"><span class="pill ai">AI reading · ${esc(f.reading_model)} · ${esc((f.reading_at || "").slice(0, 10))}</span><div class="out">${MD.render(f.reading)}</div></div>` : ""}
      ${f.image ? `<button class="small" data-readfig="${esc(f.key)}" style="margin-top:6px;font-family:var(--sans)">${f.reading ? "Read again" : "Read this figure"} (vision model)</button>` : ""}
    </figure>`; }).join("");
}
function toggleSel(key, el) {
  if (S.sel.has(key)) S.sel.delete(key); else S.sel.add(key);
  if (el) el.classList.toggle("sel", S.sel.has(key));
  updateSelbar();
}
function updateSelbar() {
  const b = $("#selbar");
  if (!S.sel.size) { b.classList.add("hidden"); return; }
  b.classList.remove("hidden");
  b.innerHTML = `<b>${S.sel.size} selected</b><button id="sl">Read with a lens</button><button id="st">Make a thought</button><button id="sf">Make a flashcard</button><button id="sk">Link to…</button><button id="sc">Clear</button>`;
  $("#sl").onclick = () => { const sh = modal(`<h2>Lens on ${S.sel.size} selected passages</h2><div id="sellens"></div>`, true); lensPanel($("#sellens", sh), "sel:" + [...S.sel].join(","), []); };
  $("#st").onclick = () => newNode({ kind: "thought", links: [...S.sel].map(k => ({ ref: k, type: "evidence" })) });
  $("#sf").onclick = () => cardEditor({ keys: [...S.sel] });
  $("#sk").onclick = () => pickRef(async (ref, type, note) => { for (const k of S.sel) await post("/api/links", { src: k, dst: ref, type, note }); toast(`Linked ${S.sel.size} passages`); render(); });
  $("#sc").onclick = () => { S.sel.clear(); $$(".p.sel").forEach(p => p.classList.remove("sel")); updateSelbar(); };
}
function linksHtml(links) {
  if (!links.length) return `<span class="muted">No links yet.</span>`;
  return links.map(l => `<div class="row" style="padding:4px 0;border-bottom:1px solid var(--line)">${kindDot(l.other.kind)}
    <span class="muted tiny">${l.direction === "out" ? "→" : "←"} ${esc(l.type.replace(/_/g, " "))}</span>
    <a class="grow" href="${refHref(l.other.ref)}" data-ref="${esc(l.other.ref)}">${esc(l.other.label)}</a>${originPill(l.origin)}
    <button class="ghost small" data-unlink="${l.id}" title="Remove link (kept in history)">✕</button></div>${l.note ? `<div class="note">${esc(l.note)}</div>` : ""}`).join("");
}
function bindLinks(el) {
  $$("[data-unlink]", el).forEach(b => b.onclick = async () => { await post("/api/links", { id: +b.dataset.unlink }, "DELETE"); render(); });
  $$("a[data-ref]", el).forEach(a => a.onclick = e => { if (refHref(a.dataset.ref) === "#") { e.preventDefault(); goPassage(a.dataset.ref); } });
}
function refHref(ref) {
  if (ref.startsWith("n:")) return "#/topic/" + encodeURIComponent(ref);
  if (ref.startsWith("ch:")) return "#/ch/" + encodeURIComponent(ref.slice(3));
  if (ref.startsWith("book:")) return "#/book/" + encodeURIComponent(ref.slice(5));
  if (ref.startsWith("an:")) return "#/an/" + ref.slice(3);
  if (ref.startsWith("q:")) return "#/ask";
  return "#";
}
async function goPassage(key) {
  const loc = await api("/api/locate?key=" + encodeURIComponent(key)).catch(() => null);
  if (!loc || !loc.chapter_id) return toast("That passage is no longer in the library");
  sessionStorage.setItem("folio-flash", key);
  const h = "#/ch/" + encodeURIComponent(loc.chapter_id);
  if (location.hash === h) render(); else location.hash = h;
}

// ------------------------------------------------------------ lens panel (shared)
function lensPanel(el, target, analyses) {
  const L = S.status.lenses;
  const isTopic = target.startsWith("n:");
  const st = { lens: isTopic ? "compare" : "explain", depth: 1, role: "text", prof: true };
  el.innerHTML = `<h3 style="margin-top:0">Lenses <span class="muted tiny">AI · local model</span></h3>
    <div class="lensgrid">${Object.entries(L).filter(([k]) => k !== "ask" && (k !== "compare" || isTopic || target.startsWith("sel:")) && (k !== "verify" || isTopic)).map(([k, v]) => `<button data-l="${k}" title="${esc(v.desc)}">${esc(v.title)}</button>`).join("")}</div>
    <div class="depth" style="margin-top:10px">Depth <input type="range" min="0" max="3" value="1" class="dp"><b class="dv">1</b><span class="muted tiny dn"></span></div>
    <div class="row small" style="margin-top:6px"><label><input type="radio" name="role-${el.id || "x"}" value="text" checked> standard</label><label title="DeepSeek-R1 14B: slower, thinks before answering"><input type="radio" name="role-${el.id || "x"}" value="reasoning"> reasoning model</label>
      <span class="grow"></span><button class="primary run">Run</button></div>
    <div class="small profrow" style="margin-top:6px"></div>
    <div class="row" style="margin-top:8px"><input class="grow ask" placeholder="Ask your own question about this…"><button class="askb">Ask</button></div>
    <div class="note lensdesc" style="margin-top:8px"></div>
    <div class="hist" style="margin-top:10px"></div>
    <div class="anout" style="margin-top:6px"></div>`;
  const names = ["superficial", "working", "detailed", "expert"];
  const sync = () => {
    $$("[data-l]", el).forEach(b => b.classList.toggle("on", b.dataset.l === st.lens));
    $(".dv", el).textContent = st.depth; $(".dn", el).textContent = names[st.depth];
    $(".lensdesc", el).textContent = L[st.lens].desc + (hasDepth(st.lens) ? "" : " (depth changes Explainer, Summary and Listen only)");
  };
  $$("[data-l]", el).forEach(b => b.onclick = () => { st.lens = b.dataset.l; sync(); });
  $(".dp", el).oninput = e => { st.depth = +e.target.value; sync(); };
  $$("input[type=radio]", el).forEach(r => r.onchange = () => st.role = r.value);
  const run = async (lens, question) => {
    const r = await post("/api/lens", { target, lens, depth: st.depth, role: st.role, question, use_profile: st.prof });
    toast(`Queued: ${L[lens].title}. It runs in the background; keep reading.`);
    waitJob(r.job, el);
  };
  $(".run", el).onclick = () => run(st.lens);
  $(".askb", el).onclick = () => { const q = $(".ask", el).value.trim(); if (q) run("ask", q); };
  $(".ask", el).onkeydown = e => { if (e.key === "Enter") $(".askb", el).click(); };
  el._hist = analyses; el._target = target;
  drawHist(el); sync();
  getProfile().then(p => {
    const d = p.data, on = d.active && p.block;
    if (on) { st.depth = d.default_depth; $(".dp", el).value = st.depth; sync(); }
    $(".profrow", el).innerHTML = on
      ? `<label title="Your profile is added to what the model reads, so the reading leans your way. Untick to compare with a plain reading."><input type="checkbox" class="usep" checked> shape it with <a href="#/profile">How I think</a> v${p.version}</label>`
      : `<span class="muted">No profile yet: <a href="#/profile">set up How I think</a> so readings lean your way.</span>`;
    st.prof = !!on;
    const u = $(".usep", el); if (u) u.onchange = () => st.prof = u.checked;
  });
  if (analyses[0]) showAnalysis(analyses[0].id, $(".anout", el), el);
}
function drawHist(el) {
  $(".hist", el).innerHTML = el._hist.map(a => `<a href="javascript:void 0" data-an="${a.id}">${esc(lensTitle(a.lens))}${hasDepth(a.lens) ? " d" + a.depth : ""} · ${esc((a.created || "").slice(5, 16))}</a>`).join("");
  $$("[data-an]", el).forEach(a => a.onclick = () => showAnalysis(+a.dataset.an, $(".anout", el), el));
}
async function waitJob(jid, el) {
  const out = $(".anout", el);
  out.innerHTML = `<div class="small muted jw">Queued…</div><div class="bar"><i style="width:2%"></i></div>`;
  for (;;) {
    await new Promise(r => setTimeout(r, 2000));
    if (!document.body.contains(out)) return;
    const j = (await api("/api/jobs")).find(x => x.id === jid);
    if (!j) return;
    const jw = $(".jw", out); if (jw) jw.textContent = `${j.status}: ${j.message || ""}`;
    const bar = $(".bar i", out); if (bar) bar.style.width = Math.max(2, Math.round((j.progress || 0) * 100)) + "%";
    if (j.status === "done") { const res = JSON.parse(j.result || "{}"); el._hist = await api("/api/analyses?target=" + encodeURIComponent(el._target)); drawHist(el); if (res.analysis) showAnalysis(res.analysis, out, el); return; }
    if (["failed", "cancelled"].includes(j.status)) { out.innerHTML = `<span class="pill bad">${j.status}</span> <span class="small">${esc(j.message)}</span>`; return; }
  }
}
async function showAnalysis(id, out, el) {
  const a = await api("/api/analysis/" + id);
  if (el) $$("[data-an]", el).forEach(x => x.classList.toggle("on", +x.dataset.an === id));
  const n = a.note || {};
  const tags = n.tags || {};
  const nc = (a.cited || []).length, nm = (a.missing || []).length, nw = (n.weak || []).length;
  out.innerHTML = `<div class="label"><span class="pill ai">AI · ${esc(a.model)}</span><span>${esc(lensTitle(a.lens))}${hasDepth(a.lens) ? " · depth " + a.depth : ""}</span>
      <span>${esc(a.created)}</span><span>${a.secs}s${n.parts > 1 ? ` · read in ${n.parts} parts` : ""}</span>
      <span class="pill ${nm ? "warn" : nc ? "ok" : "warn"}" title="Citations checked against the passages the model was shown">${nc} passages cited${nm ? ` · ${nm} citation(s) not in source` : ""}${!nc && !nm ? " · no citations" : ""}</span>
      ${nw ? `<span class="pill warn" title="Computed check: the sentence's words barely appear in the cited passage. A green 'likely' tag points at the passage that matches best.">${nw} weakly supported</span>` : ""}
      <span class="pill ${n.profile_v ? "manual" : ""}" title="${n.profile_v ? "Your How I think profile was part of what the model read" : "Read without your profile"}">${n.profile_v ? "How I think v" + n.profile_v : "no profile"}</span>
      <a href="#/an/${a.id}">open</a></div>
    ${n.question ? `<div class="note"><b>Q:</b> ${esc(n.question)}</div>` : ""}
    ${a.lens === "research" ? researchHtml(a) : ""}
    <div class="out">${structuredHtml(a) || MD.render(a.output, tags, { weak: n.weak, suggestKeys: n.suggest_keys, pmids: a.lens === "research" ? (n.papers || []).map(p => p.pmid) : null })}</div>
    ${a.lens === "listen" ? `<div class="row" style="margin:6px 0"><button class="primary lis">▶ Listen</button><span class="small muted">read aloud by your PC's voice; change speed and voice in the bar below</span></div>` : ""}
    ${a.structured && ["table", "chart"].includes(a.lens) ? "" : a.structured && a.lens === "practice" ? ((a.structured.steps || []).length ? `<div class="row" style="margin-top:10px"><button class="primary acc">Save as a practice plan</button><span class="small muted">a checklist you tick off day by day, in Practice</span></div>` : "")
      : a.structured && a.lens === "cards" ? `<div class="row" style="margin-top:10px"><button class="primary acc">Add to study deck</button><span class="small muted">cards without a valid citation are left out; edit any card in Study</span></div>`
      : a.structured ? `<div class="row" style="margin-top:10px"><button class="primary acc">Add to map</button><span class="small muted">creates nodes and links marked AI; edit or remove any of them</span></div>` : (a.lens.match(/variables|concepts|connections|cards|flow|table|chart|practice/) ? `<div class="small" style="color:var(--warn)">The model's answer was not valid structured data, so it is shown as text and cannot be added to the map. Run it again.</div>` : "")}
    ${n.reasoning ? `<details style="margin-top:10px"><summary class="small muted">Model's thinking</summary><div class="small muted" style="white-space:pre-wrap">${esc(n.reasoning)}</div></details>` : ""}
    <div class="row" style="margin-top:10px"><button class="small mk">Save as my thought</button><button class="small danger del-an" title="Delete this AI reading for good">Delete reading</button>${a.lens !== "listen" && !["table", "chart", "cards"].includes(a.lens) ? `<button class="small lis2" title="Read this reading aloud">🔊 Read aloud</button>` : ""}</div>
    <div class="fb" style="margin-top:10px"></div>`;
  bindCites(out);
  feedbackRow($(".fb", out), a);
  [".lis", ".lis2"].forEach(c => { const b = $(c, out); if (b) b.onclick = () => AUDIO.readElement($(".out", out), lensTitle(a.lens) + " · " + (n.label || "")); });
  const acc = $(".acc", out);
  if (acc) acc.onclick = async () => { const r = await post(`/api/analysis/${id}/accept`); if (r.plan) { toast(`Saved as a practice plan with ${r.items} steps`); acc.disabled = true; location.hash = "#/plan/" + r.plan; return; } toast(a.lens === "cards" ? `Added ${r.cards} card(s) to the study deck${r.skipped ? `; ${r.skipped} left out (no valid citation or already in the deck)` : ""}` : `Added ${r.nodes} nodes and ${r.links} links to the map`); acc.disabled = true; pollStatus(); };
  $(".del-an", out).onclick = async () => { if (await deleteItem("analysis", id, "AI reading")) { out.innerHTML = `<span class="muted small">Deleted.</span>`; } };
  $(".mk", out).onclick = () => newNode({ kind: "thought", title: `${lensTitle(a.lens)}: ${n.label || a.target_label.label || ""}`.slice(0, 120), body: a.output, links: [{ ref: a.target.startsWith("sel:") ? a.cited[0] : a.target, type: "related" }, ...(a.cited || []).slice(0, 12).map(k => ({ ref: k, type: "evidence" }))].filter(l => l.ref) });
}
function structuredHtml(a) {
  const s = a.structured; if (!s) return "";
  const tags = (a.note || {}).tags || {};
  const c = arr => (arr || []).map(t => tags[t] ? `<span class="cite" data-key="${esc(tags[t])}">${esc(t)}</span>` : `<span class="cite bad">${esc(t)}?</span>`).join(" ");
  if (a.lens === "variables") return `<h3>Variables</h3><table class="t"><tr><th>Variable</th><th>Meaning</th><th>Unit</th><th></th></tr>${(s.variables || []).map(v => `<tr><td><b>${esc(v.name)}</b></td><td>${esc(v.definition)}</td><td>${esc(v.unit)}</td><td>${c(v.cite)}</td></tr>`).join("")}</table>
    <h3>Relations</h3><table class="t"><tr><th>From</th><th>Effect</th><th>To</th><th>When</th><th></th></tr>${(s.relations || []).map(r => `<tr><td>${esc(r.from)}</td><td><b>${esc(r.effect)}</b></td><td>${esc(r.to)}</td><td class="tiny">${esc(r.condition)}</td><td>${c(r.cite)}</td></tr>`).join("")}</table>`;
  if (a.lens === "concepts") return (s.topics || []).map(t => `<div style="margin-bottom:12px"><b>${esc(t.name)}</b> ${c(t.cite)}<div>${esc(t.summary)}</div>
    ${(t.subtopics || []).length ? `<ul>${t.subtopics.map(x => `<li><b>${esc(x.name)}</b>: ${esc(x.summary)} ${c(x.cite)}</li>`).join("")}</ul>` : ""}
    <div class="tiny muted">${(t.prerequisites || []).length ? "needs: " + t.prerequisites.map(esc).join(", ") : ""} ${(t.extensions || []).length ? " · leads to: " + t.extensions.map(esc).join(", ") : ""} ${(t.aliases || []).length ? " · also called: " + t.aliases.map(esc).join(", ") : ""}</div></div>`).join("");
  if (["flow", "table", "chart"].includes(a.lens)) return VIZ.render(a);
  if (a.lens === "practice") return NOTES.practiceHtml(a, c);
  if (a.lens === "cards") return `<ol class="cards">${(s.cards || []).map(x => `<li><b>${esc(x.q)}</b><div>${esc(x.a)} ${c(x.cite)}</div></li>`).join("") || "<li>none</li>"}</ol>`;
  if (a.lens === "connections") return `<h3>Connections to your map</h3><ul>${(s.links || []).map(l => `<li><b>${esc(l.type)}</b> → ${esc(l.node)}: ${esc(l.reason)} ${c(l.cite)}</li>`).join("") || "<li>none</li>"}</ul>
    <h3>Suggested new topics</h3><ul>${(s.new_topics || []).map(t => `<li><b>${esc(t.name)}</b>: ${esc(t.why)}</li>`).join("") || "<li>none</li>"}</ul>`;
  return "";
}
function bindCites(el) {
  $$(".cite[data-key]", el).forEach(c => c.onclick = async () => {
    const lab = await api("/api/label?ref=" + encodeURIComponent(c.dataset.key));
    const sh = modal(`<div class="muted small">${esc(c.dataset.key)}</div><p style="font:16px/1.6 var(--serif)">${esc(lab.text || lab.label)}</p>
      <div class="row"><button class="primary" id="gp">Go to passage</button><button id="cl">Close</button></div>`);
    $("#gp", sh).onclick = () => { closeModal(); goPassage(c.dataset.key); };
    $("#cl", sh).onclick = closeModal;
  });
}

// ------------------------------------------------------------ nodes: create, pick, page
function newNode(pre = {}) {
  const kinds = S.status.node_kinds;
  const sh = modal(`<h2>New ${esc(pre.kind || "thought")}</h2>
    <div class="kv"><label>Kind</label><select id="nk">${kinds.map(k => `<option ${k === (pre.kind || "thought") ? "selected" : ""}>${k}</option>`).join("")}</select>
    <label>Title</label><input id="nt" value="${esc(pre.title || "")}" placeholder="e.g. Negative feedback is the default control mode">
    <label>Notes</label><textarea id="nb" placeholder="Your thinking, viewpoint, question…">${esc(pre.body || "")}</textarea>
    <label>Also called</label><input id="na" placeholder="aliases, comma separated (helps find it across books)"></div>
    ${(pre.links || []).length ? `<p class="small muted">Will be linked to ${pre.links.length} item(s).</p>` : ""}
    <div class="row" style="margin-top:12px"><span class="grow"></span><button id="nc">Cancel</button><button class="primary" id="ns">Create</button></div>`);
  $("#nt", sh).focus();
  $("#nc", sh).onclick = closeModal;
  $("#ns", sh).onclick = async () => {
    const title = $("#nt", sh).value.trim(); if (!title) return toast("Give it a title");
    const r = await post("/api/nodes", { kind: $("#nk", sh).value, title, body: $("#nb", sh).value, meta: { aliases: $("#na", sh).value.split(",").map(s => s.trim()).filter(Boolean) }, links: pre.links || [] });
    if (pre.x != null) await post("/api/node/" + encodeURIComponent(r.id), { x: pre.x, y: pre.y }, "PATCH");
    closeModal(); toast(r.check_job ? "Created · checking it against your books in the background" : "Created"); if (pre.onDone) pre.onDone(r.id); else render();
  };
}
function pickRef(cb, title = "Link to…") {
  const sh = modal(`<h2>${esc(title)}</h2><div class="row"><input id="pq" class="grow" placeholder="Search topics, thoughts, chapters, passages…"><select id="pt">${S.status.link_types.map(t => `<option>${t}</option>`).join("")}</select></div>
    <input id="pn" style="width:100%;margin-top:8px" placeholder="Why are they linked? (optional)">
    <div id="pr" class="list" style="margin-top:10px"></div>
    <div class="row" style="margin-top:10px"><button id="pnew">+ New topic instead</button><span class="grow"></span><button id="pc">Cancel</button></div>`);
  const q = $("#pq", sh); let t;
  const go = async () => {
    const res = await api("/api/find?q=" + encodeURIComponent(q.value));
    $("#pr", sh).innerHTML = res.map(r => `<div class="it" data-ref="${esc(r.ref)}">${kindDot(r.kind)}<b>${esc(r.label.slice(0, 140))}</b> <span class="muted tiny">${esc(r.kind)} ${esc(r.sub || "")}</span></div>`).join("") || `<div class="muted small">Nothing found.</div>`;
    $$(".it", sh).forEach(i => i.onclick = () => { const ty = $("#pt", sh).value, no = $("#pn", sh).value; closeModal(); cb(i.dataset.ref, ty, no); });
  };
  q.oninput = () => { clearTimeout(t); t = setTimeout(go, 220); };
  $("#pc", sh).onclick = closeModal;
  $("#pnew", sh).onclick = () => { const ty = $("#pt", sh).value; newNode({ kind: "topic", title: q.value, onDone: id => cb(id, ty, "") }); };
  q.focus(); go();
}
route("topics", async () => {
  const nodes = await api("/api/nodes");
  const groups = {}; nodes.forEach(n => (groups[n.kind] = groups[n.kind] || []).push(n));
  const order = ["topic", "subtopic", "variable", "viewpoint", "question"];
  app.innerHTML = `<div class="row"><h1 class="grow">Topics &amp; variables</h1><button class="primary" id="nt">+ New topic</button></div>
    <p class="muted small">A topic gathers every passage across your books that uses its name or aliases (computed full-text match), then lets you compare books with a lens. Topics come from you, from key-term chips, or from the "Topics &amp; subtopics" and "Variables" lenses.</p>
    <input id="flt" placeholder="Filter…" style="width:320px;margin-bottom:12px">
    <div class="grid">${order.filter(k => groups[k]).map(k => `<div class="card"><h3 style="margin-top:0">${kindDot(k)}${k}s <span class="muted tiny">${groups[k].length}</span></h3>
      <div class="list">${groups[k].map(n => `<div class="it" data-t="${esc(n.title.toLowerCase())}" onclick="location.hash='#/topic/${encodeURIComponent(n.id)}'">${esc(n.title)} ${originPill(n.origin)} <span class="muted tiny">${n.degree} links</span></div>`).join("")}</div></div>`).join("") || `<p class="muted">No topics yet. Open a chapter and click a key term, or run the "Topics &amp; subtopics" lens and press "Add to map".</p>`}</div>`;
  $("#nt").onclick = () => newNode({ kind: "topic" });
  $("#flt").oninput = e => { const v = e.target.value.toLowerCase(); $$(".it[data-t]").forEach(i => i.style.display = i.dataset.t.includes(v) ? "" : "none"); };
});
route("topic", async nid => {
  const n = await api("/api/node/" + encodeURIComponent(nid));
  const ab = n.across_books;
  app.innerHTML = `<div class="small"><a href="#/topics">Topics</a> · <a href="#/thoughts">Thoughts</a></div>
    <div class="two" style="margin-top:8px"><div>
      <div class="card"><div class="row">${kindDot(n.kind)}<span class="muted small">${esc(n.kind)}</span>${originPill(n.origin)}<span class="grow"></span><button class="small" id="del">Archive</button><button class="small danger" id="ndel">Delete</button></div>
        <input id="tt" value="${esc(n.title)}" style="width:100%;font:600 22px var(--serif);margin:8px 0;border-color:transparent;background:transparent">
        <select id="tk">${S.status.node_kinds.map(k => `<option ${k === n.kind ? "selected" : ""}>${k}</option>`).join("")}</select>
        <textarea id="tb" style="margin-top:8px;min-height:160px" placeholder="Your notes, viewpoint, open questions…">${esc(n.body || "")}</textarea>
        <input id="ta" style="width:100%;margin-top:8px" value="${esc((n.meta.aliases || []).join(", "))}" placeholder="Also called (comma separated)">
        ${n.meta.unit ? `<div class="small muted" style="margin-top:6px">unit: ${esc(n.meta.unit)}</div>` : ""}
        <div class="row" style="margin-top:10px"><span class="muted tiny">updated ${esc(n.updated)} · ${n.revisions.length} earlier version(s) kept</span><span class="grow"></span><button class="primary" id="sv">Save</button></div></div>
      <div class="card" style="margin-top:12px"><div class="row"><h3 class="grow" style="margin:0">Links</h3><button class="small" id="al">+ Link</button></div><div id="links" class="small" style="margin-top:8px">${linksHtml(n.links)}</div></div>
      <div class="card" style="margin-top:12px" id="lens"></div>
    </div><div>
      <div class="card"><h2 style="margin-top:0">Across your books</h2>
      ${ab ? `<p class="small muted">Computed full-text match for <code>${esc(ab.query)}</code> in ${ab.books.length} book(s).</p>
        ${ab.books.map(b => `<h3>${esc(b.title)} <span class="muted tiny">${b.hits} passages</span></h3>${b.passages.map(p => `<p style="font:15px/1.6 var(--serif)"><span class="muted tiny" style="font-family:var(--sans)">${esc(p.chapter || "")} · p${p.page}</span><br>${esc(p.text.slice(0, 600))}${p.text.length > 600 ? "…" : ""} <a href="javascript:void 0" class="small" data-go="${esc(p.key)}">open</a></p>`).join("")}`).join("") || `<p class="muted">No passage uses this name yet. Add aliases.</p>`}` : `<p class="muted small">Thoughts, notes, viewpoints and questions are not matched across books. Link them to passages, chapters or topics instead.</p>`}
      </div></div></div>`;
  $$("[data-go]").forEach(a => a.onclick = () => goPassage(a.dataset.go));
  $("#sv").onclick = async () => { await post("/api/node/" + encodeURIComponent(nid), { title: $("#tt").value, body: $("#tb").value, kind: $("#tk").value, meta: Object.assign(n.meta, { aliases: $("#ta").value.split(",").map(s => s.trim()).filter(Boolean) }) }, "PATCH"); toast("Saved (previous version kept)" + (n.kind.match(/thought|viewpoint|note/) ? " · re-checking it against your books" : "")); render(); };
  $("#del").onclick = async () => { if (confirm("Archive this node? It and its history are kept, just hidden.")) { await post("/api/node/" + encodeURIComponent(nid), {}, "DELETE"); location.hash = "#/topics"; } };
  $("#ndel").onclick = async () => { if (await deleteItem("node", nid, n.kind + " (with its history and links)")) location.hash = "#/topics"; };
  $("#al").onclick = () => pickRef(async (ref, type, note) => { await post("/api/links", { src: nid, dst: ref, type, note }); render(); });
  bindLinks($("#links"));
  lensPanel($("#lens"), nid, n.analyses);
});

// ------------------------------------------------------------ thoughts
route("thoughts", async () => {
  const ns = (await api("/api/nodes")).filter(n => ["thought", "note", "viewpoint", "question"].includes(n.kind));
  app.innerHTML = `<div class="row"><h1 class="grow">Thoughts</h1><label class="small" title="Each sentence of a new or edited thought is checked against your books in the background"><input type="checkbox" id="autock"> check thoughts against my books automatically</label><button class="primary" id="nt">+ New thought</button></div>
    <p class="muted small">Your own thinking: viewpoints, questions, ideas. Link each to passages, chapters, topics or other thoughts. Every edit keeps the previous version. Each thought is checked sentence by sentence against your books (supported, partly, contradicted, not in your books), with the passage shown.</p>
    <div class="grid" id="tgrid">${ns.map(n => `<div class="card book" data-nid="${esc(n.id)}" onclick="location.hash='#/topic/${encodeURIComponent(n.id)}'"><div class="row">${kindDot(n.kind)}<span class="muted tiny">${esc(n.kind)}</span>${originPill(n.origin)}<span class="grow"></span><span class="muted tiny">${n.degree} links</span></div>
      <div class="t">${esc(n.title)}</div><div class="small muted">${esc((n.body || "").slice(0, 220))}</div><div class="muted tiny" style="margin-top:auto">${esc(n.updated)}</div></div>`).join("") || `<p class="muted">No thoughts yet.</p>`}</div>`;
  $("#nt").onclick = () => newNode({ kind: "thought" });
  thoughtBadges($("#tgrid"));
  S.onJobsChange = render;
});

// ------------------------------------------------------------ map
route("map", async () => {
  const kinds = ["topic", "subtopic", "variable", "thought", "viewpoint", "question", "note"];
  app.innerHTML = `<div class="mapwrap"><canvas id="cv"></canvas>
    <div class="maptools"><input id="mh" placeholder="Highlight…" style="width:150px"><button id="ml">Link mode: off</button><button id="mn">+ Node</button><button id="mf">Fit</button><button id="mr">Re-layout</button><button id="msug" aria-expanded="false">More connections ▾</button>
      ${kinds.map(k => `<label>${kindDot(k)}<input type="checkbox" data-k="${k}" checked>${k}</label>`).join("")}<label><input type="checkbox" id="mai" checked> AI items</label>
      <label>${kindDot("chapter")}<input type="checkbox" id="msrc" checked> books &amp; chapters</label><label>${kindDot("passage")}<input type="checkbox" id="mpas"> passages &amp; figures</label></div>
    <div class="mapside card hidden" id="side"></div>
    <div class="mapsug card hidden" id="sug"></div>
    <div class="maplive" id="mlive" title="The map refreshes by itself when anything is added, edited or linked, here or on any other page">● live</div>
    <div class="legend">Drag to move (position is saved) · wheel to zoom · double-click empty space for a new thought · shift-click two nodes (or Link mode) to link · dashed = AI-made · squares = books/chapters</div></div>`;
  let data = await api("/api/graph");
  const m = FolioMap($("#cv"), {
    onSelect: n => showSide(n),
    onOpen: n => { if (refHref(n.id) !== "#") location.hash = refHref(n.id); else goPassage(n.id); },
    onLink: (a, b) => {
      const sh = modal(`<h2>Link</h2><p><b>${esc(a.label)}</b> → <b>${esc(b.label)}</b></p><div class="row"><select id="lt">${S.status.link_types.map(t => `<option>${t}</option>`).join("")}</select><input id="ln" class="grow" placeholder="why (optional)"></div>
        <div class="row" style="margin-top:12px"><span class="grow"></span><button id="lc">Cancel</button><button class="primary" id="lk">Link</button></div>`);
      $("#lc", sh).onclick = closeModal;
      $("#lk", sh).onclick = async () => { await post("/api/links", { src: a.id, dst: b.id, type: $("#lt", sh).value, note: $("#ln", sh).value }); closeModal(); reload(); };
    },
    onCreateAt: (x, y) => newNode({ kind: "thought", x, y, onDone: () => reload() }),
    onMove: n => { if (n.id.startsWith("n:")) post("/api/positions", { positions: [{ id: n.id, x: n.x, y: n.y }] }); }
  });
  S.map = m;
  const filt = (soft) => {
    const on = new Set($$("[data-k]").filter(c => c.checked).map(c => c.dataset.k)); const ai = $("#mai").checked;
    const src = $("#msrc").checked, pas = $("#mpas").checked;
    const keep = data.nodes.filter(n => (n.id.startsWith("n:") ? on.has(n.kind) : ["book", "chapter"].includes(n.kind) ? src : pas) && (ai || !String(n.origin).startsWith("ai")));
    const ids = new Set(keep.map(n => n.id));
    const links = data.links.filter(l => ids.has(l.src) && ids.has(l.dst));
    const used = new Set(); links.forEach(l => { used.add(l.src); used.add(l.dst); });
    m.setData({ nodes: keep.filter(n => n.id.startsWith("n:") || used.has(n.id)), links }, soft);
  };
  let ver = null;
  const reload = async (soft) => {
    data = await api("/api/graph"); filt(soft);
    try { ver = (await api("/api/graph/version")).v; } catch (e) {}
    const lv = $("#mlive"); if (lv) lv.textContent = "● live · updated " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  };
  // live: check every 4 s for any change to nodes or links, from this page or any other
  clearInterval(S.mapTimer);
  S.mapTimer = setInterval(async () => {
    if (!location.hash.startsWith("#/map")) { clearInterval(S.mapTimer); return; }
    if (document.hidden || m.busy()) return;
    try { const v = (await api("/api/graph/version")).v; if (ver !== null && v !== ver) { await reload(true); if (S.mapSel) showSide(S.mapSel, true); if (!$("#sug").classList.contains("hidden")) drawSug(); } else ver = v; }
    catch (e) { const lv = $("#mlive"); if (lv) lv.textContent = "○ offline"; }
  }, 4000);
  reload(); setTimeout(() => m.fit(), 1500);
  $$("[data-k]").forEach(c => c.onchange = () => filt()); ["#mai", "#msrc", "#mpas"].forEach(id => { $(id).onchange = () => filt(); });
  const typeSel = (t, cls) => `<select class="${cls}">${S.status.link_types.map(x => `<option ${x === t ? "selected" : ""}>${x}</option>`).join("")}</select>`;
  // "More connections": computed suggestions across the whole map, each with its evidence
  async function drawSug() {
    const box = $("#sug");
    box.innerHTML = `<div class="row"><h3 class="grow" style="margin:0">More connections</h3><button class="ghost small" id="sgx">✕</button></div><div class="muted small">computing…</div>`;
    $("#sgx", box).onclick = toggleSug;
    const rows = await api("/api/graph/suggest?limit=40");
    box.innerHTML = `<div class="row"><h3 class="grow" style="margin:0">More connections <span class="muted tiny">${rows.length}</span></h3><button class="ghost small" id="sgx">✕</button></div>
      <p class="muted small" style="margin:4px 0 8px">Found by computing, no AI: names mentioned in each other, shared links, chapters that use a term. Pick the ones that are right.</p>
      ${rows.length ? `<div class="sugl">${rows.map((r, i) => `<label class="sugr"><input type="checkbox" data-i="${i}">
        <span class="grow"><b>${esc(r.src_label)}</b> → <b>${esc(r.dst_label)}</b><span class="muted tiny"> ${esc(r.dst_kind)}</span><br><span class="muted tiny">${r.why.map(esc).join(" · ")}</span></span>${typeSel(r.type, "sgt")}</label>`).join("")}</div>
        <div class="row" style="margin-top:8px"><button id="sgall" class="small">Select all</button><span class="grow"></span><button id="sgadd" class="primary small" disabled>Add selected</button></div>`
        : `<div class="muted small">No new connections found. Add notes or link a few things and check again.</div>`}`;
    $("#sgx", box).onclick = toggleSug;
    const boxes = $$("input[data-i]", box), add = $("#sgadd", box);
    const upd = () => { const n = boxes.filter(b => b.checked).length; if (add) { add.disabled = !n; add.textContent = n ? `Add ${n} selected` : "Add selected"; } };
    boxes.forEach(b => b.onchange = upd);
    if ($("#sgall", box)) $("#sgall", box).onclick = () => { boxes.forEach(b => b.checked = true); upd(); };
    if (add) add.onclick = async () => {
      add.disabled = true; let n = 0;
      for (const b of boxes.filter(b => b.checked)) { const r = rows[+b.dataset.i], t = b.closest(".sugr").querySelector(".sgt").value; await post("/api/links", { src: r.src, dst: r.dst, type: t, note: r.why.join("; ") }); n++; }
      toast(`Added ${n} connection${n > 1 ? "s" : ""}`); await reload(true); drawSug();
    };
  }
  function toggleSug() { const box = $("#sug"), open = box.classList.toggle("hidden") === false; $("#msug").setAttribute("aria-expanded", open); if (open) drawSug(); }
  $("#msug").onclick = toggleSug;
  S.mapShow = showSide;
  $("#mh").oninput = e => m.setHighlight(e.target.value);
  let lm = false; $("#ml").onclick = () => { lm = !lm; m.setLinkMode(lm); $("#ml").textContent = "Link mode: " + (lm ? "on" : "off"); };
  $("#mn").onclick = () => newNode({ kind: "topic", onDone: reload });
  $("#mf").onclick = () => m.fit(); $("#mr").onclick = () => m.reheat();
  async function showSide(n, quiet) {
    const side = $("#side");
    S.mapSel = n;
    if (!n) { side.classList.add("hidden"); return; }
    side.classList.remove("hidden");
    const [links, sug] = await Promise.all([api("/api/links?ref=" + encodeURIComponent(n.id)), api("/api/graph/suggest?limit=12&ref=" + encodeURIComponent(n.id)).catch(() => [])]);
    if (quiet && side.contains(document.activeElement) && document.activeElement.tagName === "SELECT") return;   // don't reset a pull-down being used
    const linkedIds = new Set(links.map(l => l.other.ref));
    const others = data.nodes.filter(x => x.id !== n.id && !linkedIds.has(x.id));
    const groups = {}; others.forEach(x => (groups[x.kind] = groups[x.kind] || []).push(x));
    const sugOther = r => r.src === n.id ? { id: r.dst, label: r.dst_label, kind: r.dst_kind } : { id: r.src, label: r.src_label, kind: r.src_kind };
    side.innerHTML = `<div class="row">${kindDot(n.kind)}<span class="muted small">${esc(n.kind)}</span>${originPill(n.origin)}<span class="grow"></span><button class="ghost small" id="sx">✕</button></div>
      <h3>${esc(n.label)}</h3><div class="row"><a href="${refHref(n.id)}" id="so">Open</a><button class="small" id="sl" title="Search every book, chapter and passage">+ Link to anything…</button></div>
      <div class="mconnect"><label class="muted tiny" for="cto">Connect to</label>
        <select id="cto"><option value="">Choose…</option>
          ${sug.length ? `<optgroup label="Suggested (computed)">${sug.map(r => { const o = sugOther(r); return `<option value="${esc(o.id)}" data-type="${esc(r.type)}" title="${esc(r.why.join(" · "))}">${esc(o.label)} · ${esc(r.why[0])}</option>`; }).join("")}</optgroup>` : ""}
          ${Object.entries(groups).sort().map(([k, xs]) => `<optgroup label="${esc(k)}s on the map">${xs.sort((a, b) => a.label.localeCompare(b.label)).map(x => `<option value="${esc(x.id)}">${esc(x.label.slice(0, 80))}</option>`).join("")}</optgroup>`).join("")}
        </select>
        <div class="row">${typeSel("related", "ctype")}<button class="primary small" id="cadd" disabled>Connect</button></div></div>
      <div class="small" style="margin-top:8px">${linksHtml(links)}</div>`;
    $("#sx", side).onclick = () => { side.classList.add("hidden"); S.mapSel = null; };
    const cto = $("#cto", side), cty = $(".ctype", side), cadd = $("#cadd", side);
    cto.onchange = () => { cadd.disabled = !cto.value; const t = cto.selectedOptions[0] && cto.selectedOptions[0].dataset.type; if (t) cty.value = t; };
    cadd.onclick = async () => { cadd.disabled = true; const o = cto.selectedOptions[0]; await post("/api/links", { src: n.id, dst: cto.value, type: cty.value, note: o && o.title ? o.title : "" }); toast(`Connected to ${o ? o.textContent.split(" · ")[0] : "it"}`); await reload(true); showSide(n); };
    $("#sl", side).onclick = () => pickRef(async (ref, type, note) => { await post("/api/links", { src: n.id, dst: ref, type, note }); await reload(); showSide(n); });
    if (refHref(n.id) === "#") $("#so", side).onclick = e => { e.preventDefault(); goPassage(n.id); };
    $$("[data-unlink]", side).forEach(b => b.onclick = async () => { await post("/api/links", { id: +b.dataset.unlink }, "DELETE"); await reload(); showSide(n); });
    $$("a[data-ref]", side).forEach(a => a.onclick = e => { if (refHref(a.dataset.ref) === "#") { e.preventDefault(); goPassage(a.dataset.ref); } });
  }
});

// ------------------------------------------------------------ readings, analysis page, search, activity
route("readings", async () => {
  const rows = await api("/api/analyses");
  app.innerHTML = `<h1>Readings</h1><p class="muted small">Every AI reading ever made. Nothing is overwritten: running a lens again adds a new version.</p>
    <div class="card"><table class="t"><tr><th>When</th><th>Lens</th><th>On</th><th>Model</th><th>Time</th></tr>${rows.map(r => `<tr><td class="tiny">${esc(r.created)}</td><td><a href="#/an/${r.id}">${esc(lensTitle(r.lens))}${hasDepth(r.lens) ? " · d" + r.depth : ""}</a></td><td>${esc(r.target_label)}</td><td class="tiny">${esc(r.model)}</td><td class="tiny">${r.secs}s</td></tr>`).join("") || `<tr><td colspan="5" class="muted">No readings yet.</td></tr>`}</table></div>`;
});
route("an", async id => {
  const a = await api("/api/analysis/" + id);
  app.innerHTML = `<div class="small"><a href="${refHref(a.target)}">← ${esc(a.target_label.label || a.target)}</a></div><h1>${esc(lensTitle(a.lens))}</h1>
    <div class="two"><div class="card"><h3 style="margin-top:0">Versions</h3><div class="hist">${a.history.map(h => `<a class="${h.id === a.id ? "on" : ""}" href="#/an/${h.id}">d${h.depth} · ${esc(h.created.slice(5, 16))}</a>`).join("")}</div>
      <h3>Cited passages</h3><div class="small">${Object.entries(a.cited_passages).map(([k, v]) => `<div style="margin-bottom:6px"><span class="cite" data-key="${esc(k)}">${esc(k.split(":").slice(1).join(":"))}</span> ${esc((v.text || v.label).slice(0, 140))}</div>`).join("") || "<span class='muted'>none</span>"}</div>
      ${(a.missing || []).length ? `<h3>Citations not in the source</h3><div class="small" style="color:var(--bad)">${a.missing.map(esc).join(", ")}</div>` : ""}</div>
    <div class="card" id="one"></div></div>`;
  await showAnalysis(a.id, $("#one"), null);
  bindCites(app.querySelector(".two > .card"));
});
route("search", async q => {
  $("#q").value = q;
  const hits = await api("/api/search?q=" + encodeURIComponent(q));
  const byBook = {}; hits.forEach(h => (byBook[h.book] = byBook[h.book] || []).push(h));
  app.innerHTML = `<div class="row"><h1 class="grow">“${esc(q)}”</h1><button id="mk">Make it a topic</button></div><p class="muted small">${hits.length} passages (best matches first, max 60)</p>
    ${Object.entries(byBook).map(([b, hs]) => `<h2>${esc(b)}</h2><div class="card list">${hs.map(h => `<div class="it hit" data-go="${esc(h.key)}"><div class="muted tiny">${esc(h.chapter)} · p${h.page} · ${esc(h.kind)}</div><div style="font:15px/1.6 var(--serif)">${esc(h.snip).replace(/&lt;(\/?)mark&gt;/g, "<$1mark>")}</div></div>`).join("")}</div>`).join("")}`;
  app.insertAdjacentHTML("beforeend", `<div class="card" id="trend" style="margin-top:14px"></div><p class="small"><a href="#/explore/${encodeURIComponent(q)}">Explore “${esc(q)}” in your books, Wikipedia and recent research →</a></p>
    <h2>Close in meaning <span class="tiny muted">passages the words above may miss</span></h2><div class="card list" id="sem"><span class="muted small">finding…</span></div>
    <p class="small"><a href="#/ask/${encodeURIComponent(q)}">Ask the library about “${esc(q)}” →</a></p>`);
  $$("[data-go]").forEach(i => i.onclick = () => goPassage(i.dataset.go));
  $("#mk").onclick = () => newNode({ kind: "topic", title: q });
  api("/api/term_trend?q=" + encodeURIComponent(q)).then(t => { $("#trend").innerHTML = `<h3 style="margin-top:0">Where it appears through the book <span class="tiny muted">computed · passages per chapter · click a bar</span></h3>` + VIZ.termTrend(t); });
  const kw = new Set(hits.map(h => h.key));
  api("/api/retrieve?k=40&q=" + encodeURIComponent(q)).then(r => {
    const extra = r.hits.filter(h => !kw.has(h.key) && h.sem_rank).slice(0, 15);
    $("#sem").innerHTML = (r.mode !== "hybrid" ? `<div class="small muted" style="padding:8px">${esc(r.note || "meaning search unavailable")}</div>` : "") +
      (extra.map(h => hitRow(h)).join("") || (r.mode === "hybrid" ? `<div class="small muted" style="padding:8px">Nothing beyond the keyword matches.</div>` : ""));
    bindHits($("#sem"));
  });
});
route("activity", async () => {
  const [jobs, ev] = await Promise.all([api("/api/jobs"), api("/api/events?limit=300")]);
  const lensOf = j => { try { return JSON.parse(j.params || "{}").lens || ""; } catch (e) { return ""; } };
  app.innerHTML = `<h1>Activity</h1><p class="muted small">Everything that happened, newest first: the audit trail of adds, ingests, readings, edits and links.</p>
    <div class="card"><h3 style="margin-top:0">Jobs</h3><table class="t"><tr><th>#</th><th>Kind</th><th>Target</th><th>Status</th><th>Progress</th><th>Created</th><th></th></tr>
      ${jobs.map(j => `<tr><td>${j.id}</td><td>${esc(j.kind)}${lensOf(j) ? " · " + esc(lensOf(j)) : ""}</td><td class="tiny">${esc(j.target.slice(0, 60))}</td><td><span class="pill ${j.status === "done" ? "ok" : j.status === "failed" ? "bad" : "warn"}">${esc(j.status)}</span> <span class="tiny muted">${esc(j.message || "")}</span></td>
        <td>${Math.round((j.progress || 0) * 100)}%</td><td class="tiny">${esc(j.created)}</td><td>${["queued", "waiting", "running"].includes(j.status) ? `<button class="small" data-cancel="${j.id}">Cancel</button>` : ""}</td></tr>`).join("")}</table></div>
    <div class="card" style="margin-top:14px"><h3 style="margin-top:0">Events</h3><table class="t">${ev.map(e => `<tr><td class="tiny">${esc(e.ts)}</td><td><b>${esc(e.action)}</b></td><td class="tiny">${esc(e.target)}</td><td class="tiny muted">${esc((e.detail || "").slice(0, 200))}</td></tr>`).join("")}</table></div>`;
  $$("[data-cancel]").forEach(b => b.onclick = async () => { await post(`/api/jobs/${b.dataset.cancel}/cancel`); render(); });
  S.onJobsChange = render;
});

pollStatus().then(render);


// ------------------------------------------------------------ GitHub page: connect to this PC
function showConnect(why) {
  if ($("#connect")) return;
  const d = document.createElement("div"); d.id = "connect"; d.className = "connect";
  d.innerHTML = `<div class="sheet"><h2>Connect to Folio on your PC</h2>
    ${why === "offline" ? `<p>This page couldn't reach the Folio server at <code>${esc(BASE)}</code>. Folio starts when you sign in to Windows. If it isn't running, start <code>E:\\folio\\Start-Folio.cmd</code>, then reload.</p>
      <p class="muted small">The first time, your browser may ask whether this page can reach devices on your local network. Choose Allow.</p>`
      : `<p>Paste the access key. To find it, open <a href="http://127.0.0.1:5095/#/connect">http://127.0.0.1:5095/#/connect</a> on your PC and press "Open the GitHub page", which fills it in for you.</p>`}
    <p><input id="ck" placeholder="access key" style="width:100%" value="${esc(KEY())}"></p>
    <p><button id="cs" class="primary">Save and reload</button> <button id="cr">Retry</button></p>
    <p class="muted small">Books, readings and the AI all stay on your PC. This page only shows them in your browser.</p></div>`;
  document.body.appendChild(d);
  $("#cs", d).onclick = () => { localStorage.setItem("folio-key", $("#ck", d).value.trim()); location.reload(); };
  $("#cr", d).onclick = () => location.reload();
}

route("connect", async () => {
  const PAGE = "https://inzy0.github.io/folio-app/";
  if (!LOCAL) { app.innerHTML = `<div class="card"><h2>Connected</h2><p>This GitHub page is using the Folio server at <code>${esc(BASE)}</code>.</p><p><button id="fk">Forget the access key on this browser</button></p></div>`; $("#fk").onclick = () => { localStorage.removeItem("folio-key"); location.reload(); }; return; }
  const a = await api("/api/access");
  app.innerHTML = `<div class="card"><h2>Open Folio from the GitHub page</h2>
    <p>The GitHub page at <a href="${PAGE}">${PAGE}</a> is the same app. It runs in your browser and talks to the Folio server on this PC, so the books, readings and LM Studio all stay here.</p>
    <p><a class="btn primary" href="${PAGE}#key=${esc(a.key)}" target="_blank" rel="noopener">Open the GitHub page</a> (this passes the access key once; the page then remembers it)</p>
    <p class="muted small">Access key, also in <code>E:\\folio\\library\\access_key.txt</code>: <code>${esc(a.key)}</code>. Pages allowed to connect: ${a.pages.map(esc).join(", ")}. Any other website is refused. To change the key, delete that file and restart Folio.</p></div>`;
});


// ------------------------------------------------------------ How I think
let _prof = null, _profT = 0;
async function getProfile(force) {
  if (force || !_prof || Date.now() - _profT > 30000) { _prof = await api("/api/profile"); _profT = Date.now(); }
  return _prof;
}
async function feedbackRow(el, a) {
  const prev = await api("/api/feedback?analysis=" + a.id).catch(() => []);
  const said = prev.map(f => `<div class="tiny muted">You said <b>${esc(f.verdict)}</b>${f.note ? ": " + esc(f.note) : ""} · ${f.status === "folded" ? "became a lesson" : f.status === "dismissed" ? "dismissed" : `waiting on <a href="#/profile">How I think</a>`}</div>`).join("");
  el.innerHTML = `<div class="fbbox"><div class="small"><b>Teach it:</b> did this reading suit how you think?</div>
    <div class="row" style="margin-top:6px"><button data-v="good">Good</button><button data-v="mixed">Mixed</button><button data-v="off">Off</button>
    <input class="grow fbn" placeholder="What should change? e.g. 'link it to rehab and loading', 'less textbook restating'"></div>${said}</div>`;
  $$("[data-v]", el).forEach(b => b.onclick = async () => {
    await post("/api/feedback", { analysis: a.id, verdict: b.dataset.v, note: $(".fbn", el).value });
    toast("Saved. It waits on How I think until you turn it into a lesson or dismiss it.");
    _prof = null; feedbackRow(el, a);
  });
}
route("profile", async () => {
  const p = await getProfile(true), d = p.data;
  const fb = await api("/api/feedback?status=open");
  const ta = (k, rows, ph) => `<label class="pf"><b>${esc(p.fields[k])}</b><textarea id="pf-${k}" rows="${rows}" placeholder="${esc(ph)}">${esc(Array.isArray(d[k]) ? d[k].join("\n") : d[k])}</textarea></label>`;
  const names = ["superficial", "working", "detailed", "expert"];
  const statRows = Object.entries(p.stats).map(([v, s]) => `<tr><td>${v === "0" ? "no profile" : "v" + v}</td><td>${s.good}</td><td>${s.mixed}</td><td>${s.off}</td></tr>`).join("");
  app.innerHTML = `<div class="card"><h2 style="margin-top:0">How I think</h2>
    <p class="muted">This profile is added to what the local model reads for every lens, so readings lean toward what you read for, the angles you care about and the questions you ask. It shapes emphasis and style only: citations are still checked and outside knowledge is still marked. Every save is kept as a version. Readings show which version shaped them, so you can compare.</p>
    <div class="row"><label><input type="checkbox" id="pf-active" ${d.active ? "checked" : ""}> Use my profile on readings</label>
      <span class="muted small">${p.version ? `Version ${p.version} · saved ${esc((p.created || "").slice(0, 16))}` : "Not saved yet"}</span></div></div>
  <div class="cols2">
   <div class="card">
    ${ta("about", 3, "e.g. Physiotherapy and sports-science background. I know basic anatomy and exercise physiology; newer to biochemistry.")}
    ${ta("goals", 3, "e.g. Understand mechanisms well enough to explain them to athletes and use them in rehab and training decisions.")}
    <p class="tiny muted">One item per line in the boxes below.</p>
    ${ta("want", 4, "Start with the mechanism, then the practical meaning\nConnect it to exercise, loading and recovery\nShow how variables affect each other")}
    ${ta("avoid", 3, "Restating the textbook without explaining\nVague words like 'important' without saying why")}
    ${ta("angles", 3, "Physiotherapist\nStrength coach\nResearcher")}
    ${ta("ask", 4, "What is the mechanism?\nWhat changes it, and by how much?\nHow would I see this in a patient or athlete?\nWhat is the evidence beyond this book?")}
    ${ta("challenge", 3, "Old or simplified numbers\nClaims a newer study may have changed")}
    ${ta("style", 2, "e.g. Plain English, short paragraphs, a small table when comparing, one analogy.")}
    <label class="pf"><b>Default depth</b> <input type="range" id="pf-depth" min="0" max="3" value="${d.default_depth}"> <span id="pf-dn">${d.default_depth} ${names[d.default_depth]}</span></label>
    <details style="margin-top:8px"><summary><b>Per-lens notes</b> <span class="muted small">(only for that kind of reading)</span></summary>
      ${Object.entries(p.lenses).map(([k, t]) => `<label class="pf"><span class="small">${esc(t)}</span><input data-pl="${k}" value="${esc(d.per_lens[k] || "")}" placeholder="e.g. ${k === "viewpoints" ? "always include a physiotherapist and a coach" : k === "questions" ? "make half of them application questions" : "anything extra for this lens"}"></label>`).join("")}
    </details>
    <div class="row" style="margin-top:12px"><input id="pf-note" class="grow" placeholder="What changed? (kept with this version)"><button class="primary" id="pf-save">Save as new version</button></div>
   </div>
   <div>
    <div class="card"><h3 style="margin-top:0">Lessons <span class="muted small">from your feedback</span></h3>
      ${d.lessons.length ? `<ol class="lessons">${d.lessons.map((l, i) => `<li>${esc(l.text)} ${l.from ? `<a class="tiny" href="#/an/${esc(l.from.slice(3))}">from reading</a>` : ""} <button class="tiny ghost" data-rml="${i}" title="Remove (saves a new version)">remove</button></li>`).join("")}</ol>` : `<p class="muted small">None yet. Press Good, Mixed or Off under any reading and say what should change. It shows up below for you to turn into a lesson.</p>`}
    </div>
    <div class="card"><h3 style="margin-top:0">Feedback waiting <span class="muted small">${fb.length}</span></h3>
      ${fb.length ? fb.map(f => `<div class="fbitem" data-f="${f.id}">
        <div class="small"><b>${esc(f.verdict)}</b> on <a href="#/an/${f.analysis_id}">${esc(lensTitle(f.lens))}${f.depth != null && hasDepth(f.lens) ? " d" + f.depth : ""}</a> <span class="muted tiny">${esc((f.created || "").slice(0, 16))}${f.profile_v ? " · was shaped by v" + f.profile_v : " · no profile"}</span></div>
        <textarea rows="2" class="fl" placeholder="Write the lesson as a rule for future readings">${esc(f.note || "")}</textarea>
        <div class="row"><button class="primary small" data-act="all">Add as lesson</button><button class="small" data-act="lens">Only for ${esc(lensTitle(f.lens))}</button><button class="small ghost" data-act="dismiss">Dismiss</button></div></div>`).join("")
      : `<p class="muted small">Nothing waiting.</p>`}
    </div>
    <div class="card"><h3 style="margin-top:0">What the model reads</h3>
      <pre class="pblock">${esc(p.block ? p.block.trim() : "(nothing yet: fill in the profile and save)")}</pre>
      <p class="tiny muted">Per-lens notes are added only for their lens. The block is capped at about 2,400 characters so the book passages still fit.</p></div>
    <div class="card"><h3 style="margin-top:0">Your verdicts by version</h3>
      ${statRows ? `<table class="t"><tr><th>Shaped by</th><th>Good</th><th>Mixed</th><th>Off</th></tr>${statRows}</table><p class="tiny muted">Counts of your own Good, Mixed and Off presses, grouped by the profile version that shaped each reading.</p>` : `<p class="muted small">No verdicts yet.</p>`}</div>
    <div class="card"><h3 style="margin-top:0">Versions</h3>
      ${p.history.length ? `<table class="t">${p.history.map(h => `<tr><td>v${h.id}</td><td class="tiny">${esc((h.created || "").slice(0, 16))}</td><td class="small">${esc(h.note || "")}</td><td>${h.id === p.version ? `<span class="pill ok">current</span>` : `<button class="tiny" data-rv="${h.id}">restore</button>`}</td></tr>`).join("")}</table>` : `<p class="muted small">No versions yet.</p>`}</div>
   </div>
  </div>`;
  $("#pf-depth").oninput = e => $("#pf-dn").textContent = e.target.value + " " + names[+e.target.value];
  const collect = () => {
    const out = { active: $("#pf-active").checked, default_depth: +$("#pf-depth").value, lessons: d.lessons, per_lens: {} };
    Object.keys(p.fields).forEach(k => out[k] = $("#pf-" + k).value);
    $$("[data-pl]").forEach(i => { if (i.value.trim()) out.per_lens[i.dataset.pl] = i.value.trim(); });
    return out;
  };
  const save = async (data, note) => { const r = await post("/api/profile", { data, note }); _prof = null; toast(`Saved as version ${r.version}`); render(); };
  $("#pf-save").onclick = () => save(collect(), $("#pf-note").value.trim() || "edited");
  $("#pf-active").onchange = () => save(Object.assign(collect()), $("#pf-active").checked ? "profile switched on" : "profile switched off");
  $$("[data-rml]").forEach(b => b.onclick = () => { const data = collect(); const [gone] = data.lessons.splice(+b.dataset.rml, 1); data.lessons = [...data.lessons]; save(data, "removed lesson: " + gone.text.slice(0, 60)); });
  $$("[data-rv]").forEach(b => b.onclick = async () => { const v = await api("/api/profile/v" + b.dataset.rv); if (confirm(`Restore version ${b.dataset.rv}? It is saved as a new version; nothing is lost.`)) save(v.data, "restored v" + b.dataset.rv); });
  $$(".fbitem").forEach(it => $$("[data-act]", it).forEach(b => b.onclick = async () => {
    const act = b.dataset.act, lesson = $(".fl", it).value.trim();
    if (act !== "dismiss" && !lesson) return toast("Write the lesson first");
    await post("/api/feedback/" + it.dataset.f, { action: act === "dismiss" ? "dismiss" : "lesson", lesson, lens_only: act === "lens" });
    _prof = null; render();
  }));
});
