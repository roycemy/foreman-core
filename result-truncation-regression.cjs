// A result over the cap is cut at a word boundary and says so in the text; the bot gets a warning; short results are untouched.
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'api/index.js'),'utf8')+'\nmodule.exports.t={claimTask,completeTask,setJ,getJ,r,capResult,RESULT_MAX};';
const ctx={require,module:{exports:{}},process:{env:{}},global:{},console,fetch:()=>{throw Error('NO NETWORK')},setTimeout,clearTimeout,URL,AbortSignal};vm.runInNewContext(src,Object.assign(ctx,{__alterTestEvidenceOff:true}));const f=ctx.module.exports.t;
(async()=>{
 const short=f.capResult('A short answer.');assert.deepEqual([short.text,short.truncated],['A short answer.',false]);
 const exact=f.capResult('x'.repeat(4000));assert.equal(exact.truncated,false,'exactly the cap is not cut');
 const long=('presence/heartbeat monitoring '.repeat(300)).trim();const c=f.capResult(long);
 assert(c.truncated&&c.chars===long.length&&c.text.length<=4000,'long result capped');
 assert(/\[Result cut off: the bot sent [\d,]+ characters/.test(c.text),'the cut is announced inside the text');
 assert(!/monitori\n|monitori\s*\n\n\[/.test(c.text),'never ends mid-word');
 const body=c.text.split('\n\n[Result cut off')[0];assert(/monitoring$/.test(body),'cut lands on a word boundary: '+body.slice(-20));
 const bot={id:'b',name:'Muse',status:'active',permissions:{},limits:{}};await f.setJ('fm:agent:b',bot);await f.r(['SADD','fm:agents','b']);
 await f.setJ('fm:task:t1',{id:'t1',title:'Combine all parts',status:'queued',assignee:'b',createdBy:'owner',createdAt:new Date().toISOString()});await f.r(['LPUSH','fm:tasklist','t1']);
 await f.claimTask(bot,'t1');
 const out=await f.completeTask(bot,'t1',{result:'Combined monitoring answer. '+long});
 assert.equal(out.status,200);assert.equal(out.body.warning,'result_truncated');assert.equal(out.body.resultLimit,4000);assert(out.body.resultChars>4000);
 const t=await f.getJ('fm:task:t1');assert(t.resultTruncated===true&&t.resultChars===out.body.resultChars&&t.result.length<=4000&&/Result cut off/.test(t.result),'task carries the flag and the note');
 await f.setJ('fm:task:t2',{id:'t2',title:'Short monitoring job',status:'queued',assignee:'b',createdBy:'owner',createdAt:new Date().toISOString()});await f.r(['LPUSH','fm:tasklist','t2']);await f.claimTask(bot,'t2');
 const o2=await f.completeTask(bot,'t2',{result:'A short monitoring answer that fits.'});assert(!o2.body.warning&&!(await f.getJ('fm:task:t2')).resultTruncated,'short result: no warning, no flag');
 const api=fs.readFileSync(path.join(__dirname,'api/index.js'),'utf8');assert(api.includes('result:textFull'),'evidence-complete passes the untruncated text so the cut is announced, not silent');
 console.log('PASS results over 4000 chars are cut at a word, announced in the text, flagged on the task, and warned to the bot');
})().catch(e=>{console.error('FAIL',e);process.exit(1)});
