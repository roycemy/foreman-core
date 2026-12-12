'use strict';
const parse=t=>typeof t==='string'?Date.parse(t):NaN;
const timing=(start,end)=>Number.isFinite(start)&&Number.isFinite(end)&&end>=start?end-start:null;
const WAKE_ID=/^(?:wake_)?[a-f0-9]{16,64}$/;
function analyze(trace,{taskId,botId,delivery}){
  if(!/^task_[a-f0-9]{8,32}$/.test(taskId||'')||!/^agent_[a-f0-9]+$/.test(botId||''))throw Error('Exact task and bot IDs required');
  if(trace?.schema!==1||!Array.isArray(trace.tasks)||!Array.isArray(trace.events))throw Error('Alter Lab trace required');
  const t=trace.tasks.find(x=>x.id===taskId);
  const fixture=!t?.parentId&&t?.createdBy==='owner'&&/^Lab wake test [a-f0-9]{16,40}$/.test(t?.title||'');
  // A Lab job wake (any job assigned to the Lab Grok bot) is marked labWakeJob by the trace route.
  if(!t||t.assignee!==botId||!(fixture||t.labWakeJob===true))throw Error('Not the selected owner-created Lab wake fixture or Lab job wake');
  const events=trace.events.filter(e=>e.taskId===taskId&&e.agentId===botId);
  const sends=events.filter(e=>e.type==='wake_sent'&&['email','webhook','cursor-webhook'].includes(e.channel));
  const claims=events.filter(e=>e.type==='task_started'||e.kind==='TASK_STARTED');
  const claim=claims.length===1?claims[0]:null;
  const matched=claim&&WAKE_ID.test(claim.wakeId||'')?sends.filter(e=>e.wakeId===claim.wakeId):[];
  const sent=matched.length===1?matched[0]:sends.length===1?sends[0]:null;
  const queued=parse(t.assignedAt||t.createdAt), picked=parse(claim?.at||t.startedAt), accepted=parse(sent?.at);
  const providerDelivered=sent?.channel==='email'&&WAKE_ID.test(sent?.wakeId||'')&&delivery?.wakeId===sent.wakeId&&delivery?.jobId===taskId&&delivery?.botId===botId?parse(delivery.deliveredAt):NaN;
  // Provider acceptance can be logged after arrival at the receiver, so use the true
  // provider-delivery timestamp when present and only report non-negative durations.
  const identified=matched.length===1&&timing(queued,accepted)!==null&&timing(queued,picked)!==null;
  return {taskId,botId,channel:sent?.channel||null,trigger:identified?'matched_wake_id':'unknown',
    wakeId:identified?claim.wakeId:null,claimEvents:claims.length,completed:t.status==='done'&&Number.isFinite(parse(t.finishedAt)),
    queueToProviderAcceptMs:timing(queued,accepted),queueToClaimMs:timing(queued,picked),
    providerDeliveryToClaimMs:timing(providerDelivered,picked),claimToCompletionMs:timing(picked,parse(t.finishedAt))};
}
module.exports={analyze};
if(require.main===module){
  try{const [path,taskId,botId,deliveryPath]=process.argv.slice(2);if(!path)throw Error('Usage: node qa/lab-wake-report.cjs trace.json task_id agent_id [provider-delivery.json]');
    const fs=require('node:fs'), read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
    console.log(JSON.stringify(analyze(read(path),{taskId,botId,delivery:deliveryPath?read(deliveryPath):null}),null,2));}
  catch(e){console.error(e.message);process.exitCode=1;}
}
