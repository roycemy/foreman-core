// Instinct's registered wake inbox stayed pending forever on the prod workspace: ownerEmailForWs reads gl:ws:<ws>,
// a row written only at signup, and accounts that predate it never got one. getSession now backfills the row, so the
// owner's own signup email counts as an allowed wake target after their next page load - then the email wake flow
// (one test email, echo the code, instant only after) works unchanged. Royce, Dec 2: "wheres insta wake for instinct".
const fs=require('fs'),vm=require('vm'),assert=require('assert');
let src=fs.readFileSync(require('path').join(__dirname,'api/index.js'),'utf8');
src+='\nmodule.exports.t={maybeWakeBot,newTask,getJ,setJ,r,als,wakeTargetFrom,noteWakeTarget,noteWakeNonce,wakeChannelFor,wakeChannelForLive,ownerEmailForWs};';
const sends=[];
const ctx={require,module:{exports:{}},process:{env:{RESEND_API_KEY:'k',WAKE_EMAIL_FROM:'Alter <w@alter.test>',ALTER_EMAIL_ALLOWED_TO:''}},global:{},console,
 fetch:(u,o)=>{if(String(u).includes('resend.com')){sends.push(JSON.parse(o.body));return Promise.resolve({ok:true,status:200});}throw Error('NETWORK '+u);},setTimeout,clearTimeout,URL,AbortSignal,Buffer};
vm.runInNewContext(src,ctx);const f=ctx.module.exports.t;
(async()=>{await f.als.run({ws:'wse0233c8740a7'},async()=>{
 const me='roycemyers20@gmail.com';
 const i9={id:'i9',name:'Instinct',providerId:'instinct',status:'active',paused:false,createdAt:'2026-10-20',limits:{perActionCents:10,dailyCents:50}};
 await f.setJ('fm:agent:i9',i9);
 assert.equal(await f.ownerEmailForWs('wse0233c8740a7'),'','no owner row before the backfill');
 const w=f.wakeTargetFrom({wakeChannel:'email',wakeTarget:me});
 await f.noteWakeTarget(i9,w);
 let live=await f.getJ('fm:agent:i9');
 assert.equal(live.wake.pending,true,'owner email with no gl:ws row stays pending (the Dec 2 bug)');
 assert.equal(sends.length,0,'a pending target is never mailed');
 assert.equal(await f.wakeChannelForLive(live),null,'pending is not instant wake');
 // the backfill: getSession writes gl:ws:<ws> for an account that predates the row (asserted on source below; simulated here)
 await f.setJ('gl:ws:wse0233c8740a7',{email:me,createdAt:'2026-10-01',backfilledAt:'2026-12-02'});
 assert.equal(await f.ownerEmailForWs('wse0233c8740a7'),me,'owner email resolves after the backfill');
 await f.noteWakeTarget(i9,w);
 live=await f.getJ('fm:agent:i9');
 assert.equal(live.wake.pending,false,'re-declared after the backfill: not pending');
 assert.equal(sends.length,1,'exactly one test email');assert.ok(sends[0].subject.startsWith('Alter: wake test'));
 assert.deepEqual(sends[0].to,[me]);
 assert.equal(await f.wakeChannelForLive(live),'email','non-grok bot: registered owner inbox is instant wake once mailed');
 const code=live.wake.nonce;assert.ok(code&&sends[0].text.includes(code));
 await f.noteWakeNonce(live,{wakeNonce:code});live=await f.getJ('fm:agent:i9');
 assert.ok(live.wake.verified,'code echo verifies the leg');
 // and a queued job mails the owner inbox with no task details
 const t=await f.newTask({title:'Secret Q4 plan',assignee:'i9'});
 const m=sends[sends.length-1];assert.deepEqual(m.to,[me]);assert.ok(m.subject.startsWith('Alter: job waiting for'));assert.ok(!JSON.stringify(m).includes('Secret Q4'),'no task details in the wake mail');
 // the getSession backfill itself
 const srv=fs.readFileSync(require('path').join(__dirname,'api/index.js'),'utf8');
 const gs=srv.slice(srv.indexOf('async function getSession'),srv.indexOf('async function getSession')+900);
 assert(gs.includes("const wk='gl:ws:'+sess.ws")&&gs.includes('backfilledAt'),'getSession backfills gl:ws:<ws> from the validated session');
 assert(gs.indexOf("if(!(u&&u.id===sess.uid&&u.ws===sess.ws))return null")<gs.indexOf("const wk='gl:ws:'"),'backfill only for a fully validated session');
 console.log('PASS wake-owner-backfill: owner signup email becomes an allowed wake target after the next page load; test email + code echo unchanged');
})})().catch(e=>{console.error(e);process.exit(1)});
