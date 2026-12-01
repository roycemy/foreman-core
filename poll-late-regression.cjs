// Poll-recency owner alert: a bot with queued work whose poll path went quiet.
// - Silence beyond the threshold with queued jobs raises ONE owner event per transition.
// - A fresh poll or an empty queue clears the latch (next stall re-alerts once).
// - A bot that never polled is left to the asleep chain (no alert here).
// - Declared cadence raises the threshold to 2x pollSec when longer than 5 min.
// - MCP queue reads (foreman_inbox, foreman_queue_probe) count as polls: the hook
//   polls through the surrogate, not the HTTP gateway.
// - fullState runs the sweep.
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const src=fs.readFileSync(require('path').join(__dirname,'api/index.js'),'utf8')+'\nmodule.exports.t={alertLatePollers,setJ,getJ,r,fullState,event,POLL_LATE_MS};';
const ctx={require,module:{exports:{}},process:{env:{ALTER_POLL_LATE_MS:'60000'}},global:{},console,fetch:()=>{throw Error('NO NETWORK')},setTimeout,clearTimeout,URL,AbortSignal};vm.runInNewContext(src,ctx);const f=ctx.module.exports.t;
const ago=m=>new Date(Date.now()-m*60000).toISOString();
const events=async()=>(await f.r(['LRANGE','fm:events',0,199])).map(x=>JSON.parse(x));
const mkBot=async(id,pollSec)=>{await f.setJ('fm:agent:'+id,{id,name:id,status:'active',permissions:{},limits:{},...(pollSec?{pollSec}:{})});await f.r(['SADD','fm:agents',id]);};
const mkTask=async(id,assignee)=>{await f.setJ('fm:task:'+id,{id,title:'Job '+id,status:'queued',assignee,createdBy:'owner',createdAt:ago(30)});await f.r(['LPUSH','fm:tasklist',id]);};
(async()=>{
 assert.equal(f.POLL_LATE_MS,60000,'env override honored');
 await mkBot('muse');await mkBot('grok',300);await mkBot('newbot');
 await mkTask('t1','muse');await mkTask('t2','grok');await mkTask('t3','newbot');

 // never polled: no alert from this sweep
 await f.alertLatePollers();
 assert.equal((await events()).filter(e=>e.type==='poll_late').length,0,'never-polled bots are the asleep chain, not this alert');

 // muse polled 6 min ago, queued work: one alert
 await f.r(['SET','fm:gatewayPoll:muse',ago(6)]);
 // grok polled 6 min ago but declared 300s cadence: threshold 10 min, no alert
 await f.r(['SET','fm:gatewayPoll:grok',ago(6)]);
 await f.alertLatePollers();
 let ev=(await events()).filter(e=>e.type==='poll_late');
 assert.equal(ev.length,1,'exactly one alert');
 assert(/muse/i.test(ev[0].text)&&/has not polled/.test(ev[0].text),'alert names the bot and the silence');
 assert(/1 queued job/.test(ev[0].text),'alert counts the waiting work');

 // second sweep: no duplicate
 await f.alertLatePollers();
 assert.equal((await events()).filter(e=>e.type==='poll_late').length,1,'latched: no duplicate');

 // grok crosses its own 10-min threshold: alerted once
 await f.r(['SET','fm:gatewayPoll:grok',ago(11)]);
 await f.alertLatePollers();
 assert.equal((await events()).filter(e=>e.type==='poll_late').length,2,'declared cadence threshold respected');

 // fresh poll clears the latch; a later stall re-alerts once
 await f.r(['SET','fm:gatewayPoll:muse',ago(1)]);
 await f.alertLatePollers();
 await f.r(['SET','fm:gatewayPoll:muse',ago(7)]);
 await f.alertLatePollers();
 assert.equal((await events()).filter(e=>e.type==='poll_late').length,3,'cleared latch allows one fresh alert');

 // queue drained: latch clears, no alert
 let t=await f.getJ('fm:task:t1');t.status='done';await f.setJ('fm:task:t1',t);
 await f.alertLatePollers();
 await f.alertLatePollers();
 assert.equal((await events()).filter(e=>e.type==='poll_late').length,3,'empty queue: no alert, latch cleared');

 // fullState wiring + MCP polls recorded
 const api=fs.readFileSync(require('path').join(__dirname,'api/index.js'),'utf8');
 assert(api.includes('await alertLatePollers();'),'fullState calls the poll-late sweep');
 assert(/foreman_inbox'\)\{await r\(\['SET','fm:gatewayPoll:'/.test(api),'foreman_inbox records a poll');
 assert(/foreman_queue_probe'\)\{if\(agent.status!=='active'\)out=\{status:'blocked'\};else\{await touchAgent\(agent\);await r\(\['SET','fm:gatewayPoll:'/.test(api),'foreman_queue_probe records a poll');
 assert(api.includes("const POLL_LATE_MS=Math.max(60000,parseInt(process.env.ALTER_POLL_LATE_MS,10)||300000)"),'default threshold is 5 minutes');

 console.log('PASS poll recency: late poller with queued work alerts once per transition, fresh poll and empty queue clear, never-polled skipped, declared cadence honored, MCP queue reads count as polls, fullState wired');
})().catch(e=>{console.error('FAIL',e);process.exit(1)});
