// Alter QA Instinct auto-claim worker (GitHub Actions runner).
// Gives the Instinct bot an always-on executor without paid services: on a schedule it checks for
// QA-prefixed jobs assigned to Instinct, claims them through the same gateway any external bot uses
// (GET /gateway/tasks/next with the bot's gateway key), and works them:
//   - "QA collaboration probe ...": lead mode. Files one "QA collab part: <name>" sub-job to every
//     other active bot (through the QA-key /api/tasks path), waits for their results, then finishes
//     the probe job with one combined result.
//   - "QA collab part: ...": finishes immediately with the PONG line the brief asks for.
//   - any other QA-prefixed job: finishes with a PONG line.
// It never claims jobs whose title does not start with "QA ", so real work is never auto-claimed.
//
// Env: ALTER_INSTINCT_KEY (repo secret; the Instinct bot's gateway key, minted in Alter HQ),
//      ALTER_QA_KEY (repo secret), QA_BASE optional. Missing key -> skip quietly (exit 0) so the
//      workflow can be merged before the secret exists.
const BASE = process.env.QA_BASE || 'https://www.alterhq.app';
const QA_KEY = process.env.ALTER_QA_KEY || '';
const BOT_KEY = process.env.ALTER_INSTINCT_KEY || '';
const PART_WAIT_MIN = Number(process.env.QA_PART_WAIT_MIN || 26);
if (!QA_KEY) { console.error('ALTER_QA_KEY missing'); process.exit(2); }
if (!BOT_KEY) { console.log('ALTER_INSTINCT_KEY not set yet; nothing to do (add the Instinct gateway key as a repo secret).'); process.exit(0); }

const QA_H = { 'x-alter-qa': QA_KEY, 'Origin': BASE, 'Content-Type': 'application/json' };
const BOT_H = { 'Authorization': 'Bearer ' + BOT_KEY, 'Content-Type': 'application/json' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function qaApi(path, opts) {
  const res = await fetch(BASE + '/api' + path, { headers: QA_H, ...opts });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text: text.slice(0, 300) };
}
async function botApi(path, opts) {
  const res = await fetch(BASE + '/api' + path, { headers: BOT_H, ...opts });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text: text.slice(0, 300) };
}
const isQa = t => /^QA[ :\-]/i.test(String(t && t.title || ''));

(async () => {
  const meRes = await botApi('/gateway/me');
  if (meRes.status !== 200 || !meRes.json || !meRes.json.agent) {
    console.error('gateway auth failed (check ALTER_INSTINCT_KEY):', meRes.status, meRes.text); process.exit(2);
  }
  const me = meRes.json.agent;
  console.log('connected as ' + me.name + ' (' + me.id + ')');

  const st = await qaApi('/qa-status');
  if (st.status !== 200) { console.error('qa-status failed:', st.status, st.text); process.exit(2); }
  let tasks = st.json.tasks || [];
  const agents = (st.json.agents || []).filter(a => a.status === 'active' && !a.paused);
  const others = agents.filter(a => a.id !== me.id);

  // Current work: a QA job already running under me, else targeted-claim the oldest queued QA job of mine.
  // (A bare /gateway/tasks/next could claim a REAL job, so it is never called without taskId.)
  let task = tasks.find(t => isQa(t) && t.assignee === me.id && t.status === 'running') || null;
  if (!task) {
    const queued = tasks.filter(t => isQa(t) && t.assignee === me.id && t.status === 'queued')
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    if (!queued.length) { console.log('no QA jobs queued for ' + me.name + '; idle.'); return; }
    const claim = await botApi('/gateway/tasks/next?taskId=' + encodeURIComponent(queued[0].id));
    if (!claim.json || !claim.json.task) { console.log('claim returned nothing: ' + (claim.json && claim.json.reason || claim.status)); return; }
    task = claim.json.task;
    if (!isQa(task)) { console.log('claim returned a non-QA job "' + String(task.title).slice(0, 60) + '"; leaving it for the real worker.'); return; }
    console.log('claimed ' + task.id + ' "' + String(task.title).slice(0, 80) + '"');
  } else {
    console.log('resuming ' + task.id + ' "' + String(task.title).slice(0, 80) + '"');
  }

  const done = (result) => botApi('/gateway/tasks/' + task.id + '/complete', { method: 'POST', body: JSON.stringify({ result: String(result).slice(0, 3900) }) });

  if (/^QA collaboration probe/i.test(task.title)) {
    // Lead mode: delegate one part to every other active bot, then combine.
    const existing = () => tasks.filter(t => /^QA collab part/i.test(t.title || '') && t.status !== 'dismissed');
    let parts = existing().filter(p => others.some(o => o.id === p.assignee));
    for (const o of others) {
      if (parts.some(p => p.assignee === o.id)) continue;
      const title = ('QA collab part: ' + o.name).slice(0, 120);
      const brief = ('Automated Alter QA collaboration check, part of probe job ' + task.id + '. ' +
        'Finish this job with exactly: PONG ' + o.name).slice(0, 1500);
      const clientRef = ('qa-part-' + task.id + '-' + o.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
      const made = await qaApi('/tasks', { method: 'POST', body: JSON.stringify({ title, brief, assignee: o.id, clientRef }) });
      console.log('part for ' + o.name + ': ' + (made.status === 200 && made.json && made.json.task ? made.json.task.id + (made.json.duplicate ? ' (reused)' : ' (filed)') : 'FAILED ' + made.status + ' ' + made.text));
    }
    const t0 = Date.now();
    let open = true;
    while (open && Date.now() - t0 < PART_WAIT_MIN * 60 * 1000) {
      await sleep(30000);
      const poll = await qaApi('/qa-status');
      if (poll.status !== 200) continue;
      tasks = poll.json.tasks || [];
      parts = existing().filter(p => others.some(o => o.id === p.assignee));
      open = parts.some(p => !['done', 'failed'].includes(p.status));
      console.log('waiting on parts: [' + parts.map(p => (p.assignee || '?') + ':' + p.status).join(' ') + ']');
    }
    const lines = others.map(o => {
      const p = parts.find(x => x.assignee === o.id);
      if (!p) return o.name + ': no part job could be filed';
      return o.name + ': ' + (p.status === 'done' ? 'answered (' + String(p.result || '').slice(0, 80) + ')' : 'did not finish (' + p.status + ')');
    });
    const c = await done('QA collaboration probe combined result. Lead ' + me.name + ' delegated to ' + others.length + ' bot(s). ' + lines.join(' | '));
    console.log('lead completed: ' + c.status);
    return;
  }

  // Part mode / generic QA job: answer the PONG the brief asks for.
  const wantPong = /exactly:\s*(PONG[^\n.]*)/i.exec(String(task.brief || ''));
  const result = (wantPong ? wantPong[1].trim() : 'PONG ' + me.name) + ' at ' + new Date().toISOString();
  const c = await done(result);
  console.log('completed ' + task.id + ' -> ' + c.status + ' "' + result + '"');
})().catch(e => { console.error(e && e.message || e); process.exit(2); });
