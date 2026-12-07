/* Alter HQ · the finished answer opens in front (v4, Royce Dec 7).
   Desktop: when a team job finishes, one centered card (~960px) sits over a dimmed floor. Title, bots + age, then the answer's
   sections side by side (one column per real heading, max 3; one column when the answer has no headings). Every word is kept.
   Bottom row: one avatar per bot (opens that bot's own saved part result in place: its matching column is outlined and labeled,
   or the body shows that bot's result when it doesn't match a section), named source links, one Share icon (reuses the existing link).
   X, Esc and the backdrop close it; focus is trapped and returns to what opened it.
   Phone: the answer bubble gets a segmented control from the same real headings; one section shows at a time.
   Built on BB.answerReceipt (split, md, domain, share). Nothing here calls the API except the existing share. */
(function () {
  'use strict';
  const BB = window.BB, esc = BB.esc;
  const R = () => BB.answerReceipt;
  const SHARE_ICON = '<svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 10.5V2.5"/><path d="M5 5.3 8 2.3l3 3"/><path d="M3.5 8.5v4a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1v-4"/></svg>';
  const CHECK_ICON = '<svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-6.5"/></svg>';
  const CLOSE_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';

  /* ---------- sections: split the answer body at its real headings (markdown # headings, or a short unpunctuated line right above a list) ---------- */
  const isUl = l => /^\s*[-*•]\s+/.test(l), isOl = l => /^\s*\d+[.)]\s+/.test(l), isH = l => /^\s*#{1,6}\s+\S/.test(l);
  function headingOf(L, i) {
    const l = L[i], t = l.trim(); if (!t) return null;
    if (isH(l)) return t.replace(/^#+\s*/, '').replace(/\*\*/g, '');
    const next = L[i + 1] || '';
    if (t.length <= 90 && !/[.!?:;,]$/.test(t) && !isUl(l) && !isOl(l) && (isUl(next) || isOl(next))) return t.replace(/^\*\*(.+)\*\*$/, '$1');
    return null;
  }
  function sections(body) {
    const L = String(body || '').replace(/\r/g, '').split('\n'), out = []; let cur = null, pre = [];
    for (let i = 0; i < L.length; i++) {
      const h = headingOf(L, i);
      if (h) { cur = { heading: h, lines: [L[i]] }; out.push(cur); continue; }
      if (cur) cur.lines.push(L[i]); else pre.push(L[i]);
    }
    const secs = out.map(s => ({ heading: s.heading, text: s.lines.join('\n').trim() }));
    const lead = pre.join('\n').trim();
    if (lead) { if (secs.length) secs[0] = { heading: secs[0].heading, text: lead + '\n\n' + secs[0].text, lead: true }; else secs.push({ heading: '', text: lead }); }
    return secs;
  }
  /* short switcher label for phones: the text before a parenthetical, a leading "Proposed/The", or filler words like "gaps"/"pages" */
  function shortLabel(h) {
    let s = String(h || '').replace(/\s*\(.*$/, '').trim();
    s = s.replace(/^(the|proposed|suggested)\s+/i, '');
    if (s.length > 8) s = s.replace(/^alter\s+(?=\S)/i, '');
    s = s.replace(/\s+(gaps?|pages?|overview|summary|details)$/i, '');
    if (s.length > 16) { const w = s.split(/\s+/); s = w[w.length - 1]; }
    return s ? s[0].toUpperCase() + s.slice(1) : h;
  }
  const norm = t => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();

  /* ---------- round 2 (Royce, Dec 7): a stronger hierarchy from the answer's own words ----------
     Options: a numbered list whose items read "Name $price (note), recommended: details" renders as real cards (name and price big,
     details small, the recommended one in vermilion). The strongest line goes on top: the recommended option's name and price,
     plus the answer's own word "recommended". Anything that doesn't parse stays plain markdown, so a non-tier answer is unchanged. */
  const OPT_RE = /^(.{1,32}?)\s+(\$\s?\d[\d,.]*(?:\s*\/\s*[A-Za-z]+)?)(?:\s*(\([^)]{1,40}\)))?\s*(?:,\s*(recommended|best value|our pick|top pick))?\s*(?::|\s[—–-]\s)\s*([\s\S]*)$/i;
  function optionsOf(text) {
    const L = String(text || '').replace(/\r/g, '').split('\n'), items = []; let head = [], tail = [], started = false;
    for (const l of L) {
      if (/^\s*\d+[.)]\s+\S/.test(l)) { started = true; items.push(l.replace(/^\s*\d+[.)]\s+/, '').trim()); continue; }
      if (started && items.length && /^\s{2,}\S/.test(l)) { items[items.length - 1] += ' ' + l.trim(); continue; }
      if (!l.trim()) continue;
      (started ? tail : head).push(l);
    }
    if (items.length < 2 || items.length > 4) return null;
    const opts = items.map(it => { const m = OPT_RE.exec(it.replace(/\*\*/g, '')); return m ? { name: m[1].trim(), price: m[2].replace(/\s+/g, ''), note: (m[3] || '').trim(), rec: m[4] ? m[4].trim() : '', details: (m[5] || '').trim(), raw: it } : null; });
    if (opts.some(o => !o) || !opts.some(o => o.rec)) return null;
    return { head: head.join('\n'), tail: tail.join('\n'), opts };
  }
  const inlineMd = t => R().md(t).replace(/^<p>|<\/p>$/g, '');
  function optionCardsHTML(o) {
    return `<ol class="af-opts">${o.opts.map(op => `<li class="af-opt${op.rec ? ' is-rec' : ''}"><div class="af-opt-top"><span class="af-opt-name">${esc(op.name)}</span><span class="af-opt-price">${esc(op.price)}</span>${op.note ? `<small class="af-opt-note">${esc(op.note)}</small>` : ''}${op.rec ? `<span class="af-opt-rec">${esc(op.rec)}</span>` : ''}</div>${op.details ? `<p class="af-opt-det">${inlineMd(op.details)}</p>` : ''}</li>`).join('')}</ol>`;
  }
  /* top line: the recommended option, in the answer's own words */
  function heroOf(secs) {
    for (let i = 0; i < secs.length; i++) { const o = optionsOf(secs[i].text); if (!o) continue; const op = o.opts.find(x => x.rec); if (op) return { sec: i, op }; }
    return null;
  }
  function heroHTML(h) {
    if (!h) return ''; const op = h.op;
    return `<div class="af-hero"><p class="af-hero-line"><span class="af-hero-name">${esc(op.name)}</span> <span class="af-hero-price">${esc(op.price)}</span>${op.note ? ` <span class="af-hero-note">${esc(op.note)}</span>` : ''}<span class="af-hero-rec">${esc(op.rec)}</span></p></div>`;
  }
  /* sources as chips: a letter tile for the site, the bots' own name for it, and which bot's saved result cites it */
  function sourceChips(f) {
    const seen = new Set(), out = [];
    (f.sources || []).forEach(u => { const d = R().domain(u); if (seen.has(d)) return; seen.add(d); out.push({ u, d }); });
    const bots = botParts(f);
    return out.map(x => {
      const all = [R().split(f).body].concat((f.parts || []).map(p => p.result)).join('\n');
      const at = all.indexOf(x.u); let label = x.d;
      if (at > 0) { const line = all.slice(all.lastIndexOf('\n', at) + 1, at); const n = R().nameBefore(line.replace(/^\s*[-*•]\s+|\s*[(\[]\s*$/g, '')); if (n && n.name) label = n.name; }
      const by = bots.filter(p => String(p.result || '').includes(x.u)).map(p => p.bot).filter(Boolean);
      const letter = (label || x.d).replace(/^www\./, '')[0] || '?';
      return `<a class="af-chip" href="${esc(x.u)}" target="_blank" rel="noopener noreferrer nofollow" title="${esc(x.u)}"><span class="af-fav" aria-hidden="true">${esc(letter.toUpperCase())}</span><span class="af-chip-l">${esc(label)}</span>${by.length ? `<span class="af-chip-by">${esc(by.join(', '))}</span>` : ''}</a>`;
    }).join('');
  }

  /* ---------- bots: each non-combine part is one bot's own saved result ---------- */
  const agentByName = n => BB.agents().find(a => a.name === n) || null;
  function botParts(f) {
    if (!f || f.kind !== 'parts') return [];
    const seen = new Set(), out = [];
    f.parts.filter(p => !p.combine).forEach(p => { const k = p.bot || p.id; if (seen.has(k)) return; seen.add(k); out.push(p); });
    return out;
  }
  function ageText(f) { const a = f.finishedAtMs ? BB.ago(new Date(f.finishedAtMs).toISOString()) : ''; return !a ? '' : a === 'just now' ? a : a + ' ago'; }

  /* which column a bot's own result belongs to: the section whose heading the bot's result starts with, or whose text contains it */
  function sectionFor(p, secs) {
    const r = norm(p.result); if (!r) return -1;
    let i = secs.findIndex(s => s.heading && r.startsWith(norm(s.heading)));
    if (i < 0) i = secs.findIndex(s => s.heading && r.length > 40 && norm(s.text).includes(r));
    return i;
  }
  function sourcesLinks(f) {
    const seen = new Set(), out = [];
    (f.sources || []).forEach(u => { const d = R().domain(u); if (seen.has(d)) return; seen.add(d); out.push({ u, d }); });
    /* named-link rule: a name the bots wrote right before the URL (Ramp, Lithic) is the label; else the domain */
    return out.map(x => {
      const all = [R().split(f).body].concat((f.parts || []).map(p => p.result)).join('\n');
      const at = all.indexOf(x.u); let label = x.d;
      if (at > 0) { const line = all.slice(all.lastIndexOf('\n', at) + 1, at); const n = R().nameBefore(line.replace(/^\s*[-*•]\s+|\s*[(\[]\s*$/g, '')); if (n && n.name) label = n.name; }
      return `<a class="af-src" href="${esc(x.u)}" target="_blank" rel="noopener noreferrer nofollow" title="${esc(x.u)}">${esc(label)}</a>`;
    }).join('');
  }
  const shareBtn = f => ['done', 'failed', 'partial'].includes(f.status) ? `<button class="af-share" type="button" data-ar-share="${esc(f.id)}" data-af-icon aria-label="Share">${SHARE_ICON}</button>` : '';
  function avatarsHTML(f, opts) {
    const bots = botParts(f);
    if (!bots.length) return '';
    return `<div class="af-avs" role="group" aria-label="What each bot did">${bots.map(p => {
      const a = agentByName(p.bot), on = opts.open === p.id;
      return `<button class="af-av" type="button" data-af-bot="${esc(p.id)}" aria-expanded="${on}" aria-label="${esc(p.bot || 'A bot')}: show this bot's own result" title="${esc(p.bot || 'A bot')}">${a ? BB.av(a, 's28') : `<span class="av s28" aria-hidden="true">${esc((p.bot || '?')[0])}</span>`}</button>`;
    }).join('')}</div>`;
  }


  /* ---------- round 2: follow-up questions about this answer ----------
     Path: the existing owner request POST /api/tasks { title: question, brief: question + the finished answer, assignee: the bot that
     wrote the answer }. The owner endpoint cannot set parentId or context, but brief (up to 1500 chars) is stored on the task and is
     what the bot reads, so the answer travels as context there. The link from the follow-up task back to this answer is kept in this
     browser (localStorage), so the thread renders inside the card and the follow-up is not repeated in the phone chat. */
  const FU_KEY = 'alter.afFollowups.v1';
  const fuLoad = () => { try { return JSON.parse(localStorage.getItem(FU_KEY) || '{}') || {}; } catch (e) { return {}; } };
  const fuSave = m => { try { localStorage.setItem(FU_KEY, JSON.stringify(m)); } catch (e) { } };
  const fuPending = {}; // answerId -> question being sent
  const drafts = {};    // answerId -> typed text
  function fuList(answerId) { return (fuLoad()[answerId] || []).slice(); }
  function fuIds() { const m = fuLoad(), s = new Set(); Object.values(m).forEach(l => (l || []).forEach(x => s.add(x.id))); return s; }
  const isFollowup = id => fuIds().has(id);
  function answerBotId(f) {
    const t = BB.task(f.id); if (!t) return null;
    const parts = (t.partIds || []).map(id => BB.task(id)).filter(Boolean);
    const comb = parts.filter(p => p.dependsOnAll && p.dependsOnAll.length && p.status === 'done').slice(-1)[0];
    const id = (comb && comb.assignee) || t.assignee || (parts.filter(p => p.status === 'done').slice(-1)[0] || {}).assignee || null;
    const a = id && BB.agent(id); return a && a.status === 'active' ? id : null;
  }
  function fuBrief(f, q) {
    const s = R().split(f), head = `Follow-up question about the finished answer "${s.title}":\n${q}\n\nThe finished answer:\n`;
    const ans = (s.title + '\n\n' + s.body).trim();
    const room = 1500 - head.length;
    return head + (ans.length > room ? ans.slice(0, Math.max(0, room - 1)).replace(/\s+\S*$/, '') + '…' : ans);
  }
  async function askFollowup(answerId, q) {
    const f = R().item(answerId); if (!f || !q) return;
    fuPending[answerId] = q;
    const body = { title: q.slice(0, 120), brief: fuBrief(f, q), route: true };
    const bot = answerBotId(f); if (bot) body.assignee = bot;
    let j;
    try { j = await BB.api('/api/tasks', 'POST', body); } catch (e) { j = { error: 'Could not send.' }; }
    if (!j || j.error || !j.task) { delete fuPending[answerId]; drafts[answerId] = q; BB.toast && BB.toast((j && j.error) || 'Could not send.'); repaintAll(); return; }
    const m = fuLoad(); (m[answerId] = m[answerId] || []).push({ id: j.task.id, q, at: Date.now() }); fuSave(m);
    delete fuPending[answerId];
    BB.sync && BB.sync(true); repaintAll();
  }
  function fuState(x) {
    const t = BB.task(x.id);
    if (!t) return { st: 'gone' };
    if (t.status === 'done') return { st: 'done', t };
    if (['failed', 'stopped'].includes(t.status)) return { st: 'failed', t };
    return { st: 'working', t };
  }
  function threadHTML(f, phone) {
    const list = fuList(f.id), pend = fuPending[f.id];
    if (!list.length && !pend) return '';
    const rows = list.map(x => {
      const s = fuState(x), a = s.t && s.t.assignee && BB.agent(s.t.assignee), name = a ? a.name : 'Your team';
      let reply = '';
      if (s.st === 'done') { const r = String(s.t.result || '').trim(); reply = `<div class="af-fu-a md"><p class="af-fu-by">${esc(name)}</p>${r ? R().md(r) : `<p>${esc(name)} finished without a written reply.</p>`}</div>`; }
      else if (s.st === 'failed') reply = `<div class="af-fu-w"><b>${esc(name)}</b> didn't finish this.</div>`;
      else if (s.st === 'working' || s.st === 'gone') reply = `<div class="af-fu-w live-line" aria-live="polite"><b>${esc(name)}:</b> <span class="af-fu-dots">Working…</span></div>`;
      return `<div class="af-fu" data-fu="${esc(x.id)}"><p class="af-fu-q">${esc(x.q)}</p>${reply}</div>`;
    }).join('');
    const sending = pend ? `<div class="af-fu"><p class="af-fu-q">${esc(pend)}</p><div class="af-fu-w live-line"><span class="af-fu-dots">Sending…</span></div></div>` : '';
    return `<div class="af-thread${phone ? ' is-phone' : ''}">${rows}${sending}</div>`;
  }
  const askHTML = f => `<form class="af-ask" data-af-ask="${esc(f.id)}"><input class="af-ask-in" maxlength="120" autocomplete="off" enterkeyhint="send" placeholder="Ask about this answer…" aria-label="Ask about this answer"><button class="af-ask-send" type="submit" aria-label="Send">↑</button></form>`;

  /* ---------- desktop card ---------- */
  let cur = null; // { id, opener, openBot }
  function root() {
    let s = document.getElementById('afront-scrim'), c = document.getElementById('afront');
    if (!s) { s = document.createElement('div'); s.id = 'afront-scrim'; s.className = 'afront-scrim'; s.hidden = true; document.body.appendChild(s); }
    if (!c) { c = document.createElement('article'); c.id = 'afront'; c.className = 'afront'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-modal', 'true'); c.setAttribute('aria-labelledby', 'afront-title'); c.tabIndex = -1; c.hidden = true; document.body.appendChild(c); }
    return { s, c };
  }
  function colsHTML(f, openBot, desktop) {
    const s = R().split(f), secs = sections(s.body), bots = botParts(f);
    const n = Math.min(3, Math.max(1, secs.length));
    const opened = openBot && bots.find(p => p.id === openBot);
    const match = opened ? sectionFor(opened, secs) : -1;
    if (opened && match < 0 && String(opened.result || '').trim()) {
      /* the bot's own result doesn't line up with one section: show that bot's saved result in place of the columns */
      return `<div class="af-cols af-botview" data-cols="1" style="--n:1"><section class="af-col is-open"><p class="af-colby">${esc(opened.bot || 'A bot')}</p><div class="md">${R().md(opened.result)}</div></section></div>`;
    }
    const cols = (secs.length ? secs : [{ heading: '', text: '' }]).map((sec, i) => {
      const on = opened && match === i;
      const by = on ? `<span class="af-colby">${esc(opened.bot || 'A bot')}</span>` : '';
      const o = desktop && sec.text ? optionsOf(sec.text) : null;
      let body;
      if (o) body = (o.head ? R().md(o.head) : '') + optionCardsHTML(o) + (o.tail ? R().md(o.tail) : '');
      else body = sec.text ? R().md(sec.text) : `<p class="ar-none">${esc(f.kind === 'parts' ? 'No single combined answer was produced.' : 'No result was saved.')}</p>`;
      return `<section class="af-col md${on ? ' is-open' : ''}${o ? ' has-opts' : ''}" data-sec="${i}" style="--i:${i}">${body}${by}</section>`;
    }).join('');
    return `<div class="af-cols" data-cols="${secs.length}" style="--n:${n}">${cols}</div>`;
  }
  function cardHTML(f) {
    const s = R().split(f), meta = [f.bots.join(' + ') || null, ageText(f)].filter(Boolean).join(' · ');
    const openBot = cur && cur.openBot;
    const hero = openBot ? null : heroOf(sections(s.body));
    const chips = sourceChips(f);
    return `<header class="af-hd"><div class="af-hd-t"><h2 id="afront-title">${esc(s.title)}</h2>${meta ? `<p class="af-meta">${esc(meta)}</p>` : ''}</div>${heroHTML(hero)}<button class="af-x" type="button" data-af-close aria-label="Close">${CLOSE_ICON}</button></header>
      <div class="af-body">${colsHTML(f, openBot, true)}${threadHTML(f, false)}</div>
      <footer class="af-bar">${avatarsHTML(f, { open: openBot })}${chips ? `<div class="af-srcs af-chips">${chips}</div>` : '<div class="af-srcs"></div>'}${shareBtn(f)}</footer>
      ${askHTML(f)}`;
  }
  /* keep typed text, focus and caret, and the body's scroll position across sync repaints */
  function snapshot(el) {
    const inp = el.querySelector('.af-ask-in'), body = el.querySelector('.af-body, .af-thread');
    return { v: inp ? inp.value : null, focus: !!(inp && document.activeElement === inp), ss: inp ? inp.selectionStart : 0, se: inp ? inp.selectionEnd : 0, scroll: body ? body.scrollTop : 0 };
  }
  function restore(el, k) {
    const inp = el.querySelector('.af-ask-in');
    if (inp && k.v != null) { inp.value = k.v; if (k.focus) { inp.focus({ preventScroll: true }); try { inp.setSelectionRange(k.ss, k.se); } catch (e) { } } }
    const body = el.querySelector('.af-body'); if (body && k.scroll) body.scrollTop = k.scroll;
  }
  function paint() {
    if (!cur) return; const f = R().item(cur.id); const { c } = root(); if (!f) return close();
    const html = cardHTML(f);
    if (c.dataset.sig === html) return; // nothing changed: don't rebuild (keeps typing, focus and motion calm)
    const had = document.activeElement && c.contains(document.activeElement);
    const inAsk = had && document.activeElement.classList.contains('af-ask-in');
    const keep = had ? inAsk ? 'ask' : document.activeElement.dataset.afBot || (document.activeElement.hasAttribute('data-af-close') ? 'close' : 'card') : null;
    const k = snapshot(c); if (k.v == null && drafts[cur.id]) k.v = drafts[cur.id];
    c.innerHTML = html; c.dataset.sig = html;
    restore(c, k);
    if (keep === 'ask') return;
    if (keep === 'card') { c.focus({ preventScroll: true }); return; }
    if (keep) { const el = keep === 'close' ? c.querySelector('[data-af-close]') : c.querySelector(`[data-af-bot="${CSS.escape(keep)}"]`); if (el) el.focus({ preventScroll: true }); }
  }
  function repaintAll() {
    paint();
    document.querySelectorAll('.af-phone').forEach(art => { const f = R().item(art.dataset.ar); if (!f) return; const html = phoneHTML(f); if (art.dataset.sig === html) return; const k = snapshot(art); if (k.v == null && drafts[art.dataset.ar]) k.v = drafts[art.dataset.ar]; const tmp = document.createElement('div'); tmp.innerHTML = html; const n = tmp.firstElementChild; n.dataset.sig = html; art.replaceWith(n); restore(n, k); });
  }
  function open(id, opener) {
    const f = R() && R().item(id); if (!f) return false;
    if (BB.work && BB.work.close) BB.work.close(false);
    const { s, c } = root();
    cur = { id, opener: opener || document.activeElement, openBot: null };
    s.hidden = false; c.hidden = false; document.body.classList.add('afront-open');
    c.dataset.sig = '';
    paint();
    const inp = c.querySelector('.af-ask-in'); if (inp && drafts[id]) inp.value = drafts[id];
    c.classList.remove('af-enter'); void c.offsetWidth; if (!BB.reduced()) c.classList.add('af-enter');
    setTimeout(() => c.classList.remove('af-enter'), 1200);
    requestAnimationFrame(() => { s.classList.add('on'); c.classList.add('on'); });
    /* focus the dialog itself, not the X: no ring on open. Tab from here moves into the card and shows :focus-visible on the X. */
    c.focus({ preventScroll: true });
    return true;
  }
  function close() {
    if (!cur) return; const { s, c } = root(), back = cur.opener; cur = null;
    s.classList.remove('on'); c.classList.remove('on'); document.body.classList.remove('afront-open');
    setTimeout(() => { if (!cur) { s.hidden = true; c.hidden = true; } }, 220);
    if (back && document.contains(back) && back.focus) back.focus({ preventScroll: true });
  }
  const isOpen = () => !!cur;
  BB.answerFront = { open, close, isOpen, sections, shortLabel, optionsOf, heroOf, sourceChips, isFollowup, fuList, fuBrief, shareIcon: SHARE_ICON, checkIcon: CHECK_ICON, sourcesLinks, botParts, ageText, avatarsHTML, sectionFor };

  /* ---------- phone bubble: segmented control from the real headings ---------- */
  const seg = {}; // runId -> section index
  function phoneHTML(f) {
    const s = R().split(f), secs = sections(s.body), multi = secs.filter(x => x.heading).length >= 2;
    const i = Math.min(seg[f.id] || 0, Math.max(0, secs.length - 1));
    const title = `<h3 class="ar-title">${esc(s.title)}</h3>`;
    const segs = multi ? `<div class="af-segs" role="tablist" aria-label="Answer sections">${secs.map((x, k) => `<button class="af-seg" type="button" role="tab" data-af-seg="${esc(f.id)}:${k}" aria-selected="${k === i}" title="${esc(x.heading)}">${esc(shortLabel(x.heading) || String(k + 1))}</button>`).join('')}</div>` : '';
    const text = multi ? secs[i].text : s.body;
    const pane = `<div class="ar-answer md af-pane" role="${multi ? 'tabpanel' : 'region'}">${text ? R().md(text) : ''}</div>`;
    const bots = botParts(f), openBot = seg['bot:' + f.id];
    let botView = '';
    if (openBot) { const p = bots.find(b => b.id === openBot); if (p && String(p.result || '').trim()) botView = `<div class="af-botres"><p class="af-colby">${esc(p.bot || 'A bot')}</p><div class="md">${R().md(p.result)}</div></div>`; }
    const bar = `<div class="af-bar af-phbar"><div class="af-row1">${avatarsHTML(f, { open: openBot })}${shareBtn(f)}</div>${(f.sources || []).length ? `<div class="af-srcs">${sourcesLinks(f)}</div>` : ''}</div>`;
    return `<article class="ar af-phone" data-ar="${esc(f.id)}">${title}${botView || segs + pane}${bar}${threadHTML(f, true)}${askHTML(f)}</article>`;
  }
  BB.answerFront.phoneHTML = phoneHTML;

  /* ---------- events ---------- */
  document.addEventListener('click', e => {
    const t = e.target; if (!t.closest) return;
    if (cur && (t.id === 'afront-scrim' || t.closest('[data-af-close]'))) return close();
    const b = t.closest('[data-af-bot]');
    if (b) {
      const id = b.dataset.afBot;
      if (cur && b.closest('#afront')) { cur.openBot = cur.openBot === id ? null : id; paint(); return; }
      const art = b.closest('.af-phone'); if (art) { const k = 'bot:' + art.dataset.ar; seg[k] = seg[k] === id ? null : id; BB.emit && BB.emit(); return; }
    }
    const sg = t.closest('[data-af-seg]');
    if (sg) { const [id, k] = sg.dataset.afSeg.split(':'); seg[id] = Number(k); const art = sg.closest('.af-phone'); if (art) { const f = R().item(id); if (f) { art.outerHTML = phoneHTML(f); const n = document.querySelector(`.af-seg[data-af-seg="${CSS.escape(sg.dataset.afSeg)}"]`); if (n) n.focus({ preventScroll: true }); } } }
  });
  document.addEventListener('submit', e => {
    const form = e.target.closest && e.target.closest('form.af-ask'); if (!form) return;
    e.preventDefault(); const inp = form.querySelector('.af-ask-in'), q = inp.value.trim(); if (!q || fuPending[form.dataset.afAsk]) return;
    inp.value = ''; drafts[form.dataset.afAsk] = '';
    askFollowup(form.dataset.afAsk, q);
  });
  document.addEventListener('input', e => { const inp = e.target; if (inp.classList && inp.classList.contains('af-ask-in')) { const id = inp.closest('form').dataset.afAsk; drafts[id] = inp.value; } });
  document.addEventListener('keydown', e => {
    if (!cur) return; const { c } = root();
    if (e.key === 'Escape') { e.stopPropagation(); if (cur.openBot) { cur.openBot = null; paint(); } else close(); return; }
    if (e.key === 'Tab') {
      const f = [...c.querySelectorAll('button,a[href],input:not([disabled])')].filter(x => !x.disabled && x.offsetParent !== null); if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || !c.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !c.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    }
  }, true);
  BB.on(() => { repaintAll(); });
})();
