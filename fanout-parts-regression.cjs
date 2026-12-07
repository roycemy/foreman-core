// Parallel fan-out plans: one pasted request naming two or more bots (or a collaborative phrase) becomes
// parallel parts that all start at once, one per bot, plus a final combining part that waits for every
// answer. Sequential plans and named-segment plans are unchanged. In-memory store, no network.
const fs=require('fs'),vm=require('vm'),assert=require('assert');const src=fs.readFileSync('api/index.js','utf8')+'\nmodule.exports.t={planTaskParts,createTaskParts,refreshTaskParent,claimTask,completeTask,stopTask,jobDetail,reconcileTaskParents,newTask,setJ,getJ,r,listTasks,expireUnpickedParallelParts};';const c={require,module:{exports:{}},process:{env:{}},global:{},console,fetch:()=>{throw Error('NO NETWORK')},setTimeout,clearTimeout,URL,AbortSignal};vm.runInNewContext(src,Object.assign(c,{__alterTestEvidenceOff:true}));const f=c.module.exports.t;
const mk=(id,name,extra)=>f.setJ('fm:agent:'+id,{id,name,status:'active',providerId:id,lastSeen:new Date().toISOString(),pollSec:300,permissions:{},limits:{},...extra}).then(()=>f.r(['SADD','fm:agents',id]));
// tests 1-11 exercise fan-out with the feature flag on and Instinct included; the default-off gates are tested at the end.
c.process.env.ALTER_FANOUT='1';c.process.env.ALTER_FANOUT_INSTINCT='1';
(async()=>{
 await mk('i','Instinct');await mk('m','Muse');await mk('g','Grok Bot');
 // 1. @-mentioned bots fan out in mention order; planning is read-only.
 let p=await f.planTaskParts({title:'@Muse @Instinct work on this: scan three competitors and compare pricing'});
 assert.equal(p.method,'fan-out');assert.equal(p.parts.length,3);
 assert.equal(p.parts[0].assignee,'m');assert.equal(p.parts[0].parallel,true);
 assert.equal(p.parts[1].assignee,'i');assert.equal(p.parts[1].parallel,true);
 assert.equal(p.parts[2].afterParallel,true);assert.equal(p.parts[2].assignee,'m','first target combines');
 assert.equal((await f.listTasks()).length,0,'planning is read-only');
 // 2. Creation: every parallel part queues immediately; the combining part waits on all of them.
 let out=await f.createTaskParts({title:'@Muse @Instinct work on this: scan three competitors and compare pricing',parts:p.parts});
 assert.equal(out.status,200);const parent=out.body.task,kids=out.body.parts;
 assert.equal(kids[0].status,'queued');assert.equal(kids[1].status,'queued');
 assert.equal(kids[2].status,'waiting');assert.deepEqual([...kids[2].dependsOnAll].sort(),[kids[0].id,kids[1].id].sort());
 assert(kids[0].parallel&&kids[1].parallel&&!kids[2].parallel);
 // 3. Each bot claims its own part through the normal claim path.
 const cm=await f.claimTask({id:'m',status:'active'});assert.equal(cm.id,kids[0].id);
 const ci=await f.claimTask({id:'i',status:'active'});assert.equal(ci.id,kids[1].id);
 // 4. One answer done: combining part still waits.
 await f.completeTask({id:'m',status:'active'},cm.id,{result:'Muse pricing angle'});
 assert.equal((await f.getJ('fm:task:'+kids[2].id)).status,'waiting','combine waits for every answer');
 // 5. Second answer done: combining part queues with both answers in context.
 await f.completeTask({id:'i',status:'active'},ci.id,{result:'Instinct feature angle'});
 const syn=await f.getJ('fm:task:'+kids[2].id);assert.equal(syn.status,'queued');
 assert(syn.context.includes('Muse pricing angle')&&syn.context.includes('Instinct feature angle'),'combine sees every parallel answer');
 const cs=await f.claimTask({id:'m',status:'active'});assert.equal(cs.id,syn.id);
 await f.completeTask({id:'m',status:'active'},cs.id,{result:'Combined comparison'});
 const fin=await f.getJ('fm:task:'+parent.id);assert.equal(fin.status,'done');
 assert(fin.result.includes('Muse pricing angle')&&fin.result.includes('Combined comparison'));
 // 6. A failed parallel answer stops the combining part honestly.
 p=await f.planTaskParts({title:'@Muse @Instinct compare onboarding flows'});
 out=await f.createTaskParts({title:'@Muse @Instinct compare onboarding flows',parts:p.parts});
 const c1=await f.claimTask({id:'m',status:'active'});await f.completeTask({id:'m',status:'active'},c1.id,{status:'failed',result:'Could not reach the sites'});
 const syn2=await f.getJ('fm:task:'+out.body.parts[2].id);assert.equal(syn2.status,'failed');assert.equal(syn2.result,'Not run: an earlier part stopped.');
 assert.equal((await f.getJ('fm:task:'+out.body.task.id)).status,'running','the other parallel answer is still outstanding');
 const c2=await f.claimTask({id:'i',status:'active'});assert.equal(c2.id,out.body.parts[1].id);
 await f.completeTask({id:'i',status:'active'},c2.id,{result:'Instinct onboarding notes'});
 assert.equal((await f.getJ('fm:task:'+out.body.task.id)).status,'failed','a failed part fails the plan once every part is terminal');
 // 7. Collaborative phrases, including Royce's wording, target every active external bot.
 for(const phrase of ['work all together','work together','all bots','everyone']){
  const q=await f.planTaskParts({title:'Draft a launch post - '+phrase});
  assert.equal(q.method,'fan-out',phrase);assert.equal(q.parts.length,4,'three bots plus combining part');
  assert(q.parts.slice(0,3).every(x=>x.parallel)&&q.parts[3].afterParallel);
 }
 // 7b. Capability check: a categorized phrase targets only bots that declare that strength (2+), never a bot that declined it.
 await f.setJ('fm:agent:m',{id:'m',name:'Muse',status:'active',providerId:'muse',lastSeen:new Date().toISOString(),pollSec:300,permissions:{},limits:{},strengths:['marketing','creative']});
 await f.setJ('fm:agent:i',{id:'i',name:'Instinct',status:'active',providerId:'instinct',lastSeen:new Date().toISOString(),pollSec:300,permissions:{},limits:{},strengths:['research','ops']});
 await f.setJ('fm:agent:g',{id:'g',name:'Grok Bot',status:'active',providerId:'grok',lastSeen:new Date().toISOString(),pollSec:300,permissions:{},limits:{},strengths:['research']});
 const cp=await f.planTaskParts({title:'Research competitor pricing, work all together'});
 assert.equal(cp.method,'fan-out');const cpIds=cp.parts.slice(0,-1).map(x=>x.assignee).sort();
 assert.deepEqual(cpIds,['g','i'],'research strength only: Muse without a research strength sits out');
 const cm2=await f.planTaskParts({title:'Draft a launch post, work all together'});
 assert(cm2.parts.slice(0,-1).some(x=>x.assignee==='m'),'marketing phrase includes Muse');
 const namedKeep=await f.planTaskParts({title:'@Muse @Instinct research competitor pricing'});
 assert(namedKeep.parts.slice(0,-1).some(x=>x.assignee==='m'),'named bots are explicit targets, never re-filtered');
 await f.setJ('fm:agent:m',{id:'m',name:'Muse',status:'active',providerId:'muse',lastSeen:new Date().toISOString(),pollSec:300,permissions:{},limits:{}});
 // 8. Named segments and single names keep the old paths.
 let seg=await f.planTaskParts({title:'Muse: draft the post. Instinct: audit it.'});
 assert.equal(seg.method,'explicit-steps');assert(!seg.parts.some(x=>x.parallel),'named segments stay sequential');
 let one=await f.planTaskParts({title:'Muse draft a launch post'});
 assert.equal(one.method,'explicit-steps');assert.equal(one.parts.length,0,'one named bot is not a fan-out');
 let seq=await f.planTaskParts({title:'Muse draft this then Instinct review it'});
 assert.equal(seq.method,'explicit-steps');assert(!seq.parts.some(x=>x.parallel),'explicit then stays sequential');
 // 9. Validation: malformed fan-out parts are rejected.
 let bad=await f.createTaskParts({title:'bad',parts:[{title:'a',parallel:true},{title:'b',parallel:true,assignee:'m'}]});
 assert.equal(bad.status,400,'parallel part without a bot rejected');
 bad=await f.createTaskParts({title:'bad',parts:[{title:'a',assignee:'m'},{title:'b',assignee:'i',afterParallel:true}]});
 assert.equal(bad.status,400,'combining part without parallel parts rejected');
 // 10. Unproven wake email is surfaced on the plan, never hidden.
 await mk('w','Waky',{wake:{channel:'email',verified:false}});
 const wp=await f.planTaskParts({title:'@Muse @Waky review the new landing page'});
 assert(wp.parts[1].needsManualRun,'unproven wake email flagged');
 // 11. More than three named bots: capped at three targets plus the combining part.
 await mk('x','Xtra Bot');
 const cap=await f.planTaskParts({title:'@Muse @Instinct @Grok @Xtra all together now'});
 assert.equal(cap.method,'fan-out');assert.equal(cap.parts.length,4,'three targets plus combining part');
 // 12. Default gates: fan-out is off without ALTER_FANOUT, and Instinct sits out until ALTER_FANOUT_INSTINCT=1; the plan says so.
 delete c.process.env.ALTER_FANOUT;delete c.process.env.ALTER_FANOUT_INSTINCT;
 const off=await f.planTaskParts({title:'@Muse @Grok work on this: scan three competitors'});
 assert.notEqual(off.method,'fan-out','fan-out is off by default even with two named bots');
 const offp=await f.planTaskParts({title:'Draft a launch post - everyone'});
 assert.notEqual(offp.method,'fan-out','collaborative phrase does not fan out while the flag is off');
 c.process.env.ALTER_FANOUT='1';
 const gated=await f.planTaskParts({title:'@Muse @Instinct work on this: scan three competitors'});
 assert.notEqual(gated.method,'fan-out','named Instinct excluded by default leaves one target, no fan-out');
 const gp=await f.planTaskParts({title:'Draft a launch post - everyone'});
 assert.equal(gp.method,'fan-out');const gpIds=gp.parts.slice(0,-1).map(x=>x.assignee).sort();
 assert(!gpIds.includes('i'),'phrase fan-out excludes Instinct by default');assert(gpIds.includes('m')&&gpIds.length>=2,'other bots still fan out');
 assert(gp.note.includes('sits out of fan-out by default'),'exclusion is surfaced on the plan');
 const direct=await f.planTaskParts({title:'Instinct: audit the auth flow. Muse: draft the post.'});
 assert.equal(direct.method,'explicit-steps');assert.equal(direct.parts[0].assignee,'i','named Instinct segment is not gated');
 c.process.env.ALTER_FANOUT_INSTINCT='1';
 const un=await f.planTaskParts({title:'Draft a launch post - everyone'});
 assert(un.parts.slice(0,-1).some(x=>x.assignee==='i'),'ALTER_FANOUT_INSTINCT=1 re-includes Instinct');
 // 13. Pickup deadline: a parallel part unclaimed for over 5 minutes is 'Not run — no pickup' and the combining part releases with the answers that arrived.
 p=await f.planTaskParts({title:'@Muse @Instinct work on this: compare pricing pages'});
 out=await f.createTaskParts({title:'@Muse @Instinct work on this: compare pricing pages',parts:p.parts});
 const kids13=out.body.parts,parent13=out.body.task;
 const cm13=await f.claimTask({id:'m',status:'active'});assert.equal(cm13.id,kids13[0].id);
 await f.completeTask({id:'m',status:'active'},cm13.id,{result:'Muse pricing notes'});
 assert.equal((await f.getJ('fm:task:'+kids13[2].id)).status,'waiting','combine still waits on the unpicked part');
 const ipart=await f.getJ('fm:task:'+kids13[1].id);ipart.createdAt=new Date(Date.now()-6*60*1000).toISOString();await f.setJ('fm:task:'+kids13[1].id,ipart);
 await f.expireUnpickedParallelParts();
 const dead=await f.getJ('fm:task:'+kids13[1].id);
 assert.equal(dead.status,'failed');assert.equal(dead.result,'Not run — no pickup');assert(dead.notRun,'no-pickup marker set');
 const syn13=await f.getJ('fm:task:'+kids13[2].id);
 assert.equal(syn13.status,'queued','combining part released after the pickup deadline');
 assert(syn13.context.includes('Muse pricing notes'),'combine sees the answer that arrived');
 assert(syn13.context.includes('Parallel part not run - no pickup'),'combine is told which part never ran');
 const cs13=await f.claimTask({id:'m',status:'active'});assert.equal(cs13.id,syn13.id);
 await f.completeTask({id:'m',status:'active'},cs13.id,{result:'Combined with one angle missing'});
 const fin13=await f.getJ('fm:task:'+parent13.id);
 assert.equal(fin13.status,'done','a no-pickup alone does not fail the plan');
 assert(fin13.result.includes('Not run — no pickup'),'the missing part is visible on the parent');
 // 13b. A real failure still stops the combining part even when another part never picked up.
 p=await f.planTaskParts({title:'@Muse @Instinct work on this: audit the signup flow'});
 out=await f.createTaskParts({title:'@Muse @Instinct work on this: audit the signup flow',parts:p.parts});
 const cm14=await f.claimTask({id:'m',status:'active'});await f.completeTask({id:'m',status:'active'},cm14.id,{status:'failed',result:'Sites unreachable'});
 const ipart2=await f.getJ('fm:task:'+out.body.parts[1].id);ipart2.createdAt=new Date(Date.now()-6*60*1000).toISOString();await f.setJ('fm:task:'+out.body.parts[1].id,ipart2);
 await f.expireUnpickedParallelParts();
 const syn14=await f.getJ('fm:task:'+out.body.parts[2].id);
 assert.equal(syn14.status,'failed');assert.equal(syn14.result,'Not run: an earlier part stopped.','real failure still stops the combine');
 // 13c. The sweep never touches fresh parallel parts, claimed parts, or non-parallel queued jobs.
 p=await f.planTaskParts({title:'@Muse @Instinct work on this: draft launch replies'});
 out=await f.createTaskParts({title:'@Muse @Instinct work on this: draft launch replies',parts:p.parts});
 await f.expireUnpickedParallelParts();
 assert.equal((await f.getJ('fm:task:'+out.body.parts[0].id)).status,'queued','fresh parallel part untouched');
 const solo=await f.newTask({title:'plain job',brief:'b',assignee:'m'});solo.createdAt=new Date(Date.now()-60*60*1000).toISOString();await f.setJ('fm:task:'+solo.id,solo);
 await f.expireUnpickedParallelParts();
 assert.equal((await f.getJ('fm:task:'+solo.id)).status,'queued','non-parallel queued jobs untouched');
 console.log('PASS fan-out parts: @mentions fan out in parallel, combining part waits for every answer, failure stops honestly, phrases target all bots, sequential and single-name paths unchanged, validation and wake flags hold, fan-out flag-gated default off and Instinct gated out by default, 5-minute pickup deadline releases the combine; no network.');
})().catch(e=>{console.error(e);process.exit(1)});
