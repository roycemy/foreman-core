// The task box splits at real step boundaries. "Zapier and Make" is two products, not a step; "one bot X, one Y, one Z" is one clause per bot.
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'api/index.js'),'utf8')+'\nmodule.exports.t={planTaskParts,taskParts,splitOneBot,setJ,r};';
const ctx={require,module:{exports:{}},process:{env:{}},global:{},console,fetch:()=>{throw Error('NO NETWORK')},setTimeout,clearTimeout,URL,AbortSignal};vm.runInNewContext(src,Object.assign(ctx,{__alterTestEvidenceOff:true}));const f=ctx.module.exports.t;
const P2="First research what Zapier and Make each charge for their cheapest paid plan, then have a different bot write a three-sentence summary of the comparison for a non-technical founder.";
const P1="Split three ways: one bot finds pricing pages for two comparable products, one proposes tiers for Alter, one flags what infra each tier needs. Combine into one answer.";
(async()=>{
 const p2=f.taskParts(P2);
 assert.equal(p2.length,2,'two steps, not three: '+JSON.stringify(p2));
 assert(/^First research what Zapier and Make each charge for their cheapest paid plan$/.test(p2[0]),'step 1 keeps both product names and has no trailing comma: '+p2[0]);
 assert(/^have a different bot write a three-sentence summary/.test(p2[1]),'step 2 starts at the real boundary');
 assert.equal(f.taskParts('Research pricing and write a summary').length,2,'lowercase "and write" still splits');
 assert.equal(f.taskParts('Compare Zapier and Make').length,1,'"and Make" with a capital is a name');
 const o=f.splitOneBot(P1);
 assert(o&&o.clauses.length===3&&o.combine===true,'three clauses and a combine request: '+JSON.stringify(o));
 assert(/^One bot finds pricing pages/.test(o.clauses[0])&&/^One proposes tiers/.test(o.clauses[1])&&/^One flags what infra/.test(o.clauses[2]),'clauses are whole');
 assert.equal(f.splitOneBot('Find one bot that works, one that is cheap'),null,'ordinary "one" phrasing is not a plan');
 assert.equal(f.splitOneBot('Write the memo'),null);
 // plan with three awake bots: each clause on a different bot, plus a combining part
 const iso=new Date().toISOString();
 for(const [id,name] of [['g','Grok Bot'],['m','Muse'],['i','Instinct']]){await f.setJ('fm:agent:'+id,{id,name,status:'active',createdAt:iso,lastSeen:iso,permissions:{},limits:{},connection:{transport:'gateway',status:'active',polledAt:iso}});await f.r(['SADD','fm:agents',id]);await f.r(['SET','fm:seen:'+id,iso]);}
 const plan=await f.planTaskParts({title:P1});
 assert.equal(plan.method,'explicit-steps');assert.equal(plan.parts.length,4,'three clauses plus a combining part');
 const owners=plan.parts.slice(0,3).map(p=>p.assignee);assert.equal(new Set(owners).size,3,'three different bots: '+owners);
 assert(plan.parts[3].combineAfterAll,'last part combines every earlier part');
 const plan2=await f.planTaskParts({title:P2});assert.equal(plan2.parts.length,2,'handoff plan has two parts');
 const cs=['public/js/app.js','public/js/inbox.js'].map(x=>fs.readFileSync(path.join(__dirname,x),'utf8'));
 assert(cs.every(c=>c.includes('\\bone (?:bot|agent) \\w+')),'the task box asks the planner for "one bot ..., one ..." requests');
 console.log('PASS task split: product names are not steps, handoff splits in two, "one bot X, one Y" plans one clause per different bot plus a combine');
})().catch(e=>{console.error('FAIL',e);process.exit(1)});
