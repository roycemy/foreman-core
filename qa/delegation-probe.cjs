// Alter QA collaboration probe (GitHub Actions runner).
// End-to-end check of bot teamwork: file ONE "QA collaboration probe" job through the same /api/tasks
// path the task box uses (filing itself wakes the bot), assigned to one lead bot. The brief requires
// the lead to delegate one part to every other active bot on the floor (as QA-prefixed sub-jobs) and
// combine their answers. The probe then watches: did the lead claim it, did sub-jobs appear for the
// other bots, did those bots claim and finish, did the lead finish with a combined result. Writes a
// markdown report; exits non-zero when the lead (or a bot with instant wake) dropped its work.
//
// Env: ALTER_QA_KEY (repo secret) must match the server's Vercel env. BASE defaults to prod.
const BASE = process.env.QA_BASE || 'https://www.alterhq.app';
const KEY = process.env.ALTER_QA_KEY || '';
const POLL_MS = 60 * 1000;
const WINDOW_MIN = Number(process.env.QA_WINDOW_MIN || 16);
if (!KEY) { console.error('ALTER_QA_KEY missing'); process.exit(2); }

const { partMembership } = require('./part-match.cjs');
const H = { 'x-alter-qa': KEY, 'Origin': BASE, 'Content-Type': 'application/json' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const isoZ = d => new Date(d).toISOString().replace('.000Z', 'Z');

async function api(path, opts) {
  const res = await fetch(BASE + '/api' + path, { headers: H, ...opts });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text: text.slice(0, 300) };
}

