// Folio visuals: flowcharts, tables and charts from the Flowchart / Table / Chart lenses, and computed charts.
// Plain HTML + SVG, no library: works offline and on the GitHub page. Items that failed the computed check
// (value not written in the cited passage, step with weak support) are drawn hollow / flagged, never hidden.
window.VIZ = (function () {
  const e = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const PAL = ["var(--accent)", "var(--accent2)", "var(--ok)", "var(--ai)", "var(--warn)", "var(--k-viewpoint)"];

  function cites(arr, tags) {
    return (arr || []).map(t => tags[t] ? `<span class="cite" data-key="${e(tags[t])}">${e(t)}</span>` : `<span class="cite bad" title="Not one of the passages the model was shown">${e(t)}?</span>`).join(" ");
  }
  function checkLine(vc) {
    if (!vc) return "";
    if (vc.values != null) return `<span class="pill ${vc.unverified ? "warn" : "ok"}" title="${e(vc.rule)}">${vc.verified}/${vc.values} values found in their passages</span>`;
    if (vc.rows != null) return `<span class="pill ${vc.rows_flagged ? "warn" : "ok"}" title="${e(vc.rule)}">${vc.rows_ok}/${vc.rows} rows checked${vc.numbers ? ` · ${vc.numbers - vc.numbers_unverified}/${vc.numbers} numbers found` : ""}</span>`;
    if (vc.steps != null) return `<span class="pill ${vc.weak ? "warn" : "ok"}" title="${e(vc.rule)}">${vc.supported}/${vc.steps} steps supported by their passage</span>`;
    return "";
  }

  function flow(s, tags) {
    const steps = (s.steps || []).filter(x => x && x.label);
    if (!steps.length) return `<p class="muted">No steps were found.</p>`;
    return `<div class="vflow">${steps.map((st, i) => `
      <div class="vstep ${st._ok === false ? "weak" : ""}" title="${st._ok === false ? "Weak support: check this step against its passage" : ""}">
        <div class="vn">${i + 1}</div><div><b>${e(st.label)}</b>${st.detail ? `<div class="small">${e(st.detail)}</div>` : ""}<div class="tiny">${cites(st.cite, tags)}</div></div></div>
      ${i < steps.length - 1 ? `<div class="varrow">↓</div>` : ""}`).join("")}
      ${s.cycle ? `<div class="varrow cyc" title="The last step leads back to the first">↺ back to step 1</div>` : ""}</div>`;
  }

  function table(s, tags) {
    const cols = s.columns || [];
    const rows = (s.rows || []).filter(r => r && r.cells);
    if (!rows.length) return `<p class="muted">No rows were found.</p>`;
    return `<div style="overflow:auto"><table class="t vtable"><tr>${cols.map(c => `<th>${e(c)}</th>`).join("")}<th></th></tr>
      ${rows.map(r => `<tr class="${r._ok === false ? "flag" : ""}">${r.cells.map(c => `<td>${e(c)}</td>`).join("")}<td class="tiny">${cites(r.cite, tags)}${r._autocite ? ` <span class="pill" title="Folio found the passage that states every number in this row">source found by Folio</span>` : ""}${(r._missing || []).length ? `<div class="flagtxt" title="These numbers are not written in the cited passage(s)">not in source: ${r._missing.map(e).join(", ")}</div>` : r._ok === false ? `<div class="flagtxt">no valid citation</div>` : ""}</td></tr>`).join("")}</table></div>`;
  }

  // ---- chart: bar (categories) or line (ordered x). Unverified values are drawn hollow with a dashed outline.
  function chart(s, tags) {
    const series = (s.series || []).filter(x => (x.points || []).length);
    if (!series.length) return `<p class="muted">${e(s.explanation || "The passages contain no numbers to chart.")}</p>`;
    const xs = [];
    series.forEach(se => se.points.forEach(p => { const k = String(p.x); if (!xs.includes(k)) xs.push(k); }));
    const lohi = p => Array.isArray(p.y) ? [+p.y[0], +p.y[p.y.length - 1]] : [+p.y, +p.y];
    const ys = series.flatMap(se => se.points.flatMap(lohi)).filter(v => isFinite(v));
    if (!ys.length) return `<p class="muted">No numeric values.</p>`;
    const lo = Math.min(0, ...ys), hi = Math.max(...ys) * 1.12 || 1;
    const W = 640, H = 320, L = 56, R = 16, T = 16, B = 62;
    const pw = W - L - R, ph = H - T - B;
    const yv = v => T + ph - (v - lo) / (hi - lo) * ph;
    const ticks = niceTicks(lo, hi, 5);
    const line = s.kind === "line";
    const bw = pw / xs.length, gw = Math.min(46, bw * 0.8 / series.length);
    let g = ticks.map(t => `<line x1="${L}" x2="${W - R}" y1="${yv(t)}" y2="${yv(t)}" class="grid"/><text x="${L - 6}" y="${yv(t) + 4}" text-anchor="end" class="ax">${fmt(t)}</text>`).join("");
    g += xs.map((x, i) => `<text x="${L + bw * (i + 0.5)}" y="${H - B + 16}" text-anchor="middle" class="ax">${e(x.length > 14 ? x.slice(0, 13) + "…" : x)}</text>`).join("");
    series.forEach((se, si) => {
      const col = PAL[si % PAL.length];
      const pts = se.points.map(p => ({ ...p, i: xs.indexOf(String(p.x)), lo: lohi(p)[0], v: lohi(p)[1], range: Array.isArray(p.y) && p.y.length > 1 && +p.y[0] !== +p.y[p.y.length - 1] })).filter(p => isFinite(p.v) && isFinite(p.lo));
      if (line) {
        g += `<polyline fill="none" stroke="${col}" stroke-width="2.2" points="${pts.map(p => `${L + bw * (p.i + 0.5)},${yv(p.v)}`).join(" ")}"/>`;
        g += pts.map(p => `<circle cx="${L + bw * (p.i + 0.5)}" cy="${yv(p.v)}" r="5" fill="${p._ok === false ? "var(--panel)" : col}" stroke="${col}" stroke-width="2" ${p._ok === false ? 'stroke-dasharray="2 2"' : ""}><title>${e(se.name)} · ${e(p.x)}: ${p.v}${s.unit ? " " + e(s.unit) : ""}${p._ok === false ? " · NOT found in the cited passage" : ""}</title></circle>`).join("");
      } else {
        g += pts.map(p => { const x = L + bw * p.i + (bw - gw * series.length) / 2 + gw * si, y0 = p.range ? yv(p.lo) : yv(Math.max(0, lo)), y1 = yv(p.v);
          return `<rect x="${x}" y="${Math.min(y0, y1)}" width="${gw - 3}" height="${Math.max(1, Math.abs(y0 - y1))}" rx="3" fill="${p._ok === false ? "transparent" : col}" stroke="${col}" stroke-width="1.5" ${p._ok === false ? 'stroke-dasharray="4 3"' : ""}><title>${e(se.name)} · ${e(p.x)}: ${p.range ? p.lo + "–" : ""}${p.v}${s.unit ? " " + e(s.unit) : ""}${p._ok === false ? " · NOT found in the cited passage" : ""}</title></rect>
            <text x="${x + (gw - 3) / 2}" y="${Math.min(y0, y1) - 4}" text-anchor="middle" class="vl">${p.range ? fmt(p.lo) + "–" : ""}${fmt(p.v)}</text>`; }).join("");
      }
    });
    g += `<line x1="${L}" x2="${W - R}" y1="${yv(Math.max(0, lo))}" y2="${yv(Math.max(0, lo))}" class="axis"/>`;
    if (s.y_label || s.unit) g += `<text transform="translate(14 ${T + ph / 2}) rotate(-90)" text-anchor="middle" class="ax">${e(s.y_label || "")}${s.unit ? ` (${e(s.unit)})` : ""}</text>`;
    if (s.x_label) g += `<text x="${L + pw / 2}" y="${H - 8}" text-anchor="middle" class="ax">${e(s.x_label)}</text>`;
    const legend = series.length > 1 ? `<div class="vlegend">${series.map((se, i) => `<span><i style="background:${PAL[i % PAL.length]}"></i>${e(se.name)}</span>`).join("")}</div>` : "";
    const src = series.flatMap(se => se.points.map(p => `<tr class="${p._ok === false ? "flag" : ""}"><td>${e(se.name)}</td><td>${e(p.x)}</td><td><b>${e(Array.isArray(p.y) ? [...new Set(p.y)].join("–") : p.y)}</b> ${e(s.unit || "")}</td><td class="tiny">${cites(p.cite, tags)}${p._autocite ? ` <span class="pill" title="The model gave no or a wrong citation; Folio found the passage that states this exact number">source found by Folio</span>` : ""}${p._ok === false ? ` <span class="flagtxt">not found in the cited passage</span>` : ""}</td></tr>`)).join("");
    return `<svg class="vchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${e(s.title || "chart")}">${g}</svg>${legend}
      <details class="small"><summary>Values and where each comes from</summary><table class="t"><tr><th>Series</th><th>x</th><th>Value</th><th>Source</th></tr>${src}</table></details>`;
  }
  function niceTicks(lo, hi, n) {
    const span = hi - lo || 1, step0 = span / n, mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= step0) || step0;
    const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(6)); return out;
  }
  const fmt = v => Math.abs(v) >= 1000 ? v.toLocaleString() : String(+(+v).toFixed(2));

  function render(a) {
    const s = a.structured || {}, tags = (a.note || {}).tags || {}, vc = (a.note || {}).visual_check;
    const body = a.lens === "flow" ? flow(s, tags) : a.lens === "table" ? table(s, tags) : chart(s, tags);
    const total = vc ? (vc.values ?? vc.rows ?? vc.steps ?? 0) : 0, good = vc ? (vc.verified ?? vc.rows_ok ?? vc.supported ?? 0) : 0;
    const warn = total && good / total < 0.5
      ? `<div class="vwarn"><b>${good === 0 ? "Do not rely on this " + (a.lens === "flow" ? "diagram" : a.lens) : "Check before relying on this"}.</b> ${good} of ${total} ${a.lens === "chart" ? "values" : a.lens === "table" ? "rows" : "steps"} could be found in the passages they cite${a.lens === "chart" ? "; the rest are probably the model's own numbers (drawn hollow)" : " (flagged)"}.${(a.note || {}).retry ? " A corrected attempt was already made." : ""} Run it again, or use the reasoning model.</div>` : "";
    return `${s.title ? `<h3 style="margin-top:4px">${e(s.title)}</h3>` : ""}<div class="label">${checkLine(vc)}</div>${warn}${body}
      ${s.explanation ? `<div class="vexpl"><b>How to read it.</b> ${e(s.explanation)}</div>` : ""}`;
  }

  // ---- computed: where a term appears through a book (passages per chapter, reading order)
  function termTrend(d) {
    const chs = d.chapters || [];
    const max = Math.max(1, ...chs.map(c => c.n));
    const used = chs.filter(c => c.n).length;
    if (!used) return `<p class="muted small">The term does not appear in this book.</p>`;
    const W = 900, H = 120, bw = W / chs.length;
    const bars = chs.map((c, i) => `<a href="#/ch/${encodeURIComponent(c.id)}"><rect x="${i * bw}" y="${H - (c.n / max) * (H - 6)}" width="${Math.max(1, bw - 0.6)}" height="${(c.n / max) * (H - 6)}" class="tb"><title>${e(c.title)}: ${c.n} of ${c.passages} passages</title></rect></a>`).join("");
    const top = [...chs].sort((a, b) => b.n - a.n).filter(c => c.n).slice(0, 5);
    return `<svg class="vtrend" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${bars}</svg>
      <div class="tiny muted row"><span>start of book</span><span class="grow"></span><span>end of book</span></div>
      <p class="small">${d.book_title ? `<i>${e(d.book_title)}</i>: ` : ""}in <b>${used}</b> of ${chs.length} chapters. Most: ${top.map(c => `<a href="#/ch/${encodeURIComponent(c.id)}">${e(c.title)}</a> (${c.n})`).join(" · ")}</p>`;
  }

  return { render, termTrend, checkLine };
})();
