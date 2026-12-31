// Folio audio mode: reads any reading or chapter aloud with the voices built into the browser / Windows
// (Web Speech API: free, unlimited, no upload). Sentence by sentence, with the current paragraph highlighted,
// play / pause / back / forward, speed and voice remembered. Citation keys are shown but never spoken.
window.AUDIO = (function () {
  const synth = window.speechSynthesis;
  const st = { items: [], i: 0, playing: false, el: null, onEnd: null, token: 0 };
  const pref = { rate: +(localStorage.getItem("folio-rate") || 1), voice: localStorage.getItem("folio-voice") || "" };

  const supported = () => !!synth && typeof SpeechSynthesisUtterance !== "undefined";
  function voices() {
    const vs = (synth && synth.getVoices()) || [];
    return vs.filter(v => /^en/i.test(v.lang)).sort((a, b) => score(b) - score(a));
  }
  const score = v => (/natural|neural|online/i.test(v.name) ? 4 : 0) + (v.localService ? 1 : 0) + (/en-(GB|US)/i.test(v.lang) ? 1 : 0);
  function pickVoice() { const vs = voices(); return vs.find(v => v.name === pref.voice) || vs[0] || null; }

  // Speech text: drop citation keys, PMIDs, markdown and "(outside the book)" tags; spell out a few symbols.
  function speakable(t) {
    return String(t || "")
      .replace(/\[((?:[A-Z]:)?p\d+:(?:fig)?\d+(?:\s*[,;]\s*(?:[A-Z]:)?p\d+:(?:fig)?\d+)*)\]/g, "")
      .replace(/\[(?:\s*PMID:?\s*\d+\s*[,;]?)+\]/gi, "")
      .replace(/\(outside the book\)/gi, "")
      .replace(/[*_#`>|]/g, " ").replace(/→/g, " leads to ").replace(/↑/g, " increases ").replace(/↓/g, " decreases ")
      .replace(/(\d)\s*mm\s*Hg/gi, "$1 millimetres of mercury").replace(/\bvs\.?\b/gi, "versus").replace(/\be\.g\./gi, "for example")
      .replace(/\bi\.e\./gi, "that is").replace(/%/g, " percent").replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();
  }
  function sentences(t) {
    return String(t).split(/(?<=[.!?])\s+(?=[A-Z0-9“"(])/).map(s => s.trim()).filter(s => speakable(s).length > 1);
  }

  function stop() { st.token++; st.playing = false; if (synth) synth.cancel(); mark(-1); draw(); }
  function mark(i) {
    (st.items || []).forEach((it, k) => { if (it.node) it.node.classList.toggle("speaking", k === i); });
    const it = st.items[i];
    if (it && it.node) it.node.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  function playFrom(i) {
    if (!supported()) return;
    const tok = ++st.token;
    synth.cancel();
    st.i = Math.max(0, Math.min(i, st.items.length - 1));
    st.playing = true; draw();
    const next = () => {
      if (tok !== st.token) return;
      if (st.i >= st.items.length) { st.playing = false; mark(-1); draw(); if (st.onEnd) st.onEnd(); return; }
      const it = st.items[st.i];
      const u = new SpeechSynthesisUtterance(speakable(it.text));
      const v = pickVoice(); if (v) { u.voice = v; u.lang = v.lang; }
      u.rate = pref.rate;
      u.onend = () => { if (tok !== st.token) return; st.fails = 0; st.i++; next(); };
      u.onerror = ev => {
        if (tok !== st.token || (ev && ev.error === "interrupted") || (ev && ev.error === "canceled")) return;
        st.fails = (st.fails || 0) + 1;
        if (st.fails >= 3) { st.playing = false; st.fails = 0; draw(); if (window.toast) toast("This browser could not speak (no working voice). Try Edge or Chrome on Windows."); return; }
        st.i++; setTimeout(next, 50);
      };
      mark(st.i); draw();
      synth.speak(u);
    };
    next();
  }
  function toggle() {
    if (!st.items.length) return;
    if (st.playing) { st.token++; synth.cancel(); st.playing = false; draw(); }
    else playFrom(st.i >= st.items.length ? 0 : st.i);
  }

  // The bar: one per page, fixed at the bottom.
  function bar() {
    let b = document.getElementById("audiobar");
    if (!b) { b = document.createElement("div"); b.id = "audiobar"; b.className = "audiobar hidden"; document.body.appendChild(b); }
    return b;
  }
  function draw() {
    const b = bar();
    if (!st.items.length) { b.classList.add("hidden"); return; }
    b.classList.remove("hidden");
    const vs = voices();
    b.innerHTML = `<span class="tiny">🔊 ${st.title ? MD.esc(st.title.slice(0, 50)) : "Listening"}</span>
      <button data-a="back" title="Previous sentence">⏮</button><button data-a="play" class="primary" title="Play / pause (k)">${st.playing ? "⏸" : "▶"}</button><button data-a="fwd" title="Next sentence">⏭</button>
      <span class="tiny">${Math.min(st.i + 1, st.items.length)} / ${st.items.length}</span>
      <select data-a="rate" title="Speed">${[0.75, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2].map(r => `<option ${r === pref.rate ? "selected" : ""} value="${r}">${r}×</option>`).join("")}</select>
      <select data-a="voice" title="Voice (from this PC / browser)" style="max-width:180px">${vs.map(v => `<option ${pickVoice() && v.name === pickVoice().name ? "selected" : ""}>${MD.esc(v.name)}</option>`).join("") || "<option>default voice</option>"}</select>
      <button data-a="close" class="ghost" title="Stop">✕</button>`;
    b.querySelector('[data-a=back]').onclick = () => playFrom(st.i - 1);
    b.querySelector('[data-a=fwd]').onclick = () => playFrom(st.i + 1);
    b.querySelector('[data-a=play]').onclick = toggle;
    b.querySelector('[data-a=close]').onclick = () => { stop(); st.items = []; draw(); };
    b.querySelector('[data-a=rate]').onchange = ev => { pref.rate = +ev.target.value; localStorage.setItem("folio-rate", pref.rate); if (st.playing) playFrom(st.i); };
    b.querySelector('[data-a=voice]').onchange = ev => { pref.voice = ev.target.value; localStorage.setItem("folio-voice", pref.voice); if (st.playing) playFrom(st.i); };
  }

  // Read the rendered text inside `el`: each paragraph / list item becomes sentences wrapped in spans to highlight.
  function readElement(el, title) {
    if (!supported()) { alert("This browser has no speech voices."); return; }
    stop();
    const items = [];
    el.querySelectorAll("p, li, h2, h3, h4, .fq, .fa").forEach(node => {
      if (node.closest(".label, details, .hist") || node.querySelector("p, li")) return;
      const parts = sentences(node.textContent);
      if (!parts.length) return;
      parts.forEach(p => items.push({ text: p, node }));   // highlight the paragraph; its markup (citations) stays intact
    });
    st.items = items; st.title = title || ""; st.i = 0;
    playFrom(0);
  }
  function readPassages(nodes, title) {
    if (!supported()) { alert("This browser has no speech voices."); return; }
    stop();
    st.items = nodes.map(n => ({ text: n.dataset.say || n.textContent, node: n })); st.title = title || ""; st.i = 0;
    playFrom(0);
  }
  document.addEventListener("keydown", ev => {
    if (ev.key === "k" && st.items.length && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) toggle();
  });
  window.addEventListener("hashchange", () => { if (st.items.length) { stop(); st.items = []; draw(); } });
  if (synth) synth.onvoiceschanged = () => { if (st.items.length) draw(); };
  return { readElement, readPassages, stop, speakable, supported, voices };
})();
