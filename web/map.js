// Folio mind map: force layout on a canvas, no dependencies.
window.FolioMap = function (canvas, opts) {
  const ctx = canvas.getContext("2d");
  let W = 0, H = 0, dpr = window.devicePixelRatio || 1;
  let nodes = [], links = [], byId = {}, view = { x: 0, y: 0, k: 1 };
  let sel = null, hover = null, linkFrom = null, linkMode = false, drag = null, pan = null, alpha = 1, highlight = "";
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const color = k => css("--k-" + k) || css("--muted");

  function resize() {
    const r = canvas.getBoundingClientRect(); W = r.width; H = r.height;
    canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function setData(d, soft) {
    const old = byId; byId = {};
    let fresh = 0;
    nodes = d.nodes.map((n, i) => {
      const o = old[n.id];
      const a = (i / Math.max(1, d.nodes.length)) * Math.PI * 2, rad = 120 + Math.random() * 160;
      const m = Object.assign({}, n, {
        x: o ? o.x : (n.x ?? Math.cos(a) * rad), y: o ? o.y : (n.y ?? Math.sin(a) * rad),
        vx: 0, vy: 0, pinned: o ? o.pinned : n.x != null, deg: 0
      });
      if (!o) fresh++;
      byId[n.id] = m; return m;
    });
    if (sel) sel = byId[sel.id] || null;
    links = d.links.filter(l => byId[l.src] && byId[l.dst]).map(l => Object.assign({}, l, { s: byId[l.src], t: byId[l.dst] }));
    links.forEach(l => { l.s.deg++; l.t.deg++; });
    alpha = soft ? (fresh ? 0.4 : Math.max(alpha, 0.08)) : 1;   // a live refresh settles gently instead of re-laying out
  }
  function radius(n) { return (n.kind === "book" ? 11 : n.kind === "chapter" ? 8 : n.kind === "passage" || n.kind === "figure" ? 5 : 7) + Math.min(10, Math.sqrt(n.deg) * 1.6); }
  function step() {
    if (alpha < 0.005) return;
    const n = nodes.length;
    for (let i = 0; i < n; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < n; j++) {
        const b = nodes[j]; let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy + 0.01;
        if (d2 > 250000) continue;
        const f = 2200 / d2, d = Math.sqrt(d2); dx /= d; dy /= d;
        a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
      }
    }
    for (const l of links) {
      const dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, d = Math.sqrt(dx * dx + dy * dy) + 0.01;
      const want = 90 + (l.s.kind === "passage" || l.t.kind === "passage" ? -30 : 0), f = (d - want) * 0.02;
      l.s.vx += dx / d * f; l.s.vy += dy / d * f; l.t.vx -= dx / d * f; l.t.vy -= dy / d * f;
    }
    for (const a of nodes) {
      a.vx -= a.x * 0.002; a.vy -= a.y * 0.002;
      if (a.pinned || a === drag) { a.vx = a.vy = 0; continue; }
      a.x += Math.max(-20, Math.min(20, a.vx * alpha)); a.y += Math.max(-20, Math.min(20, a.vy * alpha));
      a.vx *= 0.6; a.vy *= 0.6;
    }
    alpha *= 0.985;
  }
  const toScreen = (x, y) => [(x - view.x) * view.k + W / 2, (y - view.y) * view.k + H / 2];
  const toWorld = (sx, sy) => [(sx - W / 2) / view.k + view.x, (sy - H / 2) / view.k + view.y];
  function draw() {
    ctx.clearRect(0, 0, W, H);
    const muted = css("--muted"), line = css("--line"), text = css("--text"), accent = css("--accent"), ai = css("--ai");
    const focus = sel || hover; const near = new Set();
    if (focus) { near.add(focus.id); links.forEach(l => { if (l.s === focus) near.add(l.t.id); if (l.t === focus) near.add(l.s.id); }); }
    ctx.lineWidth = 1;
    for (const l of links) {
      const [x1, y1] = toScreen(l.s.x, l.s.y), [x2, y2] = toScreen(l.t.x, l.t.y);
      const on = focus && (l.s === focus || l.t === focus);
      ctx.strokeStyle = on ? accent : line; ctx.globalAlpha = focus && !on ? 0.35 : 1;
      ctx.setLineDash(l.origin === "ai" ? [4, 3] : []);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      const ang = Math.atan2(y2 - y1, x2 - x1), r = radius(l.t) * view.k + 2, ax = x2 - Math.cos(ang) * r, ay = y2 - Math.sin(ang) * r;
      ctx.setLineDash([]); ctx.fillStyle = on ? accent : muted;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax - 7 * Math.cos(ang - 0.4), ay - 7 * Math.sin(ang - 0.4)); ctx.lineTo(ax - 7 * Math.cos(ang + 0.4), ay - 7 * Math.sin(ang + 0.4)); ctx.fill();
      if (on || view.k > 1.6) { ctx.font = "11px Segoe UI, sans-serif"; ctx.fillStyle = on ? accent : muted; ctx.fillText(l.type.replace(/_/g, " "), (x1 + x2) / 2 + 3, (y1 + y2) / 2 - 3); }
    }
    ctx.globalAlpha = 1; ctx.setLineDash([]);
    if (linkFrom && opts._mouse) {
      const [x1, y1] = toScreen(linkFrom.x, linkFrom.y); ctx.strokeStyle = accent; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(opts._mouse[0], opts._mouse[1]); ctx.stroke(); ctx.setLineDash([]);
    }
    const hl = highlight.toLowerCase();
    for (const n of nodes) {
      const [x, y] = toScreen(n.x, n.y), r = radius(n) * Math.sqrt(view.k);
      if (x < -50 || y < -50 || x > W + 50 || y > H + 50) continue;
      const dim = (focus && !near.has(n.id)) || (hl && !n.label.toLowerCase().includes(hl));
      ctx.globalAlpha = dim ? 0.3 : 1;
      ctx.fillStyle = color(n.kind);
      ctx.beginPath();
      if (n.kind === "book" || n.kind === "chapter") ctx.rect(x - r, y - r * 0.8, r * 2, r * 1.6); else ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      if (n.origin && n.origin.startsWith("ai")) { ctx.strokeStyle = ai; ctx.lineWidth = 2; ctx.setLineDash([3, 2]); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1; }
      if (n === sel || n === linkFrom) { ctx.strokeStyle = accent; ctx.lineWidth = 3; ctx.stroke(); ctx.lineWidth = 1; }
      if (view.k > 0.75 || n.deg > 3 || near.has(n.id) || n === hover) {
        ctx.font = (n.kind === "topic" || n.kind === "book" ? "600 " : "") + "12px Segoe UI, sans-serif";
        ctx.fillStyle = text; const lab = n.label.length > 42 ? n.label.slice(0, 40) + "…" : n.label;
        ctx.fillText(lab, x + r + 4, y + 4);
      }
    }
    ctx.globalAlpha = 1;
  }
  function loop() { step(); draw(); requestAnimationFrame(loop); }
  function pick(sx, sy) {
    const [x, y] = toWorld(sx, sy);
    let best = null, bd = 1e9;
    for (const n of nodes) { const d = Math.hypot(n.x - x, n.y - y), r = radius(n) + 4 / view.k; if (d < r && d < bd) { best = n; bd = d; } }
    return best;
  }
  const pos = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  canvas.addEventListener("mousedown", e => {
    const [sx, sy] = pos(e), n = pick(sx, sy);
    if (n && !linkMode && !e.shiftKey) { drag = n; drag._moved = false; }
    else if (!n) pan = { sx, sy, vx: view.x, vy: view.y };
    canvas.style.cursor = "grabbing";
  });
  window.addEventListener("mousemove", e => {
    const [sx, sy] = pos(e); opts._mouse = [sx, sy];
    if (drag) { const [x, y] = toWorld(sx, sy); drag.x = x; drag.y = y; drag.pinned = true; drag._moved = true; alpha = Math.max(alpha, 0.3); }
    else if (pan) { view.x = pan.vx - (sx - pan.sx) / view.k; view.y = pan.vy - (sy - pan.sy) / view.k; }
    else if (e.target === canvas) { hover = pick(sx, sy); canvas.style.cursor = hover ? "pointer" : "grab"; }
  });
  window.addEventListener("mouseup", e => {
    if (drag && drag._moved && opts.onMove) opts.onMove(drag);
    const wasDrag = drag && drag._moved; drag = null; pan = null; canvas.style.cursor = "grab";
    if (wasDrag) canvas._skipClick = true;
  });
  canvas.addEventListener("click", e => {
    if (canvas._skipClick) { canvas._skipClick = false; return; }
    const n = pick(...pos(e));
    if ((linkMode || e.shiftKey) && n) {
      if (!linkFrom) { linkFrom = n; return; }
      if (linkFrom !== n && opts.onLink) opts.onLink(linkFrom, n);
      linkFrom = null; return;
    }
    linkFrom = null; sel = n; if (opts.onSelect) opts.onSelect(n);
  });
  canvas.addEventListener("dblclick", e => {
    const [sx, sy] = pos(e); const n = pick(sx, sy);
    if (n) { if (opts.onOpen) opts.onOpen(n); return; }
    if (opts.onCreateAt) opts.onCreateAt(...toWorld(sx, sy));
  });
  canvas.addEventListener("wheel", e => {
    e.preventDefault(); const [sx, sy] = pos(e), [wx, wy] = toWorld(sx, sy);
    view.k = Math.max(0.15, Math.min(4, view.k * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
    view.x = wx - (sx - W / 2) / view.k; view.y = wy - (sy - H / 2) / view.k;
  }, { passive: false });
  window.addEventListener("resize", resize);
  resize(); loop();
  return {
    setData, resize,
    busy() { return !!(drag || pan); },
    setLinkMode(v) { linkMode = v; linkFrom = null; },
    setHighlight(s) { highlight = s || ""; },
    select(id) { sel = byId[id] || null; if (sel) { view.x = sel.x; view.y = sel.y; } },
    reheat() { alpha = 1; nodes.forEach(n => { if (!n._keep) n.pinned = false; }); },
    fit() {
      if (!nodes.length) return; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      nodes.forEach(n => { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); });
      view.x = (x0 + x1) / 2; view.y = (y0 + y1) / 2; view.k = Math.max(0.15, Math.min(2, 0.85 * Math.min(W / (x1 - x0 + 80), H / (y1 - y0 + 80))));
    },
    positions() { return nodes.filter(n => n.id.startsWith("n:")).map(n => ({ id: n.id, x: n.x, y: n.y })); }
  };
};
