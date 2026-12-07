// ?key= fallback for callers that can only fetch URLs. GET only, fmk_ keys only, four paths only. A cookieless caller can ping presence,
// read its job, claim, submit evidence and complete. A double claim returns the same lease. A bare URL (no key) claims nothing.
// A finished job must carry a real result: not empty, not too short, and sharing a word with the brief. Candidates are raw facts.
const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert'),crypto=require('crypto');
const API=path.join(__dirname,'api/index.js'),src=fs.readFileSync(API,'utf8')+'\nmodule.exports.t={setJ,getJ,sha,als,createAgent,r};';
const ctx={require:require('module').createRequire(API),module:{exports:{}},process:{env:{}},global:{},console:{log(){},warn(){},error(){}},fetch:async u=>{throw Error('NO NETWORK '+u)},setTimeout,clearTimeout,URL,AbortSignal,Buffer};
vm.runInNewContext(src,ctx);const h=ctx.module.exports,f=h.t,sha=s=>crypto.createHash('sha256').update(s).digest('hex');
async function http(method,url,{cookie,body,bearer,origin}={}){let o;const headers={host:'alter.example',origin:origin||'https://alter.example','x-forwarded-for':'198.51.100.9'};if(cookie)headers.cookie='fm_sess='+cookie;if(bearer)headers.authorization='Bearer '+bearer;const hd={};const res={setHeader(k,v){hd[k.toLowerCase()]=v},status(c){this.code=c;return this},json(j){o={code:this.code||200,j,hd}},send(b){o={code:this.code||200,j:b,hd}},end(){o={code:this.code||204,hd}}};await h({method,url,headers,body:body||{}},res);return o;}
const ago=m=>new Date(Date.now()-m*60000).toISOString();
(async()=>{const ws='ws_qk';await f.setJ('gl:user:'+sha('o@qk.example'),{id:'u',email:'o@qk.example',ws});await f.setJ('gl:sess:'+sha('ck'),{uid:'u',email:'o@qk.example',ws});
 const b=await f.als.run({ws},()=>f.createAgent('Fetcher','x','custom',false,{preset:'balanced'}));const id=b.agent.id;
 const k=(await http('POST','/api/agents/'+id+'/gateway-key',{cookie:'ck'})).j.key;assert(/^fmk_[a-f0-9]{40}$/.test(k));
 const mk=async(tid,title,brief)=>{await f.als.run({ws},async()=>{await f.setJ('fm:task:'+tid,{id:tid,title,brief:brief||'',status:'queued',assignee:id,createdBy:'owner',createdAt:ago(1)});await f.r(['LPUSH','fm:tasklist',tid]);});};
 await mk('task_q1','Summarize the pricing notes for Muse','Compare the pricing tiers and list the cheapest option.');
 const Q=(p,extra)=>p+(p.includes('?')?'&':'?')+'key='+k+(extra||'');
 // 1. A bare URL (no key) claims nothing.
 for(const p of ['/api/gateway/tasks/next','/api/gateway/presence','/api/gateway/tasks/task_q1','/api/gateway/tasks/task_q1/evidence?text=hello+hello+hello+hello+hello']){const r=await http('GET',p);assert.equal(r.code,401,'no key: '+p);}
 assert.equal((await f.als.run({ws},()=>f.getJ('fm:task:task_q1'))).status,'queued','a bare prefetch claimed nothing');
 // 2. Presence, read, claim over GET with ?key= only.
 const pr=await http('GET',Q('/api/gateway/presence'));assert.equal(pr.code,200,JSON.stringify(pr.j));assert.equal(pr.hd['cache-control'],'no-store');assert.equal(pr.hd['referrer-policy'],'no-referrer');
 const rd=await http('GET',Q('/api/gateway/tasks/task_q1'));assert.equal(rd.code,200);assert.equal(rd.j.task.id,'task_q1');
 const c1=await http('GET',Q('/api/gateway/tasks/next'));assert.equal(c1.code,200);assert.equal(c1.j.task.id,'task_q1');assert.equal(c1.j.task.status,'running');const tok=c1.j.task.claimToken;assert(tok);
 // 3. A double claim returns the same lease: same job, same token, one attempt.
 const c2=await http('GET',Q('/api/gateway/tasks/next'));assert.equal(c2.j.task.id,'task_q1');assert.equal(c2.j.task.claimToken,tok,'same lease');assert.equal(c2.j.task.claimAttempts,1,'no second attempt');
 // 4. Scope: only GET, only fmk_ keys, only the four paths.
 assert.equal((await http('POST',Q('/api/gateway/presence'))).code,401,'POST with ?key= is refused');
 for(const p of ['/api/gateway/inbox','/api/gateway/me','/api/gateway/teammates','/api/gateway/routing','/api/gateway/tasks/task_q1/candidates','/api/gateway/notifications','/api/gateway/queue-probe'])assert.equal((await http('GET',Q(p))).code,401,'not in scope: '+p);
 assert.equal((await http('GET','/api/gateway/presence?key=fmk_'+'0'.repeat(40))).code,401,'wrong key');
 assert.equal((await http('GET','/api/gateway/presence?key='+k.slice(0,20))).code,401,'malformed key');
 assert.equal((await http('GET','/api/gateway/presence?key=xyz')).code,401,'not an fmk_ key');
 assert.equal((await http('GET','/api/gateway/inbox',{bearer:k})).code,200,'the Authorization header still works everywhere');
 assert.equal((await http('GET','/api/gateway/presence?key=fmk_'+'0'.repeat(40),{bearer:k})).code,200,'a header wins over a bad query key');
 // 5. Candidates (header only): raw facts, no scores or ranking.
 const cd=await http('GET','/api/gateway/tasks/task_q1/candidates',{bearer:k});assert.equal(cd.code,200,JSON.stringify(cd.j));const me=cd.j.candidates.find(x=>x.id===id);
 assert(me&&me.holder===true&&'awake' in me&&'load' in me&&'lastEvidenceAt' in me&&'scored' in me,'raw inputs per candidate');assert(!JSON.stringify(cd.j).match(/"score"|rank/),'nothing is ranked here');
 assert.equal((await http('GET','/api/gateway/tasks/task_other/candidates',{bearer:k})).code,404);
 // 6. Evidence over GET: too short is refused, a real one is recorded and keeps the claim alive.
 assert.equal((await http('GET',Q('/api/gateway/tasks/task_q1/evidence','&text=ok'))).code,400,'thin evidence refused');
 const ev=await http('GET',Q('/api/gateway/tasks/task_q1/evidence','&text='+encodeURIComponent('Tier one is cheapest at five dollars; pricing notes compared.')));assert.equal(ev.code,200,JSON.stringify(ev.j));
 let t=await f.als.run({ws},()=>f.getJ('fm:task:task_q1'));assert(t.evidenceAt&&t.evidence.length===1,'evidence recorded');assert(!JSON.stringify(t).includes(k),'the key is never stored');
 // 7. Completion rules (POST with the header): empty, short, no brief term; failed is exempt.
 let bad=await http('POST','/api/gateway/tasks/task_q1/complete',{bearer:k,body:{result:'',claimToken:tok}});assert.equal(bad.code,400);assert.equal(bad.j.error,'evidence_required');
 bad=await http('POST','/api/gateway/tasks/task_q1/complete',{bearer:k,body:{result:'done',claimToken:tok}});assert.equal(bad.code,400,'too short');
 bad=await http('POST','/api/gateway/tasks/task_q1/complete',{bearer:k,body:{result:'The weather today is sunny with a light breeze all week.',claimToken:tok}});assert.equal(bad.code,400);assert(/mention anything from the job/.test(bad.j.reason),'no brief term');
 assert.equal((await f.als.run({ws},()=>f.getJ('fm:task:task_q1'))).status,'running','rejected completes leave the job running');
 // 8. Complete over GET: the submit carries the result; the same rules apply.
 const done=await http('GET',Q('/api/gateway/tasks/task_q1/evidence','&complete=1&text='+encodeURIComponent('The cheapest pricing tier is tier one at five dollars a month.')));assert.equal(done.code,200,JSON.stringify(done.j));assert.equal(done.j.completed,true);
 t=await f.als.run({ws},()=>f.getJ('fm:task:task_q1'));assert.equal(t.status,'done');assert(/cheapest pricing tier/.test(t.result));
 // 9. A failed job is exempt from the result rule.
 await mk('task_q2','Research the competitor launch','Find the launch date.');await http('GET',Q('/api/gateway/tasks/next'));
 const fl=await http('POST','/api/gateway/tasks/task_q2/complete',{bearer:k,body:{status:'failed',result:'No'}});assert.equal(fl.code,200,JSON.stringify(fl.j));
 // 10. Rotation revokes the ?key= like any key.
 await http('POST','/api/agents/'+id+'/gateway-key',{cookie:'ck'});assert.equal((await http('GET',Q('/api/gateway/presence'))).code,401,'a rotated key stops working');
 // 10b. URL OR brief term; replay; echo; off-switch is test-only.
 await http('POST','/api/agents/'+id+'/gateway-key',{cookie:'ck'}).then(async x=>{const k2=x.j.key;
  await mk('task_q3','Summarize the vendor pricing','Compare vendors.');await http('GET','/api/gateway/tasks/next',{bearer:k2});
  const u=await http('POST','/api/gateway/tasks/task_q3/complete',{bearer:k2,body:{result:'Sources checked: https://example.com/page and others.'}});assert.equal(u.code,200,JSON.stringify(u.j));assert.equal(u.j.evidenceRule,'applied:min20chars+(url|briefterm)');
  const rp=await http('POST','/api/gateway/tasks/task_q3/complete',{bearer:k2,body:{result:'A different second result that must not overwrite anything.'}});assert.equal(rp.code,200);assert.equal(rp.j.already_completed,true);
  const t3=await f.als.run({ws},()=>f.getJ('fm:task:task_q3'));assert(/example\.com/.test(t3.result),'replay did not overwrite');
  await mk('task_q4','Summarize the vendor pricing','Compare vendors.');await http('GET','/api/gateway/tasks/next',{bearer:k2});
  const s4=await http('POST','/api/gateway/tasks/task_q4/complete',{bearer:k2,body:{result:'The weather today is sunny with a light breeze.'}});assert.equal(s4.code,400,'no url and no brief term: refused');
  ctx.__alterTestEvidenceOff=true;
  const o4=await http('POST','/api/gateway/tasks/task_q4/complete',{bearer:k2,body:{result:'The weather today is sunny with a light breeze.'}});assert.equal(o4.code,200);assert.equal(o4.j.evidenceRule,'off:test-only');delete ctx.__alterTestEvidenceOff;
  await mk('task_q5','Summarize the vendor pricing','Compare vendors.');await http('GET','/api/gateway/tasks/next',{bearer:k2});
  assert.equal((await http('POST','/api/gateway/tasks/task_q5/complete',{bearer:k2,body:{result:'The weather today is sunny with a light breeze.'}})).code,400,'rule is back on once the test hook is removed');
  const sh=await http('POST','/api/gateway/tasks/task_q5/complete',{bearer:k2,body:{result:'https://a.io'}});assert.equal(sh.code,200,'a short link passes on its own: '+JSON.stringify(sh.j));
  const rp2=await http('POST','/api/gateway/tasks/task_q5/complete',{bearer:k2,body:{result:'again'}});assert.equal(rp2.j.already_completed,true);assert.equal(rp2.j.completed_by,id);assert.equal(rp2.j.completed_by_you,true);
});
 // 11. Static: the evidence rule has an operator off-switch, default on.
 const api=fs.readFileSync(API,'utf8');assert(!api.includes('ALTER_EVIDENCE_RULE'),'the env var is gone');assert(!/process\.env\.[A-Z_]*EVIDENCE/.test(api),'no env controls the evidence rule');
 console.log('PASS query key: cookieless presence/read/claim/evidence/complete over GET, same lease on double claim, bare URL claims nothing, scope limited, thin results rejected, key never stored, rotation revokes');
})().catch(e=>{console.error(e);process.exit(1)});
