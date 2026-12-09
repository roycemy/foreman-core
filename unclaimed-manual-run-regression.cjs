// A queued job for a bot Alter cannot start, unclaimed for 5+ minutes, reads "Needs a manual run" in the Work list and on the floor bubble.
// Instinct (autoclaimed), hosted bots, busy bots and young jobs keep the plain Queued wording.
const assert=require('assert');const M=require('./public/js/work-model.js');
const NOW=Date.parse('2026-12-07T23:30:00Z'),iso=s=>new Date(NOW-s*1000).toISOString();
const bot=o=>({id:'m',name:'Muse',providerId:'muse',status:'active',lastSeen:iso(5),...o});
const task=o=>({id:'t'+Math.random().toString(36).slice(2,8),title:'Research Zapier',status:'queued',assignee:'m',createdAt:iso(720),assignedAt:iso(720),...o});
const S=o=>({tasks:[],agents:[bot()],requests:[],events:[],killed:false,...o});
const one=s=>M.activeItems(s,NOW)[0];
{const i=one(S({tasks:[task()]}));assert.equal(i.label,'Needs a manual run');assert.equal(i.reason,'unclaimed_manual');assert.ok(/hasn't claimed it in 12 min/.test(i.detail.join(' ')),i.detail.join('|'));assert.ok(/cannot start Muse by itself/.test(i.detail.join(' ')));}
assert.equal(one(S({tasks:[task({createdAt:iso(120),assignedAt:iso(120)})]})).label,'Queued','a young job is just queued');
assert.equal(one(S({tasks:[task()],agents:[bot({providerId:'instinct',name:'Instinct'})]})).label,'Queued','Instinct is autoclaimed: plain queued');
assert.equal(one(S({tasks:[task()],agents:[bot({hosted:true})]})).label,'Queued','a hosted bot runs on assignment');
{const busy=task({id:'busy',status:'running',startedAt:iso(60),progressAt:iso(30)});const i=M.activeItems(S({tasks:[busy,task({id:'q'})]}),NOW).find(x=>x.id==='q');assert.equal(i.label,'Queued','a bot busy on another job is taking its turn');}
{const b=M.botBubble(bot(),S({tasks:[task()]}),NOW);assert.ok(/^Needs a manual run:/.test(b.text),b.text);}
console.log('unclaimed-manual-run-regression OK');
