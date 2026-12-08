/* Black Box vNext · core: API client, live state store, identity, presence and copy helpers.
   Every screen renders from BB.S (the server's /api/state plus /api/money and /api/cards). Nothing here invents data. */
(function () {
  'use strict';
  const BB = window.BB = window.BB || {};
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  BB.$ = $; BB.$$ = $$; BB.esc = esc;
  BB.reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  BB.phone = () => innerWidth <= 760;
  const sleep = ms => new Promise(r => setTimeout(r, ms)); BB.sleep = sleep;

  /* ---------- API ---------- */
  BB.onAuth = null;
  BB.api = async function (path, method, body) {
    const r = await fetch(path, { method: method || 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
    if (r.status === 401 && !/^\/api\/(auth|public)/.test(path)) { if (BB.onAuth) BB.onAuth(); const e = new Error('auth'); e.auth = true; throw e; }
    let j = {}; try { j = await r.json(); } catch (e) { }
    if (!r.ok && !j.error) j.error = 'Request failed (' + r.status + ')';
    j._status = r.status; return j;
  };

  /* ---------- route hooks (the router lives in app.js) ---------- */
  BB._routeHooks = []; BB.onRoute = fn => BB._routeHooks.push(fn);

  /* ---------- state ---------- */
  const subs = new Set();
  BB.S = null; BB.money = { requests: [] }; BB.cards = { proposals: [], bots: [], ledger: [] };
  BB.on = fn => { subs.add(fn); return () => subs.delete(fn); };
  BB.emit = () => { subs.forEach(fn => { try { fn(BB.S); } catch (e) { console.error(e); } }); };
  let syncing = null, lastSide = 0, retryAt = 0, syncFailures = 0;
  let clockOffset = 0; BB.now = () => Date.now() + clockOffset;
  BB.timeZone = 'America/New_York';
  BB.sync = async function (full) {
    if (syncing) return syncing;
    if (Date.now() < retryAt) return;
    syncing = (async () => {
      try {
        const side = full || Date.now() - lastSide > 300000;
        const [s, m, c] = await Promise.all([BB.api('/api/state'), side ? BB.api('/api/money').catch(() => null) : null, side ? BB.api('/api/cards').catch(() => null) : null]);
        if (!s || s.error) { const e = new Error((s && s.error) || 'State unavailable'); e.quota = s && (s.code === 'store_quota' || /max requests|quota|limit exceeded/i.test(s.error)); throw e; }
        syncFailures = 0; retryAt = 0;
        if (s && !s.error) { BB.S = s; const serverNow = Date.parse(s.now || ''); if (Number.isFinite(serverNow)) clockOffset = serverNow - Date.now(); }
        if (m && !m.error) BB.money = m;
        if (c && !c.error) BB.cards = c;
        if (side) lastSide = Date.now();
        BB.lastSync = Date.now(); BB.offline = false;
        BB.emit();
      } catch (e) { if (!e.auth) { syncFailures++; retryAt = Date.now() + (e.quota ? 900000 : Math.min(300000, 30000 * 2 ** Math.min(syncFailures, 4))); BB.offline = true; BB.emit(); } }
      finally { syncing = null; }
    })();
    return syncing;
  };
  let timer = null;
  BB.startPolling = () => { clearInterval(timer); timer = setInterval(() => { if (!document.hidden) BB.sync(); }, 30000); };
  // Local redraw only, no network and no telemetry: expire typing/availability promptly even during a dropped fetch.
  setInterval(() => { if (!document.hidden && BB.S) BB.emit(); }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && BB.S) BB.sync(true); });

  /* ---------- lookups ---------- */
  BB.agents = () => (BB.S && BB.S.agents) || [];
  BB.agent = id => BB.agents().find(a => a.id === id) || null;
  BB.tasks = () => (BB.S && BB.S.tasks) || [];
  BB.task = id => BB.tasks().find(t => t.id === id) || null;
  BB.pendingReqs = () => ((BB.S && BB.S.requests) || []).filter(q => q.status === 'pending');
  /* email.send after approval. Words follow evidence: Resend accepting it is not delivery; unknown stays unknown. */
  BB.EMAIL_STATE = { accepted: 'Accepted by Resend. Delivery not confirmed yet.', delivered: 'Delivered to the recipient’s mail server (Resend).', delayed: 'Delivery delayed (Resend).', bounced: 'Bounced: the recipient’s server rejected it.', complained: 'Delivered, then marked as spam.', failed: 'Resend could not send it.', suppressed: 'Not sent: the address is on Resend’s suppression list.', unknown: 'Outcome unknown. Nothing was retried.', not_sent: 'Not sent.' };
  BB.emailOutcome = q => q.status === 'outcome_unknown' ? 'Approved, but the result is unknown. Nothing was retried. Reconcile to find out.' : q.status === 'expired' ? 'Expired. Nothing was sent.' : q.status === 'blocked' ? 'Blocked: ' + (q.reason || 'something changed') + ' Nothing was sent.' : q.status === 'denied' ? 'Denied. Nothing was sent.' : q.status === 'failed' ? 'Not sent: ' + ((q.result && q.result.error) || 'Resend rejected it') : q.delivery ? BB.EMAIL_STATE[q.delivery.state] || 'Sent.' : 'Decision saved.';
  /* the exact email under review: every field in full, escaped, plus the fingerprint and expiry ---------- */
  BB.emailReview = q => {
    const p = q.params || {}, left = q.expiresAt ? Math.max(0, Math.round((Date.parse(q.expiresAt) - Date.now()) / 60000)) : null;
    return '<span class="email-review"><b>From</b> ' + esc(p.from) + '<br><b>To</b> ' + esc(p.to) + '<br><b>Subject</b> ' + esc(p.subject) + '</span><span class="email-body" style="display:block;white-space:pre-wrap;max-height:40vh;overflow:auto;margin:.5em 0;padding:.5em;border:1px solid currentColor;border-radius:6px">' + esc(p.text) + '</span><small>Fingerprint ' + esc(String(q.detailsHash || '').slice(0, 12)) + (q.expired ? ' · expired: approving now sends nothing' : left != null ? ' · expires in ' + left + ' min' : '') + ' · Alter sends it, not the bot</small>';
  };
  /* A note is approved only from a view that shows all of it: the title and full text Alter will write, escaped, with the fingerprint. */
  BB.noteReview = q => {
    const p = q.params || {}, left = q.expiresAt ? Math.max(0, Math.round((Date.parse(q.expiresAt) - Date.now()) / 60000)) : null;
    return '<span class="note-review"><b>Note</b> ' + esc(p.title) + '</span><span class="note-body" style="display:block;white-space:pre-wrap;max-height:40vh;overflow:auto;margin:.5em 0;padding:.5em;border:1px solid currentColor;border-radius:6px">' + esc(p.text) + '</span><small>Fingerprint ' + esc(String(q.detailsHash || '').slice(0, 12)) + (q.expired ? ' · expired: approving now saves nothing' : left != null ? ' · expires in ' + left + ' min' : '') + ' · Alter saves it to your workspace, not the bot</small>';
  };
  BB.reviewNote = function (item) {
    if (!BB.modal) return null;
    const box = BB.modal('<h3>Review this note</h3><p>' + BB.noteReview(item.q) + '</p><div class="btns"><button class="b pri grow" type="button" data-ok>Approve and save</button><button class="b out grow" type="button" data-no>Deny</button></div>', { label: 'Review note', wide: true });
    box.querySelector('[data-ok]').onclick = async () => { BB.closeModal(); await BB.decide(item, 'approve', { reviewed: true }); };
    box.querySelector('[data-no]').onclick = async () => { BB.closeModal(); await BB.decide(item, 'deny'); };
    return null;
  };
  BB.reviewEmail = function (item) {
    if (!BB.modal) return null;
    const box = BB.modal('<h3>Review this email</h3><p>' + BB.emailReview(item.q) + '</p><div class="btns"><button class="b pri grow" type="button" data-ok>Approve and send</button><button class="b out grow" type="button" data-no>Deny</button></div>', { label: 'Review email', wide: true });
    box.querySelector('[data-ok]').onclick = async () => { BB.closeModal(); await BB.decide(item, 'approve', { reviewed: true }); };
    box.querySelector('[data-no]').onclick = async () => { BB.closeModal(); await BB.decide(item, 'deny'); };
    return null;
  };
  /* Needs you: only an email whose outcome is unknown (the owner must reconcile). A sent email is a receipt, not unresolved work: it
     lives in Receipts with its provider id and delivery state. */
  /* A note the owner approved whose save never finished: offered as Finish saving. Decided here from decidedAt (or recoverStartedAt) and the
     server-synced clock with the server's own threshold, so it shows on the 1 s redraw rather than after the 30 s state cache; the server
     flag is honored too, and the recover route stays the authority (it refuses a save that is not yet stale). */
  const NOTE_STALE_MS = 120000;
  BB.noteFollowups = () => ((BB.S && BB.S.requests) || []).filter(q => q.action === 'notes.write' && (q.stalled || (['approved', 'recovering'].includes(q.status) && BB.now() - Date.parse(q.status === 'recovering' ? (q.recoverStartedAt || q.decidedAt) : q.decidedAt) > NOTE_STALE_MS)));
  BB.emailFollowups = () => ((BB.S && BB.S.requests) || []).filter(q => q.action === 'email.send' && q.status === 'outcome_unknown');
  /* Receipts: finished jobs plus standalone action receipts (no taskId), newest first. A job-linked receipt stays inside its job, each
     receipt id appears once, and a standalone receipt is linked to its request when that request is still in the retained history. */
  BB.receiptFeed = function () {
    const S = BB.S || {}, reqs = new Map((S.requests || []).map(q => [q.id, q])), seen = new Set();
    /* one entry per run: a plan's parts are nested under it (their own receipts stay reachable by link), and a plan whose parts are not all done is not listed as finished */
    const runs = new Map((window.BBWork ? window.BBWork.buildRuns(BB.tasks()) : []).map(r => [r.id, r]));
    const jobs = BB.tasks().filter(t => ['done', 'failed'].includes(t.status) && t.finishedAt && (!window.BBWork || (runs.has(t.id) && !runs.get(t.id).active))).map(t => ({ kind: 'job', at: t.finishedAt, t, run: runs.get(t.id) || null }));
    const acts = (S.receipts || []).filter(r => r && r.id && !r.taskId && !seen.has(r.id) && seen.add(r.id)).map(r => ({ kind: 'action', at: r.at, r, q: (r.requestId && reqs.get(r.requestId)) || null }));
    return jobs.concat(acts).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  };
  const OUTCOME_WORD = { completed: 'Done', denied: 'Denied', blocked: 'Blocked', expired: 'Expired', failed: 'Failed', unknown: 'Outcome unknown' };
  BB.receiptLine = function (x) {
    const r = x.r, q = x.q, c = BB.ACTION_COPY[r.action] || {};
    if (r.action === 'email.send' && r.outcome === 'completed') {
      const to = (q && q.params && q.params.to) || (r.params && r.params.to) || '', id = (q && q.delivery && q.delivery.providerMessageId) || r.providerMessageId;
      return 'Sent an email to ' + to + ' · ' + (q ? BB.emailOutcome(q) : 'Accepted by Resend. Delivery not confirmed yet.') + (id ? ' · Resend id ' + id : '');
    }
    return (c.ask || r.action) + ' · ' + (OUTCOME_WORD[r.outcome] || r.outcome) + (r.summary ? ' · ' + String(r.summary).slice(0, 140) : '');
  };

  /* ---------- presence: derived from the server's grant state, never from a stale heartbeat ---------- */
  BB.linkWaiting = null;
  BB.presence = function (d) {
    if (!d) return 'prepared'; if (d.status === 'revoked') return 'revoked';
    const c = d.connection, seen = !!(d.lastSeen || d.state || (c && c.lastCallAt));
    if (c && c.status) {
      if (c.status === 'needs_reauth') return 'reconnect'; if (c.status === 'revoked') return 'revoked'; if (c.status === 'not_applicable') return 'connected';
      if (c.status === 'active') return seen ? 'connected' : 'waiting'; if (c.status === 'verification_pending') return 'waiting';
      if (c.status === 'awaiting_bot') return BB.linkWaiting === d.id ? 'waiting' : 'prepared';
    }
    return seen ? 'connected' : (BB.linkWaiting === d.id ? 'waiting' : 'prepared');
  };
  BB.isGhost = a => ['prepared', 'waiting'].includes(BB.presence(a));

  /* ---------- identity: six characters, curated non-vermilion palette; avatar colour matches the figure ---------- */
  const CAST = [
    { k: 'headset', c: '#2B2D31', av: '#121212', body: 'blazer', acc: '#9AA3AC' },
    { k: 'beanie', c: '#2F5DA8', av: '#2F55A4', body: 'hoodie', acc: '#D9A441' },
    { k: 'glasses', c: '#1F6F6B', av: '#1F6F5C', body: 'coat', acc: '#2B2D31' },
    { k: 'scarf', c: '#6B4C7A', av: '#5B4470', body: 'sweater', acc: '#D9A441' },
    { k: 'cap', c: '#B9862E', av: '#9A7029', body: 'tee', acc: '#2B2D31' },
    { k: 'bun', c: '#4C6A7F', av: '#46627A', body: 'dress', acc: '#E9C46A' },
    { k:'visor', c:'#7A5C46', av:'#6E5240', body:'blazer', acc:'#2B2D31' }];
  BB.CAST = CAST;
  const PREF = { grok: 0, muse: 1, instinct: 2, manus:3, poke:4, chatgpt:5, devin:6 };
  const hash = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
  BB.hash = hash;
  let castMap = {}, castSig = '';
  function assignCast() {
    const as = BB.agents(), sig = as.map(a => a.id).join(','); if (sig === castSig) return; castSig = sig; castMap = {}; const used = new Set();
    as.forEach(a => { let i = PREF[(a.providerId || '').toLowerCase()]; if (i == null) i = hash(a.id) % CAST.length; let n = 0; while (used.has(i) && n < CAST.length) { i = (i + 1) % CAST.length; n++; } used.add(i); castMap[a.id] = i; });
  }
  BB.cast = a => { assignCast(); const i = castMap[a.id] != null ? castMap[a.id] : hash(a.id || a.name) % CAST.length; return CAST[i]; };
  BB.initials = n => String(n || '?').split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  BB.avColor = a => !a ? '#8C8C86' : BB.isGhost(a) ? '#8C8C86' : BB.cast(a).av;
  BB.av = (a, cls, extra) => `<span class="av ${cls || ''}" style="--av:${BB.avColor(a)}" aria-hidden="true">${esc(BB.initials(a ? a.name : '?'))}${extra || ''}</span>`;
  BB.duo = (list, size) => { const shown = list.slice(0, 3); return `<span class="duo">${shown.map(a => BB.av(a, size == null ? 's22' : size)).join('')}${list.length > 3 ? `<span class="more">+${list.length - 3}</span>` : ''}</span>`; };

  /* ---------- time and money ---------- */
  const DAY = 864e5;
  BB.ago = iso => {
    if (!iso) return ''; const s = Math.max(0, (BB.now() - Date.parse(iso)) / 1000);
    if (s < 45) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min'; if (s < 86400) return Math.round(s / 3600) + ' h';
    const d = new Date(iso); if (BB.now() - d < 7 * DAY) return d.toLocaleDateString([], { weekday: 'short' });
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };
  const dayKey = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: BB.timeZone });
  BB.when = iso => {
    if (!iso) return ''; const d = new Date(iso), t = BB.clock(iso);
    if (dayKey(iso) === dayKey(BB.now())) return 'Today ' + t;
    if (dayKey(iso) === dayKey(BB.now() - DAY)) return 'Yesterday';
    return d.toLocaleDateString('en-US', { timeZone: BB.timeZone, month: 'short', day: 'numeric', year: 'numeric' });
  };
  BB.clock = iso => iso ? new Date(iso).toLocaleTimeString('en-US', { timeZone: BB.timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) + ' ET' : '';
  BB.dateLong = iso => iso ? new Date(iso).toLocaleDateString('en-US', { timeZone: BB.timeZone, month: 'short', day: 'numeric', year: 'numeric' }) : '';
  BB.dur = ms => {
    if (!(ms >= 0)) return ''; const m = ms / 60000;
    if (m < 1) return Math.max(1, Math.round(ms / 1000)) + ' s'; if (m < 60) return Math.round(m) + ' min';
    const h = m / 60; if (h < 24) return (h < 10 ? Math.round(h * 10) / 10 : Math.round(h)) + ' h'; return Math.round(h / 24) + ' d';
  };
  BB.durWords = ms => { const s = BB.dur(ms), n = parseFloat(s), one = n === 1; const unit = { s: 'second', min: 'minute', h: 'hour', d: 'day' }[s.split(' ')[1]] || ''; return s ? s.split(' ')[0] + ' ' + unit + (one ? '' : 's') : ''; };
  BB.usd = c => '$' + (Number(c || 0) / 100).toFixed(2);
  BB.usdShort = c => { const v = Number(c || 0) / 100; return '$' + (v % 1 ? v.toFixed(2) : v.toFixed(0)); };
  /* model costs are stored in USD (fractional cents allowed) and only exist when a provider or bot reported them */
  BB.modelCost = usd => usd == null ? null : usd < 0.01 && usd > 0 ? '<$0.01' : '$' + Number(usd).toFixed(2);
  BB.cents = c => c + '¢';

  /* ---------- plain-language copy ---------- */
  BB.ACTION_COPY = {
    'web.fetch': { verb: 'Fetch web pages', what: 'Reads public sites while researching', ask: 'Read a web page', doing: 'reading the web' },
    'notes.write': { verb: 'Write notes', what: 'Saves drafts to your workspace', ask: 'Save a note', doing: 'writing a note' },
    'notes.delete': { verb: 'Delete notes', what: 'Removes notes from your workspace', ask: 'Delete workspace notes', doing: 'tidying notes' },
    'work.handoff': { verb: 'Hand off work', what: 'Passes a job to another bot', ask: 'Hand off a job', doing: 'handing off work' },
    'work.assign': { verb: 'Assign jobs', what: 'Gives a job to another bot', ask: 'Assign a job', doing: 'assigning a job' },
    'work.enqueue': { verb: 'Queue new jobs', what: 'Adds unassigned jobs to your inbox', ask: 'Queue a job', doing: 'queueing a job' },
    'email.send': { verb: 'Send email', what: 'Alter sends each email only after you approve it', ask: 'Send an email', doing: 'drafting an email' },
    'pilot.handoff': { verb: 'Trial handoff', what: 'Hands approved trial moments to another bot', ask: 'Hand moments to another bot', doing: 'picking moments' }
  };
  BB.MODE_COPY = { AUTO: 'Allowed', ASK: 'Ask first', NEVER: 'Never' };
  BB.reqTitle = q => {
    const c = BB.ACTION_COPY[q.action], p = q.params || {}, what = p.title || p.url || p.to || '';
    return (c ? c.ask : (q.label || q.action)) + (what ? ': “' + String(what).slice(0, 60) + '”' : '');
  };
  BB.reqLine = q => { const c = BB.ACTION_COPY[q.action]; return (c ? c.what.replace(/^./, m => m.toUpperCase()) : (q.label || '')) + (q.costCents != null ? ' · ' + q.costCents + '¢' : ''); };

  /* status for a bot, <= 4 plain words (full detail stays in the inspector) */
  const STOP = /^(the|a|an)$/i, CUT = /^(for|to|on|with|about|from|of|in|at|into|via|using|by)$/i;
  BB.shortTitle = t => {
    const w = String(t || '').replace(/[“”"']/g, '').replace(/\s+/g, ' ').trim().split(' ').filter(x => !STOP.test(x)); const out = []; let more = false;
    for (let i = 0; i < w.length; i++) { const x = w[i]; if (out.length >= 2 && CUT.test(x)) break; if (out.length === 4) { more = true; break; } out.push(x); }
    let s = out.join(' ').replace(/[.,:;·…-]+$/, ''); if (s.length > 32) { s = s.slice(0, 32).replace(/\s+\S*$/, ''); more = true; } if (!s) return ''; return s.charAt(0).toUpperCase() + s.slice(1) + (more ? '…' : '');
  };
  BB.runningTask = a => BB.tasks().filter(t => t.assignee === a.id && t.status === 'running').sort((x, y) => String(y.startedAt || y.createdAt).localeCompare(String(x.startedAt || x.createdAt)))[0] || null;
  /* true when the text addresses two or more connected bots with 'Name:' segments, so the parts planner should review it */
  BB.fanoutAsk = t => { if (/\b(work all together|all together|work together|collaborate|team up|all (?:three|the|your|of (?:the|your)) bots|all bots|every bot|everyone)\b/i.test(t)) return true; const as = BB.agents ? BB.agents() : []; let n = 0; for (const a of as) { const nm = String(a.name || '').trim(); if (!nm) continue; const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); if (new RegExp('\\b' + esc(nm) + '\\b', 'i').test(t)) { n++; continue; } const f = nm.split(/\s+/)[0]; if (f.length >= 3 && f !== nm && new RegExp('\\b' + esc(f) + '\\b', 'i').test(t)) n++; } return n >= 2; };
  BB.namedSegs = t => { const as = BB.agents ? BB.agents() : []; let n = 0; for (const a of as) { const nm = String(a.name || '').trim(); if (!nm) continue; const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); if (new RegExp('\\b' + esc(nm) + '\\s*:', 'i').test(t)) { n++; continue; } const f = nm.split(/\s+/)[0]; if (f.length >= 3 && f !== nm && new RegExp('\\b' + esc(f) + '\\s*:', 'i').test(t)) n++; } return n >= 2; };
  /* Provider capabilities drive both the setup prompt (connect.js) and honest pickup labels here: what a bot type can do out of the box, not what we wish it did. queueWatch/emailWake describe pickup paths the bot sets up itself from the paste; nothing is enabled server-side. */
  BB.PROVIDER_CAPS = {
    instinct: { mcp: true, emailWake: true, queueWatch: false, browserPairing: true },
    grok: { mcp: true, emailWake: true, queueWatch: false, browserPairing: true },
    muse: { mcp: true, emailWake: false, queueWatch: true, browserPairing: true },
    custom: { mcp: true, emailWake: false, queueWatch: false, browserPairing: true }
  };
  /* honest cadence wording: a 10-second queue watch must never read "every 0 min" */
  BB.fmtEvery = s => (s < 60 ? Math.round(s) + ' sec' : Math.round(s / 60) + ' min');
  BB.botState = function (a) {
    /* one source of truth for the floor, the roster, the inspector header and the crew pill */
    const p = BB.presence(a);
    if (p === 'revoked') return { kind: 'off', text: "Can't run · access revoked" };
    if (p === 'reconnect') return { kind: 'reconnect', text: "Can't run · needs re-paste" };
    if (p === 'prepared') return { kind: 'ghost', text: 'Not connected yet' };
    if (p === 'waiting') return { kind: 'ghost', text: 'Waiting to connect' };
    if (BB.S && BB.S.killed) return { kind: 'off', text: 'Paused (emergency stop)' };
    if (a.paused) return { kind: 'off', text: 'Paused' };
    if (BB.withOwner(a)) return { kind: 'talk', text: 'With you' };
    if (BB.onYou().some(i => i.a && i.a.id === a.id && ['approval', 'spend', 'card'].includes(i.type))) return { kind: 'needs', text: 'Waiting for you' };
    if (recentBlocked(a)) return { kind: 'blocked', text: 'Blocked' };
    const t = BB.runningTask(a);
    /* presence model: Muse with no declared cadence is message-mode (no verified push or poll hook) and never reads Live; it is honestly Dark until real work activity arrives. A Muse that declares a cadence is held to it like any poller. Poll-cadence bots are never Live: on time until they miss two beats, then Late. */
    const liveNow = p === 'connected' && !!a.lastSeen && (BB.now() - Date.parse(a.lastSeen)) < 60000;
    const poll = BB.pollSec(a);
    const last = a.lastSeen ? BB.ago(a.lastSeen) + (BB.ago(a.lastSeen) === 'just now' ? '' : ' ago') : 'never';
    if (a.providerId === 'muse' && !poll && !(t && liveNow)) return { kind: 'msg', text: 'Dark · acts when messaged', task: t };
    /* PR #28: authorization is not activity. No accepted activity means quiet, whatever the job list says. */
    if (BB.wentDark(a)) {
      if (poll) return { kind: 'late', text: 'Late · declared check-in every ' + BB.fmtEvery(poll) + ' · last activity ' + last, task: t };
      return { kind: 'dark', text: (t ? BB.sentenceCase(t.title) + ' · ' : '') + 'Went dark ' + BB.ago(a.lastSeen) + (BB.ago(a.lastSeen) === 'just now' ? '' : ' ago'), task: t };
    }
    if (poll && !t && a.instantWake) return { kind: 'poll', text: 'Instant wake on · backup check every ' + BB.fmtEvery(poll) + ' · last activity ' + last };
    if (poll && !t) return { kind: 'poll', text: 'Declared check-in every ' + BB.fmtEvery(poll) + ' · last activity ' + last };
    if (!poll && !t && a.instantWake) return { kind: 'poll', text: 'Instant wake on · last activity ' + last };
    if (BB.signal(a) === 'inactive') return { kind: 'quiet', text: t ? BB.sentenceCase(t.title) + ' · no recent activity' : a.hosted ? 'Runs when you assign a job' : 'No recent activity', task: t };
    if (t && BB.budgetBlock(t)) return { kind: 'blocked', text: 'Blocked: over action budget', task: t };
    if (t) return { kind: 'run', text: t.title, task: t };
    const st = a.state, age = st ? (BB.now() - Date.parse(st.at)) / 1000 : 1e9;
    if (st && age < 120 && st.kind === 'COMPLETED') return { kind: 'idle', text: 'Just finished' };
    return { kind: 'idle', text: 'Available' };
  };
  /* PR #29 (withOwner): explicit owner-conversation telemetry only, never heartbeats or presence. Cleared by an end event,
     60s without a real update, later work on a job, pause, revoke or the emergency stop. */
  BB.withOwner = function (a, at) {
    at = at || BB.now(); const c = a && a.ownerConversation;
    return !!c && c.phase !== 'end' && a.status === 'active' && BB.presence(a) === 'connected' && !a.paused && !(BB.S && BB.S.killed)
      && at - Date.parse(c.at) < 60000 && at >= Date.parse(c.at)
      && !(['TASK_STARTED', 'TOOL_USED', 'ACTION_REQUESTED', 'HANDOFF'].includes(a.state && a.state.kind) && Date.parse(a.state.at) >= Date.parse(c.at));
  };
  /* PR #28 (floorActivitySignal): activity is evidence-based; authorization is not activity. */
  BB.signal = function (a, at) {
    at = at || BB.now(); const seen = Date.parse((a && a.lastSeen) || '');
    const ps = BB.pollSec(a);
    if (!a || BB.presence(a) !== 'connected' || !Number.isFinite(seen) || at - seen >= (ps ? 2 * ps * 1000 : BB.DARK_MS) || a.status === 'revoked' || (BB.S && BB.S.killed) || a.paused || recentBlocked(a)) return 'inactive';
    return BB.withOwner(a, at) || BB.runningTask(a) ? 'working' : 'available';
  };
  /* self-declared poll cadence in seconds, reported by the bot on its authenticated gateway calls; 0 means no declared cadence */
  BB.pollSec = a => { const s = Number(a && a.pollSec); return Number.isFinite(s) && s >= 60 && s <= 3600 ? s : 0; };
  /* console heartbeat is 60s, so the flat dark rule is 150s = 2.5 missed beats; a bot between beats never reads dark. Pollers go dark after two missed beats of their own declared cadence. Authorization may still be saved. botlink has no heartbeat expectation: Quiet shows as No recent activity, never Went dark */
  BB.DARK_MS = 150000;
  BB.wentDark = (a, at) => {
    if (!a || a.status !== 'active' || !a.connection || a.connection.status !== 'active' || a.connection.transport === 'botlink' || !a.lastSeen) return false;
    /* a gateway-key bot only goes dark if it was checking in and stopped. polledAt null = the server knows it never checked in: idle, not dark.
       polledAt absent = an older server sent no evidence either way, so the last-seen rule stays. */
    const pa = a.connection.polledAt, last = a.connection.transport === 'gateway' && pa !== undefined ? pa : a.lastSeen; if (!last) return false;
    const ps = BB.pollSec(a);
    return ((at || BB.now()) - Date.parse(last)) >= (ps ? 2 * ps * 1000 : BB.DARK_MS);
  };
  /* the owner alarm only covers live channels: pollers show Late in their own status and Muse is Dark by default */
  BB.goneDark = (a, at) => BB.wentDark(a, at) && !BB.pollSec(a) && a.providerId !== 'muse';
  BB.SIGNAL_COPY = { working: 'Working', available: 'Available', inactive: 'No recent activity' };
  BB.statusLine = a => { const s = BB.botState(a); return s.kind === 'run' ? BB.sentenceCase(s.text) : s.text; };
  /* the connection status chip: Live only when a channel acked inside its expectation, poll cadence in blue, Late in amber, Dark in grey, red only for Needs re-paste */
  BB.channelTag = a => {
    const p = BB.presence(a);
    if (p === 'reconnect') return { cls: 'need', text: "Can't run · needs re-paste" };
    if (p === 'revoked') return { cls: 'need', text: "Can't run · access revoked" };
    if (p !== 'connected') return { cls: 'q', text: { waiting: 'Waiting for the bot', prepared: 'Not connected yet' }[p] || 'Not connected' };
    const k = BB.botState(a).kind;
    if (k === 'msg' || k === 'dark') return { cls: 'dim', text: k === 'msg' ? 'Dark · acts when messaged' : 'Dark' };
    if (k === 'late') return { cls: 'late', text: 'Late' };
    if (BB.pollSec(a) && a.instantWake) return { cls: 'poll', text: 'Instant wake on · backup every ' + BB.fmtEvery(BB.pollSec(a)) };
    if (BB.pollSec(a)) return { cls: 'poll', text: 'Declared check-in every ' + BB.fmtEvery(BB.pollSec(a)) };
    return { cls: 'run', text: 'Live' };
  };
  /* the copy-nudge message the owner can paste into a dark or late bot's chat */
  BB.nudgeText = a => {
    const n = BB.tasks().filter(t => t.assignee === a.id && t.status === 'queued').length;
    return 'Run your Alter queue now: call foreman_queue_probe. For every job it reports, claim it with foreman_next_task, do the brief, complete it with foreman_complete_task with the real result, then check again until nothing is queued, oldest first. ' + (n ? n + (n === 1 ? ' job is' : ' jobs are') + ' waiting for you right now.' : 'The owner wants a check-in.');
  };
  /* the visible note when Alter moved a job off a sleeping bot onto an awake one */
  BB.fallbackNote = t => {
    const fb = ((t && t.reassignments) || []).filter(x => x.by === 'auto-asleep').pop();
    if (!fb) return '';
    const from = BB.agent(fb.from), to = BB.agent(fb.to);
    return (from ? from.name : 'First bot') + ' was asleep - handed to ' + (to ? to.name : 'another bot');
  };
  BB.byLabel = t => {
    if (!t || !['done', 'failed'].includes(t.status)) return '';
    const r = t.assignee && BB.agent(t.assignee), name = (r && r.name) || 'the bot';
    return t.runByAlter ? ' · by Alter for ' + name : ' · by ' + name;
  };
  BB.sentenceCase = s => { s = String(s || ''); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; };

  /* ---------- activity: shown only while it is happening; message > research > write ---------- */
  const RECENT = 75;
  const recent = a => ((BB.S && BB.S.events) || []).filter(e => e.agentId === a.id && (BB.now() - Date.parse(e.at)) / 1000 < RECENT);
  /* the old shell's "blocked" state: a blocked or failed event in the last 9 seconds */
  function recentBlocked(a) { return ((BB.S && BB.S.events) || []).some(e => e.agentId === a.id && ['blocked', 'failed'].includes(e.type) && (BB.now() - Date.parse(e.at)) / 1000 < 9); }
  BB.activity = function (a) {
    if (!BB.S || BB.isGhost(a) || BB.presence(a) !== 'connected' || a.status !== 'active' || a.paused || BB.S.killed) return null;
    if (BB.withOwner(a)) return 'message';
    if (BB.signal(a) === 'inactive' || ['needs', 'off', 'reconnect', 'blocked'].includes(BB.botState(a).kind)) return null;
    const evs = recent(a).sort((x, y) => Date.parse(y.at) - Date.parse(x.at));
    const latest = evs.find(e => !e.presenceOnly && e.type !== 'owner_conversation');
    if (latest && ['COMPLETED', 'FAILED', 'WAITING', 'BLOCKED'].includes(latest.kind)) return null;
    if (evs.some(e => (e.type === 'attempt' && e.action === 'web.fetch') || (e.kind === 'TOOL_USED' && /fetch|search|research|read|brows|look/i.test(e.text)))) return 'research';
    if (evs.some(e => (e.type === 'attempt' && e.action === 'notes.write') || (e.kind === 'TOOL_USED' && /writ|draft|note|edit|calling/i.test(e.text)))) return 'write';
    return null;
  };
  BB.GLYPH = {
    message: '<svg viewBox="0 0 16 16" fill="none" stroke="#121212" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5A1.5 1.5 0 0 1 4.5 3h7A1.5 1.5 0 0 1 13 4.5v4.5a1.5 1.5 0 0 1-1.5 1.5H7l-3 2.5v-2.5h0A1.5 1.5 0 0 1 3 9z"/></svg>',
    research: '<svg viewBox="0 0 16 16" fill="none" stroke="#121212" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="3.8"/><path d="M10 10l3 3"/></svg>',
    write: '<svg viewBox="0 0 16 16" fill="none" stroke="#121212" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M10.5 3.5l2 2L6 12l-2.8.8L4 10z"/></svg>',
    tick: '<svg viewBox="0 0 16 16" fill="none" stroke="#121212" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8.4l2.6 2.6L12 5.4"/></svg>'
  };
  BB.GLYPH_LABEL = { message: 'Messaging you', research: 'Researching', write: 'Writing' };
  BB.glyph = (a, delay) => { const k = BB.activity(a); return k ? `<i class="gl" style="--bd:${delay || 0}s" title="${BB.GLYPH_LABEL[k]}" aria-label="${BB.GLYPH_LABEL[k]}">${BB.GLYPH[k]}</i>` : ''; };

  /* ---------- shared jobs: one per root job with two or more different bots working on it ---------- */
  BB.sharedJobs = function () {
    const ts = BB.tasks(), byId = {}; ts.forEach(t => byId[t.id] = t);
    const live = t => t && ['running', 'queued'].includes(t.status);
    const root = t => { let r = t, n = 0; while (r.parentId && byId[r.parentId] && n++ < 8) r = byId[r.parentId]; return r; };
    const groups = {};
    ts.filter(t => t.status === 'running' && t.assignee).forEach(t => {
      const rt = root(t), g = groups[rt.id] || (groups[rt.id] = { id: rt.id, title: rt.title, bots: new Set(), tasks: [] });
      g.bots.add(t.assignee); g.tasks.push(t);
      /* a delegating bot is part of the job while its own part is still open */
      if (t.createdBy && t.createdBy !== 'owner' && t.createdBy !== t.assignee && BB.agent(t.createdBy)) {
        const parent = t.parentId && byId[t.parentId];
        if (!parent || live(parent)) g.bots.add(t.createdBy);
      }
      if (rt !== t && rt.assignee && live(rt)) g.bots.add(rt.assignee);
    });
    return Object.values(groups).map(g => ({ id: g.id, title: g.title, tasks: g.tasks, bots: [...g.bots].map(BB.agent).filter(a => a && !BB.isGhost(a)) })).filter(g => g.bots.length >= 2);
  };
  BB.sharedJobFor = t => BB.sharedJobs().find(g => g.tasks.some(x => x.id === t.id) || g.id === t.id) || null;

  /* a running job whose bot hit an action-budget limit stays "running" until the owner acts. Surface it from the blocked
     receipts; a later successful action on the same job clears it, and stopping/finishing the job ends it. */
  BB.budgetBlock = function (t) {
    if (!t || t.status !== 'running') return null;
    const rs = ((BB.S && BB.S.receipts) || []).filter(r => r.taskId === t.id);
    const block = rs.filter(r => r.outcome === 'blocked' && /^limit_/.test(r.code || '')).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
    if (!block) return null;
    return rs.some(r => String(r.at) > String(block.at) && ['completed', 'simulated'].includes(r.outcome)) ? null : block;
  };

  /* ---------- "on you": approvals + reconnects + bots that went dark + unassigned jobs ---------- */
  BB.onYou = function () {
    const items = [];
    BB.pendingReqs().forEach(q => { const a = BB.agent(q.agentId); items.push({ type: 'approval', id: 'req:' + q.id, at: q.createdAt, a, q }); });
    BB.emailFollowups().forEach(q => items.push({ type: 'email', id: 'email:' + q.id, at: q.executedAt || q.decidedAt, a: BB.agent(q.agentId), q }));
    BB.noteFollowups().forEach(q => items.push({ type: 'notesave', id: 'notesave:' + q.id, at: q.decidedAt, a: BB.agent(q.agentId), q }));
    ((BB.money && BB.money.requests) || []).filter(q => q.status === 'pending_review' && Date.parse(q.expiresAt) > BB.now()).forEach(q => items.push({ type: 'spend', id: 'spend:' + q.id, at: q.createdAt, a: BB.agent(q.agentId), q }));
    ((BB.cards && BB.cards.proposals) || []).filter(q => q.status === 'pending' && Date.parse(q.expiresAt) > BB.now()).forEach(q => items.push({ type: 'card', id: 'card:' + q.id, at: q.createdAt, a: BB.agent(q.botId), q }));
    BB.agents().filter(a => BB.presence(a) === 'reconnect').forEach(a => items.push({ type: 'reconnect', id: 'rec:' + a.id, at: (a.connection && a.connection.failedAt) || a.lastSeen, a }));
    /* the same 60-second rule as the went-dark banner: a dark bot is something the owner should know about */
    BB.agents().filter(a => BB.goneDark(a)).forEach(a => items.push({ type: 'dark', id: 'dark:' + a.id, at: a.lastSeen, a }));
    /* a queued job waiting on a poller or Muse that missed two of its own check-in beats: name the job, offer the wake path */
    BB.tasks().filter(t => t.status === 'queued' && t.assignee).forEach(t => {
      const a = BB.agent(t.assignee);
      if (a && !a.hosted && BB.wentDark(a) && !BB.goneDark(a) && !BB.runningTask(a)) items.push({ type: 'asleep', id: 'asleep:' + t.id, at: t.assignedAt || t.createdAt, a, t });
    });
    BB.tasks().forEach(t => { const b = BB.budgetBlock(t); if (b) items.push({ type: 'budget', id: 'budget:' + t.id + ':' + b.id, at: b.at, a: BB.agent(t.assignee), t, r: b }); });
    BB.tasks().filter(t => t.status === 'queued' && !t.assignee).forEach(t => items.push({ type: 'unassigned', id: 'task:' + t.id, at: t.createdAt, t }));
    /* a job the server failed after repeated dead claims: it will never finish on its own */
    BB.tasks().filter(t => t.needsAttention).forEach(t => items.push({ type: 'attention', id: 'attn:' + t.id, at: t.finishedAt || t.updatedAt || t.createdAt, a: t.assignee ? BB.agent(t.assignee) : null, t }));
    const rank = { approval: 0, spend: 0, card: 0, attention: 0, budget: 0, email: 1, reconnect: 1, dark: 1, asleep: 1, unassigned: 2 };
    return items.sort((x, y) => rank[x.type] - rank[y.type] || String(y.at || '').localeCompare(String(x.at || '')));
  };
  /* One summary for the crew pill, the pop-down, the rail and the phone Inbox, all on the 60-second activity rule.
     It never says "all on track" or "handling it" while a bot is dark or anything needs the owner. */
  BB.teamSummary = function (at) {
    at = at || BB.now();
    const as = BB.agents().filter(a => a.status !== 'revoked'), dark = as.filter(a => BB.goneDark(a, at));
    const active = as.filter(a => BB.signal(a, at) !== 'inactive'), working = as.filter(a => BB.signal(a, at) === 'working');
    const needs = BB.onYou().filter(i => i.type !== 'dark' && !(i.type === 'email' && i.q.status === 'executed')).length;
    const stuck = BB.tasks().filter(t => t.stuck === true).length;
    const running = BB.tasks().filter(t => t.status === 'running' && t.assignee && BB.agent(t.assignee) && BB.signal(BB.agent(t.assignee), at) === 'working').length;
    const parts = [];
    if (needs) parts.push(needs + (needs === 1 ? ' needs' : ' need') + ' you');
    if (dark.length) parts.push(dark.length === 1 ? dark[0].name + ' went dark' : dark.length + ' went dark');
    if (stuck) parts.push(stuck === 1 ? '1 job stuck' : stuck + ' jobs stuck');
    const calm = !needs && !dark.length && !stuck;
    if (calm) parts.push(working.length ? working.length + ' busy' : 'all on track');
    return { total: as.length, active: active.length, working: working.length, dark, needs, running, calm, count: active.length + ' of ' + as.length + ' active', parts, text: active.length + ' of ' + as.length + ' active · ' + parts.join(' · ') };
  };

  /* ---------- decisions ---------- */
  BB.decide = async function (item, d, opts) {
    let j;
    /* An email is approved only from a view that shows all of it. Compact cards (floor tray, lists, pop-down) open the full review instead. */
    if (item.type === 'approval' && item.q.action === 'email.send' && d === 'approve' && !(opts && opts.reviewed)) return BB.reviewEmail(item);
    if (item.type === 'approval' && item.q.action === 'notes.write' && d === 'approve' && !(opts && opts.reviewed)) return BB.reviewNote(item);
    /* a trial handoff is approved only from the review that shows the recipient and the exact package */
    if (item.type === 'approval' && item.q.action === 'pilot.handoff' && d === 'approve' && !(opts && opts.reviewed)) return BB.reviewHandoff ? BB.reviewHandoff(item) : null;
    if (item.type === 'approval') j = await BB.api('/api/requests/' + item.q.id + '/' + (d === 'deny' ? 'deny' : 'approve'), 'POST', { detailsHash: item.q.detailsHash });
    else if (item.type === 'email') j = await BB.api('/api/requests/' + item.q.id + '/' + (item.q.status === 'outcome_unknown' ? 'reconcile' : 'delivery'), 'POST');
    else if (item.type === 'notesave') j = await BB.api('/api/requests/' + item.q.id + '/recover', 'POST', {});
    else if (item.type === 'spend') j = await BB.api('/api/money/' + item.q.id + '/' + (d === 'deny' ? 'deny' : 'approve'), 'POST', { detailsHash: item.q.detailsHash });
    else if (item.type === 'card') j = await BB.api('/api/cards/' + item.q.id + '/' + (d === 'deny' ? 'deny' : 'approve'), 'POST', { detailsHash: item.q.detailsHash });
    BB.toast(BB.outcome(item, j, d)); await BB.sync(true); return j;
  };
  BB.outcome = function (item, j, d) {
    if (!j || j.error) return 'Not confirmed: ' + ((j && j.error) || 'try again');
    if (item.type === 'notesave') { const st = j.request && j.request.status; return st === 'executed' ? 'Saved. The note you approved is in your workspace.' : st === 'blocked' ? 'Not saved: ' + (j.request.reason || 'a permission or limit changed') : st === 'failed' ? 'Not saved: ' + ((j.request.result && j.request.result.error) || 'see the job log') : 'Decision saved.'; }
    if (item.type === 'approval' || item.type === 'email') {
      const q = j.request, st = q && q.status;
      if (q && q.action === 'email.send') return BB.emailOutcome(q);
      if (q && q.action === 'pilot.handoff' && st === 'executed') return 'Approved. Alter queued one caption job for ' + ((q.params && q.params.to) || 'the second bot') + '.';
      if (st === 'executed' && j.receipt && j.receipt.outcome === 'completed') return 'Approved. It ran and left a receipt.';
      if (st === 'denied') return 'Denied. Nothing ran.';
      if (st === 'blocked') return 'Blocked: ' + (q.reason || 'a permission or limit changed');
      if (st === 'failed') return 'Approved, but it failed: ' + (q.reason || (q.result && q.result.error) || 'see the job log');
      return 'Decision saved.';
    }
    if (item.type === 'spend') { const s = j.request && j.request.status; return s === 'denied' ? 'Spend denied.' : s === 'approved_not_connected' ? 'Spend approved. No payment rail is connected, so nothing was charged.' : 'Spend ' + String(s || 'updated').replace(/_/g, ' ') + '.'; }
    if (item.type === 'card') { const s = j.proposal && j.proposal.status; return s === 'simulated' ? 'Approved on the example card. No real money moved.' : s === 'denied' ? 'Card charge denied.' : s === 'limit_blocked' ? 'Over the daily limit. Not charged.' : 'Card request ' + String(s || 'updated').replace(/_/g, ' ') + '.'; }
    return 'Done.';
  };
  BB.assign = async function (taskId, botId) {
    const j = await BB.api('/api/tasks/' + taskId + '/assign', 'POST', { assignee: botId });
    BB.toast(j.error ? j.error : 'Assigned to ' + ((BB.agent(botId) || {}).name || 'the bot') + '.'); await BB.sync(true); return j;
  };
  BB.dismiss = async function (taskId) {
    const j = await BB.api('/api/tasks/' + taskId + '/dismiss', 'POST', {});
    BB.toast(j.error ? j.error : 'Dismissed. It stays in the job history.'); await BB.sync(true); return j;
  };
  BB.stop = async function (taskId) {
    const j = await BB.api('/api/tasks/' + taskId + '/stop', 'POST', {});
    BB.toast(j.error ? j.error : 'Stopped. It stays in the job history.'); await BB.sync(true); return j;
  };
  BB.assignable = () => BB.agents().filter(a => a.status === 'active' && !a.paused && !BB.isGhost(a) && BB.presence(a) !== 'reconnect');

  /* ---------- toast ---------- */
  let tt = null;
  BB.toast = function (msg) { let t = $('#toast'); if (!t) return; t.textContent = msg; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3600); };

  /* ---------- icons ---------- */
  BB.ICON = {
    x: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
    up: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 13V3M4 7l4-4 4 4"/></svg>',
    plus: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>',
    chev: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5L10.5 8 6 12.5"/></svg>',
    inbox: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 13l2.5-7h11L20 13v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M4 13h4.5l1.5 2.5h4l1.5-2.5H20"/></svg>',
    receipt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg>',
    card: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h3"/></svg>',
    floor: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M8 2l6 3.2-6 3.2-6-3.2z"/><path d="M2 8.4l6 3.2 6-3.2"/></svg>',
    stop: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M5.2 1.5h5.6l3.7 3.7v5.6l-3.7 3.7H5.2l-3.7-3.7V5.2z"/><path d="M6.3 5.5v5M9.7 5.5v5" stroke-linecap="round"/></svg>',
    link: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M6.6 9.4 9.4 6.6M4.9 8.2 3.6 9.5a2.3 2.3 0 0 0 3.2 3.2l1.3-1.3M11.1 7.8l1.3-1.3a2.3 2.3 0 0 0-3.2-3.2L7.9 4.6"/></svg>',
    grid: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M2.5 6.5h11M6.5 6.5v7"/></svg>',
    out: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3H3.5v10H6M10 5l3 3-3 3M13 8H6.5"/></svg>',
    room: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M8 2l6 3.2v5.6L8 14l-6-3.2V5.2z"/></svg>'
  };
})();

(function(){const B=window.BB;B.partsHTML=function(t,children){if(!t.orchestration)return '';return '<section class="parts-progress"><h2>Parts and owners</h2><p>Sequential tasks in Alter, not a live bot-to-bot call.</p>'+t.partIds.map((id,i)=>{const c=B.task(id)||(children||[]).find(x=>x.id===id);if(!c)return '<p>Part '+(i+1)+' unavailable</p>';const a=B.agent(c.assignee);return '<a href="#receipts/'+B.esc(c.id)+'"><span>'+(i+1)+'</span><div><b>'+B.esc(c.title)+'</b><small>'+B.esc(a?a.name:'First available bot')+' · '+B.esc(c.status==='waiting'?'Waiting for previous part':c.status)+'</small></div><span>↗</span></a>'}).join('')+'</section>';};})();
