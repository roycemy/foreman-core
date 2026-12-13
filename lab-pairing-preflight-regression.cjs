'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const api=path.join(__dirname,'api/index.js');
const env={VERCEL_ENV:'preview',ALTER_LAB_RESEARCH:'1',ALTER_LAB_JOB_WAKE:'0',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40)};
const cx={require:require('node:module').createRequire(api),module:{exports:{}},process:{env},global:{},console,URL,Buffer,setTimeout,clearTimeout,
 fetch(){throw Error('The preflight must not make a provider request');},__isolation:true};
cx.globalThis=cx;
vm.runInNewContext(fs.readFileSync(api,'utf8')+'\nlabResearchEnabled=()=>globalThis.__isolation; module.exports._store={setJ,getJ,sha};',cx);
const handler=cx.module.exports, {setJ,getJ,sha}=handler._store;
async function run(method,cookie){
 let out; const headers={};const res={code:200,setHeader(k,v){headers[k]=v;},status(c){this.code=c;return this;},json(body){out={code:this.code,body,headers};return this;},end(){}};
 await handler({method,url:'/api/lab-preflight',headers:{host:'lab.example',...(cookie?{cookie:'fm_sess='+cookie}:{})}},res);
 return JSON.parse(JSON.stringify(out));
}
(async()=>{
 const email='owner@lab.example'; await setJ('gl:user:'+sha(email),{id:'owner',email,ws:'ws_test'});
 await setJ('gl:sess:'+sha('mock-session'),{uid:'owner',email,ws:'ws_test'});
 assert.equal((await run('GET')).code,401);
 assert.equal((await run('POST','mock-session')).code,405);
 const ok=await run('GET','mock-session');
 assert.equal(ok.code,200);assert.equal(ok.headers['Cache-Control'],'no-store');
 assert.deepEqual(ok.body,{deploymentSha:'a'.repeat(40),isolation:'PASS',jobWakeDelivery:'blocked',pairingPreflight:'PASS'});
 assert.equal(await getJ('gl:ws:ws_test'),null,'read-only must not backfill owner record');
 env.ALTER_LAB_JOB_WAKE='1';
 assert.deepEqual((await run('GET','mock-session')).body,{...ok.body,jobWakeDelivery:'not_attested',pairingPreflight:'FAIL'});
 env.ALTER_LAB_JOB_WAKE='0';cx.__isolation=false;
 assert.deepEqual((await run('GET','mock-session')).body,{...ok.body,isolation:'FAIL',jobWakeDelivery:'not_attested',pairingPreflight:'FAIL'});
 cx.__isolation=true;env.VERCEL_GIT_COMMIT_SHA='bad-value';
 assert.deepEqual((await run('GET','mock-session')).body,{...ok.body,deploymentSha:null,pairingPreflight:'FAIL'});
 env.VERCEL_ENV='production';
 assert.equal((await run('GET','mock-session')).code,404);
 console.log('PASS Lab pairing preflight: owner session only, read-only, no-store, no secrets, wake-off gate, fail closed');
})().catch(e=>{console.error(e);process.exitCode=1;});
