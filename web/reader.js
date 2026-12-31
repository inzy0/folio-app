// Reader helpers: cross-references, lists, the original-page preview, and deleting for good.
const READER = (() => {
  const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const numKey = n => String(n).replace(/[\s]/g, "").replace(/[\-\u2013:]/g, ".").toLowerCase();
  const REF = /\b(Figures?|Figs?\.?|Tables?|Chapters?)\s+(\d+(?:\s*[.\-\u2013]\s*\d+)*[A-Za-z]?)\b/g;

  // "Figure 1.1", "Table 3-2", "Chapter 4" in the text become links to that figure, table or chapter
  function xrefs(ch, book) {
    const figs = {};
    ch.figures.forEach(f => {
      const m = /^(\w+)\s+(.+)$/.exec(f.label || "");
      if (m) figs[(m[1].toLowerCase().startsWith("tab") ? "t" : "f") + numKey(m[2])] = f.key;
    });
    const chs = {};
    (book.chapters || []).forEach(c => { const m = /^(?:chapter\s+)?(\d+)\b/i.exec(c.title); if (m && !chs[m[1]]) chs[m[1]] = c.id; });
    return text => esc(text).replace(REF, (all, word, num) => {
      const w = word.toLowerCase();
      if (w.startsWith("chap")) {
        const id = chs[num.replace(/\D.*$/, "")];
        return id && id !== ch.id ? `<a class="xref" href="#/ch/${esc(id)}">${all}</a>` : all;
      }
      const key = figs[(w.startsWith("tab") ? "t" : "f") + numKey(num)];
      return key ? `<a class="xref" href="javascript:void 0" data-go="${esc(key)}" title="Go to ${esc(word)} ${esc(num)}">${all}</a>` : all;
    });
  }

  // list items stay one passage; each item on its own line, the marker kept (so highlights line up with the text)
  function body(k, X) {
    if (!(k.meta || {}).list) return X(k.text);
    const lines = k.text.split("\n");
    return lines.map((l, i) => `<span class="li">${X(l)}</span>${i < lines.length - 1 ? "\n" : ""}`).join("");
  }

  function caption(t) {
    const m = /^((?:FIGURE|Figure|FIG\.?|Fig\.?|TABLE|Table|CHART|Chart|BOX|Box|Plate|PLATE)\s*[0-9IVX]+(?:\s*[.\-\u2013:]\s*[0-9]+[A-Za-z]?)*\s*[:.\-\u2013]?)\s*([\s\S]*)$/.exec(t);
    return m ? `<b>${esc(m[1])}</b> ${esc(m[2])}` : esc(t);
  }

  // the original page, with the passage's own boxes marked; every passage of this chapter on the page is clickable
  function preview(ch, book, key, page) {
    const k = key ? ch.chunks.find(x => x.key === key) : null;
    page = page || (k ? ((k.meta.bb || [])[0] || [k.page])[0] : ch.page_start);
    const show = p => {
      const sz = (ch.page_size || {})[p];
      const boxes = [];
      if (sz) ch.chunks.forEach(c => {
        if (!["para", "heading", "byline", "caption"].includes(c.kind)) return;
        (c.meta.bb || []).forEach(b => { if (b[0] === p) boxes.push({ key: c.key, kind: c.kind, on: c.key === key, b }); });
      });
      const pct = (v, d) => (100 * v / d).toFixed(2) + "%";
      const sh = modal(`<div class="row pvbar"><b class="grow">${esc(book.title)} · page ${p}</b>
          <button id="pvp" ${p <= 1 ? "disabled" : ""}>← page ${p - 1}</button><button id="pvn" ${p >= (book.pages || 1e9) ? "disabled" : ""}>page ${p + 1} →</button><button id="pvx">Close</button></div>
        <div class="pagev"><div class="pg"><img src="${esc(pageUrl(ch.book_id, p))}" alt="Page ${p} of the original">
          ${sz ? boxes.map(x => `<i class="${x.on ? "on" : ""} ${x.kind}" data-go="${esc(x.key)}" title="${x.on ? "This passage" : "Go to this passage"}" style="left:${pct(x.b[1], sz[0])};top:${pct(x.b[2], sz[1])};width:${pct(x.b[3] - x.b[1], sz[0])};height:${pct(x.b[4] - x.b[2], sz[1])}"></i>`).join("") : ""}</div></div>
        <div class="muted small">The page as printed in the original file. ${boxes.length ? "Outlined: text Folio took from this page for this chapter; click one to jump to it." : "This page is outside the chapter you are reading."}</div>`, true);
      $("#pvx", sh).onclick = closeModal;
      $("#pvp", sh).onclick = () => show(p - 1);
      $("#pvn", sh).onclick = () => show(p + 1);
      sh.querySelectorAll(".pagev i[data-go]").forEach(i => i.onclick = () => {
        closeModal();
        const el = document.getElementById(i.dataset.go);
        if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1900); }
      });
      const on = $(".pagev i.on", sh);
      if (on) setTimeout(() => on.scrollIntoView({ block: "center" }), 60);
    };
    show(page);
  }
  return { norm, xrefs, body, caption, preview };
})();

