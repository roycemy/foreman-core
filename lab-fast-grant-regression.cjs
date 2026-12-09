'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require.resolve('./api/index.js'),'utf8');
const rand='labfast_'+'1'.repeat(64), sha=s=>crypto.createHash('sha256').update(s).digest('hex'), hash=sha(rand), until=Date.now()+600000;
const id='task_a64',bot='agent_ab',trial='c'.repeat(24);
const agent={id:bot,status:'active',providerId:'grok'}, job={id,assignee:bot,status:'queued',title:'Lab wake test '+trial,createdBy:'owner'};
const db=new Map([['gl:labWakeOnce:'+bot+':'+trial,{id,bot,grant:hash,until,epoch:0,ws:'ws_lab'}],['fm:agent:'+bot,agent],['fm:task:'+id,job]]);
let lab=true,killed=false,anActive=[],complete=0,writes=0;
const env={ALTER_LAB_FAST_GRANT_SHA256:hash,ALTER_LAB_FAST_GRANT_UNTIL_MS:String(until),ALTER_LAB_WAKE_BOT_ID:bot,ALTER_LAB_WAKE_TRIAL:trial,ALTER_LAB_WAKE_CHANNEL:'cursor-webhook'};
const context={Buffer,crypto,sha,process:{env},labResearchEnabled:()=>lab,als:{run:(opts,fn)=>{assert.equal(opts.ws,'ws_lab');return fn()}},
 getJ:async k=>db.get(k), r:async([op,key,...args])=>op==='GET'?(key==='fm:kill'?killed:JSON.stringify(db.get(key))):(db.set(args[1],JSON.parse(args[3])),writes++,1),
 withJobLock:async(id,fn)=>fn(),listTasks:async()=>anActive,now:()=>new Date().toISOString(),event:async()=>{},AGENT_CAS:'cas',
 completeTaskUnlocked:async(a,target,body)=>{assert.equal(target,id);assert.equal(body.result,'Alter Lab fast wake completed.');complete++;return {status:200,body:{status:'done'}}}};
const handler=vm.runInNewContext(src.slice(src.indexOf('function labFastGrantConfig'),src.indexOf('// Opt-in, one-shot research wake.'))+'\nlabFastJob',context);
const hit=async({task=id,op='claim',method='POST',credential=rand,body={}}={})=>{let status,result;const res={setHeader:()=>{},status:n=>(status=n,res),json:v=>(result=v,res)};await handler({method,headers:{authorization:'Bearer '+credential}},res,'/lab-fast-wake/'+task+'/'+op,body);return [status,result];};
(async()=>{
 lab=false;assert.equal((await hit())[0],404);lab=true;
 assert.equal((await hit({credential:'labfast_'+'2'.repeat(64)}))[0],401);
 assert.equal((await hit({task:'task_b64'}))[0],404);
 assert.equal((await hit({method:'GET'}))[0],405);
 assert.equal((await hit({op:'complete',body:{result:'Alter Lab fast wake completed.',claimToken:'before-claim'}}))[0],409);
 killed=true;assert.equal((await hit())[0],404);killed=false;
 anActive=[{id:'task_bee',assignee:bot,status:'running'}];assert.equal((await hit())[0],409);anActive=[];
 assert.equal(writes,0);
 const [ok,claim]=await hit();assert.equal(ok,200);assert.equal(claim.taskId,id);assert.equal(claim.botId,bot);assert.equal(writes,1);
 assert.equal((await hit({op:'complete',body:{result:'Alter Lab fast wake completed.',claimToken:'wrong'}}))[0],409);
 assert.equal((await hit({op:'complete',body:{result:'Alter Lab fast wake completed.',claimToken:claim.claimToken}}))[0],200);
 assert.equal(complete,1);
 env.ALTER_LAB_FAST_GRANT_UNTIL_MS='10001';assert.equal((await hit())[0],404);
 console.log('PASS: browser-free Lab token expires and can only claim and complete the exact assigned fixture');
})().catch(e=>{console.error(e);process.exitCode=1});