// Minimal, safe Markdown → HTML with Folio citations.
window.MD = (function () {
  const esc = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const CITE = /\[((?:[A-Z]:)?p\d+:(?:fig)?\d+(?:\s*[,;]\s*(?:[A-Z]:)?p\d+:(?:fig)?\d+)*)\]/g;
  const PMIDS = /\[((?:\s*PMID:?\s*\d{4,9}\s*[,;]?)+)\]/gi;
  let OPT = {};
  function inline(s, tags) {
    s = esc(s);
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<i>$2</i>")
      .replace(/([^.!?\n]*\(outside the book\)[^.!?\n]*[.!?]?)/gi, '<span class="outside" title="Not from the book: model\'s own knowledge">$1</span>');
    s = s.replace(PMIDS, (m, inner) => (inner.match(/\d{4,9}/g) || []).map(id => OPT.pmids && !OPT.pmids.includes(id)
      ? `<span class="cite bad" title="This PMID is not one of the papers that were fetched">PMID ${id}?</span>`
      : `<a class="cite pmid" href="https://pubmed.ncbi.nlm.nih.gov/${id}/" target="_blank" rel="noopener" title="Open on PubMed">PMID ${id}</a>`).join(" "));
    s = s.replace(CITE, (m, inner) => inner.split(/[,;]/).map(t => {
      t = t.trim();
      const key = tags && tags[t];
      if (!key) return `<span class="cite bad" title="This citation is not one of the passages the model was shown">${esc(t)}?</span>`;
      const weak = OPT.weak && OPT.weak.includes(t);
      const sug = weak && OPT.suggestKeys && OPT.suggestKeys[t];
      return `<span class="cite${weak ? " weak" : ""}" data-key="${esc(key)}" title="${weak ? "Weak support: few words of this sentence appear in that passage. Check it." : esc(key)}">${esc(t)}</span>` +
        (sug ? `<span class="cite sug" data-key="${esc(sug)}" title="Computed: the passage that best matches this sentence">likely ${esc(sug.split(":").slice(1).join(":"))}</span>` : "");
    }).join(" "));
    return s;
  }
  function render(src, tags, opt) {
    OPT = opt || {};
    const lines = (src || "").replace(/\r/g, "").split("\n");
    let html = "", list = null, para = [], code = null;
    const flushP = () => { if (para.length) { html += "<p>" + inline(para.join(" "), tags) + "</p>"; para = []; } };
    const flushL = () => { if (list) { html += `</${list}>`; list = null; } };
    for (const raw of lines) {
      const l = raw.trimEnd();
      if (code !== null) { if (/^```/.test(l)) { html += "<pre><code>" + esc(code) + "</code></pre>"; code = null; } else code += l + "\n"; continue; }
      if (/^```/.test(l)) { flushP(); flushL(); code = ""; continue; }
      let m;
      if (!l.trim()) { flushP(); flushL(); continue; }
      if ((m = l.match(/^(#{1,6})\s+(.*)/))) { flushP(); flushL(); const n = Math.min(m[1].length + 1, 4); html += `<h${n}>${inline(m[2], tags)}</h${n}>`; continue; }
      if ((m = l.match(/^\s*[-*•]\s+(.*)/))) { flushP(); if (list !== "ul") { flushL(); html += "<ul>"; list = "ul"; } html += "<li>" + inline(m[1], tags) + "</li>"; continue; }
      if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { flushP(); if (list !== "ol") { flushL(); html += "<ol>"; list = "ol"; } html += "<li>" + inline(m[1], tags) + "</li>"; continue; }
      if (list && /^\s{2,}/.test(raw)) { html = html.replace(/<\/li>$/, " " + inline(l.trim(), tags) + "</li>"); continue; }
      flushL(); para.push(l.trim());
    }
    if (code !== null) html += "<pre><code>" + esc(code) + "</code></pre>";
    flushP(); flushL();
    return html;
  }
  return { render, esc };
})();
