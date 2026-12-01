// Connect Muse generator + per-user wake/notify scoping.
// Generator: the paste-ready alter-queue-watch install message renders the bot's own id, ships the
// built-in exclusion empty outside the legacy workspace, keeps the owner-held founder-notes
// exclusion for legacy, and carries prereq checks, dry-run-then-enable and the re-arm line.
// Per-user: a workspace owner's own signup email is an allowed wake target in their workspace; the
// env wake fallback and the bare owner-notify key apply to legacy only. In-memory store, no network.
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const src=fs.readFileSync(require('path').join(__dirname,'api/index.js'),'utf8')+'\nmodule.exports.t={renderMuseInstall,als,wsId,ownerEmailForWs,wakeEmailAllowedLive,wakeChannelFor,planTaskParts,attemptOwnerNotify,setJ,getJ,r,listAgents};';
const sends=[];
const ctx={require,module:{exports:{}},process:{env:{RESEND_API_KEY:'k',WAKE_EMAIL_FROM:'Alter <w@alter.test>',ALTER_EMAIL_ALLOWED_TO:'listed@wake.example',WAKE_MUSE_EMAIL:'royce@legacy.example',OWNER_NOTIFY_EMAILS:'{"wsT/owner":"yash@example.com","owner":"royce@legacy.example"}',ALTER_FANOUT:'1',ALTER_FANOUT_INSTINCT:'1'}},global:{},console,
 fetch:(u,o)=>{if(String(u).includes('resend.com')){sends.push(JSON.parse(o.body));return Promise.resolve({ok:true,status:200});}throw Error('NETWORK '+u);},setTimeout,clearTimeout,URL,AbortSignal,Buffer};
