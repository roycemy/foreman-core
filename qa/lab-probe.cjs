// Alter Lab probe: ONE fake job ("Zapier vs Make", fixed prices) for ONE real bot on an ISOLATED preview.
// No production fallback: LAB_BASE and LAB_QA_KEY must both be set, LAB_BASE must be an https preview host
// that is not production, and LAB_PREFLIGHT=PASS must be set by the owner after
// scripts/preview-isolation-preflight.cjs printed RESULT: PASS for this branch.
// Usage: LAB_BASE=https://<preview> LAB_QA_KEY=<lab-only key> LAB_PREFLIGHT=PASS node qa/lab-probe.cjs --bot <name> [--wait-min 20]
//        ... node qa/lab-probe.cjs --verdict accept|redo [--note text]   (owner verdict on the last run)
// A heartbeat (lastSeen) is never read as a claim: the claim is the job's own assignee + startedAt.
// The job is titled "QA Lab ..." so /api/qa-status can see it. It asks for no email, spending or outside action.
'use strict';
const fs = require('fs');
const PROD = /(^|\.)alterhq\.app$/i;
const arg = n => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : null; };
const die = (m, c = 2) => { console.error('LAB PROBE REFUSED: ' + m); process.exit(c); };
const STATE = process.env.LAB_STATE || '/tmp/alter-lab-last-run.json';

if (arg('verdict')) {
  const v = arg('verdict'); if (!['accept', 'redo'].includes(v)) die('verdict must be accept or redo');
  if (!fs.existsSync(STATE)) die('no recorded run');
  const s = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  s.verdict = v === 'accept' ? 'Accepted' : 'Needs redo'; s.verdictNote = arg('note') || ''; s.verdictAt = new Date().toISOString();
  fs.writeFileSync(STATE, JSON.stringify(s, null, 2)); console.log('verdict recorded: ' + s.verdict + ' for job ' + s.jobId); process.exit(0);
}

const BASE = process.env.LAB_BASE || '', KEY = process.env.LAB_QA_KEY || '';
if (!BASE) die('LAB_BASE is not set (no default; there is no production fallback)');
if (!KEY) die('LAB_QA_KEY is not set');
let u; try { u = new URL(BASE); } catch { die('LAB_BASE is not a URL'); }
if (u.protocol !== 'https:') die('LAB_BASE must be https');
if (PROD.test(u.hostname)) die('LAB_BASE is a production host');
if (u.hostname.split('.').length < 3 || !/\.vercel\.app$/i.test(u.hostname) && process.env.LAB_ALLOW_HOST !== u.hostname) die('LAB_BASE must be a *.vercel.app preview (or set LAB_ALLOW_HOST to this exact host)');
if (process.env.LAB_PREFLIGHT !== 'PASS') die('LAB_PREFLIGHT=PASS not set: run scripts/preview-isolation-preflight.cjs and confirm RESULT: PASS first');
if (process.env.ALTER_QA_KEY && process.env.ALTER_QA_KEY === KEY) die('LAB_QA_KEY equals ALTER_QA_KEY (the production QA key); use a Lab-only key');
const botName = arg('bot'); if (!botName) die('--bot <name> is required');
const WAIT = Number(arg('wait-min') || 20) * 60 * 1000;
const H = { 'x-alter-qa': KEY, Origin: BASE, 'Content-Type': 'application/json' };
if (process.env.LAB_BYPASS_TOKEN) H['x-vercel-protection-bypass'] = process.env.LAB_BYPASS_TOKEN;
const api = async (p, o) => { const r = await fetch(BASE + '/api' + p, { headers: H, ...o }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { status: r.status, json: j, text: t.slice(0, 200) }; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const s0 = await api('/qa-status');
  if (s0.status !== 200) die('qa-status on the preview failed: ' + s0.status + ' ' + s0.text + ' (wrong key, protection on, or no owner paired in the Lab store)');
  const agents = (s0.json.agents || []).filter(a => a.status === 'active' && !a.paused);
  console.log('preview roster: ' + (agents.map(a => a.name).join(', ') || '(none)'));
  const bot = agents.find(a => a.name.toLowerCase() === botName.toLowerCase());
  if (!bot) die('bot "' + botName + '" is not active on this preview. Pair it to the preview first (its own pair link) and open its turn.');
  const run = 'lab' + new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const title = ('QA Lab ' + run + ': Zapier vs Make').slice(0, 120);
  const brief = ('Lab test job (fake, no outside action). Use ONLY these fixed prices: Zapier Professional $19.99/mo, Make Core $10.59/mo. ' +
    'Write a three-sentence comparison of Zapier vs Make that states both prices. Finish this job with that text as the result. No email, no purchases, no links.').slice(0, 1500);
  const made = await api('/tasks', { method: 'POST', body: JSON.stringify({ title, brief, assignee: bot.id, clientRef: 'lab-' + run }) });
  if (made.status !== 200 || !made.json || !made.json.task) die('filing failed: ' + made.status + ' ' + made.text);
  const jobId = made.json.task.id, t0 = Date.now();
  console.log('filed ' + jobId + ' for ' + bot.name + ' (' + bot.id + ') on ' + u.hostname + '. Open ' + bot.name + "'s turn now.");
  let j = made.json.task;
  while (Date.now() - t0 < WAIT) {
    await sleep(30000);
    const st = await api('/qa-status'); if (st.status !== 200) continue;
    j = (st.json.tasks || []).find(t => t.id === jobId) || j;
    console.log(new Date().toISOString().slice(11, 19) + ' status=' + j.status + ' startedAt=' + (j.startedAt || '-'));
    if (['done', 'failed', 'dismissed'].includes(j.status)) break;
  }
  const claimed = !!j.startedAt && j.assignee === bot.id;
  const out = { lab_run_id: run, base: u.hostname, jobId, botId: bot.id, bot: bot.name, status: j.status, claimed,
    claim: { assignee: j.assignee, assignedAt: j.assignedAt, startedAt: j.startedAt, finishedAt: j.finishedAt },
    result: j.result || null, note: 'claim is the job record, not a heartbeat; result is truncated to 400 chars by qa-status', verdict: null };
  fs.writeFileSync(STATE, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  console.log(claimed && j.status === 'done' ? 'Real claim and completion recorded. Review the result, then: node qa/lab-probe.cjs --verdict accept|redo' : 'NOT a completed real run (status ' + j.status + ', claimed ' + claimed + ').');
  process.exit(claimed && j.status === 'done' ? 0 : 1);
})();
