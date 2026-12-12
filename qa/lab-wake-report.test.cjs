'use strict';
const assert=require('node:assert/strict'),{analyze}=require('./lab-wake-report.cjs');
const taskId='task_000012345678',botId='agent_abcad',wakeId='wake_0000000000000001';
const event=(type,at,other)=>({type,taskId,agentId:botId,at:'2026-12-12T00:00:'+at+'Z',...other});
const trace={schema:1,tasks:[{id:taskId,createdBy:'owner',assignee:botId,title:'Lab wake test 0011223344556677',createdAt:'2026-12-12T00:00:00Z',startedAt:'2026-12-12T00:00:06.500Z',status:'done',finishedAt:'2026-12-12T00:00:10Z'}],events:[
  event('wake_sent','01',{channel:'email',wakeId}),event('task_started','06.500',{wakeId})]};
const delivery={wakeId,jobId:taskId,botId,deliveredAt:'2026-12-12T00:00:05Z'};
const out=analyze(trace,{taskId,botId,delivery});
assert.equal(out.trigger,'matched_wake_id');assert.equal(out.queueToClaimMs,6500);assert.equal(out.providerDeliveryToClaimMs,1500);assert.equal(out.claimToCompletionMs,3500);
assert.equal(analyze(trace,{taskId,botId,delivery:{...delivery,wakeId:'different'}}).providerDeliveryToClaimMs,null);
assert.equal(analyze({...trace,events:[trace.events[0],event('task_started','06.500',{})]},{taskId,botId}).trigger,'unknown');
assert.equal(analyze({...trace,events:[...trace.events,event('task_started','07',{wakeId})]},{taskId,botId}).trigger,'unknown');
assert.throws(()=>analyze(trace,{taskId,botId:'agent_dead'}),/Not the selected/);
console.log('Wake measurement: matched ID, unknown trigger, duplicate claims, wrong bot, and separate latency metrics passed.');
