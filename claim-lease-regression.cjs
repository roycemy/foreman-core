// Claim lease: a claimed job whose bot never starts must not sit "running" forever.
// - claimTask stamps claimedAt, claimAttempts, and a fresh claimToken; a re-claim clears leaseBrokenAt.
// - The lease sweep requeues a running job with no progress since claim, no evidence since the claim, and no open
//   work requests - once per expiry (CAS), waking the bot so its next poll re-claims it.
// - Progress or evidence since the claim, or open work requests (email/browser/shell side effects)
//   each protect the job from the sweep.
// - After CLAIM_ATTEMPT_MAX dead claims the job fails as "Needs attention" with one owner event.
// - A requeued job cannot be completed by its old claimant (409 claim-first), and a stale claimToken
//   on complete is rejected with 409 stale_claim_token.
// - The owner state read (/api/state via fullState) runs the sweep too.
// - /hq surfaces needs-attention jobs as a needs-you card.
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const src=fs.readFileSync(require('path').join(__dirname,'api/index.js'),'utf8')+'\nmodule.exports.t={claimTask,completeTask,event,listTasks,leaseRequeueOrphanedTasks,setJ,getJ,r,fullState,CLAIM_LEASE_MS,CLAIM_ATTEMPT_MAX};';
const ctx={require,module:{exports:{}},process:{env:{ALTER_CLAIM_LEASE_MS:'60000'}},global:{},console,fetch:()=>{throw Error('NO NETWORK')},setTimeout,clearTimeout,URL,AbortSignal};vm.runInNewContext(src,Object.assign(ctx,{__alterTestEvidenceOff:true}));const f=ctx.module.exports.t;
const ago=m=>new Date(Date.now()-m*60000).toISOString();
const ageClaim=t=>{const old=ago(5);t.claimedAt=old;t.startedAt=old;t.progressAt=old;return t;};
const mkTask=async(id,assignee)=>{await f.setJ('fm:task:'+id,{id,title:'Job '+id,status:'queued',assignee,createdBy:'owner',createdAt:ago(10)});await f.r(['LPUSH','fm:tasklist',id]);};
const events=async()=>(await f.r(['LRANGE','fm:events',0,199])).map(x=>JSON.parse(x));
(async()=>{
 assert.equal(f.CLAIM_LEASE_MS,60000,'lease honors env floor');
 assert.equal(f.CLAIM_ATTEMPT_MAX,3,'three dead claims then attention');
 const muse={id:'muse',name:'Muse',status:'active',permissions:{},limits:{}};
 const grok={id:'grok',name:'Grok',status:'active',permissions:{},limits:{}};
 await f.setJ('fm:agent:muse',muse);await f.r(['SADD','fm:agents','muse']);
 await f.setJ('fm:agent:grok',grok);await f.r(['SADD','fm:agents','grok']);

 // 1. Claim stamps the lease fields.
 await mkTask('t1','muse');
 const c1=await f.claimTask(muse,'t1');
 assert(c1&&c1.status==='running'&&c1.claimedAt&&c1.claimToken,'claim stamps claimedAt and claimToken');
 assert.equal(c1.claimAttempts,1,'first attempt counted');

 // 2. Claimant quiet + no progress + no requests: sweep requeues once, not twice.
 let t=await f.getJ('fm:task:t1');t=ageClaim(t);await f.setJ('fm:task:t1',t);
 await f.r(['SET','fm:seen:muse',ago(6)]);
 const n0=(await events()).filter(e=>e.taskId==='t1'&&e.type==='reclaimed').length;
 await f.leaseRequeueOrphanedTasks();
 t=await f.getJ('fm:task:t1');
 assert.equal(t.status,'queued','orphaned claim requeues');
 assert(t.leaseBrokenAt&&!t.claimToken&&!t.claimedAt&&!t.startedAt,'claim fields cleared, lease marked broken');
 assert.equal((await events()).filter(e=>e.taskId==='t1'&&e.type==='reclaimed').length,n0+1,'one reclaimed event per expiry');
 await f.leaseRequeueOrphanedTasks();
 assert.equal((await events()).filter(e=>e.taskId==='t1'&&e.type==='reclaimed').length,n0+1,'second sweep does not re-alert');

 // 3. The old claimant cannot complete the requeued job without claiming again.
 const r0=await f.completeTask(muse,'t1',{result:'done',claimToken:'bogus'});
 assert.equal(r0.status,409,'stale claimant blocked from completing a requeued job');
 assert(/Claim the assigned job/.test(r0.body.error),'blocked with the claim-first error');

 // 4. Re-claim clears the broken lease, issues a new token; wrong token 409s, right token completes.
 const c2=await f.claimTask(muse,'t1');
 assert.equal(c2.claimAttempts,2,'second attempt counted');
 assert(!c2.leaseBrokenAt&&c2.claimToken&&c2.claimToken!==c1.claimToken,'re-claim clears lease and rotates token');
 const rBad=await f.completeTask(muse,'t1',{result:'done',claimToken:c1.claimToken});
 assert.equal(rBad.status,409,'old claim token rejected');
 assert.equal(rBad.body.error,'stale_claim_token','stale token named');
 const rOk=await f.completeTask(muse,'t1',{result:'done',claimToken:c2.claimToken});
 assert.equal(rOk.status,200,'current claim token completes');
 assert.equal((await f.getJ('fm:task:t1')).status,'done','job completed');

 // 5. Progress since the claim protects the job.
 await mkTask('t2','muse');
 await f.claimTask(muse,'t2');
 t=await f.getJ('fm:task:t2');t.claimedAt=ago(5);t.startedAt=ago(5);t.progressAt=ago(1);await f.setJ('fm:task:t2',t);
 await f.leaseRequeueOrphanedTasks();
 assert.equal((await f.getJ('fm:task:t2')).status,'running','progress since claim is not orphaned');
 await f.completeTask(muse,'t2',{result:'done'});

 // 6. Liveness is progress or evidence, never presence. A claimant that only pings (the autoclaim case) does not keep its claim.
 await mkTask('t3','grok');
 await f.claimTask(grok,'t3');
 t=await f.getJ('fm:task:t3');t.claimedAt=ago(5);t.startedAt=ago(5);t.progressAt=t.startedAt;t.claimedBy='autoclaimer';await f.setJ('fm:task:t3',t);
 await f.r(['SET','fm:seen:grok',ago(1)]);
 await f.leaseRequeueOrphanedTasks();
 assert.equal((await f.getJ('fm:task:t3')).status,'queued','a presence ping after the claim does not protect it');
 // evidence since the claim does protect it
 await f.claimTask(grok,'t3');
 t=await f.getJ('fm:task:t3');t.claimedAt=ago(5);t.startedAt=ago(5);t.progressAt=t.startedAt;t.evidenceAt=ago(1);await f.setJ('fm:task:t3',t);
 await f.r(['SET','fm:seen:grok',ago(6)]);
 await f.leaseRequeueOrphanedTasks();
 assert.equal((await f.getJ('fm:task:t3')).status,'running','evidence since the claim is liveness');
 // evidence older than the claim does not
 t=await f.getJ('fm:task:t3');t.evidenceAt=ago(9);await f.setJ('fm:task:t3',t);
 await f.leaseRequeueOrphanedTasks();
 assert.equal((await f.getJ('fm:task:t3')).status,'queued','evidence from before the claim is not liveness');
 await f.claimTask(grok,'t3');await f.completeTask(grok,'t3',{result:'done'});

 // 7. Open work requests (side effects) protect the job.
 await mkTask('t4','muse');
 await f.claimTask(muse,'t4');
 t=await f.getJ('fm:task:t4');t.claimedAt=ago(5);t.startedAt=ago(5);t.progressAt=t.startedAt;await f.setJ('fm:task:t4',t);
 await f.r(['SADD','fm:taskreqs:t4','req1']);
 await f.leaseRequeueOrphanedTasks();
 assert.equal((await f.getJ('fm:task:t4')).status,'running','job with open requests never auto-requeues');
 await f.r(['SREM','fm:taskreqs:t4','req1']);
 await f.completeTask(muse,'t4',{result:'done'});

 // 8. Three dead claims: the job fails as Needs attention with one owner event.
 await mkTask('t5','muse');
 for(let i=1;i<=2;i++){
   const c=await f.claimTask(muse,'t5');assert.equal(c.claimAttempts,i,'attempt '+i);
   t=await f.getJ('fm:task:t5');t=ageClaim(t);await f.setJ('fm:task:t5',t);
   await f.r(['SET','fm:seen:muse',ago(6)]);
   await f.leaseRequeueOrphanedTasks();
   assert.equal((await f.getJ('fm:task:t5')).status,'queued','attempt '+i+' requeues');
 }
 const c3=await f.claimTask(muse,'t5');assert.equal(c3.claimAttempts,3,'third attempt');
 t=await f.getJ('fm:task:t5');t=ageClaim(t);await f.setJ('fm:task:t5',t);
 await f.r(['SET','fm:seen:muse',ago(6)]);
 await f.leaseRequeueOrphanedTasks();
 t=await f.getJ('fm:task:t5');
 assert.equal(t.status,'failed','third dead claim fails the job');
 assert(t.needsAttention&&/Needs attention: claimed 3 times/.test(t.result),'honest needs-attention result');
 assert.equal((await events()).filter(e=>e.taskId==='t5'&&e.type==='needs_attention').length,1,'one owner alert');

 // 9. fullState runs the sweep (owner read path).
 await mkTask('t6','muse');
 await f.claimTask(muse,'t6');
 t=await f.getJ('fm:task:t6');t.claimedAt=ago(5);t.startedAt=ago(5);t.progressAt=t.startedAt;await f.setJ('fm:task:t6',t);
 await f.r(['SET','fm:seen:muse',ago(6)]);
 await f.fullState();
 assert.equal((await f.getJ('fm:task:t6')).status,'queued','fullState sweeps orphaned claims');

 // 10. Static wiring: sweep guard, stale-token guard, and the /hq attention card.
 const api=fs.readFileSync(require('path').join(__dirname,'api/index.js'),'utf8');
 assert(api.includes('await leaseRequeueOrphanedTasks();'),'fullState calls the lease sweep');
 assert(api.includes("error:'stale_claim_token'"),'stale claim token rejected');
 assert(api.includes('t.leaseBrokenAt||t.reassignedAt'),'broken lease blocks silent completion');
 const core=fs.readFileSync(require('path').join(__dirname,'public/js/core.js'),'utf8');
 assert(core.includes("type: 'attention'")&&core.includes('attention: 0'),'needs-you card ranks attention first');
 const inbox=fs.readFileSync(require('path').join(__dirname,'public/js/inbox.js'),'utf8');
 assert(inbox.includes("i.type === 'attention'"),'inbox renders the attention card');

 console.log('PASS claim lease: orphan requeue once, live/progress/side-effect jobs protected, 3 dead claims fail as Needs attention, stale claimant and stale token 409, fullState sweeps, /hq card wired');
})().catch(e=>{console.error('FAIL',e);process.exit(1)});