(async () => {
  const t0 = Date.now();
  const first = await api('/qa-status');
  if (first.status !== 200) { console.error('qa-status failed:', first.status, first.text); process.exit(2); }
  const agents = (first.json.agents || []).filter(a => a.status === 'active' && !a.paused);
  if (!agents.length) { console.error('no active bots in qa-status'); process.exit(2); }

  // Lead: a bot with instant wake (auto pickup), preferring one named like Instinct.
  const lead = agents.find(a => a.instantWake && /instinct/i.test(a.name)) || agents.find(a => a.instantWake) || agents[0];
  const others = agents.filter(a => a.id !== lead.id);
  const hour = new Date().toISOString().slice(0, 13);
  const openStatuses = new Set(['queued', 'waiting', 'running']);
  // Manual leg: a bot with no automatic pickup path (email wake unverified). Its part can only be
  // finished by an owner-run in the bot's own app, so the probe never waits on it and never reads it as a drop.
  const manualLeg = a => !!(a && a.wake && a.wake.channel === 'email' && !a.wake.verified);
  // Only parts that belong to THIS probe job. Strong refs first: clientRef 'qa-part-<leadId>-<botId>'
  // (runner-filed) or parentId === leadId. A part whose refs point elsewhere is never ours, even inside
  // the time window; overlapping cycles in the same hour cannot bleed into each other's verdicts.
  // Legacy fallback (no refs recorded): title pattern + created at/after the lead.
  // Only parts that belong to THIS probe job, tagged with how membership was established:
  // '_via: ref' (clientRef/parentId proof) or '_via: legacy' (inferred: newest lead at/before the part).
  // Inferred membership is never treated as proven in per-bot verdicts.
  const allJobs = list => list.filter(t => /^QA collaboration probe/i.test(String(t && t.title || '')));
  const thisParts = list => {
    const jobs = allJobs(list);
    return list.map(t => ({ t, via: partMembership(t, job, jobs) })).filter(x => x.via).map(x => Object.assign({}, x.t, { _via: x.via }));
  };

  // Idempotent: reuse an already-open collaboration probe for this window instead of filing a second.
  let job = (first.json.tasks || []).find(t => openStatuses.has(t.status) && /^QA collaboration probe/i.test(t.title));
  let created = false;
  if (!job) {
    const roster = others.map(o => o.name + ' (id ' + o.id + ')').join(', ') || 'no other bots currently active';
    const title = ('QA collaboration probe ' + hour).slice(0, 120);
    const brief = ('Automated Alter QA collaboration check. You are the lead. The other active bots on the floor right now: ' + roster + '. ' +
      'Work WITH them, not alone: for each of them, create one job titled "QA collab part: <their name>" assigned to that bot, asking it to finish the job with exactly: PONG <its name>. ' +
      'Watch for their results, then finish THIS job with one combined result listing each bot and whether it answered. ' +
      'If a bot cannot be delegated to or does not answer in time, say so in your combined result.').slice(0, 1500);
    const clientRef = ('qa-collab-' + hour.replace(/[^0-9T]/g, '')).slice(0, 64);
    const made = await api('/tasks', { method: 'POST', body: JSON.stringify({ title, brief, assignee: lead.id, clientRef }) });
    if (made.status !== 200 || !made.json || !made.json.task) {
      console.error('collaboration job filing failed:', made.status, made.text); process.exit(2);
    }
    job = made.json.task; created = true;
  }
  console.log((created ? 'delegated' : 'already open') + ' -> lead ' + lead.name + ' (' + lead.id + ') job ' + job.id + ' [' + job.status + ']');
  console.log('expected collaborators: ' + (others.map(o => o.name).join(', ') || 'none'));

  // Fast path: wake the Instinct auto-claim runner so the lead job is claimed in ~1 min
  // instead of waiting for its 5-minute cron. Non-fatal.
  if (process.env.GITHUB_TOKEN) {
    try {
      const repo = process.env.GITHUB_REPOSITORY || 'roycemy/foreman-core';
      const d = await fetch('https://api.github.com/repos/' + repo + '/actions/workflows/alter-instinct-runner.yml/dispatches', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.GITHUB_TOKEN, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: process.env.GITHUB_REF_NAME || 'main' }) });
      console.log('instinct runner dispatch: HTTP ' + d.status);
    } catch (e) { console.log('instinct runner dispatch failed (non-fatal): ' + (e && e.message)); }
  }

  const terminal = new Set(['done', 'failed', 'dismissed']);
  let tasks = first.json.tasks || [];
  let liveAgents = first.json.agents || [];
  while (Date.now() - t0 < WINDOW_MIN * 60 * 1000) {
    const openParts = thisParts(tasks)
      .filter(t => !terminal.has(t.status) && !manualLeg(liveAgents.find(x => x.id === t.assignee)));
    if (terminal.has(job.status) && !openParts.length) break;
    await sleep(POLL_MS);
    const st = await api('/qa-status');
    if (st.status !== 200) { console.log('qa-status poll failed: ' + st.status); continue; }
    tasks = st.json.tasks || [];
    liveAgents = st.json.agents || [];
    const j2 = tasks.find(x => x.id === job.id); if (j2) job = j2;
    const parts = tasks.filter(t => /^QA collab part/i.test(t.title || ''));
    console.log('poll ' + new Date().toISOString().slice(11, 19) + ': lead=' + job.status + ' parts=[' + parts.map(p => (p.assignee || '?') + ':' + p.status).join(' ') + ']');
  }

  const parts = thisParts(tasks);
  const sec = (a, b) => (a && b) ? Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 1000)) : null;
  const fmt = v => v == null ? '-' : v + 's';
  const timing = [];
  timing.push({ stage: 'wake+claim (lead)', detail: 'job filed -> lead started', secs: sec(job.createdAt, job.startedAt) });
  for (const p of parts) {
    const who = (liveAgents.find(x => x.id === p.assignee) || {}).name || p.assignee || '?';
    timing.push({ stage: 'handoff -> ' + who, detail: 'lead started -> part filed', secs: sec(job.startedAt, p.createdAt) });
    timing.push({ stage: 'wake+claim ' + who, detail: 'part filed -> part started', secs: sec(p.createdAt, p.startedAt) });
    timing.push({ stage: 'finish ' + who, detail: 'part started -> part done', secs: sec(p.startedAt, p.finishedAt) });
  }
  const lastPartDone = parts.map(p => p.finishedAt).filter(Boolean).sort().pop();
  timing.push({ stage: 'combine (lead)', detail: 'last part done -> lead done', secs: sec(lastPartDone, job.finishedAt) });
  timing.push({ stage: 'TOTAL', detail: 'job filed -> lead done', secs: sec(job.createdAt, job.finishedAt) });
  const measured = timing.filter(t => t.secs != null && !/^TOTAL/.test(t.stage));
  const bottleneck = measured.length ? measured.reduce((a, b) => (b.secs > a.secs ? b : a)) : null;

  const partFor = a => parts.find(p => p.assignee === a.id) || parts.find(p => new RegExp(a.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(p.title || ''));
  const lines = [];
  let drops = 0, finishedParts = 0;
  for (const a of others) {
    const live = liveAgents.find(x => x.id === a.id) || a;
    const seenAge = live.lastSeen ? Math.round((Date.now() - Date.parse(live.lastSeen)) / 60000) : null;
    const p = partFor(a);
    let verdict, detail;
    if (!p) {
      if (terminal.has(job.status) && job.status === 'done') { verdict = 'NOT-DELEGATED'; detail = 'lead finished without giving this bot a part'; }
      else { verdict = 'NO-PART-YET'; detail = 'no sub-job appeared for this bot inside the window'; }
    } else if (p._via === 'legacy') {
      verdict = 'UNCERTAIN'; detail = 'no clientRef/parentId ties this part to the probe job; membership inferred (newest prior lead). Part ' + p.status + (p.status === 'done' && p.result ? ': ' + String(p.result).slice(0, 80) : '') + ' - not counted for or against the bot';
    } else if (p.assignee && p.assignee !== a.id) {
      const who = (liveAgents.find(x => x.id === p.assignee) || {}).name || p.assignee;
      verdict = 'REASSIGNED'; detail = 'server handed this part to ' + who + ' (' + p.status + (p.status === 'done' ? ': ' + String(p.result || '').slice(0, 80) : '') + ') - ' + a.name + ' never ran it';
      if (p.status === 'done') finishedParts++;
    } else if (p.status === 'done') { verdict = 'OK'; detail = 'answered' + (p.result ? ': ' + p.result.slice(0, 120) : ''); finishedParts++; }
    else if (['failed', 'dismissed'].includes(p.status)) { verdict = 'DROP'; detail = 'part ' + p.status; drops++; }
    else if (p.status === 'running') { verdict = 'RUNNING'; detail = 'claimed, still running at window close'; }
    else if (manualLeg(live)) { verdict = 'MANUAL'; detail = 'no automatic pickup path (email wake unverified); queued for a manual run in the bot app - expected, not a drop'; }
    else if (a.instantWake) { verdict = 'DROP'; detail = 'has instant wake but never claimed its part'; drops++; }
    else { verdict = 'AWAITING-PICKUP'; detail = 'part queued; no instant wake (manual pickup)' + (seenAge != null ? '; last seen ' + seenAge + ' min ago' : ''); }
    lines.push({ bot: a.name + ' (' + a.provider + ')', connected: seenAge == null ? 'unknown' : (seenAge <= 5 ? 'yes' : 'last seen ' + seenAge + ' min ago'), task: p ? p.id + ' [' + p.status + ']' : '-', verdict, detail });
  }
  // Lead line
  const leadLive = liveAgents.find(x => x.id === lead.id) || lead;
  const leadSeen = leadLive.lastSeen ? Math.round((Date.now() - Date.parse(leadLive.lastSeen)) / 60000) : null;
  let leadVerdict, leadDetail;
  if (job.status === 'done') { leadVerdict = 'OK'; leadDetail = 'finished' + (job.result ? ': ' + job.result.slice(0, 200) : ''); }
  else if (['failed', 'dismissed'].includes(job.status)) { leadVerdict = 'DROP'; leadDetail = 'job ' + job.status; drops++; }
  else if (job.status === 'running') { leadVerdict = 'RUNNING'; leadDetail = 'claimed, still running at window close'; }
  else if (lead.instantWake) { leadVerdict = 'DROP'; leadDetail = 'lead has instant wake but never claimed within ' + WINDOW_MIN + ' min'; drops++; }
  else { leadVerdict = 'AWAITING-PICKUP'; leadDetail = 'queued; no instant wake'; }
  lines.unshift({ bot: lead.name + ' (LEAD)', connected: leadSeen == null ? 'unknown' : (leadSeen <= 5 ? 'yes' : 'last seen ' + leadSeen + ' min ago'), task: job.id + ' [' + job.status + ']', verdict: leadVerdict, detail: leadDetail });

  const stamp = new Date().toISOString();
  let md = '# Alter collaboration probe - ' + stamp + '\n\n';
  md += '| Bot | Connected | Task | Verdict | Detail |\n|---|---|---|---|---|\n';
  for (const l of lines) md += '| ' + [l.bot, l.connected, l.task, l.verdict, (l.detail || '').replace(/\|/g, '/')].join(' | ') + ' |\n';
  md += '\nOne job was filed to the lead (' + lead.name + '); the brief required delegating a "QA collab part" sub-job to every other active bot and combining their answers. ' +
    'Verdicts: OK = claimed and finished. NOT-DELEGATED = lead finished but left this bot out. MANUAL = no automatic pickup path (email wake unverified); queued for a manual run in the bot app - expected, not a drop. REASSIGNED = the server handed the part to another bot (sleeper reassignment); that bot executed it - the named bot never ran it. UNCERTAIN = the part has no ref tying it to this probe job; membership is only inferred, so it counts for neither side. AWAITING-PICKUP = queued for a bot with no instant wake. DROP = should have picked up but did not. ' +
    'Window: ' + WINDOW_MIN + ' min. Parts finished: ' + finishedParts + '/' + others.length + '.\n';
  md += '\n## Timing per step\n\n| Step | Span | Seconds |\n|---|---|---|\n';
  for (const t of timing) md += '| ' + t.stage + ' | ' + t.detail + ' | ' + fmt(t.secs) + ' |\n';
  if (bottleneck) {
    md += '\nBottleneck: ' + bottleneck.stage + ' (' + bottleneck.detail + ', ' + fmt(bottleneck.secs) + '). ';
    md += /handoff/.test(bottleneck.stage) ? 'Cut: the lead is slow to delegate - shorten the brief or pre-seed the roster.' :
      /wake\+claim/.test(bottleneck.stage) ? 'Cut: wake delivery or pickup lag - check the wake channel and that bot\'s poll/presence.' :
      /finish/.test(bottleneck.stage) ? 'Cut: that bot is slow to complete - shrink the part ask or check its model latency.' :
      /combine/.test(bottleneck.stage) ? 'Cut: the lead waits too long to combine - cap its wait in the brief.' : '';
    md += '\n';
  } else md += '\nNo completed steps to time yet.\n';
  require('fs').writeFileSync('qa/delegation-report.md', md);
  require('fs').writeFileSync('qa/delegation-report.json', JSON.stringify({ at: stamp, lead: lead.id, job: job.id, legs: lines }, null, 2));
  console.log('\n' + md);
  process.exit(drops ? 1 : 0);
})().catch(e => { console.error('probe error', e); process.exit(2); });
