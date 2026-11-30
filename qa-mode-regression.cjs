// QA read-only mode (alter_qa cookie): the Explorbot testing browser picks the cookie up at GET /api/qa-mode.
// With it, POST /tasks, /tasks/plan and /track stay open (that is what the QA bot is for) and EVERY other POST is
// refused 403 {error:'qa_mode'}, so autonomous monkey-testing of the live dashboard cannot reach destructive owner
// controls (stop/dismiss/delete/kill/reset/grant/wake/pairing/settings). Without the cookie nothing changes.
// Real handler, offline.
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'api/index.js'),'utf8')+'\nmodule.exports.t={r,setJ,getJ,als,createAgent,sha};';
const ctx={require,module:{exports:{}},process:{env:{}},global:{},console:{...console,log(){},warn(){},error(){}},fetch:async u=>{throw Error('NO NETWORK '+u)},setTimeout,clearTimeout,URL,AbortSignal,Buffer};
vm.runInNewContext(src,ctx);const h=ctx.module.exports;
function mkRes(){const res={headers:{},setHeader(k,v){res.headers[k.toLowerCase()]=v},status(c){res.code=c;return res},json(j){res.out={code:res.code||200,j}},send(b){res.out={code:res.code||200,j:b}},end(){res.out={code:res.code||204}}};return res;}
async function call(method,url,cookie){const res=mkRes();const headers={host:'localhost','content-type':'application/json'};if(cookie)headers.cookie=cookie;await h({method,url,headers,body:{}},res);return {res,out:res.out||{code:0}};}
(async()=>{
 // 1. GET /api/qa-mode sets the cookie and redirects to /hq
 {const {res,out}=await call('GET','/api/qa-mode');assert.strictEqual(out.code,302,'qa-mode redirects');assert(/\balter_qa=1\b/.test(res.headers['set-cookie']||''),'qa-mode sets alter_qa cookie');assert.strictEqual(res.headers['location'],'/hq','qa-mode redirects to /hq');}
 const QA='alter_qa=1';
 // 2-5. every mutating route except the QA allowlist is refused
 for(const u of ['/api/tasks/task_abc/stop','/api/tasks/task_abc/dismiss','/api/notes/note_abc/delete','/api/agents/agent_abc/wake','/api/agents/agent_abc/pairing','/api/kill','/api/workspace/reset','/api/agents/agent_abc/permission-scope']){
  const {out}=await call('POST',u,QA);assert.strictEqual(out.code,403,u+' blocked');assert.strictEqual(out.j&&out.j.error,'qa_mode',u+' blocked with qa_mode');}
 // 6-8. the QA allowlist stays open (falls through to normal handling, here 403 origin - NOT qa_mode)
 for(const u of ['/api/tasks','/api/tasks/plan','/api/track']){
  const {out}=await call('POST',u,QA);assert.notStrictEqual(out.j&&out.j.error,'qa_mode',u+' must not be qa-blocked');}
 // 9. GETs are untouched by the guard
 {const {out}=await call('GET','/api/health',QA);assert.strictEqual(out.code,200,'health ok in qa mode');assert.strictEqual(out.j&&out.j.ok,true,'health body');}
 // 10. without the cookie, nothing about current behavior changes (still the normal origin refusal, not qa_mode)
 {const {out}=await call('POST','/api/tasks/task_abc/stop');assert.notStrictEqual(out.j&&out.j.error,'qa_mode','no cookie, no qa_mode');}
 console.log('qa-mode-regression: PASS');
})().catch(e=>{console.error('qa-mode-regression: FAIL',e);process.exit(1)});
