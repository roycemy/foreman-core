// Paste-only chat bots: next_task can hold until a job arrives (long-poll, never claims by itself), the setup message tells the bot to loop, and the console has a Wait for work button. Honest: nothing starts a closed session.
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const srcRaw=fs.readFileSync(path.join(__dirname,'api/index.js'),'utf8');
const src=srcRaw+'\nmodule.exports.t={waitForWork,waitSecondsFrom,mcpCall,setJ,getJ,r,WAIT_MAX_S,WAIT_STEP_MS};';
const ctx={require,module:{exports:{}},process:{env:{ALTER_WAIT_STEP_MS:'50'}},global:{},console,fetch:()=>{throw Error('NO NETWORK')},setTimeout,clearTimeout,URL,AbortSignal};
vm.runInNewContext(src,Object.assign(ctx,{__alterTestEvidenceOff:true}));const f=ctx.module.exports.t;
(async()=>{
 assert.equal(f.waitSecondsFrom('30'),f.WAIT_MAX_S,'wait is capped under the function limit');assert.equal(f.waitSecondsFrom('x'),0);assert.equal(f.waitSecondsFrom(-3),0);assert.equal(f.waitSecondsFrom(5),5);
 const ago=m=>new Date(Date.now()-m*60000).toISOString();
 const bot={id:'cl1',name:'Claude',status:'active',permissions:{},limits:{},lastSeen:ago(1)};await f.setJ('fm:agent:cl1',bot);await f.r(['SADD','fm:agents','cl1']);
 const t0=Date.now();assert.equal(await f.waitForWork(bot,1),false,'empty queue: returns false after the wait');assert(Date.now()-t0>=500,'it actually held');
 setTimeout(async()=>{await f.setJ('fm:task:w1',{id:'w1',title:'Late job',status:'queued',assignee:'cl1',createdBy:'owner',createdAt:new Date().toISOString()});await f.r(['LPUSH','fm:tasklist','w1']);},200);
 const t1=Date.now();assert.equal(await f.waitForWork(bot,10),true,'returns as soon as a job is queued');assert(Date.now()-t1<5000);
 assert.equal((await f.getJ('fm:task:w1')).status,'queued','waiting never claims');
 const out=JSON.parse((await f.mcpCall(bot,'foreman_next_task',{wait_seconds:5})).content[0].text);assert(out.task&&out.task.id==='w1','next_task with wait claims the arrived job');
 assert(/wait_seconds/.test(srcRaw.match(/name: 'foreman_next_task'[^\n]*/)[0]),'tool schema advertises wait_seconds');
 assert(/click Wait for work on the console/.test(srcRaw)&&/Alter cannot start you/.test(srcRaw),'setup message tells the bot to loop and is honest about sessions');
 const run=fs.readFileSync(path.join(__dirname,'public/runner.html'),'utf8');assert(/id="waitwork"/.test(run)&&/tasks\/next\?wait=20/.test(run)&&/id="stopwait"/.test(run),'console has Wait for work and Stop');
 console.log('PASS wait-for-work');
})().catch(e=>{console.error(e);process.exit(1);});
