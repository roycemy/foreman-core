/* Alter HQ · one combined receipt, shown in place (Royce, Dec 3).
   The answer comes first and is never cut: every word the bots wrote is kept. If a product or site name the bots already wrote sits immediately before a URL, that name is the link and the URL is omitted from the sentence; otherwise the registrable domain is the link. Full URLs stay in Sources. Under the answer: What they did (one line per bot,
   each expands in place to that bot's own saved result), Sources with the existing honesty line, and one Share tap
   that reuses the existing publish endpoint and copies the link. No stats row, no process prose, no prompt repeat.
   Used by the phone chat bubble (inbox.js) and the desktop Work panel (work.js). Everything here is built from
   BB.S through BBWork.finishedItem; all text from bots and tasks is escaped. */
(function () {
  'use strict';
  const BB = window.BB, esc = BB.esc;
  const M = () => window.BBWork;
  const open = new Set(); // `${runId}:${partId}` rows the owner expanded

  /* ---------- data ---------- */
  function item(id) {
    const W = M(), S = BB.S; if (!W || !S || !id) return null;
    const run = W.buildRuns(S.tasks || []).find(r => r.id === id); if (!run || run.active) return null;
    return W.finishedItem(run, W.makeCtx(S, BB.now()));
  }
  const answerText = f => f.final ? String(f.final.result || '') : (f.kind === 'single' || f.kind === 'summary_only') ? String(f.text || '') : '';
  /* short title: the answer's own first line when it is a title line ("Combined answer: X" -> X, or a markdown heading);
     otherwise the job's own title, shown whole (it wraps; it is never cut to an ellipsis). */
  function split(f) {
    const lines = answerText(f).replace(/\r/g, '').split('\n'); while (lines.length && !lines[0].trim()) lines.shift();
    let title = '';
    if (lines.length) {
      const first = lines[0].trim().replace(/^\*\*(.+)\*\*$/, '$1');
      const m = /^(?:#{1,3}\s*)?(?:the\s+)?(?:combined|final)\s+answer\s*[:\-–—]\s*(.+)$/i.exec(first) || (/^#{1,3}\s+(\S.{0,88})$/.exec(first));
      if (m) { title = m[1].replace(/[*#]+/g, '').trim(); lines.shift(); }
    }
    return { title: title || String(f.title || ''), body: lines.join('\n').replace(/^\s*\n/, '').trimEnd() };
  }
  const SLD = /^(co|com|org|net|ac|gov|edu)\.(uk|au|jp|in|br|nz|za|kr|il|mx)$/;
  function domain(u) { try { const h = new URL(u).hostname.replace(/^www\./, ''), p = h.split('.'); return p.length > 2 && SLD.test(p.slice(-2).join('.')) ? p.slice(-3).join('.') : p.slice(-2).join('.'); } catch (e) { return u; } }
  const URL_RE = /https?:\/\/[^\s<>"')\]]+/g; // the same pattern BBWork.urlsIn uses for Sources

  /* A product/site name the bots already wrote, immediately before the URL (optional parenthetical, then : or a dash).
     Common verbs like "See" are not names. The name becomes the link; the URL is omitted from the sentence. */
  const STOP = /^(see|visit|read|check|open|from|at|via|using|source|link|here|more|details|http|https|www|the|a|an|and|or|for|to|on|in|of|with|by)$/i;
  function nameBefore(before) {
    let t = String(before || '');
    const intro = /(?:[ 	]*[:–—][ 	]*|[ 	]+-[ 	]*)$/.exec(t);
    if (intro) t = t.slice(0, intro.index);
    let after = '';
    const par = /([ \t]*\([^()]{1,80}\))$/.exec(t);
    if (par) { after = par[1]; t = t.slice(0, -par[1].length); }
    const m = /([A-Za-z][A-Za-z0-9./&+'’\-]*(?:[ \t]+[A-Z][A-Za-z0-9./&+'’\-]*){0,5})$/.exec(t);
    if (!m || !/^[A-Z]/.test(m[1]) || m[1].length > 40 || STOP.test(m[1])) return null;
    return { prefix: t.slice(0, m.index), name: m[1], after };
  }
  function link(url, label) {
    return `<a class="ar-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer nofollow" title="${esc(url)}">${esc(label)}</a>`;
  }
  /* ---------- text ---------- */
  function inline(raw) {
    let out = '', last = 0; const s = String(raw);
    s.replace(URL_RE, (u, at) => {
      const trail = (/[.,;:!?]+$/.exec(u) || [''])[0], url = trail ? u.slice(0, -trail.length) : u;
      const before = s.slice(last, at);
      let ok = false; try { const x = new URL(url); ok = x.protocol === 'https:' || x.protocol === 'http:'; } catch (e) { }
      if (!ok) { out += fmt(before) + esc(url) + esc(trail); last = at + u.length; return u; }
      const found = nameBefore(before);
      if (found) out += fmt(found.prefix) + link(url, found.name) + fmt(found.after);
      else out += fmt(before) + link(url, domain(url));
      out += esc(trail); last = at + u.length; return u;
    });
    return out + fmt(s.slice(last));
  }
  const fmt = t => esc(t).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/`([^`\n]+)`/g, '<code>$1</code>');
  /* light markdown: headings, bullet (- * •) and numbered lists (with wrapped continuation lines), paragraphs. A short line with no end
     punctuation that sits right above a list is that list's heading. Nothing is dropped. */
  function md(text) {
    const L = String(text || '').replace(/\r/g, '').split('\n'), out = []; let list = null, para = [];
    const isUl = l => /^\s*[-*•]\s+/.test(l), isOl = l => /^\s*\d+[.)]\s+/.test(l), isH = l => /^\s*#{1,6}\s+\S/.test(l);
    const flushP = () => { if (para.length) { out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; } };
    const flushL = () => { if (list) { out.push(`<${list.tag}>${list.items.map(i => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`); list = null; } };
    for (let i = 0; i < L.length; i++) {
      const l = L[i], t = l.trim();
      if (!t) { flushP(); flushL(); continue; }
      if (isH(l)) { flushP(); flushL(); out.push(`<h4>${inline(t.replace(/^#+\s*/, ''))}</h4>`); continue; }
      if (isUl(l) || isOl(l)) {
        flushP(); const tag = isOl(l) ? 'ol' : 'ul';
        if (!list || list.tag !== tag) { flushL(); list = { tag, items: [] }; }
        list.items.push(t.replace(/^([-*•]|\d+[.)])\s+/, '')); continue;
      }
      if (list && /^\s+/.test(l)) { list.items[list.items.length - 1] += ' ' + t; continue; }
      flushL();
      const next = (L[i + 1] || '');
      if (!para.length && t.length <= 90 && !/[.!?:;,]$/.test(t) && (isUl(next) || isOl(next))) { out.push(`<h4>${inline(t.replace(/^\*\*(.+)\*\*$/, '$1'))}</h4>`); continue; }
      para.push(t);
    }
    flushP(); flushL(); return out.join('');
  }
  /* one line from a part's own result: its first non-empty line, markers stripped, URLs read as domains. Cut at a word, and the full text is one tap away. */
  function firstLine(r) {
    const l = String(r || '').split('\n').map(x => x.trim()).find(Boolean) || '';
    let s = l.replace(/^#+\s*|^[-*•]\s+|^\d+[.)]\s+/, '').replace(/\*\*/g, '').replace(URL_RE, u => domain(u.replace(/[.,;:!?]+$/, '')));
    if (s.length > 110) s = s.slice(0, 110).replace(/\s+\S*$/, '') + '…';
    return s;
  }
  /* fan-out parts are titled "<Bot> angle" by the planner: that is a code, not a description, so the line comes from the part's own result */
  const generic = p => !p.title || /^parallel part\b/i.test(p.title) || (p.bot && new RegExp('^' + p.bot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+angle$', 'i').test(p.title.trim()));
  const PHASE = { failed: "Didn't finish", stopped: 'Stopped', notrun: 'Not run', dismissed: 'Dismissed', running: 'Running', queued: 'Queued', waiting: 'Waiting' };
  const agentOf = p => { const t = BB.task && BB.task(p.id); return (t && t.assignee && BB.agent(t.assignee)) || BB.agents().find(a => a.name === p.bot) || null; };
  const chev = '<svg class="ar-chev" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';
  const tick = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8.4l2.6 2.6L12 5.4"/></svg>';
  const ext = '<svg class="ar-ext" viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3H3.5A1.5 1.5 0 0 0 2 4.5v8A1.5 1.5 0 0 0 3.5 14h8A1.5 1.5 0 0 0 13 12.5V9"/><path d="M7 9l7-7"/><path d="M10 2h4v4"/></svg>';

  function stepsHTML(f) {
    if (f.kind !== 'parts' || f.parts.length < 2) return '';
    const comb = f.parts.filter(p => p.combine), work = f.parts.filter(p => !p.combine);
    const row = p => {
      const a = agentOf(p), key = f.id + ':' + p.id, on = open.has(key), bad = p.phase !== 'done';
      const line = bad ? (PHASE[p.phase] || p.phase) + (p.result ? ': ' + firstLine(p.result) : '') : generic(p) ? (firstLine(p.result) || p.title) : p.title;
      const has = !!String(p.result || '').trim();
      const head = `${a ? BB.av(a, 's22') : '<span class="av s22" aria-hidden="true">?</span>'}<span class="ar-st"><b>${esc(p.bot || 'A bot')}</b><span>${esc(line)}</span></span>`;
      return `<li class="ar-step${bad ? ' bad' : ''}">${has ? `<button class="ar-sh" type="button" data-ar-step="${esc(key)}" aria-expanded="${on}">${head}${chev}</button><div class="ar-sb md"${on ? '' : ' hidden'}>${md(p.result)}</div>` : `<div class="ar-sh">${head}</div>`}</li>`;
    };
    const combRow = comb.map(p => { const a = agentOf(p); const who = a ? BB.av(a, 's22') : (p.bot ? `<span class="av s22" aria-hidden="true">${esc((p.bot[0] || '?'))}</span>` : '<span class="av s22 ar-plain" aria-hidden="true">?</span>');
      return `<li class="ar-step comb"><div class="ar-sh">${who}<span class="ar-st"><b>Combined</b><span>${esc(p.bot ? p.bot + ' · ' : '')}${esc(p.phase === 'done' ? p.title : (PHASE[p.phase] || p.phase))}</span></span>${p.phase === 'done' ? `<span class="ar-ok">${tick}</span>` : ''}</div></li>`; }).join('');
    return `<section class="ar-did"><h5>What they did</h5><ol>${work.map(row).join('')}${combRow}</ol></section>`;
  }
  function sourcesHTML(f) {
    if (!f.sources || !f.sources.length) return '';
    return `<section class="ar-src"><h5>Sources</h5><ul>${f.sources.map(u => `<li><a href="${esc(u)}" target="_blank" rel="noopener noreferrer nofollow" title="${esc(u)}"><span>${esc(domain(u))}</span>${ext}</a></li>`).join('')}</ul><p class="ar-note">Links the bots included in their own results. Alter has not checked them.</p></section>`;
  }
  /* opts.noTitle: the Work row header already shows the title */
  function html(f, opts) {
    opts = opts || {}; if (!f) return '';
    const s = split(f), body = s.body ? md(s.body) : '';
    const empty = !body ? `<p class="ar-none">${esc(f.kind === 'parts' ? 'No single combined answer was produced. Each bot\u2019s own result is under What they did.' : 'No result was saved.')}</p>` : '';
    const share = ['done', 'failed', 'partial'].includes(f.status) ? `<div class="ar-share"><button class="b ink ar-sharebtn" type="button" data-ar-share="${esc(f.id)}">Share</button></div>` : '';
    return `<article class="ar" data-ar="${esc(f.id)}">${opts.noTitle ? '' : `<h3 class="ar-title">${esc(s.title)}</h3>`}<div class="ar-answer md">${body || empty}</div>${stepsHTML(f)}${sourcesHTML(f)}${share}</article>`;
  }

  /* ---------- one-tap share: reuse a live link for this job if one exists (no duplicate links), else publish with the existing endpoint; copy it ---------- */
  async function share(id, btn) {
    /* an icon-only Share (answer in front) keeps its icon: state shows as a check / aria-label, never as text that wipes the SVG */
    const icon = btn.hasAttribute('data-af-icon'), F = () => window.BB && BB.answerFront;
    const label = icon ? btn.getAttribute('aria-label') : btn.textContent;
    const set = (t, done) => { if (icon) { btn.innerHTML = done && F() ? F().checkIcon : F() ? F().shareIcon : ''; btn.setAttribute('aria-label', t); btn.classList.toggle('done', !!done); } else btn.textContent = t; };
    btn.disabled = true; set('Sharing…');
    const reset = (t, ms) => { set(t, t === 'Link copied'); setTimeout(() => { btn.disabled = false; set(label); }, ms || 0); };
    try {
      let path = null;
      const l = await BB.api('/api/public-receipts?taskId=' + encodeURIComponent(id));
      const live = l && !l.error && (l.receipts || []).find(x => !x.revoked && !x.expired); if (live) path = live.path;
      if (!path) { const r = await BB.api('/api/public-receipts/auto', 'POST', { taskId: id }); if (!r || r.error) { BB.toast((r && r.error) || 'Could not share. Try again.'); return reset(label); } path = r.path; }
      const url = location.origin + path;
      try { await navigator.clipboard.writeText(url); BB.toast('Link copied'); reset('Link copied', 2200); } catch (e) { BB.toast(url); reset(label); }
    } catch (e) { BB.toast('Could not share. Try again.'); reset(label); }
  }

  /* toggles change only the rows in the DOM and remember them, so a later repaint keeps them open */
  document.addEventListener('click', e => {
    const s = e.target.closest && e.target.closest('[data-ar-step]');
    if (s) { const k = s.dataset.arStep, on = !open.has(k); on ? open.add(k) : open.delete(k); s.setAttribute('aria-expanded', on); const b = s.nextElementSibling; if (b) b.hidden = !on; return; }
    const sh = e.target.closest && e.target.closest('[data-ar-share]'); if (sh && !sh.disabled) share(sh.dataset.arShare, sh);
  });

  BB.answerReceipt = { item, html, split, md, domain, firstLine, nameBefore, answerText };
})();