vm.runInNewContext(src,ctx);const f=ctx.module.exports.t;
const mkAgent=(id,name,providerId)=>f.setJ('fm:agent:'+id,{id,name,providerId,status:'active',paused:false,createdAt:'2026-12-01',limits:{perActionCents:10,dailyCents:50}}).then(()=>f.r(['SADD','fm:agents',id]));
(async()=>{
 // 1. Generator, non-legacy workspace: bot id filled, no Royce data, empty built-in exclusion.
 await f.als.run({ws:'wsT'},async()=>{
  const muse={id:'agent_yashmuse1',name:'Muse',providerId:'muse',status:'active'};
  const msg=f.renderMuseInstall(muse);
  assert.ok(msg.includes('agent_yashmuse1'),'bot id filled');
  assert.ok(!msg.includes('agent_a8e61fcbfe'),'no reference bot id');
  assert.ok(!msg.includes('task_ce579c6585'),'no founder-notes id outside legacy');
  assert.ok(!msg.includes('founder-notes'),'no founder-notes wording outside legacy');
  assert.ok(msg.includes('BUILTIN_EXCL=""'),'built-in exclusion ships empty');
  assert.ok(msg.includes('PREREQS')&&msg.includes('--dry-run')&&msg.includes('--recheck'),'prereqs, dry-run then enable, re-arm line');
  assert.ok(msg.includes('worker-prompt')&&msg.includes('muse-wake.sh'),'both files inline');
  assert.ok(!/%%[A-Z_]+%/.test(msg),'no placeholder left');
 });
 // 2. Generator, legacy workspace: the owner-held founder-notes exclusion stays baked in.
 await f.als.run({ws:'legacy'},async()=>{
  const msg=f.renderMuseInstall({id:'agent_a8e61fcbfe',name:'Muse',providerId:'muse',status:'active'});
  assert.ok(msg.includes('BUILTIN_EXCL="task_ce579c6585"'),'legacy keeps the held exclusion');
  assert.ok(msg.includes('founder-notes'),'legacy keeps the founder-notes note');
  assert.ok(!/%%[A-Z_]+%/.test(msg),'no placeholder left');
 });
 // 2b. The owner's production workspace (ws id verified live Dec 1) keeps the exclusion too.
 await f.als.run({ws:'wse0233c8740a7'},async()=>{
  const msg=f.renderMuseInstall({id:'agent_a8e61fcbfe',name:'Muse',providerId:'muse',status:'active'});
  assert.ok(msg.includes('BUILTIN_EXCL="task_ce579c6585"'),'owner prod ws keeps the held exclusion');
  assert.ok(msg.includes('founder-notes'),'owner prod ws keeps the founder-notes note');
 });
 // 3. Wake email allowlist: the workspace owner's own signup email is allowed in their workspace.
 await f.setJ('gl:ws:wsT',{email:'yash@example.com',createdAt:'2026-12-01'});
 await f.als.run({ws:'wsT'},async()=>{
  assert.equal(await f.ownerEmailForWs('wsT'),'yash@example.com');
  assert.ok(await f.wakeEmailAllowedLive('yash@example.com'),'owner email allowed in own ws');
  assert.ok(await f.wakeEmailAllowedLive('listed@wake.example'),'env-listed allowed anywhere');
  assert.ok(!(await f.wakeEmailAllowedLive('stranger@example.com')),'stranger not allowed');
 });
 // 4. Env wake fallback is legacy-only: another workspace's undeclared bot never pings the legacy inbox.
 const museNoWake=await f.getJ('fm:agent:none')||{id:'mnw',providerId:'muse',status:'active',paused:false};
 await f.als.run({ws:'wsT'},async()=>{assert.equal(await f.wakeChannelFor(museNoWake),null,'no env fallback outside legacy');});
 await f.als.run({ws:'legacy'},async()=>{assert.equal(await f.wakeChannelFor(museNoWake),'email','legacy keeps the env fallback');});
 // 5. Owner notify: per-workspace key wins; bare key is legacy-only.
 await f.als.run({ws:'wsT'},async()=>{
  const t={id:'task_nt1',title:'Job one',createdBy:'owner',assignee:'agent_yashmuse1',status:'done',createdAt:'2026-12-01'};
  await f.setJ('fm:task:'+t.id,t);
  await f.attemptOwnerNotify(t,'done');
  const sent=sends[sends.length-1];
  assert.ok(sent&&sent.to[0]==='yash@example.com','ws-prefixed key routes to that workspace owner');
 });
 const n0=sends.length;
 await f.als.run({ws:'wsOther'},async()=>{
  const t={id:'task_nt2',title:'Job two',createdBy:'owner',assignee:'x',status:'done',createdAt:'2026-12-01'};
  await f.setJ('fm:task:'+t.id,t);
  await f.attemptOwnerNotify(t,'done');
  assert.equal(sends.length,n0,'no bare-key fallback for a workspace without its own entry');
  const stored=await f.getJ('fm:task:task_nt2');
  assert.equal(stored.ownerNotify.status,'disabled','settled silently');
 });
 await f.als.run({ws:'legacy'},async()=>{
  const t={id:'task_nt3',title:'Job three',createdBy:'owner',assignee:'x',status:'done',createdAt:'2026-12-01'};
  await f.setJ('fm:task:'+t.id,t);
  await f.attemptOwnerNotify(t,'done');
  const sent=sends[sends.length-1];
  assert.ok(sent&&sent.to[0]==='royce@legacy.example','legacy bare key still works');
 });
 // 6. Fan-out: a trailing "then combine ..." clause no longer forces sequential routing.
 await f.als.run({ws:'legacy'},async()=>{
  await mkAgent('i','Instinct','instinct');await mkAgent('m','Muse','muse');await mkAgent('g','Grok Bot','grok');
  const p=await f.planTaskParts({title:'Muse, Grok and Instinct all work on this together: find the 5 best Boston-area startups, each from your own angle (Muse on messaging, Grok on market and competitors, Instinct on demo readiness), then combine into one ranked list with a one-line pitch each.'});
  assert.equal(p.method,'fan-out','combine clause stripped: parallel fan-out');
  assert.equal(p.parts.length,4);assert.ok(p.parts[3].afterParallel,'combining part added');
  const seq=await f.planTaskParts({title:'research the market; then draft the email'});
  assert.equal(seq.method,'explicit-steps','a real then-step still routes sequential');
 });
 console.log('PASS muse install generator + per-user wake/notify scoping + fan-out combine clause');
})().catch(e=>{console.error(e);process.exit(1)});
