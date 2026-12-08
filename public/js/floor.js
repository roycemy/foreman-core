/* Black Box vNext · floor (A, H, I, J). Full bleed, no signs or labels: bots are just figures.
   Art: /hq/floor.svg environment + isometric props + per-bot figures, all in the floor's projection
   (viewBox 60 40 1320 750, iso K=5.2, origin 720,96). Placement is presentation only: every state comes from BB.S. */
(function () {
  'use strict';
  const BB = window.BB, $ = BB.$, esc = BB.esc;
  /* ---------- projection ---------- */
  const PJ = { K: 5.2, OX: 720, OY: 96, X0: 60, Y0: 40, W: 1320, H: 750 }, ASPECT = PJ.W / PJ.H;
  const W2P = (x, y) => [+(((PJ.OX + (x - y) * PJ.K) - PJ.X0) / PJ.W * 100).toFixed(2), +(((PJ.OY + (x + y) * PJ.K * .5) - PJ.Y0) / PJ.H * 100).toFixed(2)];
  const P2W = (px, py) => { const sx = px / 100 * PJ.W + PJ.X0, sy = py / 100 * PJ.H + PJ.Y0, d = (sx - PJ.OX) / PJ.K, s = 2 * (sy - PJ.OY) / PJ.K; return [(s + d) / 2, (s - d) / 2]; };
  /* ---------- rooms: backend keys stay ops/sales/marketing/finance/support/lounge; presentation maps to room types ---------- */
  const ROOMK = ['ops', 'sales', 'marketing', 'finance', 'support', 'lounge'];
  const BOXW = { finance: [4, 4, 42, 42], marketing: [50, 4, 116, 40], sales: [4, 50, 40, 116], ops: [50, 48, 82, 82], lounge: [88, 48, 116, 78] };
  BOXW.support = BOXW.sales; BOXW.call = [60, 85, 80, 102];
  const SEATW = { finance: [[12, 18.6], [26, 18.6], [12, 32.6], [26, 32.6]], marketing: [[60, 16.6], [74, 16.6], [88, 16.6], [60, 31.6]], sales: [[12, 64.6], [26, 64.6], [12, 80.6], [26, 80.6]], ops: [[58, 59.6], [72, 59.6], [58, 73.6], [72, 73.6]], lounge: [[95, 57.5], [100, 57.5], [95, 68], [100, 68]] };
  SEATW.support = SEATW.sales;
  const ROOM_TYPES = { studio: { name: 'Studio', props: ['easel', 'canvases', 'tripod'], verb: 'designing' }, library: { name: 'Library', props: ['bookcase', 'bookcase', 'armchair'], verb: 'reading' },
    workshop: { name: 'Workshop', props: ['bench', 'toolbox', 'crates'], verb: 'building' }, mailroom: { name: 'Mailroom', props: ['pigeonholes', 'parcels', 'cart'], verb: 'writing' }, meeting: { name: 'Meeting room', props: ['maptable', 'board', 'mugs'], verb: 'meeting' },
    lounge: { name: 'Lounge', props: ['records', 'mugs', 'beanbag'], verb: 'taking a break' },
    callcenter: { name: 'Call center', props: [], verb: 'with you' } };
  const ROOM_MAP = Object.assign({ finance: 'library', marketing: 'studio', sales: 'meeting', support: 'meeting', ops: 'workshop', lounge: 'lounge', call: 'callcenter' }, window.HQ_ROOMS || {});
  const typeOf = k => ROOM_TYPES[ROOM_MAP[k]] || ROOM_TYPES.workshop;
  BB.roomName = k => typeOf(k).name;
  BB.ROOMS = ['finance', 'marketing', 'sales', 'ops', 'lounge'];
  BB.roomOf = a => { const as = BB.agents(), i = Math.max(0, as.findIndex(x => x.id === a.id)); const r = a.visibleRoom || a.room; return ROOMK.includes(r) ? r : ROOMK[i % ROOMK.length]; };
  BB.homeRoomOf = a => { const as = BB.agents(), i = Math.max(0, as.findIndex(x => x.id === a.id)); return ROOMK.includes(a.room) ? a.room : ROOMK[i % ROOMK.length]; };
  const ARRIVALS = [[47, 104], [53, 108], [47, 112], [55, 114], [51, 100], [57, 110]].map(p => W2P(...p));
  /* island (b): doorway tray. Bots wait at its front edge. */
  const TRAY_SLOTS = [[94, 109.5], [102, 109.5], [111.5, 104]].map(p => W2P(...p));
  /* walk graph: rooms connect through their doors to corridor hubs */
  const NODES = { fin_in: [22, 36], fin_door: [22, 45], fin_in2: [36, 26], fin_door2: [46, 26], mkt_in: [80, 34], mkt_door: [80, 45], sal_in: [34, 62], sal_door: [46, 62], ops_in: [66, 77], ops_door: [66, 86], ops_in2: [77, 64], ops_door2: [86, 64], hub_w: [46, 45], hub_e: [86, 45], hub_s: [46, 86], hub_se: [86, 86], lng: [90, 62], isl: [88, 109], arr: [50, 96] };
  const EDGES = [['fin_in', 'fin_door'], ['fin_door', 'hub_w'], ['fin_in2', 'fin_door2'], ['fin_door2', 'hub_w'], ['mkt_in', 'mkt_door'], ['mkt_door', 'hub_w'], ['mkt_door', 'hub_e'], ['sal_in', 'sal_door'], ['sal_door', 'hub_w'], ['sal_door', 'hub_s'], ['ops_in', 'ops_door'], ['ops_door', 'hub_s'], ['ops_door', 'hub_se'], ['ops_in2', 'ops_door2'], ['ops_door2', 'hub_e'], ['ops_door2', 'hub_se'], ['hub_e', 'lng'], ['hub_se', 'lng'], ['hub_se', 'isl'], ['hub_s', 'isl'], ['hub_s', 'arr'], ['arr', 'isl']];
  const ENTRY = { finance: ['fin_in', 'fin_in2'], marketing: ['mkt_in'], sales: ['sal_in'], support: ['sal_in'], ops: ['ops_in', 'ops_in2'], lounge: ['lng'], island: ['isl'], arrivals: ['arr'] };
  const zoneOf = ([x, y]) => { for (const k of ['finance', 'marketing', 'sales', 'ops', 'lounge']) { const b = BOXW[k]; if (x >= b[0] - .5 && x <= b[2] + .5 && y >= b[1] - .5 && y <= b[3] + .5) return k; } if (x > 86 && y > 86) return 'island'; if (y > 92 && x < 64) return 'arrivals'; return null; };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const ADJ = {}; EDGES.forEach(([a, b]) => { (ADJ[a] = ADJ[a] || []).push(b); (ADJ[b] = ADJ[b] || []).push(a); });
  function route(from, to) {
    const zf = zoneOf(from), zt = zoneOf(to); if (zf && zf === zt) return [to];
    const near = p => Object.keys(NODES).filter(k => /hub|door|lng|isl|arr/.test(k)).sort((a, b) => dist(NODES[a], p) - dist(NODES[b], p))[0];
    const starts = zf ? ENTRY[zf] : [near(from)], ends = zt ? ENTRY[zt] : [near(to)];
    let best = null;
    for (const s of starts) for (const e of ends) {
      const D = {}, Pv = {}, Q = new Set(Object.keys(NODES)); Object.keys(NODES).forEach(k => D[k] = 1e9); D[s] = dist(from, NODES[s]);
      while (Q.size) { let u = null; Q.forEach(k => { if (u === null || D[k] < D[u]) u = k; }); Q.delete(u); if (u === e) break; (ADJ[u] || []).forEach(v => { const d = D[u] + dist(NODES[u], NODES[v]); if (d < D[v]) { D[v] = d; Pv[v] = u; } }); }
      const tot = D[e] + dist(NODES[e], to); if (!best || tot < best.t) { const path = []; let k = e; while (k) { path.unshift(NODES[k]); k = Pv[k]; } best = { t: tot, path }; }
    }
    return best ? [...best.path, to] : [to];
  }

  /* ---------- props: tiny isometric drawings in the floor projection (ported from round 2) ---------- */
const SLOTS={finance:[[37,10],[37,19],[33,31]],marketing:[[104,12],[112,19],[103,33]],sales:[[24,86],[31,93],[15,85]],ops:[[56,76],[67,76],[77,59]],lounge:[[101,65],[107,61],[93,75]]};
/* ---- props: tiny isometric drawings (same projection as the floor art) ---- */
const PP=(x,y,z)=>[PJ.OX+(x-y)*PJ.K,PJ.OY+(x+y)*PJ.K*.5-(z||0)*PJ.K];
const poly=(pts,fill,extra)=>'<polygon points="'+pts.map(p=>PP(...p).map(n=>n.toFixed(1)).join(',')).join(' ')+'" fill="'+fill+'"'+(extra||'')+'/>';
function box(x,y,z,w,d,h,c){return poly([[x,y+d,z],[x+w,y+d,z],[x+w,y+d,z+h],[x,y+d,z+h]],c[1])+poly([[x+w,y,z],[x+w,y+d,z],[x+w,y+d,z+h],[x+w,y,z+h]],c[2])+poly([[x,y,z+h],[x+w,y,z+h],[x+w,y+d,z+h],[x,y+d,z+h]],c[0])}
const shadow=(x,y,w,d)=>{const c=PP(x+w/2,y+d/2,0);return '<ellipse cx="'+c[0].toFixed(1)+'" cy="'+c[1].toFixed(1)+'" rx="'+((w+d)*PJ.K*.62).toFixed(1)+'" ry="'+((w+d)*PJ.K*.26).toFixed(1)+'" fill="#1A1A18" opacity=".12"/>'};
const C={wood:['#D9B98F','#B98F63','#A27B52'],dark:['#4A4845','#33322F','#2A2927'],porc:['#F7F5F0','#E1DCD1','#D2CCBF'],kraft:['#DDBE8E','#C49C66','#B08856'],steel:['#B7BDC2','#959CA3','#838A91'],teal:['#2E8580','#1F6F6B','#185B57'],cobalt:['#4673BC','#2F5DA8','#284F8F'],ochre:['#E2B457','#C99634','#B3842B'],plum:['#8A6A9A','#6B4C7A','#5C4069'],sage:['#8FAE86','#6F9166','#5E7F57'],soil:['#8A6A4E','#6E533C','#5E4733']};
const PROPS={
 bookcase:(x,y)=>{let s=box(x,y,0,2.2,6,9,C.wood);const cols=['#2F5DA8','#C99634','#1F6F6B','#6B4C7A','#F7F5F0','#4A4845'];for(let r=0;r<3;r++)for(let i=0;i<6;i++){const yy=y+.4+i*.92,zz=1+r*2.7,h=1.5+((i*7+r)%3)*.35;s+=poly([[x+2.21,yy,zz],[x+2.21,yy+.7,zz],[x+2.21,yy+.7,zz+h],[x+2.21,yy,zz+h]],cols[(i+r*2)%6])}return shadow(x,y,2.2,6)+s},
 armchair:(x,y)=>shadow(x,y,4.5,4.5)+box(x,y,0,4.5,4.5,1.8,C.teal)+box(x,y,1.8,1.2,4.5,2.8,C.teal)+box(x,y+3.6,1.8,4.5,.9,1.2,C.teal)+box(x+3.6,y-1.5,0,.4,.4,6.5,C.dark)+box(x+2.9,y-2.2,6.2,1.8,1.8,1.3,C.ochre)+'<circle class="pv-glow" cx="'+PP(x+3.8,y-1.3,6)[0].toFixed(1)+'" cy="'+PP(x+3.8,y-1.3,6)[1].toFixed(1)+'" r="16" fill="url(#pvLamp)"/>',
 easel:(x,y)=>{const a=PP(x,y+1,0),b=PP(x+1.6,y+1,0),t=PP(x+.8,y+1,8.5);return '<path d="M'+a+' L'+t+' L'+b+'" stroke="#A27B52" stroke-width="2" fill="none"/>'+poly([[x+.9,y-1.2,3],[x+.9,y+3.4,3],[x+.9,y+3.4,7.6],[x+.9,y-1.2,7.6]],'#FBFAF7',' stroke="#B98F63" stroke-width="1"')+poly([[x+.92,y-.2,4],[x+.92,y+1.4,4],[x+.92,y+1.8,6],[x+.92,y,6.4]],'#2F5DA8')+poly([[x+.92,y+1.6,4.4],[x+.92,y+2.9,4],[x+.92,y+2.6,5.6]],'#C99634')},
 canvases:(x,y)=>shadow(x,y,1,4)+box(x,y,0,.5,4,4.5,C.porc)+box(x+.7,y+.4,0,.5,3.5,3.8,['#F7F5F0','#6B4C7A','#5C4069'])+box(x+1.4,y+.8,0,.5,3,3.2,['#F7F5F0','#1F6F6B','#185B57']),
 tripod:(x,y)=>{const f=[PP(x-1,y,0),PP(x+1.2,y-.6,0),PP(x+.4,y+1.4,0)],t=PP(x,y,6);return f.map(p=>'<path d="M'+p+' L'+t+'" stroke="#33322F" stroke-width="1.6"/>').join('')+box(x-.8,y-.8,6,1.6,2.2,1.4,C.dark)+'<circle cx="'+PP(x+.82,y+.3,6.7)[0].toFixed(1)+'" cy="'+PP(x+.82,y+.3,6.7)[1].toFixed(1)+'" r="2.4" fill="#2F5DA8"/>'},
 bench:(x,y)=>shadow(x,y,9,3)+box(x,y,0,.5,.5,3.2,C.dark)+box(x+8.5,y+2.5,0,.5,.5,3.2,C.dark)+box(x,y,3.2,9,3,.7,C.wood)+box(x+1,y+.6,3.9,2,1.5,.8,C.ochre)+box(x+5,y+.8,3.9,1,1.2,1.6,C.steel)+box(x+6.6,y+.4,3.9,1.6,.9,.5,C.cobalt),
 toolbox:(x,y)=>shadow(x,y,4,2.4)+box(x,y,0,4,2.4,2,C.ochre)+box(x+1.4,y+.9,2,1.2,.6,.8,C.dark),
 crates:(x,y)=>shadow(x,y,5,5)+box(x,y,0,3,3,2.6,C.kraft)+box(x+2.6,y+1.6,0,2.4,2.4,2.2,C.kraft)+box(x+.4,y+.4,2.6,2.2,2.2,2,C.kraft),
 pigeonholes:(x,y)=>{let s=shadow(x,y,2,7)+box(x,y,0,2,7,7,C.wood);for(let r=0;r<3;r++)for(let i=0;i<4;i++){const yy=y+.4+i*1.65,zz=.8+r*2.1;s+=poly([[x+2.01,yy,zz],[x+2.01,yy+1.3,zz],[x+2.01,yy+1.3,zz+1.6],[x+2.01,yy,zz+1.6]],(i+r)%3===0?'#F7F5F0':'#7A5C3E')}return s},
 parcels:(x,y)=>shadow(x,y,5,4)+box(x,y,0,3,2.6,2,C.kraft)+box(x+.3,y+.3,2,2.2,2,1.6,C.kraft)+box(x+3.2,y+.6,0,1.8,2.8,1.4,['#F7F5F0','#E1DCD1','#D2CCBF'])+poly([[x+1.3,y,2],[x+1.7,y,2],[x+1.7,y+2.6,2],[x+1.3,y+2.6,2]],'#C99634'),
 cart:(x,y)=>shadow(x,y,4,3)+box(x,y,1,4,3,2,C.steel)+box(x+.5,y+.4,3,3,2.2,1.5,C.kraft)+['0,3','4,3','4,0'].map(v=>{const [a,b]=v.split(',').map(Number);const p=PP(x+a,y+b,.6);return '<circle cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="2.4" fill="#2A2927"/>'}).join(''),
 maptable:(x,y)=>shadow(x,y,7,5)+box(x+.4,y+.4,0,6.2,4.2,3,C.dark)+box(x,y,3,7,5,.5,['#E8E2D2','#C9BFA8','#B9AF98'])+poly([[x+1,y+1,3.52],[x+4,y+.8,3.52],[x+5.6,y+3.5,3.52],[x+2,y+4,3.52]],'#8FAE86')+'<circle cx="'+PP(x+4,y+2.4,3.6)[0].toFixed(1)+'" cy="'+PP(x+4,y+2.4,3.6)[1].toFixed(1)+'" r="2" fill="#C99634"/>',
 board:(x,y)=>box(x,y,0,.3,.3,6,C.dark)+box(x,y+5,0,.3,.3,6,C.dark)+poly([[x+.32,y-.4,2.6],[x+.32,y+5.7,2.6],[x+.32,y+5.7,7.2],[x+.32,y-.4,7.2]],'#FBFAF7',' stroke="#B9AF98"')+poly([[x+.34,y+.6,4.5],[x+.34,y+2.6,5.6],[x+.34,y+4.4,4.2]],'none',' stroke="#2F5DA8" stroke-width="1.4"'),
 flags:(x,y)=>[0,1.6,3.2].map((o,i)=>{const b=PP(x+o,y,0),t=PP(x+o,y,7);const col=['#2F5DA8','#C99634','#1F6F6B'][i];return '<path d="M'+b+' L'+t+'" stroke="#4A4845" stroke-width="1.3"/>'+poly([[x+o,y,7],[x+o,y-2.4,6.4],[x+o,y,5.6]],col)}).join(''),
 servers:(x,y)=>{let s=shadow(x,y,2.5,4)+box(x,y,0,2.5,4,8,C.dark);for(let r=0;r<5;r++){const p=PP(x+2.51,y+1+((r*3)%3)*.6,1.2+r*1.4);s+='<circle class="pv-led" style="animation-delay:'+(r*0.7)+'s" cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="1.3" fill="'+(r%2?'#7FD3A3':'#E2B457')+'"/>'}return s},
 flasks:(x,y)=>shadow(x,y,5,3)+box(x,y,2.8,5,3,.5,C.porc)+box(x+.3,y+.3,0,.4,.4,2.8,C.steel)+box(x+4.3,y+2.3,0,.4,.4,2.8,C.steel)+[[1,1,'#2F5DA8'],[2.6,1.4,'#1F6F6B'],[3.8,.8,'#C99634']].map(([a,b,c])=>{const p=PP(x+a,y+b,3.9);return '<circle cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="3" fill="'+c+'" opacity=".85"/><rect x="'+(p[0]-1).toFixed(1)+'" y="'+(p[1]-7).toFixed(1)+'" width="2" height="5" fill="#E1DCD1"/>'}).join(''),
 records:(x,y)=>shadow(x,y,4,3)+box(x,y,0,4,3,2.4,C.wood)+box(x+.4,y+.3,2.4,3.2,2.4,.4,C.dark)+(()=>{const p=PP(x+2,y+1.5,2.85);return '<ellipse class="pv-spin" cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" rx="7" ry="3.5" fill="#121212"/><ellipse cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" rx="2" ry="1" fill="#C99634"/>'})(),
 mugs:(x,y)=>shadow(x-1,y-1,3.6,3)+box(x-1,y-1,0,3.6,3,1.6,C.wood)+[[0,0],[1.6,.8]].map(([a,b])=>{const p=PP(x+a,y+b,1.6);return '<rect x="'+(p[0]-2.4).toFixed(1)+'" y="'+(p[1]-4).toFixed(1)+'" width="4.8" height="4.6" rx="1" fill="#F7F5F0" stroke="#D2CCBF" stroke-width=".6"/><path class="pv-steam" d="M'+p[0].toFixed(1)+' '+(p[1]-6).toFixed(1)+' q-2 -4 0 -7 q2 -3 0 -6" fill="none" stroke="#B9B9B2" stroke-width="1.1" stroke-linecap="round"/>'}).join(''),
 beanbag:(x,y)=>{const p=PP(x+1.8,y+1.8,0);return shadow(x,y,3.6,3.6)+'<ellipse cx="'+p[0].toFixed(1)+'" cy="'+(p[1]-5).toFixed(1)+'" rx="12" ry="8" fill="#C99634"/><ellipse cx="'+(p[0]-2).toFixed(1)+'" cy="'+(p[1]-8).toFixed(1)+'" rx="7" ry="3.5" fill="#E2B457"/>'},
 counter:(x,y)=>shadow(x,y,3,8)+box(x,y,0,3,8,4,C.wood)+box(x-.2,y-.2,4,3.4,8.4,.5,C.porc)+PROPS.bell(x+1.6,y+5.4),
 bell:(x,y)=>{const p=PP(x,y,4.6);return '<path d="M'+(p[0]-3.5).toFixed(1)+' '+p[1].toFixed(1)+' a3.5 3.5 0 0 1 7 0z" fill="#C99634"/><rect x="'+(p[0]-4.5).toFixed(1)+'" y="'+p[1].toFixed(1)+'" width="9" height="1.4" fill="#4A4845"/>'},
 planter:(x,y)=>{let s=shadow(x,y,6,3)+box(x,y,0,6,3,1.6,C.wood)+poly([[x,y,1.62],[x+6,y,1.62],[x+6,y+3,1.62],[x,y+3,1.62]],'#6E533C');for(let i=0;i<5;i++){const p=PP(x+.8+i*1.1,y+1.5,1.7);s+='<circle class="pv-sway" style="animation-delay:'+i*.6+'s" cx="'+p[0].toFixed(1)+'" cy="'+(p[1]-3).toFixed(1)+'" r="'+(2.6+(i%2))+'" fill="'+(i%2?'#6F9166':'#8FAE86')+'"/>'}return s},
 tree:(x,y)=>{const p=PP(x+1,y+1,0);return shadow(x,y,2,2)+box(x+.6,y+.6,0,.8,.8,4,C.wood)+'<circle class="pv-sway" cx="'+p[0].toFixed(1)+'" cy="'+(p[1]-30).toFixed(1)+'" r="11" fill="#6F9166"/><circle cx="'+(p[0]+5).toFixed(1)+'" cy="'+(p[1]-36).toFixed(1)+'" r="7" fill="#8FAE86"/>'},
 safe:(x,y)=>shadow(x,y,3.4,3.4)+box(x,y,0,3.4,3.4,4,C.steel)+(()=>{const p=PP(x+3.42,y+1.7,2);return '<circle cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="3.4" fill="#5E656B"/><circle cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="1.2" fill="#E2B457"/>'})()};
const FOOT={bookcase:[2.2,6],armchair:[4.5,4.5],easel:[1.6,4.6],canvases:[1.9,4],tripod:[2,2],bench:[9,3],toolbox:[4,2.4],crates:[5,5],pigeonholes:[2,7],parcels:[5,3.4],cart:[4,3],maptable:[7,5],board:[.4,6],flags:[3.2,1],servers:[2.5,4],flasks:[5,3],records:[4,3],mugs:[3.6,3],beanbag:[3.6,3.6],counter:[3,8],bell:[.5,.5],planter:[6,3],tree:[2,2],safe:[3.4,3.4]};
/* depth of a prop = depth of its footprint centre, on the same scale figures use (z = round(y% * 10)) */
const propZ=(kind,x,y)=>{const f=FOOT[kind]||[3,3];return Math.round(W2P(x+f[0]/2,y+f[1]/2)[1]*10)};
function propsSVG(){let items=[];for(const k in SLOTS){const t=typeOf(k);SLOTS[k].forEach((sl,i)=>{const kind=t.props[i%t.props.length];if(PROPS[kind])items.push([sl[0]+sl[1],PROPS[kind](sl[0],sl[1]),propZ(kind,sl[0],sl[1]),kind,sl[0],sl[1]])})}
 items.sort((a,b)=>a[0]-b[0]);return items}
  /* ---------- figures: six characters, distinct silhouettes (ported from round 2) ---------- */
const SKIN='#EBDDCB',PANTS='#34322F',SHOE='#1E1D1B';
function figureSVG(a,opts){opts=opts||{};const e=opts.cast!=null?BB.CAST[opts.cast]:BB.cast(a),ghost=!!opts.ghost,pose=opts.pose||'stand',ini=BB.initials(a.name);
 const G=ghost?' fill="none" stroke="#6E6E68" stroke-width="1.4" stroke-dasharray="3 2.4"':'';const F=c=>ghost?G:' fill="'+c+'"';
 const dk=c=>{const n=parseInt(c.slice(1),16);const r=Math.round(((n>>16)&255)*.8),g=Math.round(((n>>8)&255)*.8),b=Math.round((n&255)*.8);return '#'+((1<<24)+(r<<16)+(g<<8)+b).toString(16).slice(1)};
 const sit=pose==='sit',dy=sit?10:0,fr=opts.frame,rot=(d,x,y)=>fr==null?'':' transform="rotate('+(x<0?(fr?12:-4):(fr?4:-12))+' '+x+' '+y+')"',lift=on=>fr==null?'':(on?' transform="translate(0 -3.5)"':'');let s='<ellipse cx="0" cy="0" rx="'+(sit?16:13)+'" ry="4.6" fill="#1A1A18" opacity="'+(ghost?.1:.2)+'"/>';
 if(sit){s+='<rect x="-1.6" y="-12" width="3.2" height="11"'+F('#4A4845')+'/><path d="M-9 -1 L9 -1" stroke="#4A4845" stroke-width="2.4" stroke-linecap="round"/><rect x="-14" y="-47" width="28" height="30" rx="7"'+F('#4A4845')+'/><rect x="-13" y="-17" width="26" height="5" rx="2.5"'+F('#33322F')+'/>'}
 else if(pose==='walk'){s+='<g class="leg l"'+lift(fr===0)+'><rect x="-6" y="-22" width="5" height="21" rx="2.5"'+F(PANTS)+'/><ellipse cx="-3.6" cy="-1.4" rx="3.6" ry="2"'+F(SHOE)+'/></g><g class="leg r"'+lift(fr===1)+'><rect x="1" y="-22" width="5" height="21" rx="2.5"'+F(PANTS)+'/><ellipse cx="3.6" cy="-1.4" rx="3.6" ry="2"'+F(SHOE)+'/></g>'}
 else s+='<rect x="-6" y="-22" width="5" height="21" rx="2.5"'+F(PANTS)+'/><rect x="1" y="-22" width="5" height="21" rx="2.5"'+F(PANTS)+'/><ellipse cx="-3.6" cy="-1.4" rx="3.6" ry="2"'+F(SHOE)+'/><ellipse cx="3.6" cy="-1.4" rx="3.6" ry="2"'+F(SHOE)+'/>';
 s+='<g transform="translate(0 '+dy+')">';const c=e.c,dc=dk(c);
 const arms=pose==='walk'?'<g class="arm l"'+rot(-14,-12.5,-46)+'><rect x="-15" y="-47" width="5" height="21" rx="2.5"'+F(dc)+'/></g><g class="arm r"'+rot(14,12.5,-46)+'><rect x="10" y="-47" width="5" height="21" rx="2.5"'+F(dc)+'/></g>':sit?'<rect x="-15" y="-47" width="5" height="16" rx="2.5"'+F(dc)+'/><rect x="10" y="-47" width="5" height="16" rx="2.5"'+F(dc)+'/>':'<rect x="-15" y="-47" width="5" height="21" rx="2.5"'+F(dc)+'/><rect x="10" y="-47" width="5" height="21" rx="2.5"'+F(dc)+'/>';
 if(e.k==='beanie'&&!ghost)s+='<path d="M-11 -58 a11 11 0 0 1 22 0 v6 h-22z" fill="'+dc+'"/>';
 s+=arms;
 const torso={blazer:'<rect x="-11" y="-50" width="22" height="30" rx="6"'+F(c)+'/>'+(ghost?'':'<path d="M-4 -50 L0 -40 L4 -50" fill="none" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="1.6"/>'),
  hoodie:'<rect x="-12" y="-49" width="24" height="29" rx="9"'+F(c)+'/>'+(ghost?'':'<path d="M-6 -30 h12" stroke="#000" stroke-opacity=".18" stroke-width="1.6"/><path d="M-2.5 -48 v7 M2.5 -48 v7" stroke="#FFFFFF" stroke-opacity=".7" stroke-width="1.2"/>'),
  coat:'<path d="M-9 -50 L9 -50 L13 -19 L-13 -19 Z" stroke-linejoin="round"'+(ghost?G:' fill="'+c+'" stroke="'+c+'" stroke-width="4"')+'/>'+(ghost?'':'<path d="M0 -48 V-20" stroke="#000" stroke-opacity=".18" stroke-width="1.4"/><circle cx="2.6" cy="-38" r="1" fill="#FFFFFF" opacity=".7"/><circle cx="2.6" cy="-30" r="1" fill="#FFFFFF" opacity=".7"/>'),
  sweater:'<rect x="-10.5" y="-50" width="21" height="30" rx="10"'+F(c)+'/>'+(ghost?'':'<path d="M-7 -23 h1.4 M-4 -23 h1.4 M-1 -23 h1.4 M2 -23 h1.4 M5 -23 h1.4" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="2"/>'),
  tee:'<rect x="-10" y="-49" width="20" height="28" rx="5"'+F(c)+'/>'+(ghost?'':'<path d="M-4 -49 a4 3 0 0 0 8 0" fill="'+SKIN+'"/>'),
  dress:'<path d="M-8 -50 Q-9 -40 -14 -19 L14 -19 Q9 -40 8 -50 Z"'+F(c)+'/>'}[e.body];
 s+=torso;if(!ghost)s+='<text x="0" y="-27" text-anchor="middle" font-family="Geist, ui-sans-serif, sans-serif" font-weight="600" font-size="6.2" fill="#FFFFFF" fill-opacity=".85">'+esc(ini)+'</text>';
 
 s+='<rect x="-3" y="-54" width="6" height="5"'+F(SKIN)+'/><circle cx="0" cy="-61" r="9.5"'+F(SKIN)+'/>';
 if(!ghost)s+='<ellipse cx="-3.3" cy="-60.5" rx="1.15" ry="1.4" fill="#2B2D31"/><ellipse cx="3.3" cy="-60.5" rx="1.15" ry="1.4" fill="#2B2D31"/>';
 const A=e.acc,H='#2B2D31';
 if(e.k==='headset')s+='<path d="M-9.6 -63 a9.6 9.6 0 0 1 19.2 0 c-3 -3 -8 -4.6 -12 -3.6 c-3 .8 -5 2 -7.2 3.6z"'+F(H)+'/><path d="M-10.6 -60 a10.6 11 0 0 1 21.2 0" fill="none" stroke="'+(ghost?'#6E6E68':A)+'" stroke-width="2"/><rect x="-12.6" y="-63" width="3.6" height="6.4" rx="1.6"'+F(A)+'/><rect x="9" y="-63" width="3.6" height="6.4" rx="1.6"'+F(A)+'/><path d="M-10.6 -58 q1 6 7 6.6" fill="none" stroke="'+(ghost?'#6E6E68':A)+'" stroke-width="1.4"/>';
 if(e.k==='beanie')s+='<path d="M-10 -63 a10 10.5 0 0 1 20 0z"'+F(A)+'/><rect x="-10.6" y="-65" width="21.2" height="4.4" rx="2.2"'+F(dk(A))+'/><circle cx="0" cy="-74" r="2.8"'+F(A)+'/>';
 if(e.k==='glasses')s+='<path d="M-10 -60 a10 10.5 0 0 1 20 0 v6 c0 1 -1.6 1 -1.6 0 v-6 c-2 -3.6 -12 -4 -16.8 0 v6 c0 1 -1.6 1 -1.6 0z"'+F(H)+'/>'+(ghost?'':'<circle cx="-3.6" cy="-60.5" r="2.9" fill="none" stroke="#2B2D31" stroke-width="1.2"/><circle cx="3.6" cy="-60.5" r="2.9" fill="none" stroke="#2B2D31" stroke-width="1.2"/><path d="M-.7 -60.8 h1.4" stroke="#2B2D31" stroke-width="1.2"/>');
 if(e.k==='scarf')s+='<path d="M-9.6 -62 a9.8 10 0 0 1 19.4 -1 c-4 -1 -9 -2.6 -11 -5.6 c-2 3 -5 5.6 -8.4 6.6z"'+F(H)+'/><rect x="-8" y="-52" width="16" height="5" rx="2.5"'+F(A)+'/><rect x="3" y="-49" width="4.6" height="13" rx="2"'+F(A)+'/>';
 if(e.k==='cap')s+='<path d="M-9.8 -62 a9.8 9.8 0 0 1 19.6 0z"'+F(A)+'/><path d="M6 -63.4 h9.4 a1.4 1.4 0 0 1 0 2.8 h-9.4z"'+F(A)+'/><circle cx="0" cy="-71" r="1.2"'+F(dk(c))+'/>';
 if(e.k==='visor')s+='<path d="M-10 -64 a10 10 0 0 1 20 0z"'+F(H)+'/><rect x="-11" y="-65" width="22" height="5" rx="2"'+F(A)+'/>';
 if(e.k==='bun')s+='<path d="M-9.8 -61 a9.8 10 0 0 1 19.6 0 c-4 -3 -12 -4 -19.6 0z"'+F(H)+'/><circle cx="0" cy="-73" r="4.6"'+F(H)+'/>'+(ghost?'':'<circle cx="-9.4" cy="-56.5" r="1.3" fill="'+A+'"/><circle cx="9.4" cy="-56.5" r="1.3" fill="'+A+'"/>');
 s+='</g>';
 if(sit)s+='<rect x="-11" y="-17" width="22" height="7" rx="3.5"'+F(PANTS)+'/><rect x="-9.5" y="-12" width="5" height="11" rx="2.5"'+F(PANTS)+'/><rect x="4.5" y="-12" width="5" height="11" rx="2.5"'+F(PANTS)+'/><ellipse cx="-7" cy="-1.4" rx="3.6" ry="2"'+F(SHOE)+'/><ellipse cx="7" cy="-1.4" rx="3.6" ry="2"'+F(SHOE)+'/>'+(ghost?'':'<path d="M-12 -31 L12 -31 L10 -17 L-10 -17 Z" fill="#B7BDC2"/><path d="M-12 -31 L12 -31 L11.6 -29.4 L-11.6 -29.4 Z" fill="#D7DBDF"/><circle cx="0" cy="-24" r="1.6" fill="#F4F4F1"/><circle class="arm-t l" cx="-12" cy="-18.5" r="2.6" fill="'+SKIN+'"/><circle class="arm-t r" cx="12" cy="-18.5" r="2.6" fill="'+SKIN+'"/>');
 if(opts.asleep){s=s.replace(/<ellipse cx="(-?3\.3)" cy="-60\.5" rx="1\.15" ry="1\.4" fill="#2B2D31"\/>/g,(m,x)=>'<path d="M'+(x-1.8)+' -60 q1.8 1.5 3.6 0" fill="none" stroke="#2B2D31" stroke-width="1.1" stroke-linecap="round"/>')+'<g class="zzz" fill="#4A4A46" font-family="Geist,system-ui,sans-serif" font-weight="600"><text x="9" y="-70" font-size="15">z</text><text x="18" y="-82" font-size="11">z</text></g>';}
  return '<svg class="figure pose-'+pose+(opts.asleep?' asleep':'')+'" viewBox="-30 -96 60 104" aria-hidden="true" focusable="false">'+s+'</svg>'}

  /* ---------- island: the H1 logo tray (round M, B2). Porcelain top, ink band, a cast shadow to the lower right
     (light from the top left) in a shallow inset bay. ONE vermilion dot, shown and glowing only while a request waits. ---------- */
  const IP = (x, y, z) => [PJ.OX + (x - y) * PJ.K, PJ.OY + (x + y) * PJ.K * .5 - (z || 0) * PJ.K];
  const IPS = a => a.map(q => q.map(v => v.toFixed(1)).join(',')).join(' ');
  function islandB() {
    const quad = (x, y, w, d, z) => [IP(x, y, z), IP(x + w, y, z), IP(x + w, y + d, z), IP(x, y + d, z)];
    const x = 87, y = 93, w = 22, d = 13, h = 1.5;
    let s = `<defs><filter id="trb" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3"/></filter><filter id="trb2" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9"/></filter>
      <linearGradient id="trpad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#121212" stop-opacity=".10"/><stop offset=".5" stop-color="#121212" stop-opacity=".03"/><stop offset="1" stop-color="#fff" stop-opacity=".5"/></linearGradient></defs>`;
    s += `<polygon points="${IPS(quad(84, 90, 28, 19, 0))}" fill="url(#trpad)" filter="url(#trb2)" opacity=".9"/>`;
    s += `<polygon points="${IPS(quad(85.5, 91.5, 25, 16, 0))}" fill="#121212" fill-opacity=".05" stroke="#121212" stroke-opacity=".10" stroke-width="1" stroke-linejoin="round"/>`;
    s += `<polygon points="${IPS(quad(x, y, w, d, 0).map(p => [p[0] + 11, p[1] + 9]))}" fill="#121212" opacity=".22" filter="url(#trb)"/>`;
    const T = quad(x, y, w, d, h), L = [IP(x, y + d, 0), IP(x + w, y + d, 0), IP(x + w, y + d, h), IP(x, y + d, h)], R = [IP(x + w, y, 0), IP(x + w, y + d, 0), IP(x + w, y + d, h), IP(x + w, y, h)];
    s += `<polygon points="${IPS(L)}" fill="#33332F" stroke="#33332F" stroke-width="1.2" stroke-linejoin="round"/><polygon points="${IPS(R)}" fill="#121211" stroke="#121211" stroke-width="1.2" stroke-linejoin="round"/><polygon points="${IPS(T)}" fill="#F1EFE9" stroke="#161615" stroke-width="1.1" stroke-linejoin="round"/>`;
    s += `<polyline points="${IPS([T[3], T[0], T[1]])}" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`;
    const dt = IP(98, 99.5, h);
    s += `<circle class="dot-halo" cx="${dt[0].toFixed(1)}" cy="${dt[1].toFixed(1)}" r="13" fill="#E8452C"/><circle class="dot" cx="${dt[0].toFixed(1)}" cy="${dt[1].toFixed(1)}" r="5.5" fill="#E8452C"/>`;
    return s;
  }
  BB.TRAY_AT = W2P(98, 99.5);

  /* ---------- floor controller ---------- */
  const F = {};             // figure records by bot id
  let built = false, fw = 1260, hoverRoom = null;
  const floorEl = () => $('#floor'), stageEl = () => $('#stage');
  const sx = p => p[0] / 100 * PJ.W + PJ.X0, sy = p => p[1] / 100 * PJ.H + PJ.Y0;   // % -> floor svg units

  function build() {
    const f = floorEl(); if (!f || built) return; built = true;
    const roomPolys = BB.ROOMS.concat('call').map(k => { const b = BOXW[k], pts = [W2P(b[0], b[1]), W2P(b[2], b[1]), W2P(b[2], b[3]), W2P(b[0], b[3])]; return `<polygon data-room="${k}" tabindex="0" role="img" points="${pts.map(p => p.join(',')).join(' ')}"><title>${esc(typeOf(k).name)}</title></polygon>`; }).join('');
    f.innerHTML = `<img class="environment" src="/hq/floor.svg" alt="" draggable="false">`
      + `<svg class="layer" id="rooms" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="Rooms">${roomPolys}</svg>`
      + `<svg class="layer" id="fx" viewBox="${PJ.X0} ${PJ.Y0} ${PJ.W} ${PJ.H}" aria-hidden="true"><defs><radialGradient id="pvLamp"><stop offset="0" stop-color="#FFE7B0" stop-opacity=".55"/><stop offset="1" stop-color="#FFE7B0" stop-opacity="0"/></radialGradient></defs><g id="tray">${islandB()}</g><g id="ring"><ellipse cx="0" cy="0" rx="24" ry="9.5" fill="rgba(18,18,18,.06)" stroke="#121212" stroke-opacity=".55" stroke-width="1.3"/></g><g id="collab"></g>${BB.meetGlowSVG ? BB.meetGlowSVG() : ''}</svg>`
      + `<div id="chl"></div><div id="ov"><div class="tip" id="tip" role="tooltip"></div><div class="isl-card" id="islcard" role="region" aria-label="Request at the tray"></div></div>`;
    const chl = $('#chl');
    propsSVG().forEach(([d, svg, z]) => { const e = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); e.setAttribute('class', 'pv-prop'); e.setAttribute('aria-hidden', 'true'); e.setAttribute('viewBox', PJ.X0 + ' ' + PJ.Y0 + ' ' + PJ.W + ' ' + PJ.H); e.style.zIndex = z; e.innerHTML = svg; chl.appendChild(e); });
    /* rooms: hover or keyboard focus -> 6% vermilion tint, 1.5px edge, one ink tooltip */
    BB.$$('#rooms polygon').forEach(p => {
      const on = () => showRoom(p.dataset.room), off = () => hideRoom(p.dataset.room);
      p.addEventListener('mouseenter', on); p.addEventListener('mouseleave', off); p.addEventListener('focus', on); p.addEventListener('blur', off);
    });
    addEventListener('resize', () => { fit(); place(); });
  }
  function fit() {
    const st = stageEl(), f = floorEl(); if (!st || !f) return;
    const W = st.clientWidth, H = st.clientHeight; if (!W) return;
    // Fit the complete island into the space above the dock. No user pan or zoom.
    const dock = document.getElementById('ask'), hero = document.getElementById('hero');
    const sr = st.getBoundingClientRect();
    const dockTop = dock && dock.offsetParent ? dock.getBoundingClientRect().top - sr.top : H - 24;
    const heroTop = hero && hero.offsetParent ? hero.getBoundingClientRect().top - sr.top : dockTop;
    const top = BB.phone() ? 32 : 36, bottom = Math.max(top + 100, Math.min(dockTop, heroTop) - 4);
    fw = Math.max(100, Math.min(W + (BB.phone() ? -8 : 16), (bottom - top) * ASPECT));
    f.style.setProperty('--fw', fw + 'px');
    f.style.setProperty('--figw', (fw * (BB.phone() ? .062 : .054)) + 'px');
    f.style.setProperty('--floor-y', ((top + bottom) / 2) + 'px');
    BB.$$('.ch', f).forEach(e => e.style.setProperty('--fig', (fw * (BB.phone() ? .062 : .054)) + 'px'));
  }
  BB.floorFit = fit;
  BB.floorReset = fit;

  function roomInfo(k) {
    if (k === 'call') { const w = BB.agents().filter(a => BB.withOwner(a)); return { line: w.length ? (w.length === 1 ? w[0].name + ' is with you' : w.length + ' bots are with you') + ' · ' + w.length + ' here' : 'Nobody is with you right now', n: w.length }; }
    const here = BB.agents().filter(a => !BB.isGhost(a) && BB.presence(a) !== 'revoked' && !(F[a.id] && F[a.id].tk === 'tray') && (k === 'sales' ? ['sales', 'support'].includes(BB.roomOf(a)) : BB.roomOf(a) === k));
    if (!here.length) return { line: 'Nobody here right now', n: 0 };
    const a = here[0], s = BB.botState(a);
    const doing = s.kind === 'run' ? 'is ' + typeOf(k).verb : s.kind === 'needs' ? 'is waiting for you' : s.kind === 'talk' ? 'is talking with you' : s.kind === 'off' ? 'is paused' : 'is here';
    return { line: (here.length === 1 ? a.name + ' ' + doing : a.name + ' and ' + (here.length - 1) + ' more') + ' · ' + here.length + ' here', n: here.length };
  }
  function showRoom(k) {
    hoverRoom = k; const p = $('#rooms polygon[data-room="' + k + '"]'); if (!p) return;
    BB.$$('#rooms polygon').forEach(x => x.classList.toggle('hot', x === p));
    const b = BOXW[k], pts = [W2P(b[0], b[1]), W2P(b[2], b[1]), W2P(b[2], b[3]), W2P(b[0], b[3])];
    const cx = pts.reduce((s, q) => s + q[0], 0) / 4, top = Math.min(...pts.map(q => q[1]));
    const tip = $('#tip'), info = roomInfo(k);
    tip.innerHTML = esc(typeOf(k).name) + '<small>' + esc(info.line) + '</small>';
    tip.style.left = cx + '%'; tip.style.top = (top - 1) + '%'; tip.classList.add('on');
    p.setAttribute('aria-label', typeOf(k).name + ': ' + info.line);
  }
  function hideRoom(k) { if (hoverRoom !== k) return; hoverRoom = null; BB.$$('#rooms polygon').forEach(x => x.classList.remove('hot')); $('#tip').classList.remove('on'); }
  BB.focusRoom = k => { const p = $('#rooms polygon[data-room="' + k + '"]'); if (p) { BB.floorReset(); p.focus(); } };

  /* ---------- placement ---------- */
  function waitingItems() {
    /* everything a bot is bringing to the owner: gateway approvals, spend requests, card requests */
    return BB.onYou().filter(i => ['approval', 'spend', 'card'].includes(i.type) && i.a && !BB.isGhost(i.a)).sort((x, y) => String(x.at).localeCompare(String(y.at)));
  }
  function targetOf(a, waitList) {
    const wi = waitList.indexOf(a.id);
    if (wi >= 0 && wi < TRAY_SLOTS.length) return { k: 'tray', p: TRAY_SLOTS[wi] };
    if (BB.withOwner(a)) { const seated = BB.agents().filter(b => BB.withOwner(b)), i = Math.max(0, seated.findIndex(b => b.id === a.id)); return { k: 'call:' + i, p: W2P(65 + (i % 2) * 5, 91 + Math.floor(i / 2) * 5) }; }
    const room = BB.roomOf(a), same = BB.agents().filter(b => (['sales', 'support'].includes(room) ? ['sales', 'support'].includes(BB.roomOf(b)) : BB.roomOf(b) === room));
    const slot = Math.max(0, same.findIndex(b => b.id === a.id)), seats = SEATW[room] || SEATW.ops, v = seats[slot % 4];
    const pt = W2P(v[0] + Math.floor(slot / 4) * 2.2, v[1] + Math.floor(slot / 4) * 1.6);
    return { k: 'home:' + room + ':' + slot, p: pt };
  }
  function setPos(r, x, y, ms) { r.x = x; r.y = y; const e = r.el; e.style.transitionDuration = ms + 'ms'; e.style.left = x + '%'; e.style.top = y + '%'; e.style.zIndex = "auto"; e.querySelector(".body").style.zIndex = Math.round(y * 10); }
  async function walkTo(r, x, y) {
    const token = r.walk = (r.walk || 0) + 1;
    if (BB.reduced() || document.hidden || r.x == null || Math.hypot(r.x-x,r.y-y)<.6) {
      setPos(r,x,y,0); r.el.classList.remove('walk'); draw(r); return;
    }
    const points = [[r.x,r.y], ...route(P2W(r.x,r.y),P2W(x,y)).map(p=>W2P(...p))];
    points[points.length-1]=[x,y];
    const lengths=points.slice(1).map((p,i)=>Math.hypot((p[0]-points[i][0])*fw/100,(p[1]-points[i][1])*fw/100/ASPECT));
    const total=lengths.reduce((a,b)=>a+b,0), duration=Math.max(400,total/90*1000);
    r.el.classList.add('walk'); draw(r);
    await new Promise(resolve=>{
      let start;
      function step(now){
        if(r.walk!==token){resolve();return}
        if(document.hidden||BB.reduced()){setPos(r,x,y,0);resolve();return}
        if(start==null)start=now;
        const t=Math.min(1,(now-start)/duration), eased=t*t*(3-2*t);
        let distance=eased*total, i=0;
        while(i<lengths.length-1&&distance>lengths[i])distance-=lengths[i++];
        const mix=lengths[i]?Math.min(1,distance/lengths[i]):1, p=points[i], q=points[i+1];
        setPos(r,p[0]+(q[0]-p[0])*mix,p[1]+(q[1]-p[1])*mix,0);
        if(t<1)requestAnimationFrame(step);else resolve();
      }
      requestAnimationFrame(step);
    });
    if(r.walk===token){r.el.classList.remove('walk');draw(r);place()}
  }
  const queuedTask = a => BB.tasks().some(x => x.assignee === a.id && x.status === 'queued');
  const paceable = a => queuedTask(a) && !BB.runningTask(a) && !BB.isGhost(a) && !BB.withOwner(a) && BB.presence(a) !== 'revoked' && !a.paused && !BB.S.killed && !['reconnect', 'dark', 'msg', 'late'].includes(BB.botState(a).kind);
  /* ---------- v4 (Dec 7): lively floor for a team job ----------
     While a team job (a run with two or more parts) is queued or running, each bot on it keeps moving calmly between real spots:
     its own desk, a teammate's desk on the same job, and the meeting-room board, along the floor's own walk graph.
     Needs approval, Reconnect, Blocked and Budget interrupts win: those bots stay where the interrupt puts them and show no line.
     Reduced motion: no walking; the line above the head can still update. */
  const INTERRUPT = ['needs', 'reconnect', 'blocked', 'off'];
  function teamRuns() {
    const W = window.BBWork; if (!W || !BB.S) return [];
    return W.buildRuns(BB.S.tasks || []).filter(r => r.active && r.parts.length >= 2);
  }
  const isCombine = p => !!(p.dependsOnAll && p.dependsOnAll.length);
  /* the bot's own part on an active team run (its current part first: running, then queued, then waiting) */
  function teamPartOf(a) {
    for (const r of teamRuns()) {
      const mine = r.parts.filter(p => p.assignee === a.id);
      const p = mine.find(x => x.status === 'running') || mine.find(x => x.status === 'queued') || mine.find(x => x.status === 'waiting');
      if (p) return { run: r, part: p };
    }
    return null;
  }
  function interrupted(a) {
    const k = BB.botState(a).kind;
    return INTERRUPT.includes(k) || BB.isGhost(a) || BB.withOwner(a);
  }
  const lively = a => !!teamPartOf(a) && !interrupted(a);
  function teamBots(run) {
    const ids = []; run.parts.forEach(p => { if (p.assignee && !ids.includes(p.assignee)) ids.push(p.assignee); });
    return ids.map(id => BB.agent(id)).filter(Boolean);
  }
  /* spots: own desk (home target), a teammate's desk (offset a step so two figures don't stack), the board */
  function spotsFor(a, home) {
    const tp = teamPartOf(a), out = [{ k: 'desk', p: home.p }];
    if (tp) teamBots(tp.run).forEach(b => { if (b.id === a.id) return; const rb = F[b.id]; if (rb && rb.tp) out.push({ k: 'mate:' + b.id, p: [rb.tp[0] + 4.2, rb.tp[1] + 1.6] }); });
    if (BB.propPoint) { const b = BB.propPoint('sales', 1); out.push({ k: 'board', p: [b[0], b[1] + 3] }); }
    return out;
  }
  function livelyPace(r, a, home) {
    if (!lively(a) || BB.reduced() || BB.phone()) { if (r.liveT) { clearTimeout(r.liveT); r.liveT = 0; } if (r.liveAway && !r.pacing && r.tp) { r.liveAway = false; walkTo(r, r.tp[0], r.tp[1]); } return; }
    if (r.liveT || r.pacing) return;
    r.liveT = setTimeout(async () => {
      r.liveT = 0;
      const still = () => lively(a) && !r.away && !BB.reduced() && !document.hidden;
      if (!still() || r.el.classList.contains('walk')) { livelyPace(r, a, home); return; }
      const spots = spotsFor(a, home);
      /* calm: a bot mostly goes back to its own desk between visits, and never walks to a spot another bot is at or heading to */
      const taken = p => Object.values(F).some(o => o !== r && ((o.liveDest && Math.hypot(o.liveDest[0] - p[0], o.liveDest[1] - p[1]) < 5) || (o.x != null && Math.hypot(o.x - p[0], o.y - p[1]) < 5)));
      const away = r.liveStep != null && r.liveStep !== 0;
      let idx = away ? 0 : 1 + Math.floor(Math.random() * Math.max(1, spots.length - 1));
      if (idx >= spots.length) idx = 0;
      for (let k = 0; k < spots.length && idx !== 0 && taken(spots[idx].p); k++) idx = (idx + 1) % spots.length;
      if (idx !== 0 && taken(spots[idx].p)) idx = 0;
      r.liveStep = idx;
      const s = spots[idx];
      r.liveDest = s.p;
      r.pacing = true; r.liveAway = s.k !== 'desk';
      try { await walkTo(r, s.p[0], s.p[1]); } finally { r.pacing = false; }
      /* pause a few seconds at each spot, then move on */
      r.liveT = setTimeout(() => { r.liveT = 0; livelyPace(r, a, home); }, 3500 + Math.random() * 2500);
    }, r.liveStep == null ? 1500 + Math.random() * 1500 : 0);
  }
  /* Ambient queue pacing: a bot with a real queued job stands and, every 20-40 s, takes a slow walk a few steps
     from its desk and back. Movement is tied only to a real queued task: it stops the moment the job is claimed,
     starts running, or goes away. Reduced motion or a hidden tab: the bot just stands, no pacing. */
  function pace(r, a, home) {
    if (!paceable(a) || BB.reduced()) { if (r.paceT) { clearTimeout(r.paceT); r.paceT = 0; } return; }
    if (r.paceT || r.pacing) return;
    r.paceT = setTimeout(async () => {
      r.paceT = 0;
      const still = () => paceable(a) && !r.away && !BB.reduced() && !document.hidden;
      if (!still() || r.el.classList.contains('walk')) return;
      r.pacing = true;
      try {
        const room = BB.roomOf(a), b = BOXW[room] || BOXW.ops, w = P2W(r.x, r.y);
        const nx = Math.min(Math.max(w[0] + (Math.random() * 10 - 5), b[0] + 2), b[2] - 2);
        const ny = Math.min(Math.max(w[1] + (Math.random() * 10 - 5), b[1] + 2), b[3] - 2);
        const p = W2P(nx, ny);
        await walkTo(r, p[0], p[1]);
        if (still()) await walkTo(r, home.p[0], home.p[1]);
      } finally { r.pacing = false; }
      pace(r, a, home);
    }, 20000 + Math.random() * 20000);
  }
  function draw(r) {
    const a = BB.agent(r.id); if (!a) return;
    const ghost = BB.isGhost(a), s = BB.botState(a), walking = r.el.classList.contains('walk') && !BB.reduced();
    const pose = BB.withOwner(a) && !walking && r.tk && r.tk.startsWith('call') ? 'sit' : walking ? 'walk' : (!r.away && !(queuedTask(a) && !BB.runningTask(a)) && r.tk && r.tk.startsWith('home') && !ghost && s.kind !== 'reconnect' ? 'sit' : 'stand');
    r.el.dataset.idle = String(s.kind !== 'run'); r.el.dataset.activity = BB.withOwner(a) ? 'replying' : pose === 'sit' ? 'working' : 'idle';
    /* real signals only: never reconnected (key expired), went dark, or Muse with no job (acts when messaged). Static closed eyes and Zs, no loop. */
    const asleep = !ghost && !walking && ['reconnect', 'dark', 'msg', 'late'].includes(s.kind);
    const motion = r.motion || '', bed = !walking && r.tk && r.tk.startsWith('bed'), lounge = !walking && r.tk && r.tk.startsWith('lounge');
    r.el.classList.toggle('resting',asleep); r.el.dataset.motion=motion; r.el.classList.toggle('bed',!!bed); r.el.classList.toggle('lounge',!!lounge);
    const key = [ghost, pose, a.name, BB.cast(a).k, asleep, bed, lounge, motion, BB.pendingReqs().some(q=>q.agentId===a.id),BB.tasks().filter(t=>t.assignee===a.id).map(t=>[t.status,t.sandboxGrant&&t.sandboxGrant.spentCents]).join(',')].join('|'); if (r.key === key) return; r.key = key;
    r.el.querySelector('.avs').innerHTML = bed && BB.bedSVG ? BB.bedSVG(a) : BB.poseSVG ? BB.poseSVG(a,{ghost,pose:lounge?'sit':pose,asleep:motion!=='wake'&&motion!=='stretch'&&(asleep||lounge&&(a.providerId==='muse')),motion,lounge,resting:asleep,idle:s.kind!=='run'&&s.kind!=='talk'}) : figureSVG(a, { ghost, pose, asleep });
  }
  function ensure(a, i) {
    let r = F[a.id]; if (r) return r;
    const el = document.createElement('div'); el.className = 'ch'; el.tabIndex = 0; el.setAttribute('role', 'button'); el.dataset.id = a.id;
    el.innerHTML = '<div class="body"><div class="avs"></div></div>'; /* quiet floor (Dec 3): no always-on chip; name + job show in the one hover/focus tooltip */ el.style.setProperty('--bd', (-(BB.hash(a.id) % 32) / 10) + 's'); el.style.setProperty('--fig', (fw * (BB.phone() ? .062 : .054)) + 'px');
    el.addEventListener('click', () => { if (BB.sleeping && BB.sleeping(BB.agent(a.id)) && BB.reconnect) BB.reconnect(a.id); else if(BB.openInspector) BB.openInspector(a.id); });
    el.addEventListener('mouseenter', () => liveTip(a.id, true)); el.addEventListener('mouseleave', () => liveTip(a.id, false));
    el.addEventListener('focus', () => liveTip(a.id, true)); el.addEventListener('blur', () => liveTip(a.id, false));
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } });
    $('#chl').appendChild(el); r = F[a.id] = { id: a.id, el, x: null, y: null }; return r;
  }
  function render() {
    if (!BB.S) return; build(); fit();
    const as = BB.agents(), ids = new Set(as.map(a => a.id));
    Object.keys(F).forEach(id => { if (!ids.has(id)) { const r=F[id];if(!BB.reduced()&&!document.hidden){const out=r.el.cloneNode(true);out.removeAttribute('tabindex');out.removeAttribute('role');out.setAttribute('aria-hidden','true');out.style.pointerEvents='none';out.classList.add('departing');r.el.parentNode.appendChild(out);setTimeout(()=>out.remove(),600);}r.el.remove();delete F[id]; } });
    const waitList = []; waitingItems().forEach(i => { if (!waitList.includes(i.a.id)) waitList.push(i.a.id); });
    as.forEach((a, i) => {
      const r = ensure(a, i), t = targetOf(a, waitList), s = BB.botState(a);
      r.el.classList.toggle('owner-revoked',a.status==='revoked'&&a.revokedBy==='owner');r.el.classList.toggle('ghost', BB.isGhost(a)); r.el.classList.toggle('paused', s.kind === 'off'); r.el.dataset.signal = BB.signal(a); r.el.classList.toggle('dark', s.kind === 'dark' || s.kind === 'late' || s.kind === 'msg');
      r.el.setAttribute('aria-label', a.name + ': ' + BB.statusLine(a) + (BB.sleeping && BB.sleeping(a) ? '. Open connection setup' : '. Open details'));
      const moved = r.tk !== t.k || !r.tp || Math.abs(r.tp[0] - t.p[0]) + Math.abs(r.tp[1] - t.p[1]) > .3;
      r.tk = t.k; r.tp = t.p;
      if (r.x == null) setPos(r, t.p[0], t.p[1], 0); else if (moved && !r.away && !r.pacing) walkTo(r, t.p[0], t.p[1]);
      draw(r);
      if (teamPartOf(a)) { if (r.paceT) { clearTimeout(r.paceT); r.paceT = 0; } livelyPace(r, a, t); } else pace(r, a, t);
      /* design pack v3: walk-gather-carry only on a real running job; crate leaves with the job */
      const rt = BB.runningTask(a);
      if (rt) {if(!r.el.querySelector('.crate')&&BB.CRATE)r.el.querySelector('.body').insertAdjacentHTML('beforeend',BB.CRATE);r.el.classList.add('has-desk-crate');}
      else if (!rt) r.el.classList.remove('has-desk-crate', 'carry', 'gather');
    });
    handoffs(as);
    place();
    /* tray: vermilion dot and paper only while a request waits */
    const tray = $('#tray'), waiting = waitList.length > 0;
    if (tray) tray.classList.toggle('waiting', waiting);
    const empty = $('#floor-empty'); if (empty) empty.hidden = as.length > 0;
  }
  /* ---------- v4: one short line above each working bot on a team job ----------
     Real first: a recent bot-reported update on that bot's part, a source URL it reported ("Reading domain"), the combining part
     running ("Combining"), a handoff to the combining bot. Otherwise the approved fallback set rotates every few seconds; the
     job-specific "Drafting tiers" / "Checking infra" join the rotation only when the job's own text mentions tiers / infra. */
  const FALLBACK = ['Combobulating', 'Tracing sources', 'Cross-checking', 'Gathering pages', 'Weighing options', 'Sharpening this'];
  const URL_RE = /https?:\/\/[^\s<>"')\]]+/;
  const dom = u => BB.answerReceipt ? BB.answerReceipt.domain(u.replace(/[.,;:!?]+$/, '')) : u;
  function reportedFor(part) {
    const now = BB.now(); let best = null;
    for (const e of (BB.S && BB.S.events) || []) { if (!e || e.type !== 'reported' || e.taskId !== part.id || !e.text) continue; const at = Date.parse(e.at); if (!Number.isFinite(at) || now - at > 120000) continue; if (!best || at > Date.parse(best.at)) best = e; }
    return best ? String(best.text).trim() : null;
  }
  function realLine(a, tp) {
    const { run, part } = tp;
    const rep = reportedFor(part);
    if (rep) { const u = URL_RE.exec(rep); if (u) return 'Reading ' + dom(u[0]); const one = rep.replace(/\s+/g, ' '); if (one.length <= 28 && !/[.!?]$/.test(one)) return one; }
    if (isCombine(part) && part.status === 'running') return 'Combining';
    const comb = run.parts.find(isCombine);
    if (comb && comb.status === 'queued' && run.parts.filter(p => !isCombine(p)).every(p => ['done', 'failed', 'stopped'].includes(p.status)) && comb.assignee === a.id) return 'Combining';
    return null;
  }
  function fallbackFor(run, a) {
    /* the owner's full request survives in each part's brief ("Original request: ..."); the parent title is cut at 120 chars */
    const texts = [run.task.title, run.task.brief].concat(run.parts.map(p => p.brief)).filter(Boolean).map(t => { const i = String(t).indexOf('Original request: '); return i >= 0 ? String(t).slice(i + 18) : String(t); });
    const clauses = [...new Set(texts)].join(' ').split(/[,;.\n]|\bthen\b/);
    const angles = run.parts.filter(p => !isCombine(p));
    const names = teamBots(run).map(b => b.name);
    const out = FALLBACK.slice();
    /* job-specific words go to the bot the job's own text names in the same clause ("Muse proposes Alter pricing tiers").
       If no bot is named next to the word, nobody gets the job-specific word; the generic set is used. */
    /* skipInfra: "which tiers need infra" is about infra, so it doesn't also hand "Drafting tiers" to that bot */
    const owns = (re, skipInfra) => {
      const cs = clauses.filter(c => re.test(c) && !(skipInfra && /\binfra\w*/i.test(c))); if (!cs.length) return false;
      const named = cs.flatMap(c => names.filter(n => c.toLowerCase().includes(n.toLowerCase())));
      if (named.length) return named.includes(a.name);
      const mine = angles.find(p => p.assignee === a.id);
      return !!mine && re.test(String(mine.title || '') + ' ' + String(mine.brief || ''));
    };
    const infra = owns(/\binfra\w*/i), tiers = owns(/\btiers?\b/i, true);
    if (infra) out.unshift('Checking infra');
    if (tiers) out.unshift('Drafting tiers');
    return out;
  }
  const ROTATE_MS = 4000;
  function lineFor(a, tp, tick) {
    const real = realLine(a, tp);
    if (real) return { text: real, real: true };
    const set = fallbackFor(tp.run, a);
    /* stagger by the bot's place on the job so two bots on the same job never show the same generic line at once */
    const mates = teamBots(tp.run), order = Math.max(0, mates.findIndex(b => b.id === a.id));
    /* spread the bots across the rotation (e.g. 3 bots over 6 lines -> offsets 0, 2, 4) so no two show the same line at once */
    const off = Math.round(order * set.length / Math.max(1, mates.length));
    return { text: set[(tick + off) % set.length], real: false };
  }
  function sayTick() { return Math.floor(Date.now() / ROTATE_MS); }
  function sayFor(r, a) {
    let el = r.el.querySelector(':scope > .say');
    const tp = BB.phone() ? null : teamPartOf(a);
    if (!tp || interrupted(a)) { if (el) el.remove(); return null; }
    const l = lineFor(a, tp, sayTick());
    /* a generic line says the bot is working: only when its own part is running and the bot is live. Queued, asleep, dark or quiet bots get no invented activity. */
    if (!l.real && (tp.part.status !== 'running' || ['dark', 'late', 'msg', 'quiet', 'blocked'].includes(BB.botState(a).kind) || BB.wentDark(a))) { if (el) el.remove(); return null; }
    if (!el) { el = document.createElement('div'); el.className = 'say'; el.setAttribute('aria-hidden', 'true'); r.el.appendChild(el); }
    if (el.dataset.text !== l.text) { el.dataset.text = l.text; el.textContent = l.text; el.dataset.real = String(l.real); el.classList.remove('swap'); void el.offsetWidth; if (!BB.reduced()) el.classList.add('swap'); }
    el.style.setProperty('--up', '0px'); el.hidden = false;
    return el;
  }
  /* de-collide: if two lines overlap, lift the later one; if lines still overlap each other or another figure's head, hide the one
     that is less clear (fallback before real, then later in DOM order) */
  function decollide() {
    const says = [...document.querySelectorAll('#chl .ch > .say')].filter(s => !s.hidden || s.dataset.hid);
    says.forEach(s => { s.hidden = false; s.style.setProperty('--up', '0px'); });
    const figs = [...document.querySelectorAll('#chl .ch')].map(c => { const b = c.querySelector('.body').getBoundingClientRect(); return { c, b }; });
    const hit = (x, y) => x.left < y.right - 2 && x.right > y.left + 2 && x.top < y.bottom - 2 && x.bottom > y.top + 2;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < says.length; i++) for (let j = i + 1; j < says.length; j++) {
        const A = says[i], B = says[j]; if (A.hidden || B.hidden) continue;
        if (hit(A.getBoundingClientRect(), B.getBoundingClientRect())) {
          const lift = A.getBoundingClientRect().bottom - B.getBoundingClientRect().top + 6;
          const up = parseFloat(B.style.getPropertyValue('--up')) || 0;
          if (pass < 2 && up - lift > -60) B.style.setProperty('--up', (up - lift) + 'px'); else B.hidden = true;
        }
      }
    }
    says.forEach(s => {
      if (s.hidden) return; const sr = s.getBoundingClientRect();
      if (figs.some(f => f.c !== s.parentNode && hit(sr, { left: f.b.left, right: f.b.right, top: f.b.top, bottom: f.b.top + f.b.height * .45 }))) s.hidden = true;
    });
  }
  function saysAll() { if (!BB.S) return; BB.agents().forEach(a => { const r = F[a.id]; if (r) sayFor(r, a); }); requestAnimationFrame(decollide); }
  setInterval(() => { if (!document.hidden) saysAll(); }, 1000);
  /* phone: one live row for a team job. The bot shown is the one running (else the next queued); its line is the same source as the floor. */
  BB.floorLive = { phoneRow(t) {
    const run = teamRuns().find(r => r.id === t.id); if (!run) return null;
    const parts = run.parts.filter(p => p.assignee);
    const p = parts.find(x => x.status === 'running') || parts.find(x => x.status === 'queued'); if (!p) return null;
    const a = BB.agent(p.assignee); if (!a) return null;
    return { bot: a.name, text: lineFor(a, { run, part: p }, sayTick()).text };
  } };
  /* phone "Your team" list: a bot on an active team job shows the same live line as the live row (never the planner's "<Bot> angle" part title); 'Working' if no line. Idle and finished states are untouched. */
  BB.floorLive.botLine = a => { const tp = teamPartOf(a); if (!tp) return null; return lineFor(a, tp, sayTick()).text || 'Working'; };
  BB.floorSays = () => [...document.querySelectorAll('#chl .ch > .say')].map(s => ({ bot: (BB.agent(s.parentNode.dataset.id) || {}).name, text: s.dataset.text, real: s.dataset.real === 'true', hidden: s.hidden }));
  /* overlays that follow figures: typing bubble, activity glyph, inspected ring, collab line + card, the tray card */
  function place() {
    if (!built || !BB.S) return;
    const ov = $('#ov'); BB.$$('.fx,.collab', ov).forEach(e => e.remove());
    const pos = id => { const r = F[id]; return r && r.x != null ? [r.x, r.y] : null; };
    /* the Finished note keeps clear of a live handoff bubble (.mbub), which owns the space above a meeting sender */
    const notes = [...ov.querySelectorAll('.mbub')].map(b => { const SW = ov.clientWidth || 1000, SH = ov.clientHeight || 700, l = parseFloat(b.style.left) || 0, t = parseFloat(b.style.top) || 0, w = (b.offsetWidth || 160) / SW * 100, h = (b.offsetHeight || 40) / SH * 100; return { l: l, r: l + w, t: t - h, b: t + h }; });
    BB.agents().forEach((a, i) => {
      const r = F[a.id], p = pos(a.id); if (!r || !p) return;
      const k = BB.activity(a), sit = r.key && r.key.includes('|sit|');
      if (r.el.classList.contains('walk')) return; // the glyphs below stay put while a bot is walking; the note above does not blink out
      if (k === 'message') { const b = document.createElement('div'); b.className = 'fx bubble'; b.style.left = (p[0] + 1.2) + '%'; b.style.top = (p[1] - (sit ? 9.6 : 12.4)) + '%'; b.innerHTML = '<i></i><i></i><i></i>'; b.setAttribute('aria-hidden', 'true'); ov.appendChild(b); }
      if (BB.signal(a) === 'working' && BB.runningTask(a) && !BB.withOwner(a) && !r.el.querySelector(':scope > .say')) { const w = document.createElement('div'); w.className = 'fx wdot'; w.style.left = p[0] + '%'; w.style.top = (p[1] - (sit ? 13.4 : 16.2)) + '%'; /* clear of the head and hat */ w.style.setProperty('--wd', (-(i * .37)) + 's'); w.setAttribute('aria-hidden', 'true'); ov.appendChild(w); }
      /* quiet floor (Dec 3): no research/write glyphs and no per-bot work notes; the working dot is the only always-on mark.
         Needs you, Reconnect and the tray approval card are unchanged. */
    });
    /* inspected bot: soft ink ring at its feet */
    const ring = $('#ring'), ins = BB.inspected && pos(BB.inspected);
    if (ring) { ring.classList.toggle('on', !!ins); if (ins) ring.firstChild.setAttribute('transform', `translate(${sx(ins).toFixed(1)} ${(sy(ins) - 2).toFixed(1)})`); }
    /* quiet floor (Dec 3): no collaboration card or path. A shared job lives in the bot panel and in Work. */
    const cg = $('#collab'); const svg = '';
    finishedNote(ov, pos, notes);
    if (cg) cg.innerHTML = svg;
    placeTrayCard();
    saysAll();
  }
  /* design pack v3: meeting room. A real handoff is a new job whose parent was finished by another connected bot
     (api: foreman_handoff / work.handoff creates {parentId, createdBy: sender, assignee: receiver}). First load never replays. */
  let handSeen = null;
  const WHAT = { research: 'research', marketing: 'draft', outreach: 'outreach' };
  function handoffs(as) {
    const ts = BB.tasks();
    if (handSeen === null) { handSeen = new Set(ts.map(t => t.id)); return; }
    ts.forEach(t => {
      if (handSeen.has(t.id)) return; handSeen.add(t.id);
      if (!t.parentId || !t.createdBy || t.createdBy === t.assignee || !BB.handoff || document.hidden) return;
      const from = BB.agent(t.createdBy), to = BB.agent(t.assignee), rf = F[t.createdBy], rt = F[t.assignee];
      if (!from || !to || !rf || !rt || BB.isGhost(from) || BB.isGhost(to) || rf.away || rt.away || rf.x == null || rt.x == null) return;
      const parent = BB.task(t.parentId);
      BB.handoff(rf, rt, BB.handoffLine(from, to, WHAT[(parent && parent.category) || t.category]), [rf.tp, rt.tp], t.id);
    });
  }
  /* one small note on the team when a combined (multi-part) job finishes, until the owner opens it. Clicking it opens Work with that
     one receipt expanded in its row. It sits by the bot that produced the final answer and steps up past a live handoff bubble. */
  function finishedNote(ov, pos, notes) {
    const f = BB.work && BB.work.latestTeamFinish ? BB.work.latestTeamFinish() : null; if (!f || BB.phone()) return;
    const run = BB.task(f.id), who = (f.final && f.final.bot && BB.agents().find(a => a.name === f.final.bot)) || (run && BB.jobWho ? BB.jobWho(run)[0] : null) || BB.agents()[0];
    const p = who && pos(who.id); if (!p) return;
    const title = BB.answerReceipt ? BB.answerReceipt.split(f).title : f.title, short = title.length > 44 ? title.slice(0, 44).replace(/\s+\S*$/, '') + '…' : title;
    const n = document.createElement('button'); n.type = 'button'; n.className = 'fx fnote';
    n.innerHTML = `Finished: ${esc(short)}<small>${esc(f.bots.join(' + '))}</small>`; n.setAttribute('aria-label', 'Finished: ' + title + '. Open the answer');
    n.onclick = e => { e.stopPropagation(); BB.work.openReceipt(f.id, n); };
    let top = p[1] - 17; const left = p[0] + 1.2;
    for (let k = 0; k < 6 && notes.some(q => left < q.r + 1 && left + 18 > q.l - 1 && top - 6 < q.b + 1 && top > q.t - 1); k++) top -= 7;
    n.style.left = left + '%'; n.style.top = Math.max(8, top) + '%'; ov.appendChild(n);
    /* v4: never sit on a figure. If the note covers any bot, step it up (or down) until it is clear. */
    const figs = BB.agents().map(a => F[a.id]).filter(r => r && r.x != null).map(r => { const b = r.el.querySelector('.body').getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top - 14, bottom: b.bottom }; });
    const hitFig = () => { const q = n.getBoundingClientRect(); return figs.some(g => q.left < g.right && q.right > g.left && q.top < g.bottom && q.bottom > g.top); };
    const base = top;
    for (let k = 1; k <= 4 && hitFig(); k++) { n.style.top = Math.max(6, base - 6 * k) + '%'; }
    for (let k = 1; k <= 3 && hitFig(); k++) { n.style.top = (base + 6 * k) + '%'; }
  }
  function placeTrayCard() {
    const card = $('#islcard'); if (!card) return;
    const items = waitingItems(), first = items.find(i => { const r = F[i.a.id]; return r && r.tk === 'tray' && !r.el.classList.contains('walk'); });
    if (!first || BB.phone() || (BB.panelOpen && BB.panelOpen())) { card.classList.remove('on'); card.dataset.id = ''; return; }
    if (card.dataset.id !== first.id || card.dataset.n !== String(items.length)) {
      card.dataset.id = first.id; card.dataset.n = items.length;
      card.innerHTML = `<div class="who">${BB.av(first.a, 's22')}${esc(first.a.name)} · ${esc(BB.ago(first.at))}</div><b>${esc(BB.itemTitle(first))}</b><div class="btns"><button class="b pri" data-d="approve">Approve</button><button class="b out" data-d="deny">Deny</button></div>${items.length > 1 ? `<div class="more">${items.length - 1} more waiting · <button class="link" data-open>Open inbox</button></div>` : ''}`;
      card.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => { card.querySelectorAll('button').forEach(x => x.disabled = true); await BB.decide(first, b.dataset.d); });
      const o = card.querySelector('[data-open]'); if (o) o.onclick = () => BB.openRail && BB.openRail();
    }
    const tr = W2P(109, 93), tt = W2P(87, 93);
    card.style.left = (tr[0] + .7) + '%'; card.style.top = (tt[1] - 7.9) + '%'; card.classList.add('on');
  }
  /* round M: live line on hover / focus. Built only from the real running job title and its start time. */
  BB.liveLine = a => {
    const t = BB.runningTask(a); if (!t) return null;
    const st = Date.parse(t.startedAt || t.createdAt), min = Number.isFinite(st) ? Math.max(0, Math.round((Date.now() - st) / 60000)) : null;
    return BB.sentenceCase(BB.shortTitle(t.title)) + (min == null ? '' : min < 1 ? ', just started' : ', ' + min + ' min in');
  };
  function liveTip(id, on) {
    const tip = $('#tip'), r = F[id], a = BB.agent(id); if (!tip || !r || !a) return;
    if (!on) { if (tip.dataset.bot === id) { tip.classList.remove('on'); tip.dataset.bot = ''; } return; }
    if (r.x == null) return;
    hoverRoom = null; BB.$$('#rooms polygon').forEach(x => x.classList.remove('hot'));
    /* one tooltip: name, then the current job; a thin bar only when that job's run has real steps (done of total) */
    const rt = BB.runningTask(a), pg = rt && window.BBWork ? BBWork.runProgress(BB.tasks(), rt.id) : null;
    tip.dataset.bot = id; tip.innerHTML = `<b>${esc(a.name)}</b><small>${esc(BB.liveLine(a) || BB.statusLine(a))}${pg ? ' · ' + pg.done + ' of ' + pg.total + ' steps done' : ''}</small>${pg ? `<i class="lprog" aria-hidden="true"><b style="width:${Math.round(pg.done / pg.total * 100)}%"></b></i>` : ''}`;
    tip.style.left = r.x + '%'; tip.style.top = (r.y - 12) + '%'; tip.classList.add('on');
  }
  /* round M: done moment. When a real job flips to done, the tray glows and a soft "Done · title" chip fades in and out
     (reduced motion: the chip alone, about 3s). The bot's own walk to the tray is the existing walk layer. */
  let doneSeen = null;
  function doneMoment() {
    const done = BB.tasks().filter(t => t.status === 'done');
    if (doneSeen === null) { doneSeen = new Set(done.map(t => t.id)); return; }
    const fresh = done.filter(t => !doneSeen.has(t.id) && !t.parentId && !t.orchestration); done.forEach(t => doneSeen.add(t.id));
    const t = fresh[fresh.length - 1], ov = $('#ov'); if (!t || !ov || document.hidden) return;
    const tray = $('#tray'); if (tray && !BB.reduced()) { tray.classList.remove('glowing'); void tray.getBBox(); tray.classList.add('glowing'); setTimeout(() => tray.classList.remove('glowing'), 2400); }
    const c = document.createElement('div'); c.className = 'donechip'; c.setAttribute('role', 'status');
    c.innerHTML = `<svg viewBox="0 0 16 16" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8.4l2.6 2.6L12 5.4"/></svg><span>Done <small>${esc(BB.shortTitle(t.title))}</small></span>`;
    c.style.left = BB.TRAY_AT[0] + '%'; c.style.top = (BB.TRAY_AT[1] - 3) + '%'; ov.appendChild(c);
    setTimeout(() => c.remove(), 3200);
  }
  BB.on(doneMoment);
  BB.floorPlace = place;
  BB.itemTitle = i => i.type === 'approval' ? BB.reqTitle(i.q) : i.type === 'spend' ? 'Spend ' + BB.usd(i.q.amountCents) + ' on ' + i.q.merchant : i.type === 'card' ? 'Charge ' + BB.usd(i.q.amountCents) + ' at ' + i.q.merchant : i.type === 'reconnect' ? 'Reconnect ' + i.a.name : i.type === 'dark' ? i.a.name + ' went dark' : i.type === 'asleep' ? i.a.name + ' is asleep' : i.type === 'email' ? (i.q.status === 'outcome_unknown' ? 'Email outcome unknown' : 'Email sent') : i.type === 'notesave' ? 'Note not saved yet' : i.t ? i.t.title : '';
  BB.figureSVG = figureSVG;
  BB.on(render);
  setInterval(() => { if (BB.S && !document.hidden) place(); }, 15000);
  window.HQ_FLOOR = { W2P, P2W, route, fit, PJ };
  /* design pack v3 hooks: the work cycle and the meeting-room handoff reuse the floor's own walk and projection */
  BB.W2P = W2P; BB.PJ = PJ; BB.F = F; BB.walkTo = walkTo; BB.setPos = setPos; BB.floorDraw = draw; BB.figureSVG = figureSVG;
  BB.propPoint = (room, i) => { room = room === 'support' ? 'sales' : room; const sl = (SLOTS[room] || SLOTS.ops)[i] || (SLOTS[room] || SLOTS.ops)[0], pr = typeOf(room).props, f = FOOT[pr[i % pr.length]] || [3, 3]; return W2P(sl[0] + f[0] + 1.2, sl[1] + f[1] / 2); };
})();
