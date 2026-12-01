// Alter QA auto-claim worker (GitHub Actions runner) - multi-bot.
// Gives Alter bots an always-on executor without paid services: on a schedule it checks for
// QA-prefixed jobs assigned to each configured bot, claims them through the same gateway any
// external bot uses (GET /gateway/tasks/next?taskId=... with that bot's gateway key), and works them:
//   - "QA collaboration probe ...": lead mode. Files one "QA collab part: <name>" sub-job to every
//     other active bot (through the QA-key /api/tasks path), waits for their results, then finishes
//     the probe job with one combined result.
//   - "QA collab part: ...": finishes immediately with the PONG line the brief asks for.
//   - any other QA-prefixed job: finishes with a PONG line.
// It never claims jobs whose title does not start with "QA ", so real work is never auto-claimed.
// One run handles every bot with a configured key: leads file their parts first, then each bot works
// its own queue (so a bot's part is answered inside the same run), then the lead waits and combines.
//
// Env: ALTER_QA_KEY (repo secret) plus one gateway key per bot: ALTER_INSTINCT_KEY, ALTER_MUSE_KEY.
// A bot whose key is missing is skipped quietly, so the workflow runs fine before secrets exist.
const BASE = process.env.QA_BASE || 'https://www.alterhq.app';
const QA_KEY = process.env.ALTER_QA_KEY || '';
const PART_WAIT_MIN = Number(process.env.QA_PART_WAIT_MIN || 26);
const BOT_ENVS = ['ALTER_INSTINCT_KEY', 'ALTER_MUSE_KEY'];
/* Stand-in honesty: never claim under a bot whose real client has no working pickup path.
   Muse's client declines every automatic pickup form and its wake email was never verified,
   so claims under its key only fake aliveness on the Floor. Override with QA_DENY_BOTS=''. */
const BOT_DENY = (process.env.QA_DENY_BOTS === undefined ? 'agent_a8e61fcbfe' : process.env.QA_DENY_BOTS).split(',').map(s => s.trim()).filter(Boolean);
if (!QA_KEY) { console.error('ALTER_QA_KEY missing'); process.exit(2); }

const QA_H = { 'x-alter-qa': QA_KEY, 'Origin': BASE, 'Content-Type': 'application/json' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function api(path, opts, headers) {
  const res = await fetch(BASE + '/api' + path, { headers: headers || QA_H, ...opts });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text: text.slice(0, 300) };
}
const qaApi = (path, opts) => api(path, opts, QA_H);
const isQa = t => /^QA[ :\-]/i.test(String(t && t.title || ''));
const isLead = t => /^QA collaboration probe/i.test(String(t && t.title || ''));
const isPart = t => /^QA collab part/i.test(String(t && t.title || ''));
const TERMINAL = ['done', 'failed', 'dismissed'];

