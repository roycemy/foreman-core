// Answer in front + lively floor (v4, Dec 7). Static wiring asserts plus unit checks of the section splitter and short labels. No network.
const fs = require('fs'), assert = require('assert');
const rd = f => fs.readFileSync(f, 'utf8');
const fl = rd('public/js/floor.js'), wk = rd('public/js/work.js'), ib = rd('public/js/inbox.js'), af = rd('public/js/components/answer-front.js'), css = rd('public/styles/components/answer-front.css'), html = rd('public/app.html');

// wiring
assert(html.includes('/js/components/answer-front.js') && html.includes('/styles/components/answer-front.css'), 'answer-in-front files are loaded');
assert(html.indexOf('/js/components/answer-front.js') > html.indexOf('/js/components/answer-receipt.js'), 'answer-front loads after answer-receipt');
assert(!fs.existsSync('api/answer-front.js'), 'no api change');

// desktop card: modal semantics, close paths, focus trap
assert(af.includes("aria-modal', 'true'") && af.includes('data-af-close'), 'card is a modal dialog with a close button');
assert(af.includes("t.id === 'afront-scrim'") && af.includes("e.key === 'Escape'"), 'backdrop and Esc close the card');
assert(af.includes("e.key === 'Tab'"), 'focus is trapped in the card');
assert(af.includes('back.focus('), 'focus returns to what opened the card');
assert(css.includes('overflow-y:auto') && css.includes('max-height:calc(100dvh - 48px)'), 'long answers scroll inside the card, not the page');
assert(css.includes('repeat(var(--n,1)'), 'columns follow the number of real headings');

