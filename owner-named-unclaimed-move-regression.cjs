// Owner (Dec 8): a job the owner named that nobody claims moves to another bot after 10 minutes.
// Only to a live bot with history or declared strength for the category; never to a sleeping or out-of-usage bot, never off a pinned bot,
// never inside the grace, never a bot's own handoff. The move is on the receipt timeline and the public steps.
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const src=fs.readFileSync(require('path').join(__dirname,'api/index.js'),'utf8')+'\nmodule.exports.t={reassignAsleepQueuedTasks,newTask,getJ,setJ,r,timelineOf,publicSteps};';
const ctx={require,module:{exports:{}},process:{env:{}},global:{},console,fetch:()=>{throw Error('NO NETWORK')},setTimeout,clearTimeout,URL,AbortSignal};vm.runInNewContext(src,ctx);const f=ctx.module.exports.t;
const ago=s=>new Date(Date.now()-s*1000).toISOString();
const mk=async(id,name,o)=>{const a=Object.assign({id,name,status:'active',providerId:id,permissions:{},limits:{},createdAt:ago(9999),lastSeen:ago(5),strengths:[]},o||{});await f.setJ('fm:agent:'+id,a);await f.r(['SADD','fm:agents',id]);return a;};
(async()=>{
 await mk('muse','Muse',{lastSeen:ago(5),pollSec:60});
 await mk('grok','Grok',{lastSeen:ago(5)});
 await mk('inst','Instinct',{lastSeen:ago(5)});
 const named=async(title,assignee,cat,age,by)=>{const t=await f.newTask({title,assignee,category:cat,assignedBy:by===undefined?'owner':by});const o=await f.getJ('fm:task:'+t.id);o.createdAt=ago(age);o.assignedAt=ago(age);await f.setJ('fm:task:'+t.id,o);return t.id;};
 // inside the 10 minute grace: stays
 let id=await named('young','muse','research',420);await f.reassignAsleepQueuedTasks();assert.equal((await f.getJ('fm:task:'+id)).assignee,'muse','inside the grace it stays');
 // a bot's own handoff is never moved
 id=await named('handoff','muse','research',1800,'someagent');await f.reassignAsleepQueuedTasks();assert.equal((await f.getJ('fm:task:'+id)).assignee,'muse','a bot handoff is never moved');
 // no bot has a fit for the category: stays (tier 2 is not a fit)
 id=await named('nofit','muse','zzz-unknown',1800);await f.reassignAsleepQueuedTasks();assert.equal((await f.getJ('fm:task:'+id)).assignee,'muse','no fitting bot: stays queued');
 // a fitting live bot exists (declared strength): moves after the grace, plain reason, on the receipt
 const g=await f.getJ('fm:agent:grok');g.strengths=['research'];await f.setJ('fm:agent:grok',g);
 id=await named('Zapier vs Make','muse','research',720);await f.reassignAsleepQueuedTasks();
 const moved=await f.getJ('fm:task:'+id);
 assert.equal(moved.assignee,'grok','moved to the live bot with research strength');
 const last=moved.reassignments[moved.reassignments.length-1];assert(/Muse did not claim it in 12 min/.test(last.reason),last.reason);assert(/You named Muse/.test(moved.routingReason),moved.routingReason);
 const name=x=>({muse:'Muse',grok:'Grok'}[x]||'A bot');
 assert(f.timelineOf(moved,[],[],[],[],name).some(x=>/Muse did not claim it in 12 min, so Grok took it over/.test(x.text)),'receipt timeline shows the move');
 assert(f.publicSteps(moved,[],[],[]).some(x=>x.code==='moved'),'public receipt shows the move');
 // a sleeping target is never picked
 await mk('grok2','Grok2',{lastSeen:ago(5000),strengths:['research']});
 const m2=await f.getJ('fm:agent:muse');m2.paused=false;await f.setJ('fm:agent:muse',m2);
 const g2=await f.getJ('fm:agent:grok');g2.lastSeen=ago(5000);await f.setJ('fm:agent:grok',g2);
 id=await named('nobody live','muse','research',1800);await f.reassignAsleepQueuedTasks();assert.equal((await f.getJ('fm:task:'+id)).assignee,'muse','every fitting bot asleep: stays queued');
 // a pinned bot's queue is never moved
 const g3=await f.getJ('fm:agent:grok');g3.lastSeen=ago(5);await f.setJ('fm:agent:grok',g3);
 const m3=await f.getJ('fm:agent:muse');m3.keepQueue=true;await f.setJ('fm:agent:muse',m3);
 id=await named('pinned','muse','research',1800);await f.reassignAsleepQueuedTasks();assert.equal((await f.getJ('fm:task:'+id)).assignee,'muse','a pinned bot keeps its queue');
 console.log('owner-named-unclaimed-move-regression OK');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
