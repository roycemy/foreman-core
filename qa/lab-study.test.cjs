'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const {checkConfig,conditionArgs,createCapture}=require('./lab-study.cjs');
const API=path.resolve(__dirname,'../api/index.js');
const env={VERCEL_ENV:'preview', ALTER_LAB_RESEARCH:'1', ALTER_LAB_STORE_HOST:'lab.example', KV_REST_API_URL:'https://lab.example', KV_REST_API_TOKEN:'fixture', ALTER_QA_KEY:'fixture-qa', VERCEL_GIT_COMMIT_SHA:'a'.repeat(40)};
const ctx={require:require('module').createRequire(API),module:{exports:{}},process:{env},global:{},console,setTimeout,clearTimeout,URL,AbortSignal,Buffer,fetch:async()=>{throw Error('Unexpected network call');}};
vm.runInNewContext(fs.readFileSync(API,'utf8')+'\nr=async c=>memCmd(c.map((x,i)=>i?nsKey(x):x));module.exports.t={r,setJ,getJ,sha,als,createAgent};',ctx);
const handler=ctx.module.exports,f=handler.t;
const ws='ws_fixture', inWS=fn=>f.als.run({ws},fn);
async function call(method,url,{key,qa,body}={}){
  let out;
  const headers={host:'localhost',origin:'http://localhost'};
  if(key)headers.authorization='Bearer '+key;
  if(qa)headers['x-alter-qa']=qa;
  const res={setHeader(){},status(n){this.code=n;return this;},json(j){out={status:this.code||200,j};},send(j){this.json(j);},end(){out={status:this.code||204};}};
  await handler({method,url,headers,body:body||{}},res);
  return out;
}
(async()=>{
  const config={LAB_BASE:'https://lab-abc.vercel.app',LAB_PREFLIGHT:'PASS',LAB_QA_KEY:'lab',LAB_DEPLOYMENT_SHA:'a'.repeat(40)};
  assert.equal(checkConfig(config),config.LAB_BASE);
  for(const bad of [{LAB_BASE:'https://www.alterhq.app'},{LAB_BASE:'https://evil.vercel.app/path'},{LAB_BASE:'https://secret@lab-abc.vercel.app'},{ALTER_QA_KEY:'lab'},{LAB_PREFLIGHT:'FAIL'},{LAB_DEPLOYMENT_SHA:'bad'}]) assert.throws(()=>checkConfig({...config,...bad}));
  assert.throws(()=>conditionArgs({condition:'collaborative',bot:'A',peer:'a',exchange:'ask'}));
  await f.r(['SET','gl:legacy-owner','owner@example.test']);
  await f.setJ('gl:user:'+f.sha('owner@example.test'),{id:'fixture-owner',email:'owner@example.test',ws});
  const bot=async (name,provider)=>inWS(()=>f.createAgent(name,'',provider,false,{preset:'balanced'}));
  const a=await bot('Fixture A','grok'), b=await bot('Fixture B','custom'), c=await bot('Muse','muse');
  const qa=env.ALTER_QA_KEY;
  assert.equal((await call('GET','/api/qa-lab-trace')).status,403);
  for(const [k,val] of [['VERCEL_ENV','production'],['ALTER_LAB_STORE_HOST','other.example'],['RESEND_API_KEY','fixture-disabled']]){
    const old=env[k];env[k]=val;
    assert.equal((await call('GET','/api/qa-lab-trace',{qa})).status,404,k);
    if(old===undefined)delete env[k];else env[k]=old;
  }
  assert.equal((await call('GET','/api/qa-lab-trace',{qa})).j.deploymentSha,env.VERCEL_GIT_COMMIT_SHA);
  const made=await call('POST','/api/tasks',{qa,body:{title:'QA Lab lab0123456789abcd: pricing',brief:'Lab peer: '+b.agent.id+'; exchange: ask',assignee:a.agent.id,clientRef:'lab-fixture-01'}});
  assert.equal(made.status,200,JSON.stringify(made));const id=made.j.task.id;
  assert.equal((await call('GET','/api/gateway/tasks/next',{key:a.key})).j.task.id,id);
  const ho=(key,task,to)=>call('POST','/api/gateway/act',{key,body:{action:'work.handoff',task_id:task,params:{task_id:task,to,brief:'Please verify the fixture price difference.'}}});
  assert.equal((await ho(a.key,id,c.agent.id)).status,403);
  const x=await ho(a.key,id,b.agent.id);assert.equal(x.status,200,JSON.stringify(x));
  const mid=x.j.result.child_task_id;
  assert.equal((await ho(a.key,id,b.agent.id)).j.result.child_task_id,mid);
  assert.equal((await call('GET','/api/gateway/tasks/next',{key:b.key})).j.task.id,mid);
  assert.equal((await ho(b.key,mid,a.agent.id)).status,403);
  assert.equal((await call('POST','/api/gateway/act',{key:b.key,body:{action:'email.send',task_id:mid,params:{task_id:mid}}})).status,403);
  assert.equal((await call('POST','/api/gateway/tasks/'+mid+'/complete',{key:b.key,body:{result:'The fixture price difference is $9.40 per month.'}})).status,200);
  const read=await call('GET','/api/gateway/tasks/'+mid,{key:a.key});
  assert.match(read.j.task.result,/9\.40/);
  const trace=await call('GET','/api/qa-lab-trace?root='+id,{qa});
  assert.equal(trace.j.tasks.length,2);
  assert.equal(trace.j.tasks[1].parentId,id);
  assert.match(trace.j.tasks[1].title,/^QA Lab ask:/);
  assert.match(trace.j.tasks[1].brief,/verify the fixture/);
  const rows=[],capture=createCapture(e=>rows.push(e),'fixture');
  capture.ingest(trace.j);const n=rows.length;capture.ingest(trace.j);assert.equal(rows.length,n);
  assert.ok(rows.some(e=>e.type==='ask'&&e.from===a.agent.id&&e.to===b.agent.id));
  assert.ok(rows.some(e=>e.type==='finished'&&e.taskId===mid&&e.content.includes('9.40')));
  assert.equal((await call('GET','/api/qa-lab-trace?root='+mid,{qa})).status,404);
  const contribution=rows.find(e=>e.type==='contribution'&&e.taskId===mid);
  assert.equal(contribution?.to,b.agent.id);assert.equal(contribution?.claimed,true);
  assert.ok(rows.some(e=>e.type==='claimed'&&e.taskId===mid));
  console.log('PASS offline: preview and auth guards, handoff, no nested handoff or outbound action, child readback, and deduplicated export.');
})().catch(e=>{console.error(e);process.exitCode=1;});

