// When part 1 fails, later parts are marked Blocked (with the reason) and the owner can give the failed part a new owner; the chain reopens and runs.
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const src=fs.readFileSync(__dirname+'/api/index.js','utf8')+'\nmodule.exports.t={planTaskParts,createTaskParts,claimTask,completeTask,retryPart,stopTask,setJ,getJ,r};';
const c={require,module:{exports:{}},process:{env:{}},global:{},console,fetch:()=>{throw Error('NO NETWORK')},setTimeout,clearTimeout,URL,AbortSignal};vm.runInNewContext(src,c);const f=c.module.exports.t;
(async()=>{
 const mk=(id,name)=>({id,name,status:'active',lastSeen:new Date().toISOString(),pollSec:300,permissions:{},limits:{}});
 const A=mk('a','Grok Bot'),B=mk('b','Muse');
 for(const x of [A,B]){await f.setJ('fm:agent:'+x.id,x);await f.r(['SADD','fm:agents',x.id]);}
 const parts=[{title:'Research Zapier pricing',assignee:'a'},{title:'Write the summary',assignee:'b'},{title:'Review the summary',assignee:'b'}];
 let out=await f.createTaskParts({title:'Research then write then review',parts});assert.equal(out.status,200);
 const [p1,p2,p3]=out.body.parts,parent=out.body.task;
 const c1=await f.claimTask(A);assert.equal(c1.id,p1.id);
 await f.completeTask(A,c1.id,{status:'failed',result:'Out of usage, could not research'});
 let x2=await f.getJ('fm:task:'+p2.id),x3=await f.getJ('fm:task:'+p3.id);
 for(const x of [x2,x3]){assert(x.blocked&&x.blocked.by===p1.id&&x.blocked.byIndex===0,'later part names the part that stopped');assert(/^Blocked: part 1 stopped\. It needs a new owner\./.test(x.blocked.reason));}
 assert.equal((await f.getJ('fm:task:'+parent.id)).status,'failed');
 // a part that never ran cannot be retried; neither can a bad bot
 assert.equal((await f.retryPart(p2.id,{assignee:'b'})).status,409,'only a part that ran and failed');
 assert.equal((await f.retryPart(p1.id,{assignee:'nobody'})).status,400,'needs an active bot');
 // reassign the failed part to another bot
 const r1=await f.retryPart(p1.id,{assignee:'b'});assert.equal(r1.status,200);
 let y1=await f.getJ('fm:task:'+p1.id);assert.equal(y1.status,'queued');assert.equal(y1.assignee,'b');assert.equal(y1.previousAssignee,'a');assert.equal(y1.retries,1);assert(!y1.result);
 x2=await f.getJ('fm:task:'+p2.id);assert.equal(x2.status,'waiting');assert(!x2.blocked&&!x2.notRun,'blocked mark cleared');
 assert.equal((await f.getJ('fm:task:'+parent.id)).status,'running','plan reopens');
 // the chain now runs to the end
 for(const id of [p1.id,p2.id,p3.id]){const cl=await f.claimTask(B);assert.equal(cl.id,id,'next part is claimed in order');await f.completeTask(B,cl.id,{result:'Done: '+cl.title+' with a source https://example.com/x'});}
 assert.equal((await f.getJ('fm:task:'+parent.id)).status,'done');
 // a plan the owner stopped is not reopened
 out=await f.createTaskParts({title:'Research then write',parts:parts.slice(0,2)});await f.claimTask(A);await f.stopTask(out.body.task.id);
 assert.equal((await f.retryPart(out.body.parts[0].id,{assignee:'b'})).status,409,'stopped plans stay stopped');

})().catch(e=>{console.error(e);process.exit(1);});
// client label
{const fsx=require('fs');const code=fsx.readFileSync(__dirname+'/public/js/work-model.js','utf8');assert(/label: 'Blocked', reason: 'blocked'/.test(code),'work model labels a blocked part');}
console.log('PASS blocked chain: later parts Blocked with reason, failed part can get a new owner, plan reopens and finishes, stopped plans stay stopped');
