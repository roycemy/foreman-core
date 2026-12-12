'use strict';
const $=id=>document.getElementById(id);
const seats=[['Claude Duet','CD',/duet|claude/i],['Dots / ChatGPT','DT',/openai|chatgpt|\bdots?\b/i],['Muse','MU',/muse/i],['Grok Bot','GB',/grok/i]];
const selected=new Set(), excluded=new Set(), muted=new Set(), logged=new Set(), known=new Set();
let snap=null, history=[], speaking=null, queue=[], approval=null, busy=false, localStop=false, first=true, mic=null, hearing=false, lastAudioAbort=0, initializedRoom=false, sourceJob=null;
const urlJob=new URLSearchParams(location.search).get('job');
const sayNotice=x=>{$('notice').textContent=x;};
const add=(tag,text,parent,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;parent?.append(n);return n;};
const json=async(path='',b)=>{const o=await fetch('/api/voice-room'+path,b===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b),cache:'no-store'});let j;try{j=await o.json();}catch{j={error:'Lab service unavailable'};}if(!o.ok)throw Object.assign(new Error(j.message||j.error||'Lab request failed'),{data:j,status:o.status});return j;};
function line(who,text,job){
  const list=$('messages'), article=add('article','',list,'message');
  add('strong',who,article);add('p',text,article);
  if(job){
    if(job.from)add('small','Proposed from '+job.from.botName+'’s turn · approved by owner',article);
    for(const evidence of job.use||[])add('p',(evidence.status==='quote_present_in_both'?'Quote found in both results: ':'Bot-reported use, not verified: ')+evidence.quote,article,'hint');
    const suggest=add('button','Prepare handoff from this reply',article,'secondary');
    suggest.onclick=()=>showPlan(job.id);
    const a=add('a',job.linkKind==='duet_reported'?'Open bot-reported Duet task':'Open Alter result · native task link unavailable',article);a.href=job.link;if(job.linkKind==='duet_reported'){a.target='_blank';a.rel='noopener noreferrer';}}
  list.scrollTop=list.scrollHeight;
}
function statusFor(bot){
  if(!bot?.available)return 'Not available in Lab';
  if(speaking?.botId===bot.id)return 'Speaking';
  const j=[...(snap?.jobs||[])].reverse().find(o=>o.botId===bot.id&&!['done','failed','stopped','canceled'].includes(o.status));
  if(j?.status==='running')return j.kind==='work'?'Working':'Thinking';
  if(j)return j.status==='queued'?'Waiting for pickup':j.status;
  return selected.has(bot.id)&&snap?.room&&!snap.stopped?'Listening · on Go':'Not invited';
}
const botFor=pattern=>snap?.agents.find(a=>pattern.test(a.name+' '+a.provider));
function draw(){
  const root=$('seats');root.replaceChildren();
  if(snap?.room&&!initializedRoom){initializedRoom=true;for(const [, ,pattern] of seats){const a=botFor(pattern);if(a?.available&&!excluded.has(a.id))selected.add(a.id);}}
  for(const [name,avatar,pattern] of seats){
    const a=botFor(pattern), tile=add('article','',root,'seat');tile.dataset.speaking=String(!!a&&speaking?.botId===a.id);
    const top=add('div','',tile,'seat-head');add('span',avatar,top,'avatar');add('span',statusFor(a),top,'seat-state');
    add('strong',a?.name||name,tile);
    const ctl=add('div','',tile,'seat-controls'), invite=add('button',a&&selected.has(a.id)?'Invited':'Invite',ctl,'secondary');
    invite.disabled=!a?.available;invite.setAttribute('aria-pressed',String(!!a&&selected.has(a.id)));invite.onclick=()=>{if(selected.delete(a.id))excluded.add(a.id);else{selected.add(a.id);excluded.delete(a.id);}draw();};
    const mute=add('button',a&&muted.has(a.id)?'Unmute':'Mute',ctl,'secondary');mute.disabled=!a?.available;mute.setAttribute('aria-pressed',String(!!a&&muted.has(a.id)));mute.onclick=()=>{if(!muted.delete(a.id)){muted.add(a.id);if(speaking?.botId===a.id)interrupt();}draw();};
  }
  const live=!!snap?.room&&!snap.stopped&&!localStop;
  $('start').disabled=!snap||live||busy;
  $('stop').disabled=!snap?.room;
  $('go').disabled=!live||busy||!selected.size;$('plan').disabled=!live||busy||!selected.size;
  $('execute').disabled=!live||busy;
  if(snap)$('limits').textContent=snap.usage.turns+'/'+snap.limits.turns+' turns · '+snap.usage.jobs+'/'+snap.limits.jobs+' jobs today (UTC)';
}
function ingest(s){
  snap=s;
  if(first&&s.transcript){history=[s.transcript];line('Resumed room',s.transcript);}
  for(const j of s.jobs){
    for(const e of j.events){const k=j.id+e.kind;if(logged.has(k))continue;logged.add(k);add('li',e.at+' · '+e.kind+' · '+e.botId+' · '+e.messageId,$('timings'));}
    if(j.status==='done'&&!known.has(j.id)){
      known.add(j.id);const text=j.result||'(No result text)';
      line(j.botName,text,j);const msg=j.botName+': '+text;if(!first||!s.transcript?.includes(msg))history.push(msg);
      if(!first&&!s.stopped&&!localStop&&!muted.has(j.botId))queue.push(j);
    }else if(j.status==='failed'&&!known.has(j.id)){known.add(j.id);line(j.botName,j.result||'Job failed or stopped.',j);}
    if(j.kind==='work'&&!['done','failed'].includes(j.status)){
      let el=document.getElementById('card-'+j.id);
      if(!el){el=add('article','',$('messages'),'message');el.id='card-'+j.id;add('strong','Handoff to '+j.botName,el);add('p','',el);const a=add('a','Open Alter job',el);a.href=j.linkKind==='alter'?j.link:'/voice-room/?job='+j.id;}
      el.querySelector('p').textContent=j.status.replace(/^queued$/,'Queued · waiting for the bot');
    }else document.getElementById('card-'+j.id)?.remove();
  }
  first=false;draw();playNext();
}
function playNext(){
  if(!('speechSynthesis' in window)||speaking||hearing||localStop||snap?.stopped||Date.now()-lastAudioAbort<600)return;
  while(queue.length&&muted.has(queue[0].botId))queue.shift();
  const j=queue.shift();if(!j)return;
  const all=speechSynthesis.getVoices().filter(v=>/^en[-_]/i.test(v.lang));const slot=seats.findIndex(([, ,r])=>r.test(j.botName));const n=Math.max(0,slot);
  const u=new SpeechSynthesisUtterance(j.kind==='work'?j.botName+' finished. '+j.result.slice(0,300):j.result.slice(0,500));
  if(all.length)u.voice=all[n%all.length];u.pitch=[.92,1.04,1.13,.81][n];
  speaking=j;draw();
  const finish=played=>{if(speaking?.id!==j.id)return;speaking=null;draw();
    if(played)json('/spoken',{room:snap.room,job:j.id}).catch(()=>sayNotice('Playback finished; timing could not be saved.'));
    playNext();};
  u.onend=()=>finish(true);u.onerror=()=>finish(false);speechSynthesis.speak(u);
}
function interrupt(){const old=speaking;speaking=null;if(old)lastAudioAbort=Date.now();if('speechSynthesis' in window)speechSynthesis.cancel();draw();}
function micOff(){try{mic?.abort();}catch{}mic=null;hearing=false;$('mic').setAttribute('aria-pressed','false');$('mic').textContent='Turn mic on';$('mic-status').textContent='Off · typing is always available';}
$('mic').onclick=()=>{
  if(mic){micOff();return;}
  if(!snap?.room||snap.stopped||localStop){sayNotice('Start a room before turning on the microphone.');return;}
  const R=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!R){sayNotice('This browser does not support dictation. Type your message instead.');return;}
  interrupt();
  const m=new R();mic=m;m.continuous=true;m.interimResults=false;m.lang='en-US';hearing=true;
  $('mic').setAttribute('aria-pressed','true');$('mic').textContent='Turn mic off';$('mic-status').textContent='Listening · speech goes to the draft';
  m.onspeechstart=()=>interrupt();
  m.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal){
    const text=e.results[i][0].transcript.trim();
    if(/^go[.!]?$/i.test(text)){micOff();if(!$('handoff').hidden)$('handoff').requestSubmit();else $('compose').requestSubmit();}
    else $('draft').value=($('draft').value+' '+text).trim().slice(0,1200);
  }};
  m.onerror=()=>{micOff();sayNotice('Dictation stopped. Check microphone permission or type instead.');};m.onend=()=>{if(mic===m)micOff();};
  try{m.start();}catch{micOff();sayNotice('Could not start microphone.');}
};
async function pull(){
  if(busy)return;
  try{ingest(await json());if(!snap.room)sayNotice('Start a room to invite your Lab-connected assistants.');
    else if(snap.stopped)sayNotice('Room stopped. No new jobs will be sent.');
  }catch(e){if(!snap)sayNotice(e.status===401?'Sign into Alter Lab on this same domain, then reload.':'VoiceRoom is only enabled on its isolated Lab Preview.');}
}
$('start').onclick=async()=>{busy=true;draw();try{const s=await json('/new',{});history=[];known.clear();logged.clear();queue=[];approval=null;localStop=false;initializedRoom=false;$('messages').replaceChildren();$('timings').replaceChildren();$('draft').value='';$('handoff').hidden=true;ingest(s);sayNotice('Room ready. Invite seats, then approve the first message with Go.');}catch(e){sayNotice(e.message);}finally{busy=false;draw();}};
$('stop').onclick=async()=>{localStop=true;queue=[];micOff();interrupt();try{ingest(await json('/stop',{room:snap.room}));sayNotice('Room stopped. Queued and running Alter room jobs were closed.');}catch(e){if(e.data?.jobs)ingest(e.data);sayNotice('Audio stopped. Some Alter jobs may still be open. Select Stop room again to retry.');}};
async function dispatch(kind){
  if(busy||localStop||!snap?.room||snap.stopped)return;
  const text=$('draft').value.trim();
  const instruction=kind==='work'?$('brief').value.trim():'';
  const targets=kind==='work'?[$('target').value]:[...selected];
  const transcript=[...history,text?'Owner: '+text:'',kind==='work'?'Owner approved: '+instruction:''].filter(Boolean).join('\n');
  if((kind==='discuss'&&!text)||(kind==='work'&&!instruction)||!targets.length)return sayNotice('Add a message or an approved deliverable and select a bot.');
  if(transcript.length>snap.limits.chars)return sayNotice('This room reached Alter’s 4,000-character full-context limit. Stop and start a new room.');
  const pickedSource=kind==='work'?sourceJob:null;
  const key=JSON.stringify([kind,transcript,instruction,targets,pickedSource]);
  if(!approval||approval.key!==key)approval={key,id:crypto.randomUUID()};
  const req={room:snap.room,id:approval.id,approved:true,kind,transcript,instruction,botIds:targets,sourceJob:pickedSource};
  busy=true;micOff();interrupt();draw();
  try{const s=await json('/go',req);
    if(text){history.push('Owner: '+text);line('You',text);}
    if(kind==='work'){sourceJob=null;history.push('Owner approved: '+instruction);line('You approved',instruction);$('handoff').hidden=true;}
    $('draft').value='';approval=null;ingest(s);sayNotice(kind==='work'?'Handoff queued. Waiting for the real assistant to claim it.':'Sent through Alter. A reply only appears after the real bot completes its turn.');
  }catch(e){sayNotice(e.message+' · No successful dispatch confirmed. Retry Go with the same draft.');}
  finally{busy=false;draw();playNext();}
}
$('compose').onsubmit=e=>{e.preventDefault();dispatch('discuss');};
function showPlan(source=null){if(!snap?.room||snap.stopped||localStop)return;sourceJob=source;$('target').replaceChildren();for(const bot of snap.agents.filter(a=>selected.has(a.id)&&a.available)){const o=add('option',bot.name,$('target'));o.value=bot.id;}$('handoff').hidden=false;$('brief').focus();}
$('plan').onclick=()=>showPlan();
$('cancel-plan').onclick=()=>{sourceJob=null;$('handoff').hidden=true;};
$('handoff').onsubmit=e=>{e.preventDefault();dispatch('work');};
$('export').onclick=()=>{const jobs=(snap?.jobs||[]).map(({id,botId,botName,kind,from,approvedAt,instruction,use,status,events})=>({id,botId,botName,kind,from,approvedAt,instruction,use,status,events}));const log={schema:'voice-room-trace-v1',room:snap?.room,jobs};const link=document.createElement('a');const url=URL.createObjectURL(new Blob([JSON.stringify(log,null,2)],{type:'application/json'}));link.href=url;link.download='voice-room-timings.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),500);};
if(urlJob&&/^task_[a-f0-9]+$/i.test(urlJob)){const el=$('job-detail');el.hidden=false;json('/job/'+urlJob).then(j=>{el.textContent=j.title+' · '+j.status+'\n'+(j.result||'No result yet.');}).catch(()=>{el.textContent='This Alter result isn’t available in this Lab workspace.';});}
pull();setInterval(()=>{pull();playNext();},2200);
