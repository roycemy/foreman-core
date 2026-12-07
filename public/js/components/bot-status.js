/* Honest status (design pack v3). 'Working' ONLY when BB.runningTask(a) exists AND BB.signal(a)==='working'. Never inferred from presence.
   Check-in copy comes from the bot's real self-declared cadence (BB.pollSec, e.g. Grok's 5-min routine, Instinct's &poll=300).
   Muse is message-mode in core.js, so it says so. Anything without a declared cadence gets no promise at all. */
(function(){const BB=window.BB=window.BB||{};
/* the API sends connection.reason as raw codes; map them to the five plain reasons. Unknown -> session_expired (pack fallback). */
const RAW={session_expired:'session_expired',token_reused:'token_reused',refresh_replay:'token_reused',key_reuse_detected:'token_reused',second_caller:'token_reused',
 login_missing:'login_missing',persistent_grant_missing:'login_missing',grant_index_not_verified:'login_missing',
 revoked:'revoked',bot_revoked:'revoked',owner_workspace_reset:'revoked',agent_not_active:'revoked',key_replaced:'revoked',quiet:'quiet'};
BB.reconnectReason=a=>RAW[String((a&&a.connection&&a.connection.reason)||'')]||'session_expired';
const WHY={session_expired:'Its session expired',token_reused:'Its renewal token was used twice',login_missing:'Its saved login is missing',revoked:'Its access was revoked',quiet:'No check-in for over 30 min'};
const ago=iso=>{const m=Math.round((Date.now()-Date.parse(iso))/60000);return !Number.isFinite(m)?'never':m<1?'just now':m+' min ago'};
const first=n=>String(n||'It').split(/\s+/)[0];
BB.checkInWhy=function(a){const ps=BB.pollSec?BB.pollSec(a):0;
 if(ps&&a.instantWake)return first(a.name)+' has instant wake on; backup check every '+(BB.fmtEvery?BB.fmtEvery(ps):(ps<60?Math.round(ps)+' sec':Math.round(ps/60)+' min'));
 if(ps)return first(a.name)+' checks in about every '+(BB.fmtEvery?BB.fmtEvery(ps):(ps<60?Math.round(ps)+' sec':Math.round(ps/60)+' min'));
 if((a.providerId||'').toLowerCase()==='muse')return first(a.name)+' checks in when you message it';
 return '';};
/* Offline = connected on paper but silent 30+ min (Muse, hosted, revoked and not-yet-connected bots never count). */
/* A gateway-key bot is never 'Offline, re-paste': its key does not expire by silence. Idle and went-dark cover it (BB.gatewayIdle, BB.wentDark). */
BB.isOffline=a=>{if(!a||a.status!=='active'||a.hosted||!a.lastSeen||(a.connection&&a.connection.transport==='gateway'&&a.connection.polledAt!==undefined)||(a.providerId||'')==='muse'||(BB.isGhost&&BB.isGhost(a))||(BB.presence&&BB.presence(a)==='reconnect'))return false;return Date.now()-Date.parse(a.lastSeen)>=1800000;};
BB.honestStatus=function(a){const p=BB.presence?BB.presence(a):'connected';
 if(BB.isOffline(a))return{s:'reconnect',k:'offline',line:'Offline',why:'No check-in for '+ago(a.lastSeen).replace(' ago','')+'. One tap copies a fresh setup message.'};
 if(p==='reconnect')return{s:'reconnect',k:'offline',line:'Needs reconnect',why:WHY[BB.reconnectReason(a)]};
 if(a.paused||(BB.S&&BB.S.killed))return{s:'paused',k:'paused',line:'Paused',why:BB.S&&BB.S.killed?'Everything is paused':'You paused this bot'};
 const t=BB.runningTask&&BB.runningTask(a);
 /* same source as the job rows and the crew chip (task.stuck from the server): a stuck job is never shown as working or queued */
 if(t&&t.stuck)return{s:'stalled',k:'stalled',line:'Stalled · '+t.title,why:'No progress for '+(t.stuckMin||10)+' min. The job will release if the bot stays silent.'};
 if(t&&BB.signal&&BB.signal(a)!=='working')return{s:'queued',k:'queued',line:'Running · '+t.title,why:'Claimed it. No activity in the last minute.'};
 if(t&&BB.signal&&BB.signal(a)==='working')return{s:'working',k:'working',line:'Working · '+t.title,why:''};
 /* valid key, used, never checked in: say exactly that. Active = a call in the last 10 min; Idle = older. Neither means a worker is running. */
 const c=a.connection||{};if(c.transport==='gateway'&&c.status==='active'&&c.polledAt===null){const last=c.lastCallAt||a.lastSeen,recent=last&&Date.now()-Date.parse(last)<600000;return{s:'queued',k:'connected',line:(recent?'Active':'Idle')+' · last call '+(last?ago(last):'never'),why:'Its key works. Nothing checks in, so Alter can’t tell whether a worker is running.'};}
 const waiting=BB.tasks&&BB.tasks().some(x=>x.status==='queued'&&x.assignee===a.id),claimAge=a.lastClaimAt?Date.now()-Date.parse(a.lastClaimAt):Infinity;
 /* a bot that pings but never asks for work looks healthy and is not: say so */
 const why=waiting&&claimAge>600000?first(a.name)+' is checking in but has not asked for work ('+(a.lastClaimAt?'last '+ago(a.lastClaimAt):'never')+'). Jobs are waiting.':BB.checkInWhy(a);
 return waiting?{s:'queued',k:'queued',line:'Queued · last check-in '+(a.lastSeen?ago(a.lastSeen):'never'),why}:{s:'queued',k:'connected',line:'Connected · last check-in '+(a.lastSeen?ago(a.lastSeen):'never'),why};};
BB.statusHTML=(a,st)=>{st=st||BB.honestStatus(a);const e=BB.esc||(x=>x);return `<div class="bst" data-s="${st.s}" data-k="${st.k||st.s}"><i class="bst-dot" aria-hidden="true"></i><div class="bst-t"><b>${e(a.name)}</b><span class="bst-line">${e(st.line)}</span>${st.why?`<span class="bst-why">${e(st.why)}</span>`:''}</div></div>`};
/* one-line chip for compact rows (phone team list): same dot and line as the roster */
BB.statusChip=a=>{if(!BB.honestStatus||(BB.isGhost&&BB.isGhost(a))||(BB.presence&&BB.presence(a)==='revoked'))return '';const st=BB.honestStatus(a),e=BB.esc||(x=>x);return `<span class="bst bst-chip" data-s="${st.s}" data-k="${st.k||st.s}"><span class="bst-line"><i class="bst-dot" aria-hidden="true"></i>${e(st.line)}</span></span>`};
})();
