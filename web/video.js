// Folio: videos and talks. Player beside the transcript (seek, follow along), add-a-video form, and the Talk map.
// Uses the helpers defined in app.js ($, $$, api, post, route, esc, toast, fmtN, BASE, KEY, LOCAL, figUrl, goPassage…).

const VIDEO = (() => {
  const fmt = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
  const mediaUrl = src => `${BASE}${src}${LOCAL ? "" : "?k=" + encodeURIComponent(KEY())}`;
  let cur = null;                                       // the one live player: {seek(t), onTime(fn), el}

  // ---------------------------------------------------------- player (YouTube embed or the stored file)
  function player(el, meta) {
    const listeners = [];
    const emit = t => listeners.forEach(f => f(t));
    const e = meta && meta.embed;
    if (!e) { el.innerHTML = meta && meta.url ? `<a href="${esc(meta.url)}" target="_blank" rel="noopener">Open the original ↗</a>` : ""; return null; }
    if (e.kind === "youtube") {
      const origin = encodeURIComponent(location.origin);
      el.innerHTML = `<div class="vwrap"><iframe id="ytf" src="https://www.youtube-nocookie.com/embed/${esc(e.id)}?enablejsapi=1&rel=0&modestbranding=1&origin=${origin}" title="Video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
      const f = $("#ytf", el);
      const send = (func, args = []) => f.contentWindow && f.contentWindow.postMessage(JSON.stringify({ event: "command", func, args }), "*");
      const onMsg = ev => {
        if (!/youtube(-nocookie)?\.com$/.test(new URL(ev.origin).hostname)) return;
        let d; try { d = typeof ev.data === "string" ? JSON.parse(ev.data) : ev.data; } catch (_) { return; }
        if (d && d.info && typeof d.info.currentTime === "number") emit(d.info.currentTime);
      };
      addEventListener("message", onMsg);
      f.addEventListener("load", () => f.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*"));
      cur = { el, seek: t => { send("seekTo", [t, true]); send("playVideo"); }, onTime: fn => listeners.push(fn), stop: () => removeEventListener("message", onMsg) };
    } else {
      const tag = e.kind === "audio" ? "audio" : "video";
      el.innerHTML = `<div class="${tag === "video" ? "vwrap" : ""}"><${tag} id="vmed" controls preload="metadata" src="${esc(mediaUrl(e.src))}"></${tag}></div>`;
      const m = $("#vmed", el);
      m.addEventListener("timeupdate", () => emit(m.currentTime));
      cur = { el, seek: t => { m.currentTime = t; m.play().catch(() => {}); }, onTime: fn => listeners.push(fn), stop: () => m.pause() };
    }
    return cur;
  }

  // ---------------------------------------------------------- chapter reader: player on top, timestamps, follow along
  function attach(ch) {
    if (!ch.video) return;
    if (cur && cur.stop) cur.stop();
    const holder = document.createElement("div");
    holder.className = "vplayer";
    holder.innerHTML = `<div id="vp"></div><div class="row tiny muted" style="margin-top:4px"><label><input type="checkbox" id="vfollow" checked> follow along</label>
      <span class="grow"></span><span>${esc(ch.video.transcript || "")}</span>${ch.video.url ? `<a href="${esc(ch.video.url)}" target="_blank" rel="noopener">original ↗</a>` : ""}</div>`;
    const text = $(".reader .text");
    text.classList.add("vid");
    text.parentElement.insertBefore(holder, text);
    const p = player($("#vp", holder), ch.video);
    const spans = Object.entries(ch.times || {}).map(([k, v]) => ({ k, a: v[0], b: v[1] })).sort((x, y) => x.a - y.a);
    $$(".p .play").forEach(b => b.onclick = e => { e.stopPropagation(); const t = ch.times[b.parentElement.dataset.key]; if (p && t) p.seek(Math.max(0, t[0] - 0.5)); });
    if (!p) return;
    let last = null;
    p.onTime(t => {
      const hit = spans.find(s => t >= s.a - 0.3 && t < s.b + 0.3);
      if (!hit || hit.k === last) return;
      last = hit.k;
      $$(".p.now").forEach(x => x.classList.remove("now"));
      const el = document.getElementById(hit.k);
      if (el) { el.classList.add("now"); if ($("#vfollow") && $("#vfollow").checked) el.scrollIntoView({ block: "center", behavior: "smooth" }); }
    });
    const flash = location.hash.match(/[?&]t=(\d+(?:\.\d+)?)/);
    if (flash) setTimeout(() => p.seek(+flash[1]), 1200);
  }
  const label = (ch, k) => ch.times && ch.times[k.key] ? `<span class="k" title="Click to select · ${esc(k.key)}">${fmt(ch.times[k.key][0])}</span><span class="play" title="Play from here">▶</span>` : null;

  // ---------------------------------------------------------- library: add a video
  async function addCard(el) {
    const t = await api("/api/video/tools").catch(() => ({}));
    el.innerHTML = `<div class="row"><b class="grow">Add a video or talk</b><span class="tiny muted">${t.yt_dlp ? "yt-dlp " + esc(t.yt_dlp) : "yt-dlp missing"} · ${t.whisper ? "Whisper ready" : "Whisper not set up"} · ${t.ffmpeg ? "ffmpeg ready" : "ffmpeg missing"}</span></div>
      <form id="vform" class="row" style="margin-top:8px;flex-wrap:wrap">
        <input id="vurl" class="grow" style="min-width:260px" placeholder="Paste a video link (YouTube, Vimeo, a lecture page…)" required>
        <select id="vtr" title="Where the words come from">
          <option value="best">Transcript: best available</option><option value="whisper">Transcript: Whisper on this PC</option><option value="captions">Transcript: captions only (fastest)</option></select>
        <select id="vmodel" title="Whisper model (used only when Whisper transcribes)"><option value="large-v3">Whisper large-v3 (most accurate)</option><option value="medium">Whisper medium</option><option value="small">Whisper small (fastest)</option></select>
        <label class="small"><input type="checkbox" id="vframes" checked> scene frames</label>
        <button class="primary">Add video</button></form>
      <p class="tiny muted" style="margin:6px 0 0">Best available = human captions when the video has them, otherwise Whisper on this PC (GPU when free, else the processor with the small model), otherwise the site's automatic captions. Video files (MP4, MKV, WEBM, MOV, MP3, M4A, WAV…) can be dropped in the box above. Everything stays on this PC; use videos you are allowed to study.</p>`;
    $("#vform", el).onsubmit = async e => {
      e.preventDefault();
      const btn = $("button", e.target); btn.disabled = true; toast("Reading the video's details…", 30000);
      try {
        const r = await post("/api/video", { url: $("#vurl").value.trim(), transcript: $("#vtr").value, model: $("#vmodel").value, frames: $("#vframes").checked });
        toast(r.new ? "Added. Transcribing and splitting into topics in the background." : "That video is already in the library.", 6000);
        render();
      } catch (err) { toast(err.message, 9000); btn.disabled = false; }
    };
  }

  // ---------------------------------------------------------- book page additions
  function bookInfo(b) {
    const v = b.video, s = b.stats || {};
    if (!v) return "";
    return `<div class="card vinfo" style="margin-bottom:14px"><div class="row"><div class="grow">
        <div><b>${fmt(v.duration)}</b> long · ${esc(s.transcript || v.transcript || "transcript pending")} · chapters from ${esc(s.chapters_from || "–")}</div>
        <div class="small muted">${fmtN(s.words)} words · ${fmtN(s.words_per_minute)} words a minute · ${fmtN(s.figures)} scene frames${s.speaker_turns ? ` · ${s.speaker_turns} speaker changes marked in the captions` : ""}${v.license ? " · licence: " + esc(v.license) : ""}${v.upload_date ? " · published " + esc(v.upload_date.slice(0, 4) + "-" + v.upload_date.slice(4, 6) + "-" + v.upload_date.slice(6)) : ""}</div></div>
        <a class="btn primary" href="#/talk/${esc(b.id)}">Talk map</a>${v.url ? `<a class="btn" href="${esc(v.url)}" target="_blank" rel="noopener">Original ↗</a>` : ""}</div></div>`;
  }

  // ---------------------------------------------------------- Talk map
  const PAL = ["#4f7cac", "#c26d3a", "#5a9a68", "#9a5fa8", "#b5953a", "#3f9a9a", "#a8506a", "#6a6fb5"];
  route("talk", async bid => {
    app.innerHTML = `<p class="muted">Building the talk map…</p>`;
    const m = await api("/api/talkmap/" + encodeURIComponent(bid));
    const dur = m.duration || 1, secs = m.sections;
    const th = i => (i == null ? "var(--line)" : PAL[i % PAL.length]);
    const tline = secs.map(s => `<a class="tseg" href="#/ch/${esc(s.id)}" data-t="${s.start}" title="${esc(fmt(s.start))} ${esc(s.title)}" style="left:${(s.start / dur * 100).toFixed(2)}%;width:${(Math.max(0.4, (s.end - s.start) / dur * 100)).toFixed(2)}%;background:${th(s.theme)}"></a>`).join("");
    const nmin = Math.max(1, Math.ceil(dur / 60));
    const maxc = Math.max(1, ...m.terms.flatMap(t => t.per_min));
    const heat = m.terms.map(t => `<div class="hrow"><span class="hlab" title="${t.n}× in the talk">${esc(t.term)}</span><span class="hcells">${t.per_min.map((c, i) => `<i data-t="${i * 60}" title="${esc(t.term)} · minute ${i + 1}: ${c}×" style="opacity:${c ? (0.18 + 0.82 * c / maxc).toFixed(2) : 0.04}"></i>`).join("")}</span></div>`).join("");
    const items = (arr, empty) => arr.length ? arr.map(x => `<div class="it vitem"><a href="javascript:void 0" class="tplay" data-t="${x.t}">${fmt(x.t)}</a> <span>${esc(x.text)}</span> <a class="tiny" href="javascript:void 0" data-go="${esc(x.key)}">passage</a></div>`).join("") : `<p class="muted small">${empty}</p>`;
    app.innerHTML = `
      <div class="small"><a href="#/library">Library</a> / <a href="#/book/${esc(bid)}">${esc(m.title)}</a></div>
      <div class="row"><h1 class="grow">Talk map</h1>
        <select id="tlens"><option value="meaning">What they meant</option><option value="research">Check vs research</option><option value="summary">Summary</option><option value="viewpoints">Viewpoints</option><option value="alternatives">Alternate thoughts</option><option value="cards">Flashcards</option><option value="questions">Questions</option></select>
        <button id="tall" class="primary" title="Runs in the background, one section at a time">Run on every section</button></div>
      <p class="muted small">${esc(m.title)} · ${fmt(dur)} · ${esc(m.video.transcript || "")} · ${secs.length} sections (${esc(m.stats.chapters_from || "")}). Everything on this page is computed from the transcript, no AI; the lens button above adds AI readings per section.</p>
      <div class="talk">
        <div class="tleft">
          <div class="card"><div id="tp"></div></div>
          <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Recurring themes <span class="muted tiny">terms said at least twice in sections that are not next to each other</span></h3>
            ${m.subject.length ? `<p class="small" style="margin:0 0 8px">Main subject, in almost every section: <b>${m.subject.map(esc).join(", ")}</b></p>` : ""}
            ${m.themes.length ? m.themes.map((t, i) => `<div class="it"><span class="tdot" style="background:${th(i)}"></span><b>${esc(t.terms.join(", "))}</b> <span class="muted tiny">${t.mentions} mentions</span><br><span class="small">${t.sections.map(id => { const s = secs.find(x => x.id === id); return s ? `<a href="javascript:void 0" class="tplay" data-t="${s.start}">${fmt(s.start)}</a> ${esc(s.title)}` : ""; }).join(" · ")}</span></div>`).join("") : `<p class="muted small">No term comes back in a later, non-adjacent section.</p>`}</div>
          <div class="card" style="margin-top:12px"><h3 style="margin-top:0">What the speaker flags as important <span class="muted tiny">their own words: "the key point", "in other words", "remember"…</span></h3>${items(m.emphasis, "No emphasis phrases found.")}</div>
          <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Questions they pose</h3>${items(m.questions, "No questions in the transcript.")}</div>
          <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Numbers they state <span class="muted tiny">worth checking</span></h3>${items(m.numbers, "No numbers with units.")}</div>
        </div>
        <div class="tright">
          <div class="card"><h3 style="margin-top:0">Timeline <span class="muted tiny">click a section to open it · colour = theme</span></h3>
            <div class="tline">${tline}</div><div class="row tiny muted"><span>0:00</span><span class="grow"></span><span>${fmt(dur)}</span></div></div>
          <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Sections</h3><table class="t"><tr><th>Start</th><th>Section</th><th title="Words per minute: speaking pace">Pace</th><th>Key terms</th></tr>
            ${secs.map(s => `<tr><td><a href="javascript:void 0" class="tplay" data-t="${s.start}">${fmt(s.start)}</a></td><td><span class="tdot" style="background:${th(s.theme)}"></span><a href="#/ch/${esc(s.id)}">${esc(s.title)}</a></td><td class="tiny">${s.wpm}/min</td><td class="tiny">${s.terms.map(esc).join(", ")}</td></tr>`).join("")}</table></div>
          <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Key terms over time <span class="muted tiny">one cell per minute · click to play</span></h3><div class="heat" style="--n:${nmin}">${heat}</div></div>
        </div>
      </div>`;
    const p = player($("#tp"), m.video);
    $$(".tplay, .hcells i").forEach(a => a.onclick = e => { e.preventDefault(); if (p) p.seek(+a.dataset.t); else toast("No player for this source"); });
    $$("[data-go]").forEach(a => a.onclick = () => goPassage(a.dataset.go));
    $("#tall").onclick = async () => { const r = await post("/api/batch", { book: bid, lens: $("#tlens").value, depth: 1 }); toast(`Queued job ${r.job}: ${$("#tlens").selectedOptions[0].text} on every section`); };
    if (p) { let last = null; p.onTime(t => { const s = secs.find(x => t >= x.start && t < x.end + 1); if (s && s.id !== last) { last = s.id; $$(".tseg.on").forEach(x => x.classList.remove("on")); const el = $(`.tseg[data-t="${s.start}"]`); if (el) el.classList.add("on"); } }); }
  });

  return { fmt, player, attach, label, addCard, bookInfo };
})();
