// The claim's own task_started event must not count as progress: a job whose bot claims and then goes silent is released after the lease,
// using the REAL claim timestamps (progressAt a few ms after claimedAt), and the release also runs from the claim path, not only from an owner state read.
// The receipt timeline must not say "A bot took the job" for a plan whose parts are all still queued.
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const src=fs.readFileSync(require('path').join(__dirname,'api/index.js'),'utf8')+'\nmodule.exports.t={claimTask,event,listTasks,leaseRequeueOrphanedTasks,setJ,getJ,r,timelineOf,publicSteps};';
const ctx={require,module:{exports:{}},process:{env:{ALTER_CLAIM_LEASE_MS:'60000'}},global:{},console,fetch:()=>{throw Error('NO NETWORK')},setTimeout,clearTimeout,URL,AbortSignal};vm.runInNewContext(src,Object.assign(ctx,{__alterTestEvidenceOff:true}));const f=ctx.module.exports.t;
const ago=m=>new Date(Date.now()-m*60000).toISOString();
(async()=>{
 const bot={id:'a1',name:'Muse',status:'active',permissions:{},limits:{}},other={id:'a2',name:'Grok',status:'active',permissions:{},limits:{}};
 await f.setJ('fm:agent:a1',bot);await f.r(['SADD','fm:agents','a1']);await f.setJ('fm:agent:a2',other);await f.r(['SADD','fm:agents','a2']);
 for(const id of ['t1','t2']){await f.setJ('fm:task:'+id,{id,title:'Job '+id,status:'queued',assignee:id==='t1'?'a1':'a2',createdBy:'owner',createdAt:ago(20)});await f.r(['LPUSH','fm:tasklist',id]);}
 const c=await f.claimTask(bot,'t1');assert(c&&c.status==='running','claimed');
 let t=await f.getJ('fm:task:t1');
 // real clocks: progress must NOT have moved past the claim just because Alter logged the claim
 assert(Date.parse(t.progressAt)-Date.parse(t.claimedAt)<=1000,'claim event stays within the claim instant');
 // age the claim 5 min, keeping the real offset between claimedAt and progressAt
 const off=Date.parse(t.progressAt)-Date.parse(t.claimedAt),old=Date.now()-5*60000;
 t.claimedAt=new Date(old).toISOString();t.startedAt=t.claimedAt;t.progressAt=new Date(old+off+3).toISOString();await f.setJ('fm:task:t1',t);
 await f.leaseRequeueOrphanedTasks();
 t=await f.getJ('fm:task:t1');
 assert.equal(t.status,'queued','silent claim is released at the lease even though the claim event left a few ms of offset');
 // release also fires from another bot's claim call (no owner state read needed)
 const c1=await f.claimTask(bot,'t1');t=await f.getJ('fm:task:t1');
 const old2=Date.now()-5*60000;t.claimedAt=new Date(old2).toISOString();t.startedAt=t.claimedAt;t.progressAt=new Date(old2+4).toISOString();await f.setJ('fm:task:t1',t);
 await f.claimTask(other,'t2');
 t=await f.getJ('fm:task:t1');assert.equal(t.status,'queued','another bot polling releases the stale claim');
 // real progress well after the claim keeps the claim alive
 await f.claimTask(bot,'t1');t=await f.getJ('fm:task:t1');const old3=Date.now()-5*60000;t.claimedAt=new Date(old3).toISOString();t.startedAt=t.claimedAt;t.progressAt=new Date(old3+120000).toISOString();await f.setJ('fm:task:t1',t);
 await f.leaseRequeueOrphanedTasks();t=await f.getJ('fm:task:t1');assert.equal(t.status,'running','real progress protects the claim');
 // receipt: parent dispatched, every part queued -> no "took the job"
 const parent={id:'p',title:'Plan',createdBy:'owner',createdAt:ago(5),startedAt:ago(5),orchestration:true,assignee:'a1',status:'running'};
 const kidsQ=[{id:'k1',status:'queued',createdAt:ago(5),assignee:'a1'}];
 const name=x=>x==='a1'?'Muse':'A bot';
 assert(!f.timelineOf(parent,[],[],[],kidsQ,name).some(x=>/took the job/.test(x.text)),'timeline: nobody took it yet');
 assert(!f.publicSteps(parent,[],[],kidsQ).some(x=>x.code==='claimed'),'public steps: nobody took it yet');
 const kidsR=[{id:'k1',status:'running',createdAt:ago(5),startedAt:ago(4),assignee:'a1'}];
 assert(f.timelineOf(parent,[],[],[],kidsR,name).some(x=>/took the job/.test(x.text)),'timeline: a part started');
 assert(f.publicSteps(parent,[],[],kidsR).some(x=>x.code==='claimed'),'public steps: a part started');
 console.log('claim-release-real-clock-regression OK');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
