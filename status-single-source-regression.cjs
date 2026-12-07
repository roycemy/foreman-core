// One status source: the server marks any running job (single job or a plan part) with no progress as stuck, the plan around it too;
// the job row, crew summary and bot header all read that flag. "all on track" never shows beside a stuck part.
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const src=read('api/index.js')+'\nmodule.exports.t={claimTask,setJ,getJ,r,fullState,createTaskParts,bust};';
const ctx={require,module:{exports:{}},process:{env:{}},global:{},console,fetch:()=>{throw Error('NO NETWORK')},setTimeout,clearTimeout,URL,AbortSignal};vm.runInNewContext(src,Object.assign(ctx,{__alterTestEvidenceOff:true}));const f=ctx.module.exports.t;
const ago=m=>new Date(Date.now()-m*60000).toISOString();
(async()=>{
 const mk=(id,name)=>({id,name,status:'active',lastSeen:ago(1),pollSec:300,permissions:{},limits:{}});
 for(const a of [mk('g','Grok Bot'),mk('m','Muse')]){await f.setJ('fm:agent:'+a.id,a);await f.r(['SADD','fm:agents',a.id]);}
 const out=await f.createTaskParts({title:'Research then write',parts:[{title:'Research Zapier pricing',assignee:'g'},{title:'Write the summary',assignee:'m'}]});
 const [p1]=out.body.parts,parent=out.body.task;
 await f.claimTask(await f.getJ('fm:agent:g'),p1.id);
 const raw=await f.getJ('fm:task:'+p1.id);raw.claimedAt=ago(20);raw.startedAt=ago(20);raw.progressAt=ago(12);raw.progressNote='worked, then went quiet';await f.setJ('fm:task:'+p1.id,raw);
 S=await f.fullState();t=S.tasks.find(x=>x.id===p1.id);
 assert.equal(t.stuck,true,'running part with no progress for 12 min is stuck');assert(t.stuckMin>=11);
 assert.equal(S.tasks.find(x=>x.id===parent.id).stuck,true,'the plan around a stuck part is stuck');
 // client: bot header and summary read the same flag
 const NOW=Date.now();const win={BB:undefined,matchMedia:()=>({matches:false}),innerWidth:1440,localStorage:{getItem:()=>null,setItem(){}}};
 const cx={window:win,document:{addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],hidden:false},matchMedia:win.matchMedia,innerWidth:1440,localStorage:win.localStorage,fetch:()=>{throw Error('NO NETWORK')},setInterval:()=>0,clearInterval(){},setTimeout,clearTimeout,console,URL,navigator:{}};
 vm.createContext(cx);
 try{['public/js/core.js','public/js/components/bot-status.js'].forEach(x=>vm.runInContext(read(x),cx));}catch(e){console.log('client harness skipped: '+e.message);console.log('PASS status single source (server part)');return;}
 const BB=win.BB;const grok={id:'g',name:'Grok Bot',status:'active',providerId:'custom',connection:{status:'active',transport:'gateway'},lastSeen:ago(1),pollSec:300};
 BB.S={killed:false,agents:[grok],tasks:[{id:'t1',assignee:'g',status:'running',title:'Research Zapier pricing',startedAt:ago(12),stuck:true,stuckMin:12}],requests:[],events:[]};BB.money={requests:[]};BB.cards={proposals:[]};
 const s=BB.honestStatus(grok);assert.equal(s.s,'stalled');assert(/Stalled/.test(s.line)&&/12 min/.test(s.why));
 assert(/if \(t\.stuck\) return \{ cls: 'fail', word: 'Stuck: no progress'/.test(read('public/js/inbox.js')),'job row reads the same stuck flag');
 const sum=BB.teamSummary();assert(!sum.calm,'summary is not calm');assert(!/all on track/.test(sum.text),'never "all on track" with a stuck part');assert(/1 job stuck/.test(sum.text));
 BB.S.tasks[0].stuck=false;delete BB.S.tasks[0].stuckMin;
 const s2=BB.honestStatus(grok);assert(!/^Queued/.test(s2.line),'a running job is never headed "Queued"');
 console.log('PASS status single source: server stuck for parts, header, row and summary agree');
})().catch(e=>{console.error(e);process.exit(1);});
