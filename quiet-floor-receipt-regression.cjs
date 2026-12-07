// Quiet floor + in-place combined receipt (Dec 3). Static wiring asserts plus unit checks of the receipt text helpers. No network.
const fs = require('fs'), assert = require('assert');
const fl = fs.readFileSync('public/js/floor.js', 'utf8'), wk = fs.readFileSync('public/js/work.js', 'utf8'), ib = fs.readFileSync('public/js/inbox.js', 'utf8'), mo = fs.readFileSync('public/js/components/motion.js', 'utf8'), html = fs.readFileSync('public/app.html', 'utf8');
// floor
assert(!fl.includes('floor-bot-label'), 'no always-on name/status chip');
assert(!fl.includes('botBubble'), 'no per-bot work notes on the floor');
assert(!fl.includes("c.className = 'collab'"), 'no floating collaboration card');
assert(fl.includes("'fx fnote'") && fl.includes('BB.work.openReceipt'), 'one Finished note opens the answer in front (v4)');
assert(fl.includes('<b>${esc(a.name)}</b><small>'), 'one tooltip: name then job');
assert(mo.includes("const QUIET=new Set(['paper','route','claim','receipt','failed','wait','wake'])") && !mo.includes("'Waiting on teammate'"), 'no Queued/Claimed/Waiting/Done stamps');
// Work panel + phone
assert(!wk.includes('>Show receipt<'), 'no Show receipt button');
assert(wk.includes('data-wexp') && wk.includes('W.openReceipt') && wk.includes('W.latestTeamFinish'), 'Work finished rows route through W.openReceipt (v4: opens the answer in front)');
assert(!ib.includes('full.slice(0, 280)') && !ib.includes('The combined answer') && !ib.includes('Open the receipt'), 'phone bubble shows the whole answer, no eyebrow, no trip to Receipts');
const chat = fs.readFileSync('public/styles/components/chat.css', 'utf8');
assert(chat.includes('margin-bottom:calc(var(--h-tabs) + 10px + 46px + 14px)'), 'phone chat visible area ends 14px above the ask bar (round 2)');
assert(!/#v-inbox \.chatlog\{[^}]*h-tabs/.test(chat), 'chatlog padding is no longer the only reserve (that left mid-bubble text under the bar)');
assert(!/partsDone \+ ' of '/.test(wk) && !wk.includes("partsTotal > 1 ? f.partsDone"), 'finished Work row meta has no N of N parts');
const arc = fs.readFileSync('public/styles/components/answer-receipt.css', 'utf8');
assert(arc.includes('font-size:14.5px') && arc.includes('line-height:1.55') && arc.includes('content:"–"') && arc.includes('counter(n) "."'), 'v3 typography: 14.5/1.55, en-dash bullets, hanging numbers');
assert(wk.includes('askTop') && wk.includes('innerHeight - 96') && wk.includes('#hero'), 'Work panel max-height ends above #hero and the ask bar');
assert(html.indexOf('/js/components/answer-receipt.js') > html.indexOf('/js/work-model.js') && html.indexOf('/js/components/answer-receipt.js') < html.indexOf('/js/work.js'), 'receipt component loads after the model and before Work');
// helpers
global.window = { BB: { esc: s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]) } }; global.document = { addEventListener() {} };
require('./public/js/components/answer-receipt.js'); const R = window.BB.answerReceipt;
const text = 'Combined answer: Alter pricing\n\nComparables (pricing pages)\n- Ramp: https://ramp.com/pricing — Free.\n- Skyfire: sales only (https://fintechspecs.com/blog/x/).\n\nTiers\n1. Solo $29/mo, recommended\n2. Pro <b>$79</b>';
const sp = R.split({ final: { result: text }, title: 'Long owner prompt' });
assert.equal(sp.title, 'Alter pricing', 'title from the answer\'s own first line');
assert.equal(R.split({ final: { result: 'Plain answer.' }, title: 'Owner prompt' }).title, 'Owner prompt', 'falls back to the job title, whole');
const out = R.md(sp.body);
assert(out.includes('>Ramp</a> — Free.') && out.includes('href="https://ramp.com/pricing"') && !out.includes('>ramp.com</a>'), 'a name immediately before the URL becomes the link; the domain is not also printed');
assert(out.includes('Skyfire: sales only (') && out.includes('>fintechspecs.com</a>).') && !out.includes('>Skyfire</a>'), 'without a name immediately before the URL, the domain stays the link');
assert(!R.md('See https://example.com/x').includes('>See</a>') && R.md('See https://example.com/x').includes('>example.com</a>'), 'a leading verb is not treated as a product name');
const live = R.md('Ramp (agent cards, per-agent budgets): https://ramp.com/pricing — Free.');
assert(live.includes('>Ramp</a> (agent cards, per-agent budgets) — Free.') && !live.includes('>ramp.com</a>'), 'parenthetical after the name is kept; the colon that introduced the URL is dropped');
assert(out.includes('<h4>Comparables (pricing pages)</h4>') && out.includes('<ol>') && out.includes('recommended'), 'headings, lists and the bots\' own words kept');
assert(out.includes('&lt;b&gt;$79&lt;/b&gt;') && !out.includes('<b>$79</b>'), 'bot text is escaped');
assert.equal(R.domain('https://www.bbc.co.uk/x'), 'bbc.co.uk');
assert.equal(R.domain('https://docs.stripe.com/a'), 'stripe.com');
assert(!R.md('[x](javascript:alert(1)) javascript:alert(1)').includes('href="javascript'), 'only http(s) links');
console.log('PASS quiet floor + in-place receipt: no chips, notes or collab card; one Finished note; receipt expands in Work and fills the phone bubble; named links; escaped text.');
