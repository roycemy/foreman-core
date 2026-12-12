'use strict';
// Research runner for the existing Alter queue. No provider API or subscription management.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { parseArgs } = require('node:util');
const FIXTURE = Object.freeze({ id: 'pricing-compare', version: 1, input: 'Fixture prices (not current market prices): Zapier Professional $19.99/mo, Make Core $10.59/mo. Produce a three-sentence comparison giving both prices, the difference and what billing assumption is unknown.' });
const TERMINAL = new Set(['done','failed','dismissed']);
const now = () => new Date().toISOString();
const muse = bot => /muse/i.test([bot.provider,bot.name,bot.providerId].join(' '));
const hash = x => crypto.createHash('sha256').update(x).digest('hex');
function checkConfig(e) {
  const u = new URL(e.LAB_BASE || 'https://invalid.invalid');
  if (u.protocol !== 'https:' || !u.hostname.endsWith('.vercel.app') || u.username || u.password || u.pathname !== '/' || u.search || u.hash) throw Error('Set LAB_BASE to the exact HTTPS Vercel Lab preview origin.');
  if (e.LAB_PREFLIGHT !== 'PASS' || !e.LAB_QA_KEY || e.LAB_QA_KEY === e.ALTER_QA_KEY) throw Error('Lab-only key and a passing preview preflight are required.');
  if (!/^[a-f0-9]{40}$/i.test(e.LAB_DEPLOYMENT_SHA || '')) throw Error('Set LAB_DEPLOYMENT_SHA to the full expected preview commit.');
  return u.origin;
}
function conditionArgs(v) {
  if (!['solo','independent','collaborative'].includes(v.condition)) throw Error('Choose --condition solo|independent|collaborative.');
  const required = v.condition === 'solo' ? 1 : 2;
  if (!v.bot || (required === 2 && (!v.peer || v.peer.toLowerCase() === v.bot.toLowerCase()))) throw Error('Choose a lead --bot and, if needed, a different --peer.');
  if (v.condition === 'collaborative' && !['ask','delegate'].includes(v.exchange)) throw Error('Choose --exchange ask|delegate.');
  const seconds = Number(v['deadline-s'] || 180);
  if (!Number.isInteger(seconds) || seconds < 15 || seconds > 1200) throw Error('Deadline must be 15–1200 seconds.');
  return {required,seconds};
}
function createCapture(safeWrite, run) {
  const seen = new Set(), tasks = new Map(), handoffs = new Map(), reports = new Map();
  const lastContribution = new Map();
  // Use the same raw excerpt limit as citation locating.
  const maxExcerpt = 1000;
  const normalize = text => String(text || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(x?[0-9a-f]+);/gi, (m,n)=>{
      const hex=n[0].toLowerCase()==='x', code=parseInt(hex?n.slice(1):n,hex?16:10);
      return code>=32&&code<=0x10ffff?String.fromCodePoint(code):' ';
    })
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/gi, (m,n)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[n.toLowerCase()])
    .replace(/\s+/g, ' ').trim().toLowerCase();
  function add(e) {
    if(seen.has(e.id))return;
    seen.add(e.id); safeWrite({runId:run, observedAt:now(), ...e});
  }
  function ingest(snapshot) {
    if(!Array.isArray(snapshot?.tasks)||!Array.isArray(snapshot?.events))throw Error('Trace payload malformed.');
    for(const t of snapshot.tasks)tasks.set(t.id,t);
    for(const e of snapshot.events){
      // Preserve the original recipient, not the child record's potentially reassigned bot.
      if(e.type==='handoff'&&e.taskId&&e.childTaskId&&e.toAgentId){
        const key=e.taskId+':'+e.childTaskId;
        if(!handoffs.has(key))handoffs.set(key,e);
      }
      if(e.type==='reported'&&e.taskId&&e.agentId&&e.id){
        const notes=reports.get(e.taskId)||new Map();
        notes.set(e.id,e); reports.set(e.taskId,notes);
      }
    }
    for(const t of snapshot.tasks){
      const root=tasks.get(t.parentId);
      const handoff=root&&!root.parentId?handoffs.get(root.id+':'+t.id):null;
      // The Lab policy pins one peer in the owner's root brief. This remains available if the handoff event ages out.
      const peer=root&&root.childId===t.id?String(root.brief||'').match(/^Lab peer: (agent_[a-z0-9]+); exchange: (ask|delegate)$/mi)?.[1]:null;
      const to=handoff?.toAgentId||peer||null;
      const actualAssignee=t.assignee||null;
      const misdelivered=!!(to&&actualAssignee&&actualAssignee!==to);
      const intended=!!(to&&actualAssignee===to);
      const isChild=!!(t.parentId&&root&&!root.parentId);
      const queued=!!(isChild&&intended&&t.createdAt);
      const claimed=!!(isChild&&intended&&t.startedAt);
      if(isChild){
        const contributionId='brief:'+t.id;
        const brief=normalize(t.brief);
        const raw=t.result||'';
        const result=normalize(raw);
        const echoesBrief=!!result&&brief.includes(result);
        const namesId=text=>text.split(/[^a-z0-9_:]+/).includes(contributionId.toLowerCase());
        const namesBrief=text=>(t.brief||'').length<=maxExcerpt&&brief.length>=10&&text.includes(brief);
        const note=[...(reports.get(t.id)?.values()||[])].find(e=>{
          if(e.agentId!==to)return false;
          const text=normalize(e.text);
          return namesId(text)||(!echoesBrief&&namesBrief(text));
        });
        const childResult=!!(intended&&!echoesBrief&&(namesId(result)||namesBrief(result)));
        const claimed_used=!!(note||childResult);
        // Use the entire retained child result as the excerpt. Never select a matching prefix.
        const verified_used=!!(intended&&claimed&&!echoesBrief&&raw.length<=maxExcerpt&&result.length>=10
          &&root.status==='done'&&normalize(root.result).includes(result));
        const evidencePointer={childTaskId:t.id,handoffEventId:handoff?.id||null,
          intendedPeerTaskId:!handoff&&peer?root.id:null,claimedUseEventId:note?.id||null,claimedUseTaskId:childResult?t.id:null,
          verifiedUseTaskId:verified_used?root.id:null,verifiedExcerptSource:verified_used?'child_result':null};
        const row={schema:1,type:'contribution',taskId:t.id,parentId:root.id,from:handoff?.agentId||t.createdBy||null,to,
          contributionId,actualAssignee,queued,claimed,misdelivered,claimed_used,verified_used,evidencePointer};
        const state=JSON.stringify(row), previous=lastContribution.get(t.id);
        if(previous?.state!==state){
          const revision=(previous?.revision||0)+1;
          lastContribution.set(t.id,{state,revision});
          add({id:'contribution:'+t.id+':'+revision,at:now(),...row});
        }
      }
      if(t.parentId&&t.brief)add({id:'brief:'+t.id,source:'task_record',at:t.createdAt,type:/^QA Lab ask:/i.test(t.title)?'ask':'delegate',taskId:t.id,parentId:t.parentId,from:t.createdBy,to:t.assignee,content:t.brief,context:t.context});
      // Keep the legacy offer/claim records, but emit no child delivery stamp without evidence of the intended recipient.
      const claimAt=!t.parentId||claimed?t.startedAt:null;
      const queuedAt=t.parentId?(queued?t.createdAt:null):t.createdAt;
      for(const [type,at] of [['offer',t.assignedAt||t.createdAt],['queued',queuedAt],['claim',claimAt],['claimed',claimAt],['finished',t.finishedAt]]){
        if(at)add({id:type+':'+t.id+':'+at,source:'task_record',at,type,taskId:t.id,parentId:t.parentId,to:t.assignee,status:type==='finished'?t.status:undefined,content:type==='finished'?t.result:undefined});
      }
    }
    for(const e of snapshot.events){
      add({...e,source:'alter_event'});
      if(e.id&&e.type==='wake_sent'&&e.taskId&&e.at&&['email','webhook','cursor-webhook'].includes(e.channel)&&tasks.has(e.taskId)){
        add({id:'relay_accepted:'+e.id,source:'alter_event',type:'relay_accepted',at:e.at,taskId:e.taskId,
          parentId:tasks.get(e.taskId).parentId||null,to:e.agentId||null,channel:e.channel,wakeId:e.wakeId||null,evidencePointer:e.id});
      }
    }
  }
  return {add,ingest,tasks};
}
async function main(argv=process.argv.slice(2),e=process.env,request=fetch){
  const {values:v}=parseArgs({args:argv,options:{condition:{type:'string'},bot:{type:'string'},peer:{type:'string'},exchange:{type:'string'},'deadline-s':{type:'string'},out:{type:'string'},verdict:{type:'string'},score:{type:'string'},note:{type:'string'}}});
  if(v.verdict){
    if(!v.out||!['accept','redo'].includes(v.verdict)||!/^[0-5]$/.test(v.score||''))throw Error('Provide --out <run directory> --verdict accept|redo --score 0..5.');
    const run=JSON.parse(fs.readFileSync(path.join(v.out,'run.json'),'utf8'));
    fs.appendFileSync(path.join(v.out,'evaluations.jsonl'),JSON.stringify({schema:1,runId:run.runId,at:now(),verdict:v.verdict,score:Number(v.score),note:v.note||''})+'\n',{mode:0o600});
    return;
  }
  const {required,seconds}=conditionArgs(v),base=checkConfig(e);
  const headers={'x-alter-qa':e.LAB_QA_KEY,Origin:base,'Content-Type':'application/json'};
  if(e.LAB_BYPASS_TOKEN)headers['x-vercel-protection-bypass']=e.LAB_BYPASS_TOKEN;
  async function api(route,opts={}){
    const response=await request(base+'/api/'+route,{...opts,headers,redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw Error(route.split('?')[0]+' returned HTTP '+response.status);
    return response.json();
  }
  const access=await api('qa-lab-trace');
  if(access.schema!==1||access.deploymentSha!==e.LAB_DEPLOYMENT_SHA)throw Error('Preview isolation or commit could not be confirmed.');
  const roster=await api('qa-status');
  const select=name=>(roster.agents||[]).find(b=>b.name?.toLowerCase()===name.toLowerCase()&&b.status==='active'&&!b.paused);
  const bots=[select(v.bot),...(required===2?[select(v.peer)]:[])];
  if(bots.some(b=>!b||muse(b)))throw Error('Use active, non-Muse Lab identities only.');
  if(required===2&&(!bots[0].provider||!bots[1].provider||bots[0].provider===bots[1].provider))throw Error('The two active Lab bots must report different providers.');
  const run='lab'+crypto.randomBytes(10).toString('hex');
  const dir=v.out||path.join('.alter-lab',run);
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const log=path.join(dir,'events.jsonl'), meta=path.join(dir,'run.json');
  const record={schema:1,runId:run,kind:'live',fixture:FIXTURE,fixtureSha256:hash(JSON.stringify(FIXTURE)),condition:v.condition,exchange:v.condition==='collaborative'?v.exchange:null,deploymentSha:access.deploymentSha,deadlineSeconds:seconds,startedAt:now(),bots:bots.map(({id,name,provider})=>({id,name,provider,model:null})),roots:[],status:'started',manualStarts:'operator may open turns; not automatically counted',usage:null};
  fs.writeFileSync(meta,JSON.stringify(record,null,2),{flag:'wx',mode:0o600});
  const cap=createCapture(row=>fs.appendFileSync(log,JSON.stringify(row)+'\n',{mode:0o600}),run);
  const start=Date.now(), deadline=start+seconds*1000;
  try {
    const leads=v.condition==='independent'?bots:[bots[0]];
    const jobs=await Promise.allSettled(leads.map(async (b,i)=>{
      const brief=['Lab fixture. No outside actions; return only text in Alter.',FIXTURE.input];
      if(v.condition==='collaborative'){
        brief.push('Lab peer: '+bots[1].id+'; exchange: '+v.exchange);
        brief.push('You must initiate one '+v.exchange+' through the existing work.handoff gateway with to set to the exact Lab peer ID. '+(v.exchange==='ask'?'Ask the peer to independently verify the arithmetic and state any unknown assumption.':'Delegate verifying the arithmetic and unknown billing assumption as a work product.')+' Read the returned child result through the task gateway, then finish your own answer naming what it changed. Do not use an outside channel or ask the owner to relay content. If the child misses the deadline, report it as missing.');
      }
      const j=await api('tasks',{method:'POST',body:JSON.stringify({title:'QA Lab '+run+': '+FIXTURE.id,brief:brief.join('\n'),assignee:b.id,clientRef:run+'_'+i})});
      if(!j.task?.id||j.task.assignee!==b.id)throw Error('Submission did not confirm the expected assignee.');
      record.roots.push(j.task.id);
      cap.add({id:'submitted:'+j.task.id,at:now(),type:'submitted',taskId:j.task.id,to:b.id});
      fs.writeFileSync(meta,JSON.stringify(record,null,2),{mode:0o600});
    }));
    if(jobs.some(j=>j.status==='rejected'))throw Error('One or more submissions failed; any confirmed roots are saved.');
    console.log('Lab run '+run+'; open turns for '+bots.map(b=>b.name).join(' and ')+'. Logs: '+dir);
    while(Date.now()<deadline){
      try{
        const snapshots=await Promise.all(record.roots.map(id=>api('qa-lab-trace?root='+encodeURIComponent(id))));
        for(const snapshot of snapshots){
          if(snapshot.deploymentSha!==record.deploymentSha)throw Error('Wrong deployment during collection.');
          cap.ingest(snapshot);
        }
        if(record.roots.every(id=>TERMINAL.has(cap.tasks.get(id)?.status)))break;
      }catch(err){
        cap.add({id:'read:'+crypto.randomUUID(),type:'read_error',at:now(),detail:err.name});
        if(err.message==='Wrong deployment during collection.')throw err;
      }
      await new Promise(resolve=>setTimeout(resolve,Math.min(2000,Math.max(0,deadline-Date.now()))));
    }
    const done=record.roots.every(id=>cap.tasks.get(id)?.status==='done');
    const root=cap.tasks.get(record.roots[0]),child=cap.tasks.get(root?.childId);
    const interactionReturned=!!(child?.parentId===root?.id&&child?.startedAt&&child?.status==='done'&&child?.result);
    record.status=done?(v.condition==='collaborative'&&!interactionReturned?'interaction_unverified':'completed'):(record.roots.every(id=>TERMINAL.has(cap.tasks.get(id)?.status))?'failed':'deadline');
    record.interactionReturned=v.condition==='collaborative'?interactionReturned:null;
    record.usedInFinal=null; // Owner/evaluator must judge incorporation. A bot asserting it is not proof.
  }catch(err){
    record.status='interrupted';throw err;
  }finally{
    record.observedAt=now();
    record.elapsedToLastObservationMs=Date.now()-start;
    const finished=record.roots.map(id=>Date.parse(cap.tasks.get(id)?.finishedAt));
    record.wallClockToRootCompletionMs=finished.length>0&&finished.every(Number.isFinite)?Math.max(...finished)-start:null;
    record.outputs=[...cap.tasks.values()].map(({id,parentId,assignee,result,resultTruncated,status,modelCostUsd,modelCostSource})=>({id,parentId,assignee,result,resultTruncated,status,reportedModelCostUsd:modelCostUsd,modelCostSource}));
    fs.writeFileSync(meta,JSON.stringify(record,null,2),{mode:0o600});
  }
  console.log(record.status+': '+dir);
  if(record.status!=='completed')process.exitCode=1;
}
module.exports={checkConfig,conditionArgs,createCapture,main,FIXTURE};
if(require.main===module)main().catch(err=>{console.error('Lab study stopped: '+err.message);process.exitCode=1;});

