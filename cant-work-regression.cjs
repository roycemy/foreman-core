// A bot that cannot work (out of usage, rate limited, auth failed, or degraded) gets no unnamed jobs and is left out of routing pools; named jobs stay its own.
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'api/index.js'),'utf8')+'\nmodule.exports.t={botCantWork,cantWorkFromState,generalRoutingPick,claimTask,completeTask,listTasks,leaseRequeueOrphanedTasks,setJ,getJ,r,CLAIM_LEASE_MS};';
const mk=env=>{const ctx={require,module:{exports:{}},process:{env},global:{},console,fetch:()=>{throw Error('NO NETWORK')},setTimeout,clearTimeout,URL,AbortSignal};vm.runInNewContext(src,Object.assign(ctx,{__alterTestEvidenceOff:true}));return ctx.module.exports.t;};
assert.equal(mk({}).CLAIM_LEASE_MS,600000,'default claim deadline is 10 minutes');
assert.equal(mk({ALTER_CLAIM_LEASE_MS:'900000'}).CLAIM_LEASE_MS,900000,'env still overrides');
const f=mk({ALTER_CLAIM_LEASE_MS:'60000'});
const ago=m=>new Date(Date.now()-m*60000).toISOString();
(async()=>{
 const f=mk({});const ago=m=>new Date(Date.now()-m*60000).toISOString();
 const grok={id:'grok',name:'Grok Bot',status:'active',permissions:{},limits:{},lastSeen:ago(1),cantWork:{reason:'usage',at:ago(1),source:'bot'}},muse={id:'muse',name:'Muse',status:'active',permissions:{},limits:{},lastSeen:ago(1)};
 for(const a of [grok,muse]){await f.setJ('fm:agent:'+a.id,a);await f.r(['SADD','fm:agents',a.id]);}
 assert.equal(f.botCantWork(grok).label,'out of usage');assert(!f.botCantWork(muse));
 assert.equal(f.cantWorkFromState('out_of_usage'),'usage');assert.equal(f.cantWorkFromState('rate_limited'),'rate_limit');assert.equal(f.cantWorkFromState('auth_failed'),'auth');assert.equal(f.cantWorkFromState('ok'),null);
 assert.equal(f.botCantWork({degraded:{at:ago(5),reason:'claim_expired'}}).reason,'degraded','recent degraded mark counts');
 assert(!f.botCantWork({degraded:{at:ago(45),reason:'claim_expired'}}),'degraded mark ages out after 30 min');
 await f.setJ('fm:task:u1',{id:'u1',title:'Research Zapier pricing',status:'queued',createdBy:'owner',createdAt:ago(5)});await f.r(['LPUSH','fm:tasklist','u1']);
 assert.equal(await f.claimTask(grok),null,'unnamed job is not given to a bot that cannot work');
 assert.equal(await f.claimTask(grok,'u1'),null,'targeted claim of an unnamed job is refused too');
 assert.equal((await f.getJ('fm:task:u1')).status,'queued');
 await f.setJ('fm:task:n1',{id:'n1',title:'Check Make pricing',status:'queued',assignee:'grok',createdBy:'owner',createdAt:ago(4)});await f.r(['LPUSH','fm:tasklist','n1']);
 const named=await f.claimTask(grok);assert(named&&named.id==='n1','a job named for that bot is still its own');
 const m=await f.claimTask(muse);assert(m&&m.id==='u1','a working bot takes the unnamed job');
 const pick=await f.generalRoutingPick();assert(pick.picked&&pick.picked.id==='muse','routing pool leaves out the bot that cannot work');
 console.log('claim-degraded-cantwork OK');
})().catch(e=>{console.error(e);process.exit(1);});
