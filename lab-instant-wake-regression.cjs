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
const context={URL,AbortSignal,wsId:()=> 'test_workspace',labFastGrantConfig:()=>({hash:'a'.repeat(64),until:Date.now()+60000}),fetch:async (url,opts)=>(requests.push([url,opts]),{status:200,ok:true}),process:{env:{ALTER_LAB_WAKE_BOT_ID:bot,ALTER_LAB_WAKE_TRIAL:trial}},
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
 const env=context.process.env;
 Object.assign(env,{ALTER_LAB_WAKE_CHANNEL:'email',ALTER_LAB_WAKE_MAIL_FROM:'lab@example.com',ALTER_LAB_WAKE_MAIL_TO:'grok@example.net'});
 keys.clear();requests=[];events=[];
 assert.equal((await run(a,t)).skipped,'lab_email_not_configured');
 env.ALTER_LAB_WAKE_MAIL_KEY='mock-only';
 assert.equal((await run(a,{...t,parentId:'task_parent'})).skipped,'lab_out_of_scope');
 assert.equal(requests.length,0);
 const outcomes=await Promise.all([run(a,t),run(a,t)]);
 assert.equal(outcomes.filter(x=>x.sent).length,1);
 const [url,opts]=requests[0], payload=JSON.parse(opts.body);
 assert.equal(url,'https://api.resend.com/emails');
 assert.equal(payload.subject,'Alter Lab: Grok wake test '+trial);
 assert.deepEqual(payload.to,['grok@example.net']);
 assert(!opts.body.includes(t.id));assert.equal(events[0][3].channel,'email');
 env.ALTER_LAB_WAKE_CHANNEL='cursor-webhook';
 env.ALTER_LAB_WAKE_CURSOR_TOKEN='mock-only-long-enough';
 const cursorTask={...t,id:'task_fade01',brief:'private fixture prompt'};
 keys.clear(); requests=[]; events=[];
 for (const url of ['https://api2.cursor.sh.example.test/hook','http://api2.cursor.sh/hook','https://api2.cursor.sh:8443/hook','https://x:pass@api2.cursor.sh/hook']){
   env.ALTER_LAB_WAKE_CURSOR_URL=url;
   assert.equal((await run(a,cursorTask)).skipped,'lab_cursor_webhook_not_configured');
 }
 env.ALTER_LAB_WAKE_CURSOR_URL='https://api2.cursor.sh/mock-hook';
 assert.equal((await run(a,{...cursorTask,id:'task_example'})).skipped,'lab_cursor_webhook_not_configured');
 assert.equal(requests.length,0);
 const cs=await Promise.all([run(a,cursorTask),run(a,cursorTask)]);
 assert.equal(cs.filter(x=>x.sent).length,1);
 const [ch, options]=requests[0];
 assert.equal(ch,'https://api2.cursor.sh/mock-hook');
 assert.equal(options.redirect,'error');
 assert.deepEqual(JSON.parse(options.body),{event:'alter.job.waiting',taskId:cursorTask.id,botId:bot});
 console.log('PASS: one-shot Lab wake by email, signed webhook, and exact-host Cursor webhook');
})().catch(e=>{console.error(e);process.exitCode=1});
