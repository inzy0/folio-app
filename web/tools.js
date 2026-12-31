// Folio: Glossary, Quiz, Progress, chapter study pack, reading time. All computed: no AI model involved.
// Uses the helpers defined in app.js ($, $$, api, post, route, esc, toast, fmtN, goPassage, AUDIO…).

const TOOLS = (() => {
  // ---------------------------------------------------------- reading time (only while the chapter is open and the tab visible)
  let beat = null, lastInput = Date.now();
  ["mousemove", "keydown", "scroll", "touchstart"].forEach(ev => addEventListener(ev, () => { lastInput = Date.now(); }, { passive: true }));
  function trackReading(cid) {
    clearInterval(beat);
    const here = "#/ch/" + encodeURIComponent(cid);
    beat = setInterval(() => {
      if (location.hash !== here && decodeURIComponent(location.hash) !== "#/ch/" + cid) return clearInterval(beat);
      const reading = document.visibilityState === "visible" && (Date.now() - lastInput < 180000 || (window.speechSynthesis && speechSynthesis.speaking));
      if (reading) post("/api/reading", { chapter: cid, secs: 30 }).catch(() => {});
    }, 30000);
  }

  async function download(path, fallback) {
    const r = await fetch(BASE + path, { headers: authHeaders() });
    if (!r.ok) return toast("Export failed: " + ((await r.json().catch(() => ({}))).error || r.status));
    const cd = r.headers.get("Content-Disposition") || "", m = cd.match(/filename="([^"]+)"/);
    const u = URL.createObjectURL(await r.blob()), a = document.createElement("a");
    a.href = u; a.download = m ? decodeURIComponent(m[1]) : fallback; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  }

  // ---------------------------------------------------------- reader additions
  async function chapterCard(el, ch) {
    el.innerHTML = `<div class="row"><h3 class="grow" style="margin:0">Defined in this chapter</h3><a class="small" href="#/glossary/${esc(ch.book_id)}">Glossary →</a></div>
      <p class="tiny muted" style="margin:4px 0 8px">The book's own defining sentences, found by pattern (no AI).</p><div id="gdef" class="small muted">finding…</div>`;
    const g = await api(`/api/glossary?book=${encodeURIComponent(ch.book_id)}&chapter=${encodeURIComponent(ch.id)}`).catch(() => null);
    const box = $("#gdef", el);
    if (!box) return;
    const ts = (g && g.terms) || [];
    box.classList.remove("muted");
    box.innerHTML = ts.length ? `<div class="gl-mini">${ts.slice(0, 40).map(t => `<details><summary>${esc(t.term)}${t.abbr ? ` <span class="muted">(${esc(t.abbr)})</span>` : ""}</summary>
        <div class="gq">“${esc(t.sentence)}” <a href="#" data-go="${esc(t.key)}" class="tiny">p${t.page}</a></div></details>`).join("")}</div>
        ${ts.length > 40 ? `<p class="tiny muted">${ts.length - 40} more in the glossary</p>` : ""}`
      : `<span class="muted">No defining sentences found in this chapter.</span>`;
    $$("[data-go]", box).forEach(a => a.onclick = e => { e.preventDefault(); goPassage(a.dataset.go); });
  }
  function chapterButtons(el, ch) {
    el.insertAdjacentHTML("beforeend", `<a class="btn small" href="#/quiz/${esc(ch.id)}" title="Fill-in-the-blank questions from this chapter's own sentences">✎ Quiz me</a>
      <button class="small" id="packch" title="One Markdown file: terms defined here, every reading, your cards and thoughts">⬇ Study pack</button>`);
    $("#packch").onclick = () => download("/api/pack?chapter=" + encodeURIComponent(ch.id), "chapter.md");
  }

  // ---------------------------------------------------------- glossary page
  route("glossary", async bookId => {
    const books = (await api("/api/books")).filter(b => b.status === "ready");
    if (!books.length) { app.innerHTML = `<div class="card"><h2>Glossary</h2><p class="muted">Add a book first.</p></div>`; return; }
    const bid = bookId || books[0].id;
    app.innerHTML = `
      <div class="row"><h1 class="grow">Glossary</h1><select id="gb">${books.map(b => `<option value="${esc(b.id)}" ${b.id === bid ? "selected" : ""}>${esc(b.title)}</option>`).join("")}</select>
        <input id="gs" placeholder="Filter terms or definitions…" style="width:260px"><button id="gre" title="Find the definitions again">Rebuild</button></div>
      <p class="muted small">Every entry is a sentence the book itself wrote to define a term ("… is defined as …", "… is called …", "… refers to …", "… is a …"), found by pattern, not by AI. Each term links to the passage and to the chapter that first uses it. 🔊 reads the definition aloud.</p>
      <div id="gstat" class="stats" style="margin:6px 0 10px"></div><div id="gletters" class="gletters"></div><div id="glist" class="card">loading…</div>`;
    $("#gb").onchange = () => location.hash = "#/glossary/" + encodeURIComponent($("#gb").value);
    $("#gre").onclick = async () => { const r = await post("/api/glossary/build", { book: bid }); toast(`${fmtN(r.terms)} terms found`); load(); };
    let all = [];
    const draw = () => {
      const f = $("#gs").value.trim().toLowerCase();
      const ts = f ? all.filter(t => t.term.includes(f) || t.sentence.toLowerCase().includes(f) || (t.abbr || "").toLowerCase() === f) : all;
      const groups = {};
      ts.forEach(t => (groups[t.term[0].toUpperCase()] = groups[t.term[0].toUpperCase()] || []).push(t));
      const letters = Object.keys(groups).sort();
      $("#gletters").innerHTML = letters.map(l => `<a href="#" data-l="${l}">${l}</a>`).join("");
      $$("#gletters a").forEach(a => a.onclick = e => { e.preventDefault(); document.getElementById("gl-" + a.dataset.l).scrollIntoView({ block: "start" }); });
      $("#glist").innerHTML = ts.length ? letters.map(l => `<h2 id="gl-${l}" class="gl-h">${l}</h2>` + groups[l].map(t => `
        <div class="gl-row"><div class="gl-t">${esc(t.term)}${t.abbr ? ` <span class="muted">(${esc(t.abbr)})</span>` : ""}</div>
          <div class="gl-d">“${esc(t.sentence)}”
            <div class="tiny muted"><a href="#" data-go="${esc(t.key)}">p${t.page} · the passage</a>${t.chapter ? ` · first used in <a href="#/ch/${esc(t.first_chapter)}">${esc(t.chapter)}</a>` : ""}
            ${t.strength === 1 ? ` · <span title="Found as 'X is a …': a description that works as a definition">described</span>` : ""} · <a href="#" data-say="${esc(t.term)}">🔊</a></div></div></div>`).join("")).join("")
        : `<p class="muted">No term matches.</p>`;
      $$("#glist [data-go]").forEach(a => a.onclick = e => { e.preventDefault(); goPassage(a.dataset.go); });
      $$("#glist [data-say]").forEach(a => a.onclick = e => { e.preventDefault(); const r = a.closest(".gl-row"); AUDIO.readElement(r, a.dataset.say); });
      $("#gstat").innerHTML = `<span><b>${fmtN(ts.length)}</b> of ${fmtN(all.length)} terms</span><span><b>${fmtN(all.filter(t => t.strength >= 2).length)}</b> stated as a definition</span><span><b>${fmtN(all.filter(t => t.abbr).length)}</b> with an abbreviation</span>`;
    };
    const load = async () => { const g = await api(`/api/glossary?book=${encodeURIComponent(bid)}`); all = g.terms; draw(); };
    let deb; $("#gs").oninput = () => { clearTimeout(deb); deb = setTimeout(draw, 150); };
    await load();
  });

  // ---------------------------------------------------------- quiz
  route("quiz", async cid => {
    if (!cid) { app.innerHTML = `<div class="card"><h2>Quiz</h2><p class="muted">Open a chapter and press <b>✎ Quiz me</b>.</p></div>`; return; }
    const seed = +(sessionStorage.getItem("folio-quiz-seed") || 0) || undefined;
    sessionStorage.removeItem("folio-quiz-seed");
    const q = await api(`/api/quiz?chapter=${encodeURIComponent(cid)}&n=10${seed ? "&seed=" + seed : ""}`);
    const qs = q.questions;
    app.innerHTML = `<div class="small"><a href="#/ch/${esc(cid)}">← ${esc(q.chapter.title)}</a></div>
      <div class="row"><h1 class="grow">Quiz: ${esc(q.chapter.title)}</h1><button id="again">New questions</button></div>
      <p class="muted small">Each question is a sentence from the chapter with one term blanked out. The other choices are terms the chapter also uses. Nothing is written by AI, so the right answer is always the book's word. Missed questions can become flashcards.</p>
      <div id="qz"></div><div id="qend"></div>`;
    $("#again").onclick = () => { sessionStorage.setItem("folio-quiz-seed", String(Math.floor(Math.random() * 1e9))); render(); };
    if (!qs.length) { $("#qz").innerHTML = `<div class="card"><p class="muted">This chapter has too few terms for a quiz.</p></div>`; return; }
    const res = [];
    $("#qz").innerHTML = qs.map((x, i) => `<div class="card qcard" data-i="${i}"><div class="tiny muted">${i + 1} / ${qs.length}${x.defined ? ` · <span title="The book defines this term">defined term</span>` : ""}</div>
      <div class="qblank">${esc(x.blank).replace("_____", `<span class="qgap">_____</span>`)}</div>
      <div class="qopts">${x.choices.map(c => `<button data-c="${esc(c)}">${esc(c)}</button>`).join("")}</div><div class="qfb tiny"></div></div>`).join("");
    $$(".qcard").forEach(card => {
      const x = qs[+card.dataset.i];
      $$("button", card).forEach(btn => btn.onclick = async () => {
        if (card.dataset.done) return;
        card.dataset.done = 1;
        const ok = btn.dataset.c === x.answer;
        res[+card.dataset.i] = ok;
        $$("button", card).forEach(b => { b.disabled = true; if (b.dataset.c === x.answer) b.classList.add("right"); });
        if (!ok) btn.classList.add("wrong");
        $(".qgap", card).textContent = x.shown;
        $(".qgap", card).classList.add(ok ? "right" : "wrong");
        $(".qfb", card).innerHTML = `${ok ? `<span class="pill ok">right</span>` : `<span class="pill bad">the book says “${esc(x.shown)}”</span>`} <a href="#" data-go="${esc(x.key)}">p${x.page} · read the passage</a>`;
        $("[data-go]", card).onclick = e => { e.preventDefault(); goPassage(x.key); };
        post("/api/quiz/answer", { chapter: cid, key: x.key, term: x.answer, chosen: btn.dataset.c }).catch(() => {});
        if (res.filter(v => v !== undefined).length === qs.length) finish();
      });
    });
    const finish = () => {
      const ok = res.filter(Boolean).length, missed = qs.filter((x, i) => !res[i]);
      $("#qend").innerHTML = `<div class="card"><h2 style="margin-top:0">${ok} of ${qs.length} right</h2>
        ${missed.length ? `<p class="small">Missed: ${missed.map(x => `<b>${esc(x.answer)}</b>`).join(", ")}</p><button class="primary" id="mkc">Make ${missed.length} flashcard${missed.length > 1 ? "s" : ""} from the missed ones</button>` : `<p class="muted">All right. Try <b>New questions</b>, or the next chapter.</p>`}</div>`;
      if (missed.length) $("#mkc").onclick = async () => {
        let n = 0;
        for (const x of missed) { try { await post("/api/cards", { q: x.blank, a: x.shown, keys: [x.key] }); n++; } catch (e) { } }
        toast(`${n} card${n === 1 ? "" : "s"} added to Study${n < missed.length ? `; ${missed.length - n} already in the deck` : ""}`);
        $("#mkc").disabled = true;
      };
      $("#qend").scrollIntoView({ behavior: "smooth" });
    };
  });

  // ---------------------------------------------------------- progress
  route("progress", async () => {
    const p = await api("/api/progress");
    const st = p.study, pct = (a, b) => b ? (100 * a / b).toFixed(1) + "%" : "–";
    const days = [], byDay = Object.fromEntries(p.days.map(d => [d.day, d.secs]));
    for (let i = 29; i >= 0; i--) { const d = new Date(Date.now() - i * 864e5); const k = d.toISOString().slice(0, 10); days.push({ k, m: (byDay[k] || 0) / 60 }); }
    const maxM = Math.max(10, ...days.map(d => d.m)), W = 620, H = 150, bw = (W - 40) / 30;
    const chart = `<svg class="vchart" viewBox="0 0 ${W} ${H + 24}" role="img" aria-label="Minutes read per day, last 30 days">
      <line x1="34" y1="${H}" x2="${W}" y2="${H}" stroke="var(--line)"/><text x="30" y="12" text-anchor="end" class="ax">${Math.round(maxM)}m</text><text x="30" y="${H}" text-anchor="end" class="ax">0</text>
      ${days.map((d, i) => `<rect x="${38 + i * bw}" y="${H - (d.m / maxM) * (H - 8)}" width="${bw - 3}" height="${Math.max(d.m ? 2 : 0, (d.m / maxM) * (H - 8))}" rx="2" fill="var(--accent)"><title>${d.k}: ${d.m.toFixed(1)} min</title></rect>`).join("")}
      ${days.filter((d, i) => i % 5 === 0 || i === 29).map(d => `<text x="${38 + days.indexOf(d) * bw + bw / 2}" y="${H + 16}" text-anchor="middle" class="ax">${d.k.slice(5)}</text>`).join("")}</svg>`;
    const total = days.reduce((a, d) => a + d.m, 0);
    const maxL = Math.max(1, ...p.lenses.map(l => l.n));
    app.innerHTML = `<div class="row"><h1 class="grow">Progress</h1></div>
      <p class="muted small">${esc(p.note)} Everything here is counted from what you did in Folio; no AI.</p>
      <div class="pgrid">
        ${p.books.map(b => `<div class="card"><div class="row"><a class="grow" href="#/book/${esc(b.id)}"><b>${esc(b.title)}</b></a></div>
          <div class="bar" style="margin:10px 0 6px"><i style="width:${b.chapters ? (100 * b.read_1min / b.chapters).toFixed(1) : 0}%"></i></div>
          <div class="stats"><span><b>${b.read_1min}</b> of ${b.chapters} chapters read (${pct(b.read_1min, b.chapters)})</span><span><b>${b.opened}</b> opened</span><span><b>${b.minutes}</b> min</span>
            <span><b>${b.readings}</b> AI readings</span><span>quiz <b>${b.quiz_n ? pct(b.quiz_ok, b.quiz_n) : "–"}</b>${b.quiz_n ? ` of ${b.quiz_n}` : ""}</span></div>
          <div class="row small" style="margin-top:8px"><a href="#/glossary/${esc(b.id)}">Glossary</a></div></div>`).join("")}
      </div>
      <div class="card" style="margin-top:14px"><h3 style="margin-top:0">Reading time, last 30 days <span class="muted tiny">${total.toFixed(1)} min</span></h3>${chart}</div>
      <div class="pgrid" style="margin-top:14px">
        <div class="card"><h3 style="margin-top:0">Pick up where you left off</h3>${p.recent.length ? p.recent.map(r => `<div class="row small"><a class="grow" href="#/ch/${esc(r.chapter_id)}">${esc(r.title)}</a><span class="muted tiny">${esc(r.book.slice(0, 28))} · ${Math.round(r.secs / 60)} min · ${esc(r.last.slice(5, 16))}</span></div>`).join("") : `<p class="muted small">Open a chapter to start; time is counted while you read.</p>`}</div>
        <div class="card"><h3 style="margin-top:0">Weakest quiz chapters</h3>${p.weak.length ? p.weak.map(w => `<div class="row small"><a class="grow" href="#/quiz/${esc(w.chapter_id)}">${esc(w.title || w.chapter_id)}</a><span>${w.ok}/${w.n} <span class="muted tiny">(${pct(w.ok, w.n)})</span></span></div>`).join("") : `<p class="muted small">No quizzes yet: press <b>✎ Quiz me</b> in a chapter.</p>`}</div>
        <div class="card"><h3 style="margin-top:0">Study deck</h3><div class="stats"><span><b>${fmtN(st.due)}</b> due</span><span><b>${fmtN(st.cards)}</b> cards</span><span><b>${fmtN(st.mature)}</b> mature</span><span>recall 30 d <b>${st.recall_30d == null ? "–" : (st.recall_30d * 100).toFixed(1) + "%"}</b></span><span>streak <b>${st.streak_days}</b></span></div><p class="small"><a href="#/study">Open Study →</a></p></div>
        <div class="card"><h3 style="margin-top:0">Readings by lens</h3>${p.lenses.map(l => `<div class="row small"><span style="width:140px">${esc(lensTitle(l.lens))}</span><span class="spark" style="width:${Math.round(160 * l.n / maxL)}px"></span><span class="muted">${l.n}</span></div>`).join("") || `<p class="muted small">None yet.</p>`}
          <p class="small muted" style="margin-bottom:0">Thoughts checked against your books: <b>${p.thoughts_checked}</b> of ${p.thoughts}.</p></div>
      </div>`;
  });

  return { trackReading, chapterCard, chapterButtons, download };
})();