// Contribution evidence uses only mock snapshots. The intended bot comes from the real trace's handoff event shape.
async function contributionCases(){
  const {main}=require('./lab-study.cjs');
  const rootId='task_root', childId='task_child', lead='agent_lead', peer='agent_peer';
  const at=n=>`2026-12-12T00:00:0${n}.000Z`;
  const phrase='Independent check: apples cost exactly three dollars.';
  const cid='brief:'+childId;
  const peerResult='The peer found that orchard prices include a delivery fee.';
  const root={id:rootId,assignee:lead,status:'running',childId};
  const child={id:childId,parentId:rootId,createdBy:lead,assignee:peer,brief:phrase,createdAt:at(1)};
  const handoff={id:'handoff',type:'handoff',taskId:rootId,childTaskId:childId,agentId:lead,toAgentId:peer,at:at(1)};
  const wake={id:'wake',type:'wake_sent',taskId:childId,agentId:peer,channel:'email',at:at(2)};
  const note={id:'reported',type:'reported',taskId:childId,agentId:peer,text:'I used '+cid+'.',at:at(4)};
  const capture=()=>{const rows=[];return {rows,cap:createCapture(row=>rows.push(row),'contribution-fixture')};};
  const newest=rows=>rows.filter(e=>e.type==='contribution').at(-1);
  const read=({rootData={},childData={},events=[]}={})=>{
    const {cap,rows}=capture();cap.ingest({tasks:[{...root,...rootData},{...child,...childData}],events:[handoff,...events]});return {rows,row:newest(rows)};
  };
  {
    const {row,rows}=read();
    assert.equal(row.queued,true);assert.equal(row.claimed,false);
    assert.equal(row.claimed_used,false);assert.equal(row.verified_used,false);
    assert.ok(rows.some(r=>r.type==='queued'&&r.taskId===childId));
    assert.ok(!rows.some(r=>['claim','claimed','delivered'].includes(r.type)&&r.taskId===childId));
    console.log('PASS contribution 1: queued child is not delivered.');
  }
  {
    const {row,rows}=read({childData:{startedAt:at(3),finishedAt:at(5),result:'I ran the check.'},events:[wake]});
    assert.equal(row.claimed,true);assert.equal(row.claimed_used,false);
    for(const [type,stamp] of [['queued',1],['relay_accepted',2],['claimed',3],['finished',5]])
      assert.equal(rows.filter(r=>r.type===type&&r.taskId===childId)[0]?.at,at(stamp));
    console.log('PASS contribution 2: claim is separate from claimed use; latency stamps are separate rows.');
  }
  {
    const {row}=read({childData:{startedAt:at(3),result:peerResult},rootData:{status:'done',result:'Nothing was incorporated.'},events:[note]});
    assert.equal(row.claimed_used,true);assert.equal(row.verified_used,false);
    assert.equal(row.evidencePointer.claimedUseEventId,note.id);
    assert.equal(read({events:[{...note,taskId:rootId}]}).row.claimed_used,false);
    assert.equal(read({events:[{...note,agentId:lead}]}).row.claimed_used,false);
    assert.equal(read({childData:{result:'Used '+cid+' and checked the invoice.'}}).row.claimed_used,true);
    assert.equal(read({childData:{startedAt:at(3),result:peerResult},rootData:{status:'done',result:'<!--hidden--><template>not visible</template>THE PEER FOUND THAT  orchard prices include a delivery fee.'}}).row.verified_used,true);
    assert.equal(read({childData:{startedAt:at(3),result:peerResult},rootData:{status:'done',result:'<!--'+peerResult+'--><template>'+peerResult+'</template>'}}).row.verified_used,false);
    console.log('PASS contribution 3: child report/result can assert use; only normalized root final can verify use.');
  }
  {
    const {cap,rows}=capture();
    cap.ingest({tasks:[root,child],events:[handoff]});
    const moved={...child,assignee:'agent_other',startedAt:at(3)};
    cap.ingest({tasks:[root,moved],events:[]}); // the handoff event may have aged out of the current window
    const row=newest(rows);
    assert.equal(row.queued,false);assert.equal(row.claimed,false);assert.equal(row.misdelivered,true);
    assert.equal(row.actualAssignee,'agent_other');assert.equal(row.to,peer);
    assert.ok(!rows.some(r=>['claim','claimed','delivered'].includes(r.type)&&r.taskId===childId));
    const n=rows.length;cap.ingest({tasks:[root,moved],events:[]});assert.equal(rows.length,n);
    const expired=capture();
    expired.cap.ingest({tasks:[{...root,brief:'Lab peer: agent_abc123; exchange: ask'},{...moved}],events:[]});
    assert.equal(newest(expired.rows).to,'agent_abc123');
    assert.equal(newest(expired.rows).misdelivered,true);
    assert.equal(newest(expired.rows).evidencePointer.intendedPeerTaskId,rootId);
    console.log('PASS contribution 4: reassignment preserves intended and actual assignees; no delivery credited.');
  }
  {
    const prefix='0123456789'.repeat(30);
    assert.equal(read({childData:{startedAt:at(3),result:prefix+' invented suffix'},rootData:{status:'done',result:prefix}}).row.verified_used,false);
    assert.equal(read({childData:{startedAt:at(3),result:prefix},rootData:{status:'done',result:prefix}}).row.verified_used,true);
    console.log('PASS contribution 5: 300 matching characters cannot hide an invented suffix.');
  }
  {
    const tooLong='0123456789'.repeat(100)+'x';
    assert.equal(read({childData:{startedAt:at(3),result:tooLong},rootData:{status:'done',result:tooLong}}).row.verified_used,false);
    console.log('PASS contribution 6: raw excerpts over 1,000 characters cannot verify use.');
  }
  {
    const {cap,rows}=capture();
    assert.throws(()=>cap.ingest({schema:1,deploymentSha:'b'.repeat(40)}),/Trace payload malformed/);
    assert.equal(rows.length,0);
    console.log('PASS contribution 7: metadata alone is invalid as a capture snapshot.');
  }
  {
    const sha='b'.repeat(40), calls=[], stop=Error('Stop before any submissions or writes.');
    const mock=async url=>{calls.push(new URL(url).pathname);if(calls.length!==1)throw stop;
      return {ok:true,json:async()=>({schema:1,deploymentSha:sha})};};
    // main accepts the root-less metadata and advances to roster lookup; our stub stops there.
    await assert.rejects(main(['--condition','solo','--bot','Fixture A'],{
      LAB_BASE:'https://lab-example.vercel.app',LAB_PREFLIGHT:'PASS',LAB_QA_KEY:'fixture-only',LAB_DEPLOYMENT_SHA:sha
    },mock),err=>err===stop);
    assert.deepEqual(calls,['/api/qa-lab-trace','/api/qa-status']);
    console.log('PASS contribution 8: root-less metadata passes the existing deployment-SHA preflight.');
  }
  {
    const done=result=>({status:'done',result});
    const claimedChild={startedAt:at(3),result:peerResult};
    assert.equal(read({childData:claimedChild,rootData:done(phrase)}).row.verified_used,false);
    assert.equal(read({childData:{startedAt:at(3)},rootData:done(peerResult)}).row.verified_used,false);
    console.log('PASS revision: the lead repeating its own brief or a missing child result cannot verify use.');
    const used=read({childData:claimedChild,rootData:done(peerResult)}).row;
    assert.equal(used.verified_used,true);assert.equal(used.claimed_used,false);
    assert.equal(used.evidencePointer.verifiedUseTaskId,rootId);
    assert.equal(used.evidencePointer.verifiedExcerptSource,'child_result');
    assert.equal(read({childData:claimedChild,rootData:{status:'running',result:peerResult}}).row.verified_used,false);
    console.log('PASS revision: only the completed root reusing real peer output gets the child_result pointer.');
    for(const echo of [phrase.toUpperCase(),'apples cost exactly three dollars.']){
      const childData={startedAt:at(3),result:echo};
      const row=read({childData,rootData:done(phrase)}).row;
      assert.equal(row.claimed_used,false);assert.equal(row.verified_used,false);
      const withNote=read({childData,rootData:done(phrase),events:[note]}).row;
      assert.equal(withNote.claimed_used,true);assert.equal(withNote.verified_used,false);
      assert.equal(read({childData,events:[{...note,text:phrase}]}).row.claimed_used,false);
    }
    console.log('PASS revision: full and partial brief echoes are excluded; an explicit report still counts as claimed use.');
    const wrong=read({childData:{...claimedChild,assignee:'agent_other'},rootData:done(peerResult)}).row;
    assert.equal(wrong.misdelivered,true);assert.equal(wrong.verified_used,false);
    assert.equal(read({childData:{result:peerResult},rootData:done(peerResult)}).row.verified_used,false);
    assert.equal(read({childData:{startedAt:at(3),result:'short'},rootData:done('short')}).row.verified_used,false);
    console.log('PASS revision: misdelivered, unclaimed and non-distinctive output cannot verify use.');
  }
}
contributionCases().catch(e=>{console.error(e);process.exitCode=1;});
