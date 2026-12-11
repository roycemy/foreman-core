'use strict';
// Alter Lab must never run a hosted bot. Loads the real api/index.js with fake storage and a fetch stub that
// records every request, then checks that Lab mode makes no xAI or Muse call (new job, manual assignment,
// direct hosted run, connect check) and that normal mode still runs a hosted bot exactly as before.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const API=path.resolve(__dirname,'api/index.js');
const env={KV_REST_API_URL:'https://lab.example',KV_REST_API_TOKEN:'fixture',ENC_SECRET:'fixture-enc'};
const calls=[];
const PROVIDER=/^https:\/\/api\.(x\.ai|meta\.ai)\//;
const fetchStub=async(url,opts={})=>{calls.push({url:String(url),auth:(opts.headers||{}).authorization||null});
  if(!PROVIDER.test(String(url)))throw Error('Unexpected network call: '+url);
  return {ok:true,status:200,json:async()=>({choices:[{message:{content:'Fixture hosted answer.'}}],usage:{prompt_tokens:3,completion_tokens:2}})};};
const ctx={require:require('module').createRequire(API),module:{exports:{}},process:{env},global:{},console,setTimeout,clearTimeout,URL,AbortSignal,Buffer,fetch:fetchStub};
vm.runInNewContext(fs.readFileSync(API,'utf8')+'\nr=async c=>memCmd(c.map((x,i)=>i?nsKey(x):x));module.exports.t={r,setJ,getJ,als,createAgent,newTask,assignTask,runHosted,xaiChat,museChat,museModels,enc};',ctx);
const f=ctx.module.exports.t, ws='ws_fixture', inWS=fn=>f.als.run({ws},fn);
const providerCalls=()=>calls.filter(c=>PROVIDER.test(c.url));
const lab=on=>{if(on){env.VERCEL_ENV='preview';env.ALTER_LAB_RESEARCH='1';}else{delete env.ALTER_LAB_RESEARCH;env.VERCEL_ENV='production';}};
async function hostedBot(name,provider,secret,model){return inWS(async()=>{const c=await f.createAgent(name,'',provider,false,{preset:'balanced',hosted:true,model});await f.r(['SET','fm:secret:'+c.agent.id,f.enc(secret)]);return c.agent;});}
const job=(title,assignee)=>inWS(()=>f.newTask({title,brief:'Fixture brief.',...(assignee?{assignee}:{})}));
const read=id=>inWS(()=>f.getJ('fm:task:'+id));

(async()=>{
  const grok=await hostedBot('Hosted Grok','grok','xai-fixture-key-not-real-000000','grok-4.3');
  const muse=await hostedBot('Hosted Muse','muse','LLM_fixture_notreal','muse-spark-1.3');
  assert.ok(grok.hosted&&muse.hosted);

  // ---- Lab mode: no provider call on any path ----
  lab(true);
  for(const bot of [grok,muse]){
    const created=await job('Lab job for '+bot.name,bot.id);               // assigned at creation
    assert.equal((await read(created.id)).status,'queued');
    const loose=await job('Unassigned Lab job for '+bot.name);            // manual assignment
    const out=await inWS(()=>f.assignTask(loose.id,{assignee:bot.id}));
    assert.equal(out.status,409);assert.equal(out.body.error,'lab_hosted_off');
    const after=await read(loose.id);
    assert.equal(after.assignee,null,'refused assignment leaves the job unassigned');assert.equal(after.status,'queued');
    const direct=await inWS(()=>f.runHosted(bot,{...after}));             // any other caller of runHosted
    assert.equal(direct.skipped,'lab_hosted_off');
    assert.equal((await read(loose.id)).status,'queued');
  }
  for(const call of [()=>f.xaiChat('xai-fixture','grok-4.3','ping',5),()=>f.museChat('LLM_x_y','muse-spark-1.3','ping'),()=>f.museModels('LLM_x_y')])
    await assert.rejects(call,e=>e.code==='lab_hosted_off');            // connect checks and any future caller
  env.RESEND_API_KEY='fixture-misconfig';                                 // Lab requested but not isolated: still closed
  const mis=await job('Misconfigured Lab job');
  assert.equal((await inWS(()=>f.assignTask(mis.id,{assignee:grok.id}))).status,409);
  delete env.RESEND_API_KEY;
  assert.equal(providerCalls().length,0,'Lab mode made a provider call: '+JSON.stringify(calls));

  // ---- Normal mode: unchanged, the hosted bot runs inline with its own key ----
  lab(false);
  const g=await job('Normal job for Grok');
  const ga=await inWS(()=>f.assignTask(g.id,{assignee:grok.id}));
  assert.equal(ga.status,200,JSON.stringify(ga));
  let done=await read(g.id);
  assert.equal(done.status,'done');assert.equal(done.result,'Fixture hosted answer.');
  assert.equal(providerCalls().length,1);
  assert.equal(providerCalls()[0].url,'https://api.x.ai/v1/chat/completions');
  assert.equal(providerCalls()[0].auth,'Bearer xai-fixture-key-not-real-000000');
  const m=await job('Normal job for Muse',muse.id);                      // assigned at creation
  done=await read(m.id);
  assert.equal(done.status,'done');
  assert.equal(providerCalls().length,2);
  assert.equal(providerCalls()[1].url,'https://api.meta.ai/v1/chat/completions');
  console.log('PASS: Lab mode makes no hosted xAI or Muse call (create, manual assign, direct run, connect check, misconfigured Lab); normal mode still runs hosted bots');
})().catch(e=>{console.error(e);process.exitCode=1;});
