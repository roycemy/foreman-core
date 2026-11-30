// Alter QA delegation probe (GitHub Actions runner).
// End-to-end check of the bot pipeline: file one small "QA delegation probe" job per connected bot
// through the same /api/tasks path the task box uses (filing itself wakes the bot), then watch who
// gets delegated work, who claims it, who stays connected, and who finishes. Writes a markdown report
// and exits non-zero when a bot that should auto-pick-up dropped its job, so the run goes red.
//
// Env: ALTER_QA_KEY (repo secret) must match the server's Vercel env. BASE defaults to prod.
const BASE = process.env.QA_BASE || 'https://www.alterhq.app';
const KEY = process.env.ALTER_QA_KEY || '';
const POLL_MS = 60 * 1000;
const WINDOW_MIN = Number(process.env.QA_WINDOW_MIN || 16);
const STALL_MIN = 10;
if (!KEY) { console.error('ALTER_QA_KEY missing'); process.exit(2); }

const H = { 'x-alter-qa': KEY, 'Origin': BASE, 'Content-Type': 'application/json' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const iso = d => new Date(d).toISOString().replace('.000Z', 'Z');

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

  const hour = new Date().toISOString().slice(0, 13); // YYYY-MM-DDTHH
  const openStatuses = new Set(['queued', 'waiting', 'running']);
  const legs = [];
  for (const a of agents) {
    const open = (first.json.tasks || []).find(t => t.assignee === a.id && openStatuses.has(t.status) && /^QA delegation probe/i.test(t.title));
    if (open) { legs.push({ agent: a, task: open, created: false }); continue; }
    const title = ('QA delegation probe: ' + a.name + ' ' + hour).slice(0, 120);
    const brief = ('Automated Alter QA delegation check for ' + a.name + '. Claim this job and finish it with exactly: PONG ' + a.name + '. No other action is needed.').slice(0, 1500);
    const clientRef = ('qa-deleg-' + a.id.replace(/^agent_/, '') + '-' + hour.replace(/[^0-9T]/g, '')).slice(0, 64);
    const made = await api('/tasks', { method: 'POST', body: JSON.stringify({ title, brief, assignee: a.id, clientRef }) });
    if (made.status !== 200 || !made.json || !made.json.task) {
      legs.push({ agent: a, task: null, created: false, fileError: (made.json && made.json.error) || ('HTTP ' + made.status) });
      continue;
    }
    legs.push({ agent: a, task: made.json.task, created: true, duplicate: !!made.json.duplicate });
  }

  for (const leg of legs) {
    const a = leg.agent;
    if (leg.task) console.log((leg.created ? 'delegated' : (leg.duplicate ? 'already filed' : 'already open')) + ' -> ' + a.name + ' (' + a.id + ') task ' + leg.task.id + ' [' + leg.task.status + ']');
    else console.log('FILE FAILED -> ' + a.name + ': ' + leg.fileError);
  }

  // Poll until every leg is terminal or the window closes.
  const terminal = new Set(['done', 'failed', 'dismissed']);
  while (Date.now() - t0 < WINDOW_MIN * 60 * 1000) {
    const open = legs.filter(l => l.task && !terminal.has(l.task.status));
    if (!open.length) break;
    await sleep(POLL_MS);
    const st = await api('/qa-status');
    if (st.status !== 200) { console.log('qa-status poll failed: ' + st.status); continue; }
    for (const leg of open) {
      const t = (st.json.tasks || []).find(x => x.id === leg.task.id);
      if (t) leg.task = t;
      const live = (st.json.agents || []).find(x => x.id === leg.agent.id);
      if (live) leg.agent = live;
    }
    console.log('poll ' + new Date().toISOString().slice(11, 19) + ': ' + legs.map(l => l.agent.name + '=' + (l.task ? l.task.status : 'file_failed')).join(' '));
  }

  // Classify each leg.
  const lines = [];
  let drops = 0;
  for (const leg of legs) {
    const a = leg.agent, t = leg.task;
    const seenAge = a.lastSeen ? Math.round((Date.now() - Date.parse(a.lastSeen)) / 60000) : null;
    let verdict, detail;
    if (!t) { verdict = 'FILE-FAILED'; detail = leg.fileError; drops++; }
    else if (t.status === 'done') {
      const secs = t.startedAt && t.finishedAt ? Math.round((Date.parse(t.finishedAt) - Date.parse(t.startedAt)) / 1000) : null;
      verdict = 'OK'; detail = 'finished' + (secs != null ? ' in ' + secs + 's' : '') + (t.result ? ' - result: ' + t.result.slice(0, 120) : '');
    }
    else if (['failed', 'dismissed'].includes(t.status)) { verdict = 'DROP'; detail = 'task ' + t.status + (t.result ? ': ' + t.result.slice(0, 120) : ''); drops++; }
    else if (t.status === 'running') {
      const stalled = t.progressAt && (Date.now() - Date.parse(t.progressAt)) > STALL_MIN * 60000;
      verdict = stalled ? 'DROP' : 'RUNNING';
      detail = stalled ? 'claimed but no progress for ' + STALL_MIN + '+ min' : 'claimed, still running at window close';
      if (stalled) drops++;
    }
    else { // queued/waiting at window close
      if (a.instantWake) { verdict = 'DROP'; detail = 'has instant wake but never claimed within ' + WINDOW_MIN + ' min'; drops++; }
      else if (seenAge != null && seenAge <= Math.max(10, 2 * ((a.pollSec || 120) / 60))) { verdict = 'CONNECTED-NO-PICKUP'; detail = 'bot is connected (seen ' + seenAge + ' min ago) but did not claim; no instant wake channel'; }
      else { verdict = 'AWAITING-PICKUP'; detail = 'queued; no instant wake (manual pickup)' + (seenAge != null ? '; last seen ' + seenAge + ' min ago' : ''); }
    }
    lines.push({ bot: a.name + ' (' + a.provider + ')', connected: seenAge == null ? 'unknown' : (seenAge <= 5 ? 'yes' : 'last seen ' + seenAge + ' min ago'), task: t ? t.id + ' [' + t.status + ']' : '-', verdict, detail });
  }

  const stamp = new Date().toISOString();
  let md = '# Alter delegation probe - ' + stamp + '\n\n';
  md += '| Bot | Connected | Task | Verdict | Detail |\n|---|---|---|---|---|\n';
  for (const l of lines) md += '| ' + [l.bot, l.connected, l.task, l.verdict, (l.detail || '').replace(/\|/g, '/')].join(' | ') + ' |\n';
  md += '\nWindow: ' + WINDOW_MIN + ' min. Verdicts: OK = delegated, claimed and finished. DROP = should have picked up but did not. AWAITING-PICKUP = queued for a bot with no instant wake (expected for manual bots like Muse). CONNECTED-NO-PICKUP = bot is online but left the job queued.\n';
  require('fs').writeFileSync('qa/delegation-report.md', md);
  require('fs').writeFileSync('qa/delegation-report.json', JSON.stringify({ at: stamp, legs: lines }, null, 2));
  console.log('\n' + md);
  process.exit(drops ? 1 : 0);
})().catch(e => { console.error('probe error', e); process.exit(2); });
