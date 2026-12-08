// Chat clients (Claude over MCP) cannot be woken by Alter. The server tells them to check the queue, and any tool result carries queued work. Never claims.
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'api/index.js'),'utf8')+'\nmodule.exports.t={mcpHandle,mcpCall,setJ,getJ,r,listTasks,MCP_INSTRUCTIONS};';
const ctx={require,module:{exports:{}},process:{env:{}},global:{},console,fetch:()=>{throw Error('NO NETWORK')},setTimeout,clearTimeout,URL,AbortSignal};
vm.runInNewContext(src,Object.assign(ctx,{__alterTestEvidenceOff:true}));const f=ctx.module.exports.t;
(async()=>{
 const ago=m=>new Date(Date.now()-m*60000).toISOString();
 const bot={id:'claude1',name:'Claude',status:'active',permissions:{'web.fetch':'AUTO'},limits:{},lastSeen:ago(1)};
 await f.setJ('fm:agent:'+bot.id,bot);await f.r(['SADD','fm:agents',bot.id]);
 const init=await f.mcpHandle(bot,{jsonrpc:'2.0',id:1,method:'initialize'});
 const ins=init.result.instructions;
 assert(/foreman_queue_probe/.test(ins)&&/foreman_next_task/.test(ins)&&/cannot start you/.test(ins),'initialize tells the client how work starts, honestly');
 const text=r=>JSON.parse(r.content[0].text);
 assert.equal(text(await f.mcpCall(bot,'foreman_teammates',{})).queued_for_you,undefined,'no hint when nothing is queued');
 await f.setJ('fm:task:q1',{id:'q1',title:'Check pricing',status:'queued',assignee:'claude1',createdBy:'owner',createdAt:ago(3)});await f.r(['LPUSH','fm:tasklist','q1']);
 const o=text(await f.mcpCall(bot,'foreman_teammates',{}));
 assert.equal(o.queued_for_you,1,'other tool results carry the queued count');assert(/claim the next one/.test(o.next));
 assert.equal((await f.getJ('fm:task:q1')).status,'queued','the hint never claims');
 assert.equal(text(await f.mcpCall(bot,'foreman_queue_probe',{})).queued_for_you,1,'probe unchanged');
 const c=text(await f.mcpCall(bot,'foreman_next_task',{}));assert(c.task&&c.task.id==='q1');
 console.log('PASS mcp-queue-nudge');
})().catch(e=>{console.error(e);process.exit(1);});
