// A claim with no progress releases at the deadline (default 10 min), the part requeues, and the bot is marked degraded (not responding) until it finishes a job.
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'api/index.js'),'utf8')+'\nmodule.exports.t={claimTask,completeTask,listTasks,leaseRequeueOrphanedTasks,setJ,getJ,r,CLAIM_LEASE_MS};';
const mk=env=>{const ctx={require,module:{exports:{}},process:{env},global:{},console,fetch:()=>{throw Error('NO NETWORK')},setTimeout,clearTimeout,URL,AbortSignal};vm.runInNewContext(src,Object.assign(ctx,{__alterTestEvidenceOff:true}));return ctx.module.exports.t;};
assert.equal(mk({}).CLAIM_LEASE_MS,600000,'default claim deadline is 10 minutes');
assert.equal(mk({ALTER_CLAIM_LEASE_MS:'900000'}).CLAIM_LEASE_MS,900000,'env still overrides');
const f=mk({ALTER_CLAIM_LEASE_MS:'60000'});
const ago=m=>new Date(Date.now()-m*60000).toISOString();
(async()=>{
 const grok={id:'grok',name:'Grok Bot',status:'active',permissions:{},limits:{}},muse={id:'muse',name:'Muse',status:'active',permissions:{},limits:{}};
 for(const a of [grok,muse]){await f.setJ('fm:agent:'+a.id,a);await f.r(['SADD','fm:agents',a.id]);}
 await f.setJ('fm:task:p1',{id:'p1',title:'Research Zapier pricing',status:'queued',assignee:'grok',createdBy:'owner',createdAt:ago(20)});await f.r(['LPUSH','fm:tasklist','p1']);
 await f.claimTask(grok,'p1');
 let t=await f.getJ('fm:task:p1');t.claimedAt=ago(11);t.startedAt=ago(11);t.progressAt=ago(11);await f.setJ('fm:task:p1',t);
 await f.leaseRequeueOrphanedTasks();
 t=await f.getJ('fm:task:p1');assert.equal(t.status,'queued','claim with no progress past the deadline releases and requeues');
 const g=await f.getJ('fm:agent:grok');assert(g.degraded&&g.degraded.taskId==='p1'&&g.degraded.reason==='claim_expired'&&g.degraded.count===1,'bot is marked degraded with the job and reason');
 assert(!(await f.getJ('fm:agent:muse')).degraded,'only the claimant is marked');
 // a bot that finishes a job is no longer degraded
 await f.setJ('fm:task:p2',{id:'p2',title:'Summarize pricing comparison',status:'queued',assignee:'grok',createdBy:'owner',createdAt:ago(5)});await f.r(['LPUSH','fm:tasklist','p2']);
 await f.claimTask(grok,'p2');
 const done=await f.completeTask(await f.getJ('fm:agent:grok'),'p2',{result:'Summary of pricing comparison: Zapier and Make charge per task.'});
 assert.equal(done.status,200,'completes');
 assert(!(await f.getJ('fm:agent:grok')).degraded,'finishing a job clears the mark');
 // progress inside the deadline protects the claim and does not mark anyone
 await f.setJ('fm:task:p3',{id:'p3',title:'Write the pricing summary',status:'queued',assignee:'muse',createdBy:'owner',createdAt:ago(5)});await f.r(['LPUSH','fm:tasklist','p3']);
 await f.claimTask(muse,'p3');t=await f.getJ('fm:task:p3');t.claimedAt=ago(11);t.startedAt=ago(11);t.progressAt=ago(1);await f.setJ('fm:task:p3',t);
 await f.leaseRequeueOrphanedTasks();
 assert.equal((await f.getJ('fm:task:p3')).status,'running','progress protects the claim');
 assert(!(await f.getJ('fm:agent:muse')).degraded,'no mark without an expired claim');
 console.log('PASS claim deadline 10 min, requeue, bot marked degraded until it finishes a job');
})().catch(e=>{console.error('FAIL',e);process.exit(1)});
