'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('./api/index.js'),'utf8');
const start=source.indexOf('async function maybeWakeLabFixture(');
const end=source.indexOf('async function maybeWakeBot(',start);
assert(start>=0&&end>start);
let enabled=true, killed=false, requests=[], events=[], keys=new Set();
const bot='agent_77a54af905', trial='abcde0123456789f';
const context={URL,process:{env:{ALTER_LAB_WAKE_BOT_ID:bot,ALTER_LAB_WAKE_TRIAL:trial}},
  labResearchEnabled:()=>enabled,wakeHasSecret:w=>!!w.secretEnc,
  r:async ([command,key])=>command==='GET'?killed:(!keys.has(key)&&(keys.add(key),true)),
  postSignedPing:async (w,id)=>(requests.push([w.target,id]),{status:202,ok:true}),
  event:async (...args)=>events.push(args)};
const run=vm.runInNewContext(source.slice(start,end)+'\nmaybeWakeLabFixture',context);
const a={id:bot,providerId:'grok',status:'active',wake:{channel:'webhook',target:'https://grok.com/example',secretEnc:'test'}};
const t={id:'task_example',title:'Lab wake test '+trial,assignee:bot,createdBy:'owner',status:'queued'};
(async()=>{
 enabled=false; assert.equal((await run(a,t)).skipped,'lab_disabled'); enabled=true;
 killed=true; assert.equal((await run(a,t)).skipped,'lab_out_of_scope'); killed=false;
 for(const bad of [{...t,assignee:'agent_bad'},{...t,status:'running'},{...t,parentId:'task_parent'},{...t,createdBy:'agent_bad'},{...t,title:'unrelated task'}])
   assert.equal((await run(a,bad)).skipped,'lab_out_of_scope');
 assert.equal((await run({...a,providerId:'muse'},t)).skipped,'lab_out_of_scope');
 for(const w of [{...a.wake,target:'https://grok.com.example.org/path'},{...a.wake,channel:'email'},{...a.wake,secretEnc:''}])
   assert.equal((await run({...a,wake:w},t)).skipped,'lab_no_webhook');
 assert.equal(requests.length,0);
 const concurrent=await Promise.all([run(a,t),run(a,t)]);
 assert.equal(concurrent.filter(x=>x.sent).length,1);
 assert.equal(concurrent.filter(x=>x.skipped==='lab_trial_used').length,1);
 assert.equal(requests.length,1);assert.equal(events[0][1],'wake_sent');assert.equal(events[0][3].taskId,t.id);
 assert.match(source,/if \(t\.assignee && !o\.hold && labResearchRequested\(\).*\n[^\n]+await maybeWakeLabFixture\(a,t\)/);
 console.log('PASS: opt-in Lab webhook fires once only for the approved Grok test job');
})().catch(e=>{console.error(e);process.exitCode=1});