(async () => {
  // Resolve each configured bot through its own gateway key.
  const bots = [];
  for (const env of BOT_ENVS) {
    const key = process.env[env] || '';
    if (!key) { console.log(env + ' not set; skipping that bot.'); continue; }
    const H = { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' };
    const meRes = await api('/gateway/me', undefined, H);
    if (meRes.status !== 200 || !meRes.json || !meRes.json.agent) {
      console.log(env + ' auth failed (' + meRes.status + '); skipping that bot.'); continue;
    }
    if (BOT_DENY.includes(meRes.json.agent.id)) { console.log(meRes.json.agent.name + ' (' + meRes.json.agent.id + ') excluded from stand-in QA claims (QA_DENY_BOTS); its queue is left for its real client or a manual run.'); continue; }
    bots.push({ env, me: meRes.json.agent, H });
    console.log('connected as ' + meRes.json.agent.name + ' (' + meRes.json.agent.id + ') via ' + env);
  }
  if (!bots.length) { console.log('no bot keys configured; nothing to do.'); return; }

  const st = await qaApi('/qa-status');
  if (st.status !== 200) { console.error('qa-status failed:', st.status, st.text); process.exit(2); }
  let tasks = st.json.tasks || [];
  const agents = (st.json.agents || []).filter(a => a.status === 'active' && !a.paused);
  // Manual-only bots: no automatic pickup path (email wake unverified) or denied from stand-in claims.
  // The lead never waits on their parts and reports them as needing a manual run, not a drop.
  const manualIds = new Set(agents.filter(a => a.wake && a.wake.channel === 'email' && !a.wake.verified).map(a => a.id));
  for (const id of BOT_DENY) manualIds.add(id);
  let pendingLead = null; // { bot, task }

  // Pass 1: each bot claims/works its own QA queue. Leads file parts but do not wait yet.
  for (const bot of bots) {
    const me = bot.me;
    // Refetch: an earlier bot's pass in this same run may have just filed jobs for this one.
    const fresh = await qaApi('/qa-status');
    if (fresh.status === 200 && fresh.json) tasks = fresh.json.tasks || tasks;
    let task = tasks.find(t => isQa(t) && t.assignee === me.id && t.status === 'running') || null;
    if (!task) {
      const queued = tasks.filter(t => isQa(t) && t.assignee === me.id && t.status === 'queued')
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
      if (!queued.length) { console.log(me.name + ': no QA jobs queued; idle.'); continue; }
      // A bare /gateway/tasks/next could claim a REAL job, so it is never called without taskId.
      const claim = await api('/gateway/tasks/next?taskId=' + encodeURIComponent(queued[0].id), undefined, bot.H);
      if (!claim.json || !claim.json.task) { console.log(me.name + ': claim returned nothing (' + (claim.json && claim.json.reason || claim.status) + ').'); continue; }
      task = claim.json.task;
      if (!isQa(task)) { console.log(me.name + ': claim returned a non-QA job "' + String(task.title).slice(0, 60) + '"; leaving it for the real worker.'); continue; }
      console.log(me.name + ': claimed ' + task.id + ' "' + String(task.title).slice(0, 80) + '"');
    } else {
      console.log(me.name + ': resuming ' + task.id + ' "' + String(task.title).slice(0, 80) + '"');
    }

    if (isLead(task)) {
      // Lead mode, part A: make sure every other active bot has a part job. Waiting happens after all bots pass.
      const othersAll = agents.filter(a => a.id !== me.id);
      for (const o of othersAll) {
        const existing = tasks.find(t => isPart(t) && (t.assignee === o.id || new RegExp('^QA collab part: ' + o.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(t.title || '')) && !TERMINAL.includes(t.status));
        if (existing) { console.log('part for ' + o.name + ' already open (' + existing.id + ')'); continue; }
        const title = ('QA collab part: ' + o.name).slice(0, 120);
        const brief = ('Automated Alter QA collaboration check, part of probe job ' + task.id + '. ' +
          'Finish this job with exactly: PONG ' + o.name).slice(0, 1500);
        const clientRef = ('qa-part-' + task.id + '-' + o.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
        const made = await qaApi('/tasks', { method: 'POST', body: JSON.stringify({ title, brief, assignee: o.id, clientRef }) });
        console.log('part for ' + o.name + ': ' + (made.status === 200 && made.json && made.json.task ? made.json.task.id + (made.json.duplicate ? ' (reused)' : ' (filed)') : 'FAILED ' + made.status + ' ' + made.text));
      }
      pendingLead = { bot, task };
      continue;
    }

    // Part mode / generic QA job: answer the PONG the brief asks for.
    const wantPong = /exactly:\s*(PONG[^\n.]*)/i.exec(String(task.brief || ''));
    const result = (wantPong ? wantPong[1].trim() : 'PONG ' + me.name) + ' at ' + new Date().toISOString();
    const c = await api('/gateway/tasks/' + task.id + '/complete', { method: 'POST', body: JSON.stringify({ result: result.slice(0, 3900) }) }, bot.H);
    console.log(me.name + ': completed ' + task.id + ' -> ' + c.status + ' "' + result + '"');
    if (c.status === 200 && task.id) tasks = tasks.map(t => t.id === task.id ? { ...t, status: 'done' } : t);
  }

  if (!pendingLead) { console.log('no lead job pending; run done.'); return; }

  // Lead mode, part B: wait for parts, then combine.
  const { bot, task } = pendingLead;
  const me = bot.me;
  const othersAll = agents.filter(a => a.id !== me.id);
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const partFor = (o, list) => list.find(t => isPart(t) && (t.assignee === o.id || new RegExp('^QA collab part: ' + esc(o.name) + '\\b', 'i').test(t.title || '')));
  const t0 = Date.now();
  let open = true;
  while (open && Date.now() - t0 < PART_WAIT_MIN * 60 * 1000) {
    await sleep(30000);
    const poll = await qaApi('/qa-status');
    if (poll.status !== 200) continue;
    tasks = poll.json.tasks || [];
    const parts = othersAll.map(o => partFor(o, tasks)).filter(Boolean);
    open = othersAll.some(o => { if (manualIds.has(o.id)) return false; const p = partFor(o, tasks); return !p || !TERMINAL.includes(p.status); });
    console.log('waiting on parts: [' + parts.map(p => (p.assignee || '?') + ':' + p.status).join(' ') + ']');
  }
  const lines = othersAll.map(o => {
    const p = partFor(o, tasks);
    if (!p) return o.name + (manualIds.has(o.id) ? ': no automatic pickup path; no part filed - requires a manual run' : ': no part job could be filed');
    const who = p.assignee === o.id ? '' : ' (picked up by ' + ((agents.find(a => a.id === p.assignee) || {}).name || p.assignee) + ' after reassignment)';
    if (p.status !== 'done' && manualIds.has(o.id)) return o.name + ': requires a manual run (no automatic pickup path; part ' + p.status + ') - not a drop';
    return o.name + ': ' + (p.status === 'done' ? 'answered (' + String(p.result || '').slice(0, 80) + ')' + who : 'did not finish (' + p.status + ')' + who);
  });
  const result = ('QA collaboration probe combined result. Lead ' + me.name + ' delegated to ' + othersAll.length + ' bot(s). ' + lines.join(' | ')).slice(0, 3900);
  const c = await api('/gateway/tasks/' + task.id + '/complete', { method: 'POST', body: JSON.stringify({ result }) }, bot.H);
  console.log(me.name + ': lead ' + task.id + ' completed -> ' + c.status);
})().catch(e => { console.error(e && e.message || e); process.exit(2); });