// every opener routes to the card
assert(/W\.openReceipt = \(id, btn\) => \{ markSeen\(\[id\]\); if \(BB\.answerFront/.test(wk), 'Finished note / crew text open the card');
assert(wk.includes("if ((el = t.closest('[data-wexp]')) && BB.answerFront) { const id = el.dataset.wexp; return W.openReceipt(id, el); }"), 'Work finished rows open the card');
assert(wk.includes('/* v4: the Work finished pill opens the newest new answer in front'), 'Work finished pill opens the card');
assert(wk.includes('const on = false, title'), 'no in-panel expansion of a finished row');
assert(wk.includes('BB.answerFront.open(team.id'), 'a team job finishing opens the card on desktop');
assert(!/BB\.answerFront\.open\(team\.id[^\n]*\n[^\n]*markSeen/.test(wk), 'auto-open does not mark seen, so the note and pill can reopen it');

// lively floor
assert(fl.includes('function livelyPace'), 'team-job pacing exists');
assert(fl.includes('await walkTo(r, s.p[0], s.p[1])'), 'team bots move with the existing route-aware walk');
assert(fl.includes("BB.propPoint('sales', 1)"), 'the board is a real spot');
assert(fl.includes("const INTERRUPT = ['needs', 'reconnect', 'blocked', 'off']") && fl.includes('!interrupted(a)'), 'interrupts win over movement and lines');
assert(fl.includes('BB.reduced()'), 'reduced motion respected');
for (const w of ['Combobulating', 'Drafting tiers', 'Checking infra', 'Tracing sources', 'Cross-checking', 'Gathering pages', 'Weighing options', 'Sharpening this']) assert(fl.includes("'" + w + "'"), 'approved line: ' + w);
assert(!fl.includes("'Claimed'") || !/say[^\n]*Claimed/.test(fl), 'no Claimed bubble');
assert(css.includes('.ch>.say{'), 'one line above the head, attached to the figure');
assert(fl.includes('function decollide'), 'lines are de-collided');

// phone
assert(ib.includes('live-row') && ib.includes('BB.floorLive.phoneRow'), 'phone working: one live row');
assert(ib.includes('BB.answerFront.phoneHTML'), 'phone finished: segmented answer bubble');
assert(af.includes('af-segs'), 'segmented control from real headings');

// unit: sections + labels
global.window = { BB: { esc: s => String(s), agents: () => [], on() {} } }; global.document = { addEventListener() {}, getElementById() { return null; }, createElement() { return { setAttribute() {}, classList: { add() {} }, style: {} }; }, body: { appendChild() {} } };
require('./public/js/components/answer-receipt.js'); require('./public/js/components/answer-front.js');
const F = window.BB.answerFront, R = window.BB.answerReceipt;
const fx = { combined: "Combined answer: Alter pricing\n\nComparables (pricing pages)\n- Ramp (agent cards, per-agent budgets): https://ramp.com/pricing \u2014 Free $0/user/mo; Plus $15/user/mo (+ platform fee by team size).\n- Lithic (agent virtual cards): https://www.lithic.com/solutions/agentic-commerce \u2014 usage-based; ~$0.10/virtual card + interchange per a third-party source (unverified, confirm with Lithic).\n- Skyfire/Payman: no public pricing, sales contact only (https://fintechspecs.com/blog/skyfire-vs-payman-vs-natural-ai-agent-payment-infrastructure/).\n\nProposed Alter tiers (priced on bots + completed tasks)\n1. Solo $29/mo ($23 annual): 1 workspace, up to 3 bots, 500 tasks/mo, core queue, email wake, 1 parallel split. Overage $0.08/task.\n2. Pro $79/mo ($63 annual), recommended: up to 10 bots, 2,500 tasks/mo, unlimited splits/combines, scheduled/queue-watch wakes, presence, policy-gated actions, projects, teammate routing, priority support. Overage $0.05/task. 14-day free trial.\n3. Scale $199/mo ($159 annual): unlimited bots/workspaces (fair use), 10,000 tasks/mo, custom wake channels, audit log/roles, SSO, BYO connector/model routing, SLA. Overage $0.03/task.\n\nInfra gaps\n- Solo: sellable today.\n- Pro: sellable after per-bot wake scheduling/queue-watch hooks, project grouping, and usage metering (task counting + overage billing; needed by every tier).\n- Scale: needs the most new infra \u2014 SSO, audit trail/roles, BYO model routing, custom wake channels, multi-workspace management, SLA tooling. This is the tier that needs infra we don't have yet.", title: "Split three ways: Grok Bot finds pricing pages for comparable agent-payment products, Muse proposes Alter pricing tiers, Instinct flags which tiers need infra we do not have yet, then combine into one answer." }; // the real combined answer from the live public receipt (Dec 3)
const sp = R.split({ final: { result: fx.combined }, title: fx.title });
const secs = F.sections(sp.body);
assert.equal(secs.length, 3, 'three real headings -> three columns');
assert.deepEqual(secs.map(s => s.heading), ['Comparables (pricing pages)', 'Proposed Alter tiers (priced on bots + completed tasks)', 'Infra gaps']);
assert.deepEqual(secs.map(s => F.shortLabel(s.heading)), ['Comparables', 'Tiers', 'Infra'], 'short phone labels');
const words = t => t.replace(/[#*\-•]/g, ' ').split(/\s+/).filter(Boolean);
const all = words(secs.map(s => s.text).join('\n')).join(' ');
for (const w of ['Skyfire/Payman:', 'Overage', 'SLA']) assert(all.includes(w), 'every word kept: ' + w);
assert.equal(F.sections('Just a plain answer with no headings.\nSecond line.').length, 1, 'no headings -> one column');
assert.equal(F.sections('## One\n- a\n## Two\n- b').length, 2, 'markdown headings split');
console.log('PASS answer in front: modal card, openers, lively floor lines, phone live row + segments, sections and labels.');

// round 2: cooler desktop card + follow-up chat
const chat = rd('public/styles/components/chat.css');
const tier = 'Proposed Alter tiers (priced on bots + completed tasks)\n1. Solo $29/mo ($23 annual): 1 workspace.\n2. Pro $79/mo ($63 annual), recommended: up to 10 bots.\n3. Scale $199/mo ($159 annual): unlimited.';
const o = F.optionsOf(tier);
assert(o && o.opts.length === 3 && o.opts[1].name === 'Pro' && o.opts[1].price === '$79/mo' && o.opts[1].rec === 'recommended', 'tier list parses into option cards with the recommended one marked');
assert.equal(F.optionsOf('Infra gaps\n- Solo: sellable today.\n- Pro: later.'), null, 'a non-tier section stays plain');
assert.equal(F.optionsOf('Options\n1. A: one\n2. B: two'), null, 'options without a price or a recommended mark stay plain');
const hero = F.heroOf(F.sections(tier));
assert(hero && hero.op.name === 'Pro', 'top line is the recommended option, in the answer\'s own words');
assert(af.includes('af-hero') && css.includes('.af-opt.is-rec'), 'hero line and highlighted recommended card are wired');
assert(af.includes('sourceChips') && css.includes('.af-chip-by'), 'sources render as chips with per-bot attribution');
assert(css.includes('.afront.af-enter .af-col') && css.includes('prefers-reduced-motion:reduce){.afront.af-enter'), 'staggered entrance respects reduced motion');
assert(af.includes("placeholder=\"Ask about this answer…\"") && af.includes('${threadHTML(f, false)}${threadHTML(f, true)}') === false && (af.match(/\$\{askHTML\(f\)\}/g) || []).length === 2, 'chat box on the desktop card and under the phone answer bubble');
assert(af.includes("BB.api('/api/tasks', 'POST', body)") && af.includes('brief: fuBrief(f, q)') && af.includes('body.assignee = bot'), 'follow-up is a normal owner request with the answer in brief, sent to the answer bot');
assert(af.includes('Sending…') && af.includes('Working…'), 'thread shows sending/working rows');
assert(ib.includes('BB.answerFront.isFollowup'), 'follow-ups are not repeated in the phone chat');
assert(chat.includes('.chatbody.more-below'), 'phone bottom fade only while more content is below');
console.log('PASS round 2: option cards, hero line, source chips, entrance, follow-up chat box and thread.');
