'use strict';
const {chromium}=require('playwright'),{createServer}=require('node:http'),{readFileSync}=require('node:fs'),assert=require('node:assert/strict');
const root=__dirname+'/public/voice-room/', fixture={agents:[{id:'agent_a',provider:'claude',name:'Claude Duet',available:true},{id:'agent_b',provider:'grok',name:'Grok Bot',available:true}],usage:{turns:0,jobs:0},limits:{turns:8,jobs:12,chars:4000},room:null,stopped:false,jobs:[]};let posts=0;
const server=createServer((req,res)=>{
  const files={'/voice-room/':['index.html','text/html'],'/voice-room/room.css':['room.css','text/css'],'/voice-room/room.js':['room.js','application/javascript']};
  if(files[req.url]){const [file,type]=files[req.url];res.setHeader('Content-Type',type);return res.end(readFileSync(root+file));}
  if(req.url.startsWith('/api/voice-room')){
    res.setHeader('Content-Type','application/json');if(req.url.endsWith('/new'))fixture.room='fixture-room';if(req.url.endsWith('/go')){posts++;fixture.jobs=[{kind:'work',botName:'Claude Duet',botId:'agent_a',id:'task_aaaa',status:'done',result:'Pricing memo drafted in this simulated test.',link:'/voice-room/?job=task_aaaa',linkKind:'alter',events:[]}];}if(req.url.endsWith('/stop'))fixture.stopped=true;
    return res.end(JSON.stringify(fixture));
  }
  res.statusCode=404;res.end();
});
(async()=>{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1100,height:840}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/voice-room/');
  await page.getByRole('button',{name:'Start room'}).click();
  await page.getByRole('button',{name:'Prepare handoff',exact:true}).click();
  await page.getByLabel('Assign to').selectOption('agent_a');
  await page.getByLabel('Approve this exact deliverable').fill('Draft a pricing memo');
  assert.equal(posts,0);
  await page.getByRole('button',{name:'Go · handoff'}).click();
  await page.getByRole('link',{name:'Open Alter result · native task link unavailable'}).waitFor();
  assert.equal(posts,1);
  await page.getByRole('button',{name:'Stop room'}).click();
  await page.getByText('Room stopped. Queued and running Alter room jobs were closed.').waitFor();
  assert.deepEqual(errors,[]);
  console.log('Browser smoke passed against simulated Alter: rendered seats, approval gate, result card and stop.');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