// ------------------------------------------------------------ delete for good
async function deleteBook(b) {
  const sh = modal(`<h2>Delete “${esc(b.title)}” for good?</h2>
    <p>This removes the book and everything Folio made from it: its stored copy, passages, figures, search and meaning index, glossary,
    AI readings of it, your highlights and notes on it, its flashcards, quiz answers and reading time, and links into it.
    Your own thoughts and topics stay; only their links to this book go. It cannot be undone. <b>Archive</b> only hides a book.</p>
    <p>Type <b>delete</b> to confirm: <input id="dcf" autocomplete="off" style="width:120px"></p>
    <div class="row"><span class="grow"></span><button id="dcn">Cancel</button><button id="dok" class="danger" disabled>Delete for good</button></div>`);
  const inp = $("#dcf", sh), ok = $("#dok", sh);
  inp.oninput = () => { ok.disabled = inp.value.trim().toLowerCase() !== "delete"; };
  inp.focus();
  $("#dcn", sh).onclick = closeModal;
  ok.onclick = async () => {
    ok.disabled = true;
    try {
      const r = await post("/api/delete", { kind: "book", id: b.id, confirm: b.id });
      closeModal();
      const n = Object.values(r.removed || {}).filter(v => typeof v === "number").reduce((a, v) => a + v, 0);
      toast(`Deleted “${r.title}” (${n.toLocaleString()} stored items removed)`, 6000);
      location.hash = "#/library";
    } catch (e) { toast("Not deleted: " + e.message, 7000); ok.disabled = false; }
  };
}
async function deleteItem(kind, id, what) {
  if (!confirm(`Delete this ${what || kind} for good? This cannot be undone.`)) return false;
  try { await post("/api/delete", { kind, id }); toast(`Deleted the ${what || kind}`); return true; }
  catch (e) { toast("Not deleted: " + e.message, 6000); return false; }
}

// ------------------------------------------------------------ archive: restore or delete for good
route("trash", async () => {
  const a = await api("/api/archived");
  const sec = (title, kind, rows, label, sub) => `<div class="card" style="margin-top:12px"><h3 style="margin-top:0">${title} <span class="muted tiny">${rows.length}</span></h3>
    ${rows.length ? rows.map(r => `<div class="row trow"><div class="grow"><div>${esc(label(r))}</div>${sub ? `<div class="muted tiny">${esc(sub(r))}</div>` : ""}</div>
      <button class="small" data-restore="${kind}" data-id="${esc(r.id)}">Restore</button><button class="small danger" data-del="${kind}" data-id="${esc(r.id)}">Delete for good</button></div>`).join("") : `<div class="muted small">Nothing here.</div>`}</div>`;
  app.innerHTML = `<h1>Archive</h1><p class="muted">Things you archived are hidden everywhere else but kept here. Restore them, or delete them for good.</p>
    ${sec("Books", "book", a.books, r => r.title, r => `${r.fmt}${r.pages ? " · " + r.pages + " pages" : ""} · added ${String(r.added || "").slice(0, 10)}`)}
    ${sec("Thoughts and topics", "node", a.nodes, r => r.title, r => r.kind)}
    ${sec("Flashcards", "card", a.cards, r => r.q)}
    ${sec("Notes and highlights", "annotation", a.notes, r => r.note || r.quote || "(highlight)", r => r.kind)}
    ${sec("Attachments", "attachment", a.attachments, r => r.name)}
    ${sec("Practice plans", "plan", a.plans, r => r.title)}`;
  $$("[data-restore]").forEach(b => b.onclick = async () => { await post("/api/restore", { kind: b.dataset.restore, id: b.dataset.id }); toast("Restored"); render(); });
  $$("[data-del]").forEach(b => b.onclick = async () => {
    const k = b.dataset.del, id = b.dataset.id;
    if (k === "book") return deleteBook(a.books.find(x => x.id === id));
    if (await deleteItem(k, id, { node: "item", annotation: "note" }[k])) render();
  });
});
