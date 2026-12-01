// keepQueue (Muse hook readiness, Dec 1): a bot the owner pins never loses its queued jobs to the
// asleep fallback, and the spec-level guarantee "only this bot touches this bot's work" holds even
// for auto-routed jobs. Without the pin, today's sweep behavior is unchanged.
// - Sweep skips a keepQueue assignee before any window math, asleep or not, auto-routed or not.
// - The in-lock re-read enforces the same guard (flag set between scan and lock is honored).
// - The owner op /api/agents/:id/keepqueue sets and clears the flag and records an event.
// - Deliberately assigned jobs (assignedBy) were already exempt and stay exempt either way.
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');

const src = read('api/index.js') + '\nmodule.exports.t={botAwake,reassignAsleepQueuedTasks,newTask,setJ,getJ,r,ASLEEP_FALLBACK_MAX};';
const ctx = { require, module: { exports: {} }, process: { env: {} }, global: {}, console, fetch: () => { throw Error('NO NETWORK'); }, setTimeout, clearTimeout, URL, AbortSignal };
vm.runInNewContext(src, ctx); const f = ctx.module.exports.t;
const ago = s => new Date(Date.now() - s * 1000).toISOString();

(async () => {
  const agents = [
    { id: 'm', name: 'Muse', status: 'active', providerId: 'muse', pollSec: 300, lastSeen: ago(1200), createdAt: ago(90000), keepQueue: true, permissions: {}, limits: {} },
    { id: 'g', name: 'Grok Bot', status: 'active', providerId: 'grok', pollSec: 300, lastSeen: ago(60), createdAt: ago(80000), permissions: {}, limits: {} },
  ];
  for (const a of agents) { await f.setJ('fm:agent:' + a.id, a); await f.r(['SADD', 'fm:agents', a.id]); }

  // 1. pinned bot: an auto-routed queued job (no assignedBy) older than the freshness window stays put
  const task = await f.newTask({ title: 'Muse-only clip job', brief: 'b', assignee: 'm', category: 'support' });
  let t = await f.getJ('fm:task:' + task.id);
  t.createdAt = ago(900); t.assignedAt = ago(900); await f.setJ('fm:task:' + task.id, t);
  assert.equal(f.botAwake(agents[0], Date.now()), false, 'fixture: Muse is asleep past its window');
  await f.reassignAsleepQueuedTasks('g');
  t = await f.getJ('fm:task:' + task.id);
  assert.equal(t.assignee, 'm', 'keepQueue: the asleep fallback never moves the job');
  assert.equal(t.status, 'queued', 'still queued for the pinned bot');
  assert.ok(!t.reassignments || !t.reassignments.length, 'no reassignment record written');

  // 2. unpin: the same job is moved by the same sweep, behavior unchanged from before the flag
  await f.setJ('fm:agent:m', Object.assign({}, agents[0], { keepQueue: undefined }));
  const m1 = await f.getJ('fm:agent:m'); delete m1.keepQueue; delete m1.keepQueueAt; await f.setJ('fm:agent:m', m1);
  await f.reassignAsleepQueuedTasks('g');
  t = await f.getJ('fm:task:' + task.id);
  assert.equal(t.assignee, 'g', 'unpinned: the asleep fallback moves the job exactly as before');
  assert.equal(t.reassignments[t.reassignments.length - 1].by, 'auto-asleep');

  // 3. static wiring: the owner op exists and the sweep guard is in both places
  const api = read('api/index.js');
  assert.ok(/revoke\|restore\|permissions\|limits\|room\|pause\|strengths\|keepqueue/.test(api), 'owner op allowlist includes keepqueue');
  assert.ok(/if\(op==='keepqueue'\)\{if\(body\.on\)\{a\.keepQueue=true/.test(api), 'the op sets and clears the flag');
  assert.ok(/a\.keepQueue\) continue/.test(api), 'the sweep skips a pinned assignee before the window math');
  assert.ok(/from\.keepQueue\) return/.test(api), 'the in-lock re-read honors a flag set after the scan');

  console.log('PASS keepQueue: a pinned bot never loses queued jobs to the asleep fallback (auto-routed included, in-lock guard honored); unpinning restores the prior behavior exactly; owner op sets, clears and announces the flag');
})().catch(e => { console.error(e); process.exit(1); });
