// Owner can mark a bot's email wake verified when proof happened outside the email code flow (surrogate hook acceptance).
const fs=require('fs'),vm=require('vm'),assert=require('assert');
let src=fs.readFileSync(require('path').join(__dirname,'api/index.js'),'utf8');
src+='\nmodule.exports.t={setOwnerWake,getJ,setJ,als,wakeChannelFor,wakeTargetFrom,noteWakeTarget};';
const sends=[];
const ctx={require,module:{exports:{}},process:{env:{RESEND_API_KEY:'k',WAKE_EMAIL_FROM:'Alter <w@alter.test>',ALTER_EMAIL_ALLOWED_TO:'muse@wake.example'}},global:{},console,
 fetch:(u,o)=>{if(String(u).includes('resend.com')){sends.push(JSON.parse(o.body));return Promise.resolve({ok:true,status:200});}throw Error('NETWORK '+u);},setTimeout,clearTimeout,URL,AbortSignal,Buffer};
vm.runInNewContext(src,ctx);const f=ctx.module.exports.t;
(async()=>{await f.als.run({ws:'t'},async()=>{
 const m={id:'m1',name:'Muse',providerId:'custom',status:'active',paused:false,createdAt:'2026-12-01',limits:{perActionCents:10,dailyCents:50}};
 await f.setJ('fm:agent:m1',m);
 await f.noteWakeTarget(m,f.wakeTargetFrom({wakeChannel:'email',wakeTarget:'muse@wake.example'}));
 let live=await f.getJ('fm:agent:m1');
 assert.ok(live.wake&&!live.wake.verified&&live.wake.nonce,'declared, unverified, code pending (plan warning predicate wakeUnproven is true here)');
 const res=await f.setOwnerWake('m1',{verify:true});
 assert.equal(res.status,200);assert.ok(res.body.verified);
 live=await f.getJ('fm:agent:m1');
 assert.ok(live.wake.verified&&!live.wake.nonce,'owner verify flips and clears the code (wakeUnproven false: plan warning gone)');
 const again=await f.setOwnerWake('m1',{verify:true});
 assert.equal(again.status,200);assert.ok(again.body.already,'idempotent');
 const w={id:'w1',name:'W',providerId:'custom',status:'active',paused:false,createdAt:'2026-12-01',limits:{perActionCents:10,dailyCents:50}};
 await f.setJ('fm:agent:w1',w);
 const miss=await f.setOwnerWake('w1',{verify:true});
 assert.equal(miss.status,400,'no wake at all -> 400');
 const dead=await f.setOwnerWake('nope',{verify:true});
 assert.equal(dead.status,404,'unknown bot -> 404');
});console.log('PASS owner wake verify: flips email wake, idempotent, rejects non-email');})().catch(e=>{console.error(e);process.exit(1)});
