'use strict';
const assert=require('node:assert/strict'), crypto=require('node:crypto');
const factory=require('./lib/voice-room.cjs');
const roster=[
  {id:'agent_aaaa',name:'Claude Duet',providerId:'claude',status:'active'},
  {id:'agent_bbbb',name:'Grok Bot',providerId:'grok',status:'active'},
  {id:'agent_cccc',name:'Muse',providerId:'muse',status:'active'},
  {id:'agent_dddd',name:'Hosted bot',status:'active',hosted:true}
];
let enabled=true,created=0;
const db=new Map(), copy=o=>o===undefined?undefined:structuredClone(o);
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const make=()=>factory({
  getJ:async k=>copy(db.get(k)),setJ:async(k,v)=>db.set(k,copy(v)),sha,enabled:()=>enabled,listAgents:async()=>roster,
  r:async([cmd,k,v])=>cmd==='SET'?(db.set(k,JSON.parse(v)),1):db.get(k),
  newTask:async t=>{created++;db.set('fm:task:'+t.id,{...t,status:'queued'});},
  stopTask:async id=>{db.get('fm:task:'+id).status='failed';},
  jobDetail:async id=>({task:db.get('fm:task:'+id)}),
  withJobLock:async(_,fn)=>fn()
});
(async()=>{
  const api=make();
  enabled=false;assert.equal((await api('GET','/voice-room')).status,404);enabled=true;
  const start=await api('POST','/voice-room/new');
  assert.equal(start.body.agents.filter(x=>x.available).length,2);
  const room=start.body.room;
  const intro={room,id:'test-approve-0001',botIds:['agent_aaaa','agent_bbbb'],transcript:'Owner: Develop the pricing note.',kind:'discuss'};
  assert.equal((await api('POST','/voice-room/go',intro)).status,400);assert.equal(created,0);
  const good={...intro,approved:true};
  assert.equal((await api('POST','/voice-room/go',{...good,botIds:['agent_cccc']})).status,409);assert.equal(created,0);
  const first=await api('POST','/voice-room/go',good);
  assert.equal(first.status,200);assert.equal(created,2);
  assert.equal((await api('POST','/voice-room/go',good)).status,200);assert.equal(created,2);
  assert.equal((await api('POST','/voice-room/go',{...good,transcript:'Changed'})).status,409);
  const source=first.body.jobs[1];
  const quote='Use the monthly break-even';
  Object.assign(db.get('fm:task:'+source.id),{status:'done',completedBy:source.botId,result:quote,startedAt:'2026-12-12T20:00:00Z',finishedAt:'2026-12-12T20:00:02Z'});
  const task=await api('POST','/voice-room/go',{...good,id:'test-approve-0002',botIds:['agent_aaaa'],sourceJob:source.id,kind:'work',transcript:'Owner: Develop the pricing note.\nGrok Bot: '+quote,instruction:'Write a pricing memo'});
  assert.equal(task.status,200);
  const follow=task.body.jobs.at(-1);
  assert.equal(follow.from.botId,'agent_bbbb');assert.equal(follow.instruction,'Write a pricing memo');
  assert.match(db.get('fm:task:'+follow.id).context,/Grok Bot:/);
  assert.match(db.get('fm:task:'+follow.id).brief,/No|Do not purchase/);
  const native='https://claude.ai/duet?task=u0817c6fc61702fe046d51043b9e360c3';
  Object.assign(db.get('fm:task:'+follow.id),{status:'done',completedBy:'agent_aaaa',finishedAt:'2026-12-12T20:00:04Z',result:quote+' for this memo.\nVOICE_ROOM_USED: '+source.id+' | '+quote+'\nVOICE_ROOM_TASK_URL: '+native});
  assert.equal((await api('POST','/voice-room/spoken',{room,job:follow.id})).status,200);
  const observed=(await api('GET','/voice-room')).body.jobs.at(-1);
  assert.equal(observed.linkKind,'duet_reported');assert.ok(observed.link.startsWith(native));
  assert.equal(observed.use[0].status,'quote_present_in_both');
  assert.ok(observed.events.find(e=>e.kind==='spoken'));
  assert.equal((await api('GET','/voice-room/job/'+follow.id)).status,200);
  db.get('fm:task:'+follow.id).result='No native task.\nVOICE_ROOM_TASK_URL: https://claude.ai/';
  const fallback=(await api('GET','/voice-room')).body.jobs.at(-1);
  assert.equal(fallback.linkKind,'alter');assert.match(fallback.link,/job=task_/);
  const bk=[...db.keys()].find(x=>x.includes(':budget:'));
  db.set(bk,{turns:8,jobs:12});
  assert.equal((await api('POST','/voice-room/go',{...good,id:'test-approve-0003'})).status,429);
  assert.equal((await api('POST','/voice-room/stop',{room})).status,200);
  assert.equal((await api('POST','/voice-room/go',good)).status,409);
  console.log('VoiceRoom regression passed: approval, isolation, paired bots, idempotency, provenance, citation, links, budget and Stop.');
})().catch(e=>{console.error(e);process.exitCode=1;});
