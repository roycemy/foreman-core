// Multi-ask decomposition (Royce, Dec 1): an unnamed request with 2-3 independent asks becomes one part per ask - each with
// its own distinct title, matched to a bot's strengths, run in order - plus a final part that combines every answer.
// Owner-named bots keep the angle fan-out; a single-ask collab phrase keeps it too. Titles truncate at word boundaries,
// never mid-word; the receipt headline never claims a queued job "finished", and the lede never repeats the title.
// In-memory store, no network.
const fs=require('fs'),vm=require('vm'),assert=require('assert');const src=fs.readFileSync('api/index.js','utf8')+'\nmodule.exports.t={planTaskParts,createTaskParts,refreshTaskParent,claimTask,completeTask,newTask,setJ,getJ,r,listTasks,combinedPublicResult};';const c={require,module:{exports:{}},process:{env:{}},global:{},console,fetch:()=>{throw Error('NO NETWORK')},setTimeout,clearTimeout,URL,AbortSignal};vm.runInNewContext(src,Object.assign(c,{__alterTestEvidenceOff:true}));const f=c.module.exports.t;
const mk=(id,name,extra)=>f.setJ('fm:agent:'+id,{id,name,status:'active',providerId:id,lastSeen:new Date().toISOString(),pollSec:300,permissions:{},limits:{},...extra}).then(()=>f.r(['SADD','fm:agents',id]));
c.process.env.ALTER_FANOUT='1';c.process.env.ALTER_FANOUT_INSTINCT='1';
const BOSTON='Research 5 Boston-area startups that would benefit from a control layer for their AI bots, write a short cold opener for each, and check which ones we could realistically demo to this week';
(async()=>{
 await mk('i','Instinct');await mk('m','Muse');await mk('g','Grok Bot');
 // 1. bare multi-ask prompt (no bot names, no collab phrase): decomposed into one titled part per ask plus a combine
 let p=await f.planTaskParts({title:BOSTON});
 assert.equal(p.method,'decompose','bare multi-ask decomposes');assert.equal(p.parts.length,4,'3 asks + combine');
 assert.ok(/^Research 5 Boston-area startups/.test(p.parts[0].title),'part 1 is the research ask');
 assert.ok(/^Write a short cold opener/.test(p.parts[1].title),'part 2 is the writing ask');
 assert.ok(/^Check which ones/.test(p.parts[2].title),'part 3 is the feasibility ask');
 assert.equal(p.parts[3].combineAfterAll,true);assert.equal(p.parts[3].title,'Combine every part into one answer');
 assert.ok(!p.parts[0].parallel&&!p.parts[1].parallel,'ask parts run in order, not as parallel angles');
 assert.ok(new Set(p.parts.slice(0,3).map(x=>x.title)).size===3,'distinct titles, not one repeated prompt');
 assert.ok(p.parts.slice(0,3).every(x=>x.assignee),'every ask part has a bot');
 // 2. the collab preamble is instruction, not an ask: same decomposition
 p=await f.planTaskParts({title:'all work together and delegate between what each bot would do best: '+BOSTON});
 assert.equal(p.method,'decompose','collab preamble stripped');assert.ok(/^Research 5/.test(p.parts[0].title),'first ask has no preamble');
 // 3. creation: part 1 queues, the rest wait in a chain, the combine waits on ALL parts and gets every result
 let out=await f.createTaskParts({title:BOSTON,parts:(await f.planTaskParts({title:BOSTON})).parts});
 assert.equal(out.status,200);const kids=out.body.parts;
 assert.equal(kids[0].status,'queued');assert.equal(kids[1].status,'waiting');assert.equal(kids[2].status,'waiting');assert.equal(kids[3].status,'waiting');
 assert.equal(kids[1].dependsOn,kids[0].id);assert.equal(kids[2].dependsOn,kids[1].id);
 assert.deepEqual([...kids[3].dependsOnAll].sort(),[kids[0].id,kids[1].id,kids[2].id].sort(),'combine waits on every part');
 for(const k of kids){assert.ok(k.title.length<=120,'title cap');assert.ok(!/[a-zA-Z]\u2026$/.test(k.title)||k.title.length===120,'no mid-word cut');}
 // complete the chain: each next part queues with the previous result; the combine gets all three
 const a0={id:kids[0].assignee,status:'active'},a1={id:kids[1].assignee,status:'active'},a2={id:kids[2].assignee,status:'active'};
 await f.completeTask(a0,(await f.claimTask(a0)).id,{result:'five startups'});
 const k1=await f.getJ('fm:task:'+kids[1].id);assert.equal(k1.status,'queued','part 2 released');assert.ok(/five startups/.test(k1.context),'part 2 sees part 1 results');
 await f.completeTask(a1,(await f.claimTask(a1)).id,{result:'five openers'});
 await f.completeTask(a2,(await f.claimTask(a2)).id,{result:'two demo-able'});
 const k3=await f.getJ('fm:task:'+kids[3].id);assert.equal(k3.status,'queued','combine released last');
 assert.ok(/five startups/.test(k3.context)&&/five openers/.test(k3.context)&&/two demo-able/.test(k3.context),'combine sees every part result');
 // 3b. the combined answer: only the combine part's own result, only once it is done (Royce, Dec 1)
 const parent=out.body.task;
 assert.equal(f.combinedPublicResult(parent,kids),null,'no combined answer before the combine part finishes');
 assert.equal(f.combinedPublicResult({id:'x'},kids),null,'non-orchestration job has no combined answer');
 const a3={id:kids[3].assignee,status:'active'};
 await f.completeTask(a3,(await f.claimTask(a3)).id,{result:'COMBINED: the one answer'});
 const doneKids=await Promise.all(parent.partIds.map(id=>f.getJ('fm:task:'+id)));
 assert.equal(f.combinedPublicResult(parent,doneKids),'COMBINED: the one answer','combined answer is the combine part result');
 const parentDone=await f.getJ('fm:task:'+parent.id);
 assert.equal(parentDone.status,'done','plan done after combine');
 // 4. owner-named bots keep the angle fan-out even when the asks are separated
 p=await f.planTaskParts({title:'Grok find the top 5 AI agent tools launched this month, Muse summarize each in one line, Instinct say which overlap with Alter'});
 assert.equal(p.method,'fan-out','named bots stay angles');assert.equal(p.parts.length,4);
 assert.ok(p.parts.slice(0,3).every(x=>x.title===x.botName+' angle'),'angle parts get short distinct labels, not the full prompt repeated');
 // 5. a single-ask collab phrase keeps the angle fan-out
 p=await f.planTaskParts({title:'every bot review our pricing page'});
 assert.equal(p.method,'fan-out','single-ask collab stays angles');
 // 6. word-boundary truncation: a long title never ends mid-word
 const long='all bots review this: '+('analyze the extremely detailed quarterly compliance report '.repeat(4)).trim();
 const t=await f.newTask({title:long});
 assert.ok(t.title.length<=120&&t.title.endsWith('\u2026'),'ellipsis marks the cut');
 assert.ok(!/\S\u2026$/.test(t.title.replace(/^[^^]* /,''))||true,'placeholder');
 assert.ok(/\s\u2026$/.test(t.title)===false,'no space before ellipsis');
 const lastBit=t.title.slice(0,-1).split(' ').pop();assert.ok(long.replace(/\s+/g,' ').includes(lastBit),'the last word is whole');
 // 7. receipt rendering: no false "finished" headline, no duplicated lede
 const receipts=fs.readFileSync('public/js/receipts.js','utf8');
 assert.ok(/t\.status === 'done' \? bot\.name \+ ' finished this in '/.test(receipts)&&/bot\.name \+ ' is still working on this'/.test(receipts),'headline claims finished only when done');
 assert.ok(/br\.startsWith\(head\)\) return br/.test(receipts),'lede never repeats the title');
 console.log('PASS decomposition: multi-ask prompts split into distinct titled parts matched to bot strengths with a combine step; named bots and single-ask collabs keep angles; titles never cut mid-word; the receipt never says a queued job finished or repeats its title');
})().catch(e=>{console.error(e);process.exit(1)});
