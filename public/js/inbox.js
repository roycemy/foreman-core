/* Black Box vNext · Inbox (B) and "Anything on me?" (G). There is no Work tab: jobs and approvals live here.
   Needs you (approvals, spend and card requests, reconnects) is pinned on top; Latest is one flat newest-first job list. */
(function () {
  'use strict';
  const BB = window.BB, $ = BB.$, $$ = BB.$$, esc = BB.esc;
  const rail = $('#rail');

  /* reconnect "Later": snoozed for this browser for four hours */
  const SNOOZE = 'bb.snooze';
  const snoozed = () => { try { const o = JSON.parse(localStorage.getItem(SNOOZE) || '{}'); return o; } catch (e) { return {}; } };
  const isSnoozed = id => (snoozed()[id] || 0) > Date.now();
  BB.snooze = id => { const o = snoozed(); o[id] = Date.now() + 4 * 3600e3; try { localStorage.setItem(SNOOZE, JSON.stringify(o)); } catch (e) { } BB.emit(); };
  BB.needsYou = () => BB.onYou().filter(i => i.type !== 'unassigned' && !(i.type === 'reconnect' && isSnoozed(i.id)));

  /* ---------- job rows (shared by the rail, the phone inbox and the pop-down) ---------- */
  const jobAt = t => [t.finishedAt, t.startedAt, t.assignedAt, t.createdAt].filter(Boolean).sort().pop();
  BB.jobStatus = t => {
    if (t.status === 'queued' && !t.assignee) return { cls: 'q', word: t.unrouted ? 'Unrouted' : 'Unassigned' };
    /* truth first: a plan the server flags as stalled, or a queued job whose bot has no proven pickup path, says so */
    if (t.stuck) return { cls: 'fail', word: 'Stuck: no progress' };
    if (t.status === 'queued') {
      const qa = t.assignee && BB.agent(t.assignee);
      if (t.needsManualRun || (qa && qa.wake && qa.wake.channel === 'email' && qa.wake.verified === false)) return { cls: 'need', word: 'Needs a manual run' };
      if (qa && !qa.hosted && qa.providerId !== 'instinct' && BB.now() - Date.parse(t.assignedAt || t.createdAt) > 5 * 60000 && !BB.runningTask(qa)) return { cls: 'need', word: 'Needs a manual run' };
      return { cls: 'q', word: 'Queued' };
    }
    if(t.status==='waiting')return {cls:'q',word:'Waiting for previous part'};
    if (t.status === 'running') { if (t.orchestration && t.awaitingPickup) return { cls: 'q', word: 'Waiting for pickup' }; if (BB.budgetBlock(t)) return { cls: 'need', word: 'Blocked: budget' }; return BB.pendingReqs().some(q => q.taskId === t.id) ? { cls: 'need', word: 'Waiting for you' } : { cls: 'run', word: 'Running' }; }
    if (t.status === 'dismissed') return { cls: 'q', word: 'Dismissed' };
    if (t.status === 'done') return { cls: 'done', word: 'Done' };
    if (t.status === 'failed') return { cls: 'fail', word: 'Failed' };
    return { cls: 'q', word: BB.sentenceCase(t.status) };
  };
  BB.jobs = () => BB.tasks().slice().sort((x, y) => String(jobAt(y)).localeCompare(String(jobAt(x))));
  BB.jobWho = t => { if(t.orchestration)return [...new Set(t.partIds.map(id=>BB.task(id)?.assignee).filter(Boolean))].map(id=>BB.agent(id)).filter(Boolean);const shared = BB.sharedJobFor(t); if (shared) return shared.bots; const a = t.assignee && BB.agent(t.assignee); return a ? [a] : []; };
  BB.jobMeta = t => { const who = BB.jobWho(t); return (who.length ? who.map(a => a.name).join(' + ') : 'Unassigned') + ' · ' + BB.ago(jobAt(t)); };
  BB.jobAv = (t, size) => { const who = BB.jobWho(t); if (who.length > 1) return BB.duo(who, size || ''); return who.length ? BB.av(who[0], size) : `<span class="av ghost ${size || ''}" aria-hidden="true">?</span>`; };

  /* Assign ▾ : pick a bot for an unassigned job */
  BB.assignMenu = function (btn, taskId) {
    const old = $('.assign .menu.on'); if (old) old.classList.remove('on');
    let wrap = btn.closest('.assign'), m = wrap.querySelector('.menu');
    if (!m) { m = document.createElement('div'); m.className = 'menu'; m.setAttribute('role', 'menu'); wrap.appendChild(m); }
    const bots = BB.assignable();
    m.innerHTML = bots.length ? bots.map(a => `<button role="menuitem" type="button" data-bot="${a.id}">${BB.av(a, 's22')} ${esc(a.name)}</button>`).join('') : '<div class="who"><small>Connect a bot first.</small></div>';
    m.querySelectorAll('[data-bot]').forEach(b => b.onclick = async e => { e.stopPropagation(); m.classList.remove('on'); await BB.assign(taskId, b.dataset.bot); });
    m.classList.add('on'); const f = m.querySelector('button'); f && f.focus();
  };
  document.addEventListener('click', e => { if (!e.target.closest('.assign')) $$('.assign .menu.on').forEach(m => m.classList.remove('on')); });

  /* ---------- needs-you card ---------- */
  BB.itemCard = function (i, o) {
    o = o || {};
    const when = i.at ? ' · ' + esc(BB.ago(i.at)) : '', who = i.a ? `${BB.av(i.a, 's22')}${esc(i.a.name)}${when}` : `<span class="av ghost s22">?</span>${when.slice(3)}`;
    let title = esc(BB.itemTitle(i)), line = '', acts = '';
    if (i.type === 'email') { title = esc(i.q.status === 'outcome_unknown' ? 'Email outcome unknown' : 'Email sent'); line = esc((i.q.params && i.q.params.to) + ' · “' + ((i.q.params && i.q.params.subject) || '') + '”') + '<br>' + esc(BB.emailOutcome(i.q)) + (i.q.delivery && i.q.delivery.providerMessageId ? '<br><small>Resend id ' + esc(i.q.delivery.providerMessageId) + '</small>' : ''); acts = i.q.status === 'outcome_unknown' ? `<button class="b pri grow" type="button" data-d="reconcile">Reconcile</button>` : `<button class="b out grow" type="button" data-d="delivery">Check delivery</button>`; }
    if (i.type === 'notesave') { title = 'Note not saved yet'; line = BB.noteReview({ ...i.q, expiresAt: null }) + '<br><small>You approved this note, but saving it was interrupted. Finish saving to store exactly what you approved, once.</small>'; acts = `<button class="b pri grow" type="button" data-d="recover">Finish saving</button>`; }
    if (i.type === 'approval') { line = i.q.action === 'email.send' ? BB.emailReview(i.q) : i.q.action === 'notes.write' ? BB.noteReview(i.q) : i.q.action === 'pilot.handoff' && BB.pilotLine ? BB.pilotLine(i.q) : esc(BB.reqLine(i.q)); acts = `<button class="b pri grow" type="button" data-d="approve">Approve</button><button class="b out grow" type="button" data-d="deny">Deny</button>`; }
    if (i.type === 'spend') { line = esc(i.q.purpose) + ' · no payment rail is connected'; acts = `<button class="b pri grow" type="button" data-d="approve">Approve</button><button class="b out grow" type="button" data-d="deny">Deny</button>`; }
    if (i.type === 'card') { line = esc(i.q.purpose) + ' · example card'; acts = `<button class="b pri grow" type="button" data-d="approve">Approve</button><button class="b out grow" type="button" data-d="deny">Deny</button>`; }
    if (i.type === 'reconnect') { if (!i.a) { title = 'Reconnect unavailable'; line = 'This bot was removed. Its jobs stay paused.'; acts = `<button class="b ghost" type="button" data-later="${esc(i.id)}">Later</button>`; } else { title = 'Reconnect needed'; line = esc(i.a.name) + ' lost access. Reconnect to resume its jobs.'; acts = `<button class="b ink" type="button" data-rec="${i.a.id}">Reconnect</button><button class="b ghost" type="button" data-later="${esc(i.id)}">Later</button>`; } }
    if (i.type === 'dark') { title = (i.a ? i.a.name : 'A removed bot') + ' went dark'; line = 'No accepted activity for ' + esc(BB.dur(Date.now() - Date.parse(i.at))) + '. Authorization may still be saved.'; acts = `<button class="b out" type="button" data-bot="${i.a.id}">Check on it</button>`; }
    if (i.type === 'budget') { title = 'Blocked: action budget'; line = esc((i.a ? i.a.name : 'A bot') + ' hit a budget limit on \u201c' + i.t.title + '\u201d. ' + String(i.r.summary || '').replace(/^BLOCKED:\s*/, '') + ' Raise the budget in the bot\u2019s profile, or stop the job.'); acts = (i.a ? `<button class="b ink" type="button" data-budgetbot="${esc(i.a.id)}">Review budget</button>` : '') + `<button class="b ghost" type="button" data-stop="${esc(i.t.id)}">Stop job</button>`; }
    if (i.type === 'attention') { title = 'Needs attention'; line = '"' + esc(i.t.title) + '" was claimed ' + esc(String(i.t.claimAttempts || 'several')) + ' times without ever starting. Create a fresh job or run it yourself.'; acts = i.a ? `<button class="b ink" type="button" data-bot="${i.a.id}">Check on it</button>` : ''; }
    if (i.type === 'asleep') { title = esc(i.a.name) + ' is asleep'; line = '"' + esc(i.t.title) + '" has been waiting ' + esc(BB.durWords(Math.max(0, Date.parse(i.at) ? Date.now() - Date.parse(i.at) : 0))) + '. ' + esc(i.a.name) + ' missed two check-ins - paste it the run-my-queue message to wake it.'; acts = `<button class="b pri" type="button" data-runqueue="${i.a.id}">Run my queue</button><button class="b ink" type="button" data-bot="${i.a.id}">Check on it</button>`; }
    if (i.type === 'unassigned') { line = i.t.allAsleep ? 'Every bot is asleep right now - the first to check in takes it. Or pick one.' : i.t.unrouted ? 'Alter could not route this - no bot matched with scored history. Pick one.' : 'Waiting for someone to take it'; acts = `<span class="assign"><button class="b out" type="button" data-assign="${i.t.id}" aria-haspopup="menu">Assign ▾</button></span><button class="b ghost" type="button" data-dismiss="${i.t.id}">Dismiss</button>`; }
    return `<div class="appr" data-item="${esc(i.id)}"><div class="who">${who}</div><h4>${title}</h4><p>${line}</p><div class="btns">${acts}</div></div>`;
  };
  /* one handler for every Approve / Deny / Reconnect / Later / Assign button, wherever it is rendered */
  BB.bindItems = function (root, items) {
    root.querySelectorAll('[data-item]').forEach(card => {
      const i = items.find(x => x.id === card.dataset.item); if (!i) return;
      card.querySelectorAll('[data-d]').forEach(b => b.onclick = async e => {
        e.stopPropagation(); card.querySelectorAll('button').forEach(x => x.disabled = true);
        const j = await BB.decide(i, b.dataset.d, { reviewed: !!card.querySelector('.email-review') || !!card.querySelector('.note-review') }); if (j && !j.error) BB.collapse(card); else card.querySelectorAll('button').forEach(x => x.disabled = false);
      });
    });
    root.querySelectorAll('[data-runqueue]').forEach(b => b.onclick = async e => { e.stopPropagation(); const a = BB.agent(b.dataset.runqueue); if (!a) return; const msg = BB.nudgeText(a); try { await navigator.clipboard.writeText(msg); } catch (err) { window.prompt('Copy this run-my-queue message', msg); } BB.toast('Copied - paste it into ' + a.name); });
    root.querySelectorAll('[data-rec]').forEach(b => b.onclick = e => { e.stopPropagation(); BB.closeTop && BB.closeTop(); BB.reconnect && BB.reconnect(b.dataset.rec); });
    root.querySelectorAll('[data-later]').forEach(b => b.onclick = e => { e.stopPropagation(); const card = b.closest('[data-item]'); BB.collapse(card); setTimeout(() => BB.snooze(b.dataset.later), 440); });
    root.querySelectorAll('[data-assign]').forEach(b => b.onclick = e => { e.stopPropagation(); BB.assignMenu(b, b.dataset.assign); });
    root.querySelectorAll('[data-stop]').forEach(b => b.onclick = async e => {
      e.stopPropagation(); b.disabled = true;
      const j = await BB.stop(b.dataset.stop);
      if (j && !j.error) { const card = b.closest('[data-item]'); if (card) BB.collapse(card); } else b.disabled = false;
    });
    root.querySelectorAll('[data-budgetbot]').forEach(b => b.onclick = e => { e.stopPropagation(); BB.closeTop && BB.closeTop(); BB.closePop && BB.closePop(true); BB.openInspector && BB.openInspector(b.dataset.budgetbot, { tab: 'profile' }); });
    root.querySelectorAll('[data-dismiss]').forEach(b => b.onclick = async e => {
      e.stopPropagation(); b.disabled = true;
      const j = await BB.dismiss(b.dataset.dismiss);
      if (j && !j.error) { const card = b.closest('[data-item]'); if (card) BB.collapse(card); } else b.disabled = false;
    });
    root.querySelectorAll('[data-item] [data-bot]').forEach(b => b.onclick = e => { e.stopPropagation(); BB.closePop && BB.closePop(true); BB.closeSheet && BB.sheetOpen && BB.sheetOpen() && BB.closeSheet(); BB.openInspector(b.dataset.bot, { tab: 'profile' }); });
  };
  /* approved row: fade 200ms, then the list reflows 240ms */
  BB.collapse = function (el) {
    if (!el || BB.reduced()) { if (el) el.remove(); return; }
    el.classList.add('collapsing');
    setTimeout(() => { const h = el.offsetHeight; el.style.height = h + 'px'; el.classList.add('reflow'); el.style.overflow = 'hidden'; requestAnimationFrame(() => { el.style.height = '0px'; el.style.marginTop = el.style.marginBottom = '0px'; el.style.paddingTop = el.style.paddingBottom = '0px'; el.style.borderWidth = '0'; }); setTimeout(() => el.remove(), 260); }, 200);
  };

  /* ---------- the rail ---------- */
  function row(t) {
    const s = BB.jobStatus(t), un = t.status === 'queued' && !t.assignee;
    const right = un ? `<span class="assign act"><button class="b out sm" type="button" data-assign="${t.id}" aria-haspopup="menu">Assign ▾</button></span>` : `<span class="st ${s.cls}"><i></i>${s.word}</span>`;
    return `<div class="row" role="button" tabindex="0" data-job="${t.id}">${BB.jobAv(t)}<span class="t"><b>${esc(t.title)}</b><small>${esc(BB.jobMeta(t))}${BB.fallbackNote(t) ? ' · ' + esc(BB.fallbackNote(t)) : ''}${t.unrouted ? ' · unrouted' : ''}${t.handoffPlan && t.handoffPlan.length ? ' · then ' + t.handoffPlan.map(h => esc(h.botName)).join(' \u2192 ') + ' (planned)' : ''}${t.partIndex!=null ? ' · part '+(t.partIndex+1) : t.parentId ? ' · a handed-off part' : ''}</small></span>${right}</div>`;
  }
  function paintRail() {
    if (!rail.classList.contains('on')) return;
    const needs = BB.needsYou(), jobs = BB.jobs().slice(0, 40), sc = rail.querySelector('.scroll'), top = sc ? sc.scrollTop : 0;
    rail.innerHTML = `<div class="ph"><h2 id="rail-h">Inbox</h2><span class="meta">${esc(BB.teamSummary().calm ? 'Nothing on you' : BB.teamSummary().parts.join(' · '))}</span><button class="x" type="button" aria-label="Close inbox" data-close-rail>${BB.ICON.x}</button></div>
      <div class="scroll">${needs.length ? `<div class="sec">Needs you</div>${needs.map(i => BB.itemCard(i)).join('')}` : ''}
      <div class="sec" style="padding-top:14px">Latest</div>${jobs.length ? jobs.map(row).join('') : `<div class="empty"><b>No jobs yet</b><small>Ask the team for something from the floor.</small></div>`}</div>`;
    const s2 = rail.querySelector('.scroll'); if (s2) s2.scrollTop = top;
    rail.querySelector('[data-close-rail]').onclick = () => BB.closeRail();
    BB.bindItems(rail, needs.concat(BB.onYou()));
    rail.querySelectorAll('[data-job]').forEach(r => { const open = e => { if (e.target.closest('.assign')) return; const t = BB.task(r.dataset.job); if (!t) return; if(t.orchestration)return BB.go('#receipts/'+t.id);const who = BB.jobWho(t); if (who.length) BB.openInspector(who[0].id, { job: t.id }); }; r.onclick = open; r.onkeydown = e => { if (e.key === 'Enter') open(e); }; });
  }
  BB.openRail = function () {
    BB.closePop && BB.closePop(); BB.closeInspector && BB.closeInspector(true);
    if (BB.phone()) return BB.go('#inbox');
    if (BB.route().v !== 'floor') BB.go('#floor');
    rail.classList.add('on'); $('#stage') && $('#stage').classList.add('dim'); $('#ibtn').setAttribute('aria-expanded', 'true'); paintRail(); BB.floorFit && BB.floorFit();
    requestAnimationFrame(() => { const f = rail.querySelector('.appr button,.row'); (f || rail).focus && (f || rail).focus(); });
  };
  BB.closeRail = function () { if (!rail.classList.contains('on')) return; rail.classList.remove('on'); $('#ibtn').setAttribute('aria-expanded', 'false'); if (!BB.panelOpen()) $('#stage') && $('#stage').classList.remove('dim'); BB.floorFit && BB.floorFit(); };
  BB.panelOpen = () => rail.classList.contains('on') || $('#insp').classList.contains('on');
  BB.closePanels = () => { BB.closeRail(); BB.closeInspector && BB.closeInspector(); };
  BB.on(paintRail);
  $('#ibtn').onclick = e => { e.stopPropagation(); if (BB.openPop) return BB.togglePop(); rail.classList.contains('on') ? BB.closeRail() : BB.openRail(); };

  /* ---------- phone home: chat with the team (Royce, Dec 1). The owner's prompt is a bubble; bot activity and the
     combined answer arrive as bubbles with the office-floor characters; parts stay inside the receipt behind a tap. ---------- */
  const chatSeen = new Set();
  let chatPending = null; let chatBusy = false; // optimistic owner bubble until the created job lands in state
    const ncard = i => {
      const g = i.a ? BB.glyph(i.a) : '';
      const kav = i.a ? `<span class="kav" style="--av:${BB.avColor(i.a)}">${esc(BB.initials(i.a.name))}${g}</span>` : '<span class="kav merch">?</span>';
      let t = esc(BB.itemTitle(i)), l = '', b = '';
      if (['approval', 'spend', 'card'].includes(i.type)) {
        l = esc((i.a ? i.a.name + ' · ' : '') + (i.type === 'approval' ? ((i.q.params && (i.q.params.title || i.q.params.url)) || BB.reqLine(i.q)) + (i.q.costCents != null ? ' · ' + i.q.costCents + '¢' : '') : i.q.purpose));
        if (i.type === 'approval') t = esc((BB.ACTION_COPY[i.q.action] || {}).ask || i.q.label || i.q.action);
        b = `<div class="kbtns"><button class="b pri" type="button" data-d="approve"${BB.offline?' disabled':''}>Approve</button><button class="b out" type="button" data-d="deny"${BB.offline?' disabled':''}>Deny</button></div>`;
        return `<div class="swipe" data-item="${esc(i.id)}"><div class="under" aria-hidden="true">Approve</div><div class="kr">${kav}<div class="t"><b>${t}</b><small>${l}</small>${b}</div></div></div>`;
      }
      if (i.type === 'dark') return `<div class="kr" data-item="${esc(i.id)}">${kav}<div class="t"><b>${esc(i.a.name)} went dark</b><small>No accepted activity for ${esc(BB.dur(Date.now() - Date.parse(i.at)))}</small></div><button class="b out" type="button" style="height:36px;border-radius:11px" data-bot="${i.a.id}">Check</button></div>`;
      if (i.type === 'attention') return `<div class="kr" data-item="${esc(i.id)}">${kav}<div class="t"><b>Needs attention</b><small>"${esc(BB.shortTitle(i.t.title))}" was claimed ${esc(String(i.t.claimAttempts || 'several'))} times without ever starting</small></div>${i.a ? `<button class="b out" type="button" style="height:36px;border-radius:11px" data-bot="${i.a.id}">Check</button>` : ''}</div>`;
      if (i.type === 'asleep') return `<div class="kr" data-item="${esc(i.id)}">${kav}<div class="t"><b>${esc(i.a.name)} is asleep</b><small>"${esc(BB.shortTitle(i.t.title))}" is waiting - reconnect to wake it</small></div><button class="b out" type="button" style="height:36px;border-radius:11px" data-bot="${i.a.id}">Check</button></div>`;
      if (i.type === 'notesave') return `<div class="kr" data-item="${esc(i.id)}">${kav}<div class="t"><b>Note not saved yet</b><small>${esc((i.q.params && i.q.params.title) || 'untitled')} · saving was interrupted</small></div><button class="b pri" type="button" style="height:36px;border-radius:11px" data-d="recover">Finish saving</button></div>`;
      if (i.type === 'email') return `<div class="kr" data-item="${esc(i.id)}">${kav}<div class="t"><b>${esc(i.q.status === 'outcome_unknown' ? 'Email outcome unknown' : 'Email sent')}</b><small>${esc(((i.q.params && i.q.params.to) || '') + ' · ' + BB.emailOutcome(i.q))}${i.q.delivery && i.q.delivery.providerMessageId ? '<br>Resend id ' + esc(i.q.delivery.providerMessageId) : ''}</small></div>${i.q.status === 'outcome_unknown' ? `<button class="b pri" type="button" style="height:36px;border-radius:11px" data-d="reconcile">Reconcile</button>` : ''}</div>`;
      /* only a real reconnect item says "lost access"; any other type (budget, unassigned, future ones) gets a plain row with its own title */
      if (i.type !== 'reconnect' || !i.a) return `<div class="kr" data-item="${esc(i.id)}">${kav}<div class="t"><b>${t}</b></div></div>`;
      l = esc(i.a.name) + ' lost access' + (i.at ? ' ' + esc(BB.ago(i.at)) + (BB.ago(i.at) === 'just now' ? '' : ' ago') : '');
      return `<div class="kr" data-item="${esc(i.id)}">${kav}<div class="t"><b>Reconnect ${esc(i.a.name)}</b><small>${l}</small></div><button class="b out" type="button" style="height:36px;border-radius:11px" data-rec="${i.a.id}">Reconnect</button></div>`;
    };
  function paintPhone() {
    const v = $('#v-inbox'); if (!v || !v.classList.contains('on')) return;
    const needs = BB.needsYou(), sum = BB.teamSummary();
    const sub = BB.offline ? 'Connection unavailable. Showing the last update.' : !sum.calm ? sum.parts.join(' \u00b7 ') : sum.running ? sum.running + ' running' : 'Nothing on you';
    const orchPart = t => { const p = t.parentId && BB.task(t.parentId); return !!(p && p.orchestration); };
    const jobs = BB.jobs().filter(t => !orchPart(t) && !(BB.answerFront && BB.answerFront.isFollowup && BB.answerFront.isFollowup(t.id))).slice().sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt))).slice(-15);
    if (chatPending && (jobs.some(t => t.title === chatPending.title) || Date.now() - chatPending.at > 20000)) chatPending = null;
    let added = 0; const liveJobs = new Set();
    const fresh = bid => { if (chatSeen.has(bid)) return ''; chatSeen.add(bid); if (chatSeen.size > 600) chatSeen.clear(); added++; return ' in'; };
    const fig = (a, working) => a ? `<span class="chfig${working ? ' working' : ''}" style="--av:${BB.avColor(a)}" aria-hidden="true">${BB.figureSVG ? BB.figureSVG(a, { pose: 'stand' }) : BB.av(a, 's28')}</span>` : '';
    const dots = '<span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>';
    const clusters = [];
    if (chatPending) clusters.push(`<div class="msg own sending"><div class="bub">${esc(chatPending.title)}</div></div>`);
    for (const t of jobs) {
      const parts = t.orchestration ? (t.partIds || []).map(id => BB.task(id)).filter(Boolean) : [];
      const kids = parts.length ? parts : [t];
      const who = BB.jobWho(t);
      const ago = BB.ago(jobAt(t));
      let out = `<div class="msg own${fresh('o-' + t.id)}"><div class="bub">${esc(t.title)}</div><div class="mt">${esc(ago)}${/min|h$/.test(ago) ? ' ago' : ''}</div></div>`;
      const active = kids.filter(k => ['queued', 'running', 'waiting'].includes(k.status));
      const failed = kids.filter(k => ['failed', 'stopped'].includes(k.status));
      if (active.length && t.orchestration && BB.floorLive) {
        /* v4: one live row per team job that updates in place ("Muse: Drafting tiers…"), never one bubble per part */
        const L = BB.floorLive.phoneRow(t);
        if (L) { liveJobs.add(t.id); out += `<div class="msg bot live-row${fresh('l-' + t.id)}" data-job="${esc(t.id)}" aria-live="polite"><div class="bub act"><b>${esc(L.bot)}:</b> <span class="live-line">${esc(L.text)}…</span></div></div>`; }
      } else for (const k of active) {
        const a = k.assignee && BB.agent(k.assignee);
        out += `<div class="msg bot${fresh('w-' + k.id + '-' + k.status)}">${fig(a, k.status === 'running')}<div class="bub act"><b>${esc(a ? a.name : 'A bot')}</b> ${k.status === 'running' ? 'is working' + dots : 'is up next'}</div></div>`;
      }
      if (t.status === 'done') {
        /* the team's bubble IS the receipt (Dec 3): the full answer from the start, then What they did, Sources and one Share tap.
           No cut-off, no Show receipt, no trip to the Receipts page. Avatars sit on their own line above the bubble, never over text. */
        const f = BB.answerReceipt && BB.answerReceipt.item(t.id);
        const avs = who.length > 1 ? BB.duo(who, 's22') : who.length ? BB.av(who[0], 's22') : '';
        out += f ? `<div class="msg bot ar-msg${fresh('a-' + t.id)}"><div class="ar-who">${avs}<span>${esc(who.map(a => a.name).join(' + ') || 'Your team')}</span></div><div class="bub ar-bub">${BB.answerFront && f.kind === 'parts' ? BB.answerFront.phoneHTML(f) : BB.answerReceipt.html(f)}</div></div>`
          : `<div class="msg bot${fresh('a-' + t.id)}">${fig(who[0], false)}<div class="bub ans"><b>${esc((who[0] || {}).name || 'Done')}</b><span>Done.</span></div></div>`;
      } else if (failed.length && !active.length) {
        out += `<div class="msg bot${fresh('f-' + t.id)}" data-receipt="${t.id}" role="button" tabindex="0">${fig(who[0], false)}<div class="bub act"><b>${t.orchestration ? 'The team' : esc((who[0] || {}).name || 'A bot')}</b> didn't finish this. <small>Tap for details</small></div></div>`;
      }
      clusters.push(out);
    }
    const noBots = !BB.agents().length;
    /* the ask bar lives outside the re-rendered body so a sync repaint can never steal focus on iOS (Royce, Dec 1) */
    let body = v.querySelector('.chatbody');
    if (!body) {
      v.innerHTML = `<div class="chatbody"></div><form class="chatbar" id="chatbar"><input class="in" id="chat-in" maxlength="120" autocomplete="off" enterkeyhint="send" placeholder="Ask the team\u2026" aria-label="Ask the team"><button class="send" type="submit" aria-label="Send">\u2191</button></form>`;
      body = v.querySelector('.chatbody');
      bindChatbar(v.querySelector('#chatbar'));
    }
    body.innerHTML = `<div class="kh"><h1>Your HQ</h1><div class="end">${BB.work ? BB.work.btnHTML('wphone') : ''}${BB.acctAv ? BB.acctAv() : ''}</div></div><div class="ks">${esc(sub)}</div>
      ${needs.length ? `<div class="kl">Needs you</div>${needs.map(ncard).join('')}` : ''}
      <div class="chatlog" id="chatlog">${clusters.length ? clusters.join('') : `<div class="ks chatnone">${noBots ? 'Connect the bot you already use, then ask it something below.' : 'No jobs yet. Ask the team for something below.'}</div>${noBots ? '<div style="padding:10px 0"><button class="b ink" type="button" data-empty-connect style="min-height:44px">Connect a bot</button></div>' : ''}</div>`}</div>
      <div class="mobile-team-head"><h2>Your team</h2><button class="link" type="button" data-go-floor>View animated floor \u2197</button></div><div class="mobile-team">${BB.agents().filter(a=>!a.harness).map(a=>`<button type="button" class="mobile-bot" data-bot="${esc(a.id)}">${BB.av(a,'s28')}<span><b>${esc(a.name)}</b>${BB.statusChip&&BB.statusChip(a)||`<small data-team-bot="${esc(a.id)}">${esc((BB.floorLive && BB.floorLive.botLine(a)) || BB.statusLine(a))}</small>`}</span><span aria-hidden="true">\u2197</span></button>`).join('')||(BB.offline?'<p class="ks">Team status is unavailable. Try again when the connection returns.</p>':'')}</div>`;
    BB.bindItems(v, needs.concat(BB.onYou()));
    v.querySelectorAll('.swipe').forEach(bindSwipe);
    const connect=v.querySelector('[data-empty-connect]');if(connect)connect.onclick=()=>BB.openConnect();
    v.querySelectorAll('[data-receipt]').forEach(r => { const open = () => BB.go('#receipts/' + r.dataset.receipt); r.onclick = open; r.onkeydown = e => { if (e.key === 'Enter') open(); }; });
    /* a new answer scrolls into view from its top (the peek), not to its end; anything else keeps the newest message in view */
    if (added) { const sc = body, ins = body.querySelectorAll('.msg.in'), last = ins[ins.length - 1]; if (last && last.classList.contains('ar-msg')) sc.scrollTop = Math.max(0, last.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 64); else sc.scrollTop = sc.scrollHeight; }
    markMoreBelow(); requestAnimationFrame(markMoreBelow);
    const goF = v.querySelector('[data-go-floor]'); if (goF) goF.onclick = () => BB.go('#floor');
    v.querySelectorAll('.mobile-bot').forEach(b => b.onclick = () => BB.openInspector(b.dataset.bot));
  }
  /* round 2: fade the bottom of the phone chat only while there is more content below the visible edge */
  function markMoreBelow() {
    const sc = document.querySelector('#v-inbox .chatbody'); if (!sc) return;
    sc.classList.toggle('more-below', sc.scrollHeight - sc.clientHeight - sc.scrollTop > 4);
  }
  document.addEventListener('scroll', e => { if (e.target && e.target.classList && e.target.classList.contains('chatbody')) markMoreBelow(); }, true);
  addEventListener('resize', markMoreBelow);
  /* the live row updates in place (no re-render of the chat, so scroll and focus never jump) */
  setInterval(() => {
    const v = $('#v-inbox'); if (!v || !v.classList.contains('on') || !BB.floorLive || document.hidden) return;
    if (BB.floorLive.botLine) v.querySelectorAll('.mobile-team small[data-team-bot]').forEach(sm => { const a = BB.agent(sm.dataset.teamBot); const L = a && BB.floorLive.botLine(a); if (L && sm.textContent !== L) sm.textContent = L; });
    v.querySelectorAll('.live-row').forEach(row => {
      const id = row.dataset.job; const t = id && BB.task(id); if (!t) return;
      const L = BB.floorLive.phoneRow(t); if (!L) return;
      const b = row.querySelector('b'), l = row.querySelector('.live-line');
      if (b && b.textContent !== L.bot + ':') b.textContent = L.bot + ':';
      if (l && l.textContent !== L.text + '…') l.textContent = L.text + '…';
    });
  }, 1000);
  function bindChatbar(form) {
    const inp = form.querySelector('#chat-in');
    form.onsubmit = async e => {
      e.preventDefault(); if (chatBusy) return;
      const title = inp.value.trim(); if (!title) return;
      chatBusy = true; form.classList.add('busy');
      try {
        const multi = /;|\bthen\b|\bone (?:bot|agent) \w+[^.]*,\s*(?:and )?one\b|\band (?:write|draft|review|check|research|compare|summarize|design|build|make)\b/i.test(title) || (BB.namedSegs && BB.namedSegs(title)) || (BB.fanoutAsk && BB.fanoutAsk(title));
        if (multi) {
          const plan = await BB.api('/api/tasks/plan', 'POST', { title });
          if (plan && plan.parts && plan.parts.length > 1) {
            if (BB.reviewPartsFirst && BB.reviewPartsFirst()) { BB.reviewParts(title, plan); return; }
            const pj = await (BB.work ? BB.work.send('/api/tasks', { title, brief: '', orchestrate: true, parts: plan.parts }, title) : BB.api('/api/tasks', 'POST', { title, brief: '', orchestrate: true, parts: plan.parts }));
            if (pj.error) { BB.toast(pj.error); return; }
            inp.value = ''; BB.sync(true); paintPhone(); return; // the team's progress and answer arrive in this chat
          }
        }
        chatPending = { title, at: Date.now() }; inp.value = ''; paintPhone();
        const j = await (BB.work ? BB.work.send('/api/tasks', { title, brief: '', assignee: null, route: true }, title) : BB.api('/api/tasks', 'POST', { title, brief: '', assignee: null, route: true }));
        if (j.error) { chatPending = null; BB.toast(j.error); paintPhone(); return; }
        BB.sync(true);
      } finally { chatBusy = false; form.classList.remove('busy'); }
    };
  }
  /* swipe left to approve: an 8px threshold arms it, past 96px it approves; the buttons are always there */
  function bindSwipe(w) {
    const kr = w.querySelector('.kr'); let x0 = null, dx = 0, armed = false;
    w.addEventListener('touchstart', e => { if (e.target.closest('button')) return; x0 = e.touches[0].clientX; dx = 0; armed = false; }, { passive: true });
    w.addEventListener('touchmove', e => {
      if (x0 == null) return; dx = Math.min(0, e.touches[0].clientX - x0);
      if (!armed && dx < -8) { armed = true; w.classList.add('dragging'); if (navigator.vibrate) navigator.vibrate(8); }
      if (armed) kr.style.transform = 'translateX(' + Math.max(dx, -140) + 'px)';
    }, { passive: true });
    w.addEventListener('touchend', () => {
      if (x0 == null) return; x0 = null; w.classList.remove('dragging');
      if (armed && dx < -96) { const b = w.querySelector('[data-d=approve]'); kr.style.transform = 'translateX(-100%)'; b && b.click(); }
      else kr.style.transform = '';
    });
  }
  BB.on(paintPhone); BB.onRoute(r => { if (r.v === 'inbox') paintPhone(); });
})();
