'use strict';
// Alter Lab job wake: an owner job assigned to the configured Lab Grok bot sends production's wake email (exact job ID + a single-use
// wake ID) through the Lab-only mail settings; a claim that hands back that exact job with that wake ID records trigger "wake";
// any other claim records "unknown". Also: one wake per job, a per-bot throttle, a signed webhook that carries the same IDs,
// fail-closed outside isolated Lab, and no production wake env used. Runs the real API in a VM on the in-memory store.
const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert'),crypto=require('crypto');
const epoch=Date.UTC(2026,11,12);let off=0;class FD extends Date{constructor(...a){if(a.length)super(...a);else super(epoch+off)}static now(){return epoch+off}}
const API=path.join(__dirname,'api/index.js');
const src='Date=FD;'+fs.readFileSync(API,'utf8')+'\nlabResearchEnabled=()=>globalThis.__labOn;\nmodule.exports.t={setJ,getJ,sha,als,createAgent,claimTask,maybeWakeLabJob,listTasks,r};';
const env={VERCEL_ENV:'preview',ALTER_LAB_RESEARCH:'1',ALTER_LAB_JOB_WAKE:'1',ALTER_LAB_WAKE_MAIL_FROM:'lab@mail.example',ALTER_LAB_WAKE_MAIL_TO:'grok-inbox@example.net',ALTER_LAB_WAKE_MAIL_KEY:'mock-only',ALTER_LAB_PUBLIC_ORIGIN:'https://lab.example',ALTER_QA_KEY:'qa-mock-only'};
let sent=[];const fetchMock=async(url,opts)=>{sent.push({url,opts});off+=1500;return {ok:true,status:url==='https://api.resend.com/emails'?200:202,json:async()=>({})};};
const ctx={FD,require:require('module').createRequire(API),module:{exports:{}},process:{env},global:{},console:{log(){},warn(){},error(){}},fetch:fetchMock,setTimeout,clearTimeout,URL,AbortSignal,Buffer};
ctx.globalThis=ctx;ctx.__labOn=true;
vm.runInNewContext(src,Object.assign(ctx,{__alterTestEvidenceOff:true}));const h=ctx.module.exports,f=h.t;const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
async function http(method,url,{key,cookie,body,qa}={}){let o;const headers={host:'localhost',origin:'http://localhost',...(qa?{'x-alter-qa':qa}:{})};if(key)headers.authorization='Bearer '+key;if(cookie)headers.cookie='fm_sess='+cookie;const res={setHeader(){},status(c){this.code=c;return this},json(j){o={code:this.code||200,j}},send(b){o={code:this.code||200,j:b}},end(){o={code:this.code||204}}};await h({method,url,headers,body:body||{}},res);return o;}
const ws='ws_labjob',inWs=fn=>f.als.run({ws},fn);
const newJob=async(title,assignee)=>{const t=await http('POST','/api/tasks',{cookie:'ck',body:{title,assignee}});return (t.j.task||t.j).id;};
const emailFor=id=>sent.filter(x=>x.url==='https://api.resend.com/emails').map(x=>JSON.parse(x.opts.body)).filter(b=>b.text.includes(id));
const wakeIdIn=text=>(/Wake ID: (wake_[a-f0-9]{32})/.exec(text)||[])[1];
const complete=async(key,id)=>{off+=2000;const c=await http('POST','/api/gateway/tasks/'+id+'/complete',{key,body:{result:'Done: finished the lab job and reported the result.'}});assert.equal(c.code,200,JSON.stringify(c.j));};
(async()=>{
 await f.setJ('gl:user:'+sha('o@lab.example'),{id:'u',email:'o@lab.example',ws});await f.setJ('gl:sess:'+sha('ck'),{uid:'u',email:'o@lab.example',ws});await f.r(['SET','gl:legacy-owner','o@lab.example']);
 const g=await inWs(()=>f.createAgent('Grok Bot','x','grok',false,{preset:'balanced'}));const other=await inWs(()=>f.createAgent('Other Bot','x','custom',false,{preset:'balanced'}));
 env.ALTER_LAB_WAKE_BOT_ID=g.agent.id;
 for(const k of ['RESEND_API_KEY','WAKE_EMAIL_FROM'])assert.ok(!env[k],'no production wake env in Lab');

 // 1. Email: production format, exact job ID, single-use wake ID, runner link, Lab-only mail settings. Never the job brief.
 const id1=await newJob('Summarize the Lab notes',g.agent.id);
 const [m1]=emailFor(id1);assert.ok(m1,'wake email sent for an ordinary assigned Lab job');
 assert.equal(m1.subject,'Alter: job waiting for Grok Bot');assert.deepEqual(m1.to,['grok-inbox@example.net']);assert.equal(m1.from,'lab@mail.example');
 const w1=wakeIdIn(m1.text);assert.ok(w1,'wake ID in the email');
 assert.ok(m1.text.includes('foreman_next_task (task_id: '+id1+', wake_id: '+w1+')'));
 assert.ok(m1.text.includes('https://lab.example/runner?agent='+g.agent.id+'&job='+id1+'&wake='+w1));
 assert.ok(!m1.text.includes('Summarize the Lab notes'),'no job details in the wake');
 assert.equal(sent.filter(x=>x.url==='https://api.resend.com/emails').length,1);
 const hdr=sent[0].opts.headers;assert.equal(hdr.authorization,'Bearer mock-only');assert.equal(hdr['idempotency-key'],'alter-lab-job:'+w1);

 // 2. A wrong wake ID, or the right wake ID for another job, never matches. The exact matching claim records trigger "wake" and consumes it.
 off+=4000;
 const c1=await http('GET','/api/gateway/tasks/next?taskId='+id1+'&wakeId='+w1,{key:g.key});
 assert.equal(c1.j.task.id,id1);assert.equal(c1.j.task.pickupTrigger,'wake');assert.equal(c1.j.task.wakeId,w1);assert.equal(c1.j.task.wakeChannel,'email');
 assert.equal(await inWs(()=>f.getJ('fm:labWake:'+w1)),null,'wake ID consumed on the matching claim');
 await complete(g.key,id1);
 const p1=(await http('GET','/api/jobs/'+id1,{cookie:'ck'})).j.pickup;
 assert.equal(p1.pickupTrigger,'wake');assert.equal(p1.wakeId,w1);assert.equal(p1.wakeChannel,'email');for(const k of ['assignedAt','wakeSentAt','claimedAt','finishedAt'])assert.ok(p1[k],k);

 // 3. Trace + report: the trace route reads the Lab job, and the report credits the matched wake ID.
 const tr=await http('GET','/api/qa-lab-trace?root='+id1,{qa:'qa-mock-only'});assert.equal(tr.code,200,JSON.stringify(tr.j));
 {const {analyze}=require('./qa/lab-wake-report.cjs');
   assert.equal(tr.j.tasks[0].labWakeJob,true);assert.equal(tr.j.tasks[0].pickupTrigger,'wake');assert.equal(tr.j.tasks[0].wakeId,w1);
   const rep=analyze(tr.j,{taskId:id1,botId:g.agent.id});
   assert.equal(rep.trigger,'matched_wake_id');assert.equal(rep.wakeId,w1);assert.equal(rep.channel,'email');assert.ok(rep.queueToClaimMs>=0);assert.equal(rep.completed,true);
   assert.equal(rep.claimEvents,1);}
 assert.equal((await http('GET','/api/qa-lab-trace?root='+id1,{qa:'wrong-key-xxxx'})).code,403);

 // 4. One wake per job; per-bot throttle holds a second job inside 30 s; a claim with no wake ID reads "unknown".
 assert.equal((await inWs(()=>f.maybeWakeLabJob(g.agent,id1))).skipped,'lab_out_of_scope'); // done job: no wake
 off+=31000;const id2=await newJob('Second job',g.agent.id);assert.equal(emailFor(id2).length,1);
 assert.equal((await inWs(()=>f.maybeWakeLabJob(g.agent,id2))).skipped,'lab_job_already_woken');
 const id3=await newJob('Third job, inside the throttle window',g.agent.id);assert.equal(emailFor(id3).length,0,'throttled');
 const c2=await http('GET','/api/gateway/tasks/next?taskId='+id2,{key:g.key});assert.equal(c2.j.task.id,id2);assert.equal(c2.j.task.pickupTrigger,'unknown');assert.equal(c2.j.task.wakeId,undefined);
 // A retry while a job is running hands back the running job and records nothing new.
 const w2=wakeIdIn(emailFor(id2)[0].text);const again=await http('GET','/api/gateway/tasks/next?taskId='+id2+'&wakeId='+w2,{key:g.key});assert.equal(again.j.task.pickupTrigger,'unknown');
 assert.ok(await inWs(()=>f.getJ('fm:labWake:'+w2)),'unmatched wake ID is not consumed');
 await complete(g.key,id2);
 // A made-up wake ID, and a wake ID for another job, do not match this job.
 assert.equal((await http('GET','/api/gateway/tasks/next?taskId='+id3+'&wakeId=wake_'+'0'.repeat(32),{key:g.key})).j.task?.pickupTrigger,'unknown');
 await inWs(async()=>{const t=await f.getJ('fm:task:'+id3);Object.assign(t,{status:'queued'});delete t.startedAt;delete t.claimToken;delete t.pickupTrigger;await f.setJ('fm:task:'+id3,t);});
 const c3=await http('GET','/api/gateway/tasks/next?taskId='+id3+'&wakeId='+w2,{key:g.key});assert.equal(c3.j.task.id,id3);assert.equal(c3.j.task.pickupTrigger,'unknown');
 await complete(g.key,id3);
 assert.equal((await http('GET','/api/jobs/'+id3,{cookie:'ck'})).j.pickup.pickupTrigger,'unknown');

 // 5. Expired wake IDs never match.
 off+=31000;const id4=await newJob('Fourth job',g.agent.id);const w4=wakeIdIn(emailFor(id4)[0].text);off+=601000;
 const c4=await http('GET','/api/gateway/tasks/next?taskId='+id4+'&wakeId='+w4,{key:g.key});assert.equal(c4.j.task.pickupTrigger,'unknown');await complete(g.key,id4);

 // 6. Only the configured Grok bot; not other bots, not hosted, not when the kill switch is on, not outside isolated Lab, not when off.
 const before=sent.length;off+=31000;
 const id5=await newJob('Job for another bot',other.agent.id);assert.equal(sent.length,before,'other bot gets no wake');
 await inWs(()=>f.setJ('fm:kill','1'));const id6=await newJob('Killed',g.agent.id);assert.equal(sent.length,before,'kill switch');await inWs(()=>f.r(['DEL','fm:kill']));
 ctx.__labOn=false;off+=31000;const id7=await newJob('Lab not isolated',g.agent.id);assert.equal(sent.length,before,'fails closed outside isolated Lab');ctx.__labOn=true;
 env.ALTER_LAB_JOB_WAKE='';off+=31000;const id8=await newJob('Job wake off',g.agent.id);assert.equal(sent.length,before,'opt-in only');env.ALTER_LAB_JOB_WAKE='1';
 env.ALTER_LAB_JOB_WAKE_CHANNEL='cursor-webhook';off+=31000;const id9=await newJob('Cursor unconfigured',g.agent.id);assert.equal(sent.length,before,'Cursor fails closed without dedicated settings');
 void id5,id6,id7,id8,id9;

 // 7. Signed webhook: same job ID and wake ID, Standard Webhooks signature, only to an x.ai or grok.com https target.
 for(const id of [id6,id7,id8,id9])await inWs(async()=>{const t=await f.getJ('fm:task:'+id);t.status='dismissed';await f.setJ('fm:task:'+id,t);});
 env.ALTER_LAB_JOB_WAKE_CHANNEL='webhook';
 const secret='whsec_'+Buffer.from('0123456789abcdef0123456789abcdef').toString('base64');
 await inWs(async()=>{const a=await f.getJ('fm:agent:'+g.agent.id);a.wake={channel:'webhook',target:'https://grok.com.evil.example/hook',secret};await f.setJ('fm:agent:'+g.agent.id,a);});
 off+=31000;const idA=await newJob('Webhook bad host',g.agent.id);assert.equal(sent.length,before,'bad webhook host refused');
 await inWs(async()=>{const t=await f.getJ('fm:task:'+idA);t.status='dismissed';await f.setJ('fm:task:'+idA,t);const a=await f.getJ('fm:agent:'+g.agent.id);a.wake.target='https://hooks.grok.com/trigger/abc';await f.setJ('fm:agent:'+g.agent.id,a);});
 off+=31000;const idB=await newJob('Webhook job',g.agent.id);const ping=sent[sent.length-1];
 assert.equal(ping.url,'https://hooks.grok.com/trigger/abc');const body=JSON.parse(ping.opts.body);
 assert.equal(body.event,'alter.job.waiting');assert.equal(body.taskId,idB);assert.equal(body.botId,g.agent.id);assert.match(body.wakeId,/^wake_[a-f0-9]{32}$/);
 const hd=ping.opts.headers,want=crypto.createHmac('sha256',Buffer.from(secret.replace(/^whsec_/,''),'base64')).update(hd['webhook-id']+'.'+hd['webhook-timestamp']+'.'+ping.opts.body).digest('base64');
 assert.equal(hd['webhook-signature'],'v1,'+want);assert.equal(ping.opts.redirect,'error');
 const cB=await http('GET','/api/gateway/tasks/next?taskId='+idB+'&wakeId='+body.wakeId,{key:g.key});assert.equal(cB.j.task.pickupTrigger,'wake');assert.equal(cB.j.task.wakeChannel,'webhook');
 await complete(g.key,idB);assert.equal((await http('GET','/api/jobs/'+idB,{cookie:'ck'})).j.pickup.wakeChannel,'webhook');

 // 8. Measured Cursor route: explicit mode and exact HTTPS origin; same signed IDs and single-use attribution.
 env.ALTER_LAB_JOB_WAKE_CHANNEL='cursor-webhook';
 env.ALTER_LAB_JOB_WAKE_CURSOR_SECRET=secret;
 const beforeCursor=sent.length;
 for(const url of ['https://api2.cursor.sh.example.net/hook','http://api2.cursor.sh/hook','https://api2.cursor.sh:8443/hook','https://user@api2.cursor.sh/hook','https://api2.cursor.sh/','https://api2.cursor.sh/hook#fragment']){
   env.ALTER_LAB_JOB_WAKE_CURSOR_URL=url;
   off+=31000;await newJob('Refuse invalid Cursor target',g.agent.id);
   assert.equal(sent.length,beforeCursor,'invalid target refused');
 }
 env.ALTER_LAB_JOB_WAKE_CURSOR_URL='https://api2.cursor.sh/hook/mock-only';
 env.ALTER_LAB_JOB_WAKE_CURSOR_SECRET='whsec_bad';
 off+=31000;await newJob('Refuse invalid Cursor secret',g.agent.id);
 assert.equal(sent.length,beforeCursor,'invalid secret refused');
 env.ALTER_LAB_JOB_WAKE_CURSOR_SECRET=secret;
 ctx.__labOn=false;off+=31000;await newJob('Refuse Cursor outside isolated Lab',g.agent.id);
 assert.equal(sent.length,beforeCursor,'Cursor fails closed outside Lab');ctx.__labOn=true;
 off+=31000;const idD=await newJob('Cursor job',g.agent.id);
 assert.equal(sent.length,beforeCursor+1,'one Cursor POST');
 const cursor=sent[sent.length-1], cb=JSON.parse(cursor.opts.body), ch=cursor.opts.headers;
 assert.equal(cursor.url,env.ALTER_LAB_JOB_WAKE_CURSOR_URL);assert.equal(cursor.opts.redirect,'error');
 assert.deepEqual(Object.keys(cb).sort(),['botId','event','taskId','wakeId']);
 assert.equal(cb.event,'alter.job.waiting');assert.equal(cb.taskId,idD);assert.equal(cb.botId,g.agent.id);
 assert.match(cb.wakeId,/^wake_[a-f0-9]{32}$/);
 assert.equal(ch['webhook-signature'],'v1,'+crypto.createHmac('sha256',Buffer.from(secret.slice(6),'base64')).update(ch['webhook-id']+'.'+ch['webhook-timestamp']+'.'+cursor.opts.body).digest('base64'));
 assert.equal(ch.authorization,undefined);
 const cD=await http('GET','/api/gateway/tasks/next?taskId='+idD+'&wakeId='+cb.wakeId,{key:g.key});
 assert.equal(cD.j.task.id,idD);assert.equal(cD.j.task.pickupTrigger,'wake');assert.equal(cD.j.task.wakeChannel,'cursor-webhook');
 assert.equal(await inWs(()=>f.getJ('fm:labWake:'+cb.wakeId)),null,'matching Cursor claim consumes wake ID');
 await complete(g.key,idD);
 const trD=await http('GET','/api/qa-lab-trace?root='+idD,{qa:'qa-mock-only'});
 assert.equal(trD.code,200);
 const reportD=require('./qa/lab-wake-report.cjs').analyze(trD.j,{taskId:idD,botId:g.agent.id});
 assert.equal(reportD.trigger,'matched_wake_id');assert.equal(reportD.channel,'cursor-webhook');assert.equal(reportD.completed,true);

 // 9. MCP: foreman_next_task advertises and honors wake_id in Lab.
 env.ALTER_LAB_JOB_WAKE_CHANNEL='email';off+=31000;const idC=await newJob('MCP job',g.agent.id);const wC=wakeIdIn(emailFor(idC)[0].text);
 const src2=fs.readFileSync(API,'utf8');assert.match(src2,/name === 'foreman_next_task'.*wake_id/);
 assert.match(src2,/claimTask\(agent, _tid \|\| undefined, String\(\(args \|\| \{\}\)\.wake_id/);
 const cC=await inWs(()=>f.claimTask(g.agent,idC,wC));assert.equal(cC.pickupTrigger,'wake');
 await complete(g.key,idC);

 // 10. The owner starts from HQ; each real bot gets only its scoped wake, and the linked result returns to the root.
 const app=fs.readFileSync(path.join(__dirname,'public/js/app.js'),'utf8');
 assert.match(app,/assignee \? \{ title, assignee, labHqHandoff:true \}/);
 const lead=await inWs(()=>f.createAgent('Instinct','test','instinct',false,{preset:'balanced'}));
 const title='Make a three-week launch plan and get a second opinion.';
 const start=(clientRef='handoff-hq-001')=>http('POST','/api/tasks',{cookie:'ck',body:{title,assignee:lead.agent.id,labHqHandoff:true,clientRef}});
 const count0=sent.length;
 assert.equal((await start()).j.error,'lab_hq_email_wake_not_ready');
 env.ALTER_LAB_INSTINCT_WAKE_BOT_ID=lead.agent.id;
 env.ALTER_LAB_INSTINCT_WAKE_MAIL_TO='instinct-lab@example.net';
 await newJob('Ordinary Instinct job must not wake',lead.agent.id);
 assert.equal(sent.length,count0);
 ctx.__labOn=false;assert.equal((await start()).code,409);ctx.__labOn=true;
 env.ALTER_LAB_JOB_WAKE='0';assert.equal((await start()).code,409);env.ALTER_LAB_JOB_WAKE='1';
 off+=31000;
 const setup=await start();assert.equal(setup.code,200,JSON.stringify(setup.j));
 const root=setup.j.task;
 assert.equal(root.labHandoff.peerId,g.agent.id);
 assert.equal(root.labHandoff.leadId,lead.agent.id);
 assert.ok(root.brief.includes(title));
 const [leadMail]=emailFor(root.id);
 assert.equal(leadMail.subject,'Alter: job waiting for Instinct');
 assert.equal(leadMail.to[0],'instinct-lab@example.net');
 assert.ok(!leadMail.text.includes(title));
 assert.equal((await start()).j.task.id,root.id);
 assert.equal(emailFor(root.id).length,1);
 const leadWake=wakeIdIn(leadMail.text);
 const check=(key,wakeId=leadWake)=>http('POST','/api/gateway/lab-hq-wake/verify',{key,body:{taskId:root.id,wakeId}});
 assert.equal((await check(g.key)).code,404);
 assert.equal((await check(lead.key,'wake_'+'0'.repeat(32))).code,404);
 const proof=await check(lead.key);
 assert.equal(proof.code,200);assert.equal(proof.j.verified,true);assert.equal(proof.j.taskId,root.id);
 assert.equal(proof.j.peerId,g.agent.id);assert.equal(proof.j.assignee,lead.agent.id);
 assert.equal(proof.j.exchange,'delegate');assert.ok(proof.j.brief.includes(title));assert.equal(proof.j.wakeId,undefined);
 assert.equal((await check(lead.key)).code,200,'verification does not consume the wake');
 const refused=await http('GET','/api/gateway/tasks/next?taskId='+root.id+'&wakeId=wake_'+'0'.repeat(32),{key:lead.key});
 assert.equal(refused.j.task,null,'invalid wake cannot mutate structured root');
 assert.equal((await inWs(()=>f.getJ('fm:task:'+root.id))).status,'queued');
 const started=await http('GET','/api/gateway/tasks/next?taskId='+root.id+'&wakeId='+wakeIdIn(leadMail.text),{key:lead.key});
 assert.equal(started.j.task.id,root.id);assert.equal(started.j.task.pickupTrigger,'wake');
 assert.equal((await check(lead.key)).code,404,'after claim the wake cannot be verified');
 assert.equal((await start('handoff-hq-002')).j.error,'lab_hq_lead_already_running');
 // Even malformed punctuation in the visible brief cannot change the authoritative pair.
 await inWs(async()=>{const t=await f.getJ('fm:task:'+root.id);t.brief=t.brief.replace('exchange: delegate\n','exchange: delegate.\n');await f.setJ('fm:task:'+root.id,t);});
 const handoff=to=>http('POST','/api/gateway/act',{key:lead.key,body:{action:'work.handoff',params:{task_id:root.id,to,brief:'Suggest a measurable launch criterion.'}}});
 assert.equal((await handoff(other.agent.id)).j.error,'lab_handoff_scope');
 const action=await handoff(g.agent.id);assert.equal(action.code,200,JSON.stringify(action.j));
 const child=action.j.result.child_task_id, [childMail]=emailFor(child);
 assert.equal(childMail.to[0],'grok-inbox@example.net');
 assert.equal((await handoff(g.agent.id)).j.result.child_task_id,child);
 assert.equal(emailFor(child).length,1);
 const claimed=await http('GET','/api/gateway/tasks/next?taskId='+child+'&wakeId='+wakeIdIn(childMail.text),{key:g.key});
 assert.equal(claimed.j.task.id,child);assert.equal(claimed.j.task.pickupTrigger,'wake');
 await complete(g.key,child);
 const inbox=await http('GET','/api/gateway/inbox',{key:lead.key});
 assert.ok(inbox.j.tasks.some(t=>t.id===child&&t.status==='done'&&t.result));
 await complete(lead.key,root.id);
 const record=await http('GET','/api/jobs/'+root.id,{cookie:'ck'});
 assert.equal(record.j.task.status,'done');assert.ok(record.j.children.some(t=>t.id===child&&t.parentId===root.id));
 assert.equal((await http('GET','/api/qa-lab-trace?root='+root.id,{qa:'qa-mock-only'})).code,200);
 console.log('PASS HQ to Instinct to Grok: scoped wakes, exact claims, structured handoff, child result, and final root writeback');
 console.log('PASS Lab job wake: production email format with exact job + single-use wake ID; matched claim = wake, else unknown; one wake per job, throttle, expiry, kill switch, opt-in, exact configured bots; direct and Cursor signed webhooks carry the same IDs');
})().catch(e=>{console.error(e);process.exit(1)});
// Console: a wake link (&job=..&wake=..) makes the next Claim click claim exactly that job with the wake ID, once; anything else is ignored.
{const html=fs.readFileSync(path.join(__dirname,'public/runner.html'),'utf8');
 assert.match(html,/\/\^task_\[a-f0-9\]\{8,32\}\$\/\.test\(j\)&&\/\^wake_\[a-f0-9\]\{32\}\$\/\.test\(w\)\?'tasks\/next\?taskId='\+j\+'&wakeId='\+w:''/);
 assert.match(html,/const cp=exactClaim\|\|'tasks\/next';exactClaim='';paintTask\(\(await call\(cp\)\)\.task\)/);}
