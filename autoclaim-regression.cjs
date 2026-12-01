// Autoclaimer (owner ask, Dec 1): with ALTER_AUTOCLAIM_INSTINCT=1, Alter claims the Instinct bot's queued
// jobs the moment their wake goes out, instead of waiting for a live console pickup (measured at 2m52s
// manual). The claim is stamped claimedBy:'autoclaimer' so pickup provenance stays honest; the woken
// executor still does the work. Flag off: nothing changes. One job at a time, like claimTask.
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');

const src = read('api/index.js') + '\nmodule.exports.t={autoclaimInstinctTasks,autoclaimOn,maybeWakeBot,newTask,setJ,getJ,r,listTasks,event,createTaskParts,refreshTaskParent};';
const sent = [];
const ctx = { require, module: { exports: {} }, process: { env: { RESEND_API_KEY: 'test-resend', WAKE_EMAIL_FROM: 'wake@alter.test', WAKE_INSTINCT_EMAIL: 'instinct@example.test' } }, global: {}, console,
  fetch: (url, opts) => { sent.push({ url, body: String((opts || {}).body || '') }); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) }); },
  setTimeout, clearTimeout, URL, AbortSignal };
vm.runInNewContext(src, ctx); const f = ctx.module.exports.t;
const ago = s => new Date(Date.now() - s * 1000).toISOString();

(async () => {
  const agents = [
    { id: 'i', name: 'Instinct', status: 'active', providerId: 'instinct', pollSec: 300, lastSeen: null, createdAt: ago(70000), permissions: {}, limits: {} },
    { id: 'g', name: 'Grok Bot', status: 'active', providerId: 'grok', pollSec: 300, lastSeen: ago(60), createdAt: ago(80000), permissions: {}, limits: {} },
  ];
  for (const a of agents) { await f.setJ('fm:agent:' + a.id, a); await f.r(['SADD', 'fm:agents', a.id]); }

  // 1. flag OFF: a job created for Instinct stays queued; the wake still goes out
  delete ctx.process.env.ALTER_AUTOCLAIM_INSTINCT;
  assert.equal(f.autoclaimOn(), false, 'flag unset: autoclaim off');
  const t1 = await f.newTask({ title: 'flag off control', assignee: 'i' });
  assert.equal(t1.status, 'queued', 'flag off: job stays queued');
  let stored = await f.getJ('fm:task:' + t1.id);
  assert.equal(stored.status, 'queued', 'flag off: stored job still queued after wake');
  assert.equal(stored.claimedBy, undefined, 'flag off: no autoclaim stamp');
  assert.equal(sent.length, 1, 'wake email attempted through the stub');
  assert.ok(sent[0].url.includes('resend.com'), 'wake went to the email channel');

  // 2. flag ON: creation claims the job for Instinct at announce time
  ctx.process.env.ALTER_AUTOCLAIM_INSTINCT = '1';
  assert.equal(f.autoclaimOn(), true, 'flag set: autoclaim on');
  const t2 = await f.newTask({ title: 'autoclaimed job', assignee: 'i' });
  stored = await f.getJ('fm:task:' + t2.id);
  assert.equal(stored.status, 'running', 'flag on: claimed at announce time');
  assert.equal(stored.assignee, 'i', 'claimed for Instinct');
  assert.equal(stored.claimedBy, 'autoclaimer', 'provenance stamp on the record');
  assert.ok(stored.claimToken, 'claim token issued like a real claim');
  assert.ok(stored.claimedAt, 'claimedAt set');

  // 3. one job at a time: a second queued job waits while the first runs
  const t3 = await f.newTask({ title: 'second job waits', assignee: 'i' });
  stored = await f.getJ('fm:task:' + t3.id);
  assert.equal(stored.status, 'queued', 'Instinct busy: second job stays queued');

  // 4. other bots untouched: a Grok job is never autoclaimed
  const t4 = await f.newTask({ title: 'grok job', assignee: 'g' });
  stored = await f.getJ('fm:task:' + t4.id);
  assert.equal(stored.status, 'queued', 'no autoclaim for other bots');
  assert.equal(stored.claimedBy, undefined, 'no stamp on other bots');

  // 5. direct sweep: after the running job completes, the sweep picks up the waiting one
  let raw = JSON.stringify(await f.getJ('fm:task:' + t2.id));
  const done2 = { ...JSON.parse(raw), status: 'done' };
  await f.setJ('fm:task:' + t2.id, done2);
  const out = await f.autoclaimInstinctTasks();
  assert.equal(out.claimed, 1, 'sweep claims the waiting job once Instinct is free');
  stored = await f.getJ('fm:task:' + t3.id);
  assert.equal(stored.status, 'running', 'waiting job now running');
  assert.equal(stored.claimedBy, 'autoclaimer', 'sweep claim also stamped');

  // 6. direct sweep with flag off claims nothing
  delete ctx.process.env.ALTER_AUTOCLAIM_INSTINCT;
  const out2 = await f.autoclaimInstinctTasks();
  assert.equal(out2.claimed, 0, 'flag off: sweep is a no-op');

  // 7. fan-out release paths (the Boston hole, Dec 1): parts are created with hold:true and released
  // queued by createTaskParts / refreshTaskParent, NOT by newTask - so autoclaim must fire there too.
  ctx.process.env.ALTER_AUTOCLAIM_INSTINCT = '1';
  await f.setJ('fm:task:' + t3.id, { ...(await f.getJ('fm:task:' + t3.id)), status: 'done' }); // Instinct free
  const fan = await f.createTaskParts({ title: 'real fan-out check', parts: [
    { title: 'Grok angle', assignee: 'g', botName: 'Grok Bot', parallel: true },
    { title: 'Instinct angle', assignee: 'i', botName: 'Instinct', parallel: true },
    { title: 'Combine every part into one answer', assignee: 'i', botName: 'Instinct', combineAfterAll: true },
  ] });
  assert.equal(fan.status, 200, 'fan-out created');
  const [gPart, iPart, cPart] = fan.body.parts;
  assert.equal((await f.getJ('fm:task:' + gPart.id)).status, 'queued', 'grok angle queued for its own wake');
  let st = await f.getJ('fm:task:' + iPart.id);
  assert.equal(st.status, 'running', 'Instinct angle autoclaimed at fan-out release, not left for the 5-minute window');
  assert.equal(st.claimedBy, 'autoclaimer', 'fan-out part claim stamped');
  assert.equal((await f.getJ('fm:task:' + cPart.id)).status, 'waiting', 'combine waits on all parts');
  // finish both angles; the combine release (refreshTaskParent) must autoclaim too
  await f.setJ('fm:task:' + gPart.id, { ...(await f.getJ('fm:task:' + gPart.id)), status: 'done', result: 'grok angle result' });
  await f.setJ('fm:task:' + iPart.id, { ...st, status: 'done', result: 'instinct angle result' });
  await f.refreshTaskParent(fan.body.task.id);
  st = await f.getJ('fm:task:' + cPart.id);
  assert.equal(st.status, 'running', 'combine part autoclaimed when refreshTaskParent releases it');
  assert.equal(st.claimedBy, 'autoclaimer', 'combine claim stamped');

  console.log('PASS autoclaim: flag off changes nothing; flag on claims Instinct jobs at announce time with an honest claimedBy stamp, one at a time, never touching other bots; the sweep picks up the next waiting job only when Instinct is free');
})().catch(e => { console.error(e); process.exit(1); });
