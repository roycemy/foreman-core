// Thin router (ROUTER_ENABLED). Floor, claimAttempts<3, not the holder, liveness x 1/(1+load), tie-break, unproven cap, routingWhy log. Off: inert.
const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert'),crypto=require('crypto');

const API=path.join(__dirname,'api/index.js'),src=fs.readFileSync(API,'utf8')+'\nmodule.exports.t={setJ,getJ,sha,als,createAgent,r,freshRoutingPick,newTask,expireUnpickedParallelParts,listAgents};';
const ctx={require:require('module').createRequire(API),module:{exports:{}},process:{env:{}},global:{},console:{log(){},warn(){},error(){}},fetch:async u=>{throw Error('NO NETWORK '+u)},setTimeout,clearTimeout,URL,AbortSignal,Buffer};
vm.runInNewContext(src,ctx);const h=ctx.module.exports,f=h.t,sha=s=>crypto.createHash('sha256').update(s).digest('hex');
async function http(method,url,{cookie,body,bearer,origin}={}){let o;const headers={host:'alter.example',origin:origin||'https://alter.example','x-forwarded-for':'198.51.100.9'};if(cookie)headers.cookie='fm_sess='+cookie;if(bearer)headers.authorization='Bearer '+bearer;const hd={};const res={setHeader(k,v){hd[k.toLowerCase()]=v},status(c){this.code=c;return this},json(j){o={code:this.code||200,j,hd}},send(b){o={code:this.code||200,j:b,hd}},end(){o={code:this.code||204,hd}}};await h({method,url,headers,body:body||{}},res);return o;}
const ago=m=>new Date(Date.now()-m*60000).toISOString();
(async()=>{const ws='ws_rt';await f.setJ('gl:user:'+sha('o@rt.example'),{id:'u',email:'o@rt.example',ws});await f.setJ('gl:sess:'+sha('ck'),{uid:'u',email:'o@rt.example',ws});
 const W=fn=>f.als.run({ws},fn);
 const mkBot=async(name,over)=>{const b=await W(()=>f.createAgent(name,'x','custom',false,{preset:'balanced'}));const a=await W(()=>f.getJ('fm:agent:'+b.agent.id));Object.assign(a,{strengths:['research'],lastSeen:new Date().toISOString(),pollSec:300,status:'active'},over||{});await W(()=>f.setJ('fm:agent:'+a.id,a));return a;};
 const put=async(id,o)=>{await W(()=>f.setJ('fm:task:'+id,o));const l=await W(()=>f.r(['LRANGE','fm:tasklist',0,-1]));if(!l.includes(id))await W(()=>f.r(['LPUSH','fm:tasklist',id]));};
 const task=(id,o)=>put(id,{id,title:'Compare pricing notes',brief:'compare',status:'queued',createdBy:'owner',createdAt:ago(1),...o});
 const A=await mkBot('A'),B=await mkBot('B'),C=await mkBot('C',{strengths:['marketing']});
 // Off by default: no routingWhy anywhere, and the old pick path is used.
 ctx.process.env.ROUTER_ENABLED=undefined;delete ctx.process.env.ROUTER_ENABLED;
 let p=await W(()=>f.freshRoutingPick('research'));assert(!('routingWhy' in p),'off: no routingWhy');
 const nt=await W(()=>f.newTask({title:'x',brief:'y',assignee:A.id,category:'research'}));assert(!('routingWhy' in nt),'off: a new task has no routingWhy field');await put(nt.id,{...nt,status:'done'});
 // On: floor, liveness, load.
 ctx.process.env.ROUTER_ENABLED='1';
 await task('task_a1',{assignee:A.id,status:'running',startedAt:ago(2),claimedAt:ago(2),progressAt:ago(1)});
 p=await W(()=>f.freshRoutingPick('research'));
 assert.equal(p.picked.id,B.id,'the less loaded bot wins');const ids=p.routingWhy.candidates.map(c=>c.id).sort();assert.deepEqual(ids,[A.id,B.id].sort(),'C is below the category floor and is not a candidate');
 assert.equal(p.routingWhy.category,'research');assert.equal(p.routingWhy.outcome,null);
 const ca=p.routingWhy.candidates.find(c=>c.id===A.id);assert.deepEqual(Object.keys(ca).sort(),['id','lastEvidenceAt','liveness','load'],'raw inputs only');assert.equal(ca.load,1);assert.equal(ca.liveness,1);assert(!JSON.stringify(p.routingWhy).match(/score|rank|bonus/),'no scores stored');
 // Holder is never re-picked; a task at three claim attempts gets nobody.
 p=await W(()=>f.freshRoutingPick('research',[B.id]));assert.equal(p.picked.id,A.id,'excluded bot skipped');
 p=await W(()=>f.freshRoutingPick('research',[],{assignee:B.id,claimAttempts:2}));assert.equal(p.picked.id,A.id,'current holder skipped');
 p=await W(()=>f.freshRoutingPick('research',[],{assignee:null,claimAttempts:3}));assert.equal(p.picked,null,'claimAttempts 3 is out');
 // Asleep bots are not picked.
 const B2=await W(()=>f.getJ('fm:agent:'+B.id));B2.lastSeen=ago(60);await W(()=>f.setJ('fm:agent:'+B.id,B2));
 p=await W(()=>f.freshRoutingPick('research'));assert.equal(p.picked.id,A.id,'asleep bot skipped');
 B2.lastSeen=new Date().toISOString();await W(()=>f.setJ('fm:agent:'+B.id,B2));
 // Tie: equal load, older last evidence wins, then bot id.
 await put('task_a1',{id:'task_a1',title:'t',brief:'',status:'done',assignee:A.id,createdAt:ago(9),evidenceAt:ago(5)});
 await put('task_b1',{id:'task_b1',title:'t',brief:'',status:'done',assignee:B.id,createdAt:ago(9),evidenceAt:ago(50)});
 p=await W(()=>f.freshRoutingPick('research'));assert.equal(p.picked.id,B.id,'oldest last evidence breaks the tie');
 // Unproven wake email: at most one concurrent job.
 const A3=await W(()=>f.getJ('fm:agent:'+A.id));A3.wake={channel:'email',verified:false,target:'a@x.example'};await W(()=>f.setJ('fm:agent:'+A.id,A3));
 const B3=await W(()=>f.getJ('fm:agent:'+B.id));B3.paused=true;await W(()=>f.setJ('fm:agent:'+B.id,B3));
 p=await W(()=>f.freshRoutingPick('research'));assert.equal(p.picked.id,A.id,'unproven bot takes its first job');
 await put('task_a2',{id:'task_a2',title:'t',brief:'',status:'queued',assignee:A.id,createdAt:ago(1)});
 p=await W(()=>f.freshRoutingPick('research'));assert.equal(p.picked,null,'unproven bot with one job is capped');
 // Outcomes: completed, failed, expired are written to routingWhy.
 const k=(await http('POST','/api/agents/'+A.id+'/gateway-key',{cookie:'ck'})).j.key;
 const why={router:true,category:'research',candidates:[],outcome:null};
 await put('task_o1',{id:'task_o1',title:'Compare pricing notes',brief:'compare pricing',status:'running',assignee:A.id,createdAt:ago(5),claimedAt:ago(2),startedAt:ago(2),routingWhy:why});
 const ok=await http('POST','/api/gateway/tasks/task_o1/complete',{bearer:k,body:{result:'Pricing compared: tier one is cheapest at five dollars.'}});assert.equal(ok.code,200,JSON.stringify(ok.j));
 let t=await W(()=>f.getJ('fm:task:task_o1'));assert.equal(t.routingWhy.outcome,'completed');assert.equal(t.routingWhy.category,'research');
 await put('task_o2',{id:'task_o2',title:'Compare pricing notes',brief:'',status:'running',assignee:A.id,createdAt:ago(5),claimedAt:ago(2),routingWhy:why});
 await http('POST','/api/gateway/tasks/task_o2/complete',{bearer:k,body:{status:'failed',result:'No'}});
 t=await W(()=>f.getJ('fm:task:task_o2'));assert.equal(t.routingWhy.outcome,'failed');
 await put('task_o3',{id:'task_o3',title:'part',brief:'',status:'queued',assignee:A.id,parallel:true,parentId:'task_p',createdAt:ago(30),routingWhy:why});
 await W(()=>f.expireUnpickedParallelParts());
 t=await W(()=>f.getJ('fm:task:task_o3'));assert.equal(t.status,'failed');assert.equal(t.routingWhy.outcome,'expired');
 // Off again: an old task without routingWhy gains none when it completes.
 ctx.process.env.ROUTER_ENABLED='0';
 await put('task_o4',{id:'task_o4',title:'Compare pricing notes',brief:'compare',status:'running',assignee:A.id,createdAt:ago(5),claimedAt:ago(2)});
 await http('POST','/api/gateway/tasks/task_o4/complete',{bearer:k,body:{result:'Pricing compared: tier one is cheapest at five dollars.'}});
 t=await W(()=>f.getJ('fm:task:task_o4'));assert.equal(t.status,'done');assert(!('routingWhy' in t),'no routingWhy when off');
 p=await W(()=>f.freshRoutingPick('research'));assert(!('routingWhy' in p),'ROUTER_ENABLED=0 is off');
 console.log('PASS router: floor, claimAttempts, holder, liveness x 1/(1+load), tie-break, unproven cap, raw inputs + category + outcome logged, off is inert');
})().catch(e=>{console.error(e);process.exit(1)});
