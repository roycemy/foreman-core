// Test for api/owner-notify.cjs: only the owner's own finished job or plan produces a
// notice, QA plumbing and parts never do, one notice per job, content stays out of email.
// Run: node qa/owner-notify.test.cjs (also a step in alter-qa-delegation.yml).
const { ownerCompletionNotice, resolveOwnerDest } = require('../api/owner-notify.cjs');

const EMAIL = 'owner@example.com';
const base = { id: 'task_1', title: 'Draft a launch plan', createdBy: 'owner', parentId: null };
const cases = [
  // [name, task, state, email, wantNotice]
  ['owner job done notifies', base, 'done', EMAIL, true],
  ['owner job failed notifies', base, 'failed', EMAIL, true],
  ['no email configured disables', base, 'done', '', false],
  ['bad email disables', base, 'done', 'not-an-email', false],
  ['already notified suppressed', { ...base, ownerNotifiedAt: '2026-12-01T00:00:00.000Z' }, 'done', EMAIL, false],
  ['bot-registered work skipped', { ...base, createdBy: 'agent_6eb011c462' }, 'done', EMAIL, false],
  ['part skipped, parent notifies', { ...base, parentId: 'task_parent' }, 'done', EMAIL, false],
  ['QA title prefix skipped', { ...base, title: 'QA collaboration probe 2026-12-01T16' }, 'done', EMAIL, false],
  ['QA dash prefix skipped', { ...base, title: 'QA-collab check' }, 'done', EMAIL, false],
  ['qa clientRef skipped', { ...base, title: 'Ordinary title', clientRef: 'qa-collab-20261201T16' }, 'done', EMAIL, false],
  ['missing task skipped', null, 'done', EMAIL, false],
];
let fail = 0;
for (const [name, task, state, email, want] of cases) {
  const got = ownerCompletionNotice(task, state, email);
  if (!!got !== want) { console.error('FAIL ' + name + ': notice=' + !!got + ' (want ' + want + ')'); fail++; }
}
// Content safety: the notice carries title and outcome only, never the result body.
const n = ownerCompletionNotice({ ...base, result: 'SECRET RESULT BODY' }, 'done', EMAIL);
if (!n || n.to !== EMAIL) { console.error('FAIL content: notice not addressed to owner inbox'); fail++; }
else {
  if (n.subject.indexOf('Draft a launch plan') === -1) { console.error('FAIL content: subject loses the job title'); fail++; }
  if ((n.subject + n.text).indexOf('SECRET RESULT BODY') !== -1) { console.error('FAIL content: result body leaks into email'); fail++; }
}
const nf = ownerCompletionNotice(base, 'failed', EMAIL);
if (nf.subject.indexOf('failed') === -1) { console.error('FAIL content: failed outcome missing from subject'); fail++; }
// Destination resolution: per-owner mapping, never a global catch-all.
const destCases = [
  ['map hit for owner key', base, '{"owner":"royce@example.com"}', 'royce@example.com'],
  ['map miss for other owner key', { ...base, createdBy: 'second-owner' }, '{"owner":"royce@example.com"}', ''],
  ['map entry must be a valid address', base, '{"owner":"nope"}', ''],
  ['bare address applies to owner key', base, EMAIL, EMAIL],
  ['bare address never global', { ...base, createdBy: 'second-owner' }, EMAIL, ''],
  ['empty env disables', base, '', ''],
  ['invalid JSON disables', base, '{owner:', ''],
  ['array is not a map', base, '["a@b.co"]', ''],
];
for (const [name, task, envRaw, want] of destCases) {
  const got = resolveOwnerDest(task, envRaw);
  if (got !== want) { console.error('FAIL dest ' + name + ': got ' + JSON.stringify(got) + ' (want ' + JSON.stringify(want) + ')'); fail++; }
}
if (fail) process.exit(1);
console.log('PASS: ' + cases.length + ' notice cases, ' + destCases.length + ' destination cases, plus content-safety checks.');
