// Regression test for qa/part-match.cjs: overlapping probe cycles in the same hour must not
// share parts, ref-proven membership beats the clock, and ref-less parts are only inferred.
// Run: node qa/part-match.test.cjs (also a step in alter-qa-delegation.yml).
const { partMembership } = require('./part-match.cjs');

const jobA = { id: 'task_AAA', createdAt: '2026-12-01T02:00:00.000Z' };
const jobB = { id: 'task_BBB', createdAt: '2026-12-01T02:30:00.000Z' };
const jobs = [jobA, jobB];
const cases = [
  // [part, forA, forB]
  [{ id: 'p1', title: 'QA collab part: Grok Bot', clientRef: 'qa-part-task_AAA-agent_grok', createdAt: '2026-12-01T02:01:00.000Z' }, 'ref', null],
  [{ id: 'p2', title: 'QA collab part: Grok Bot', clientRef: 'qa-part-task_BBB-agent_grok', createdAt: '2026-12-01T02:31:00.000Z' }, null, 'ref'],
  [{ id: 'p3', title: 'QA collab part: Muse', parentId: 'task_AAA', createdAt: '2026-12-01T02:02:00.000Z' }, 'ref', null],
  [{ id: 'p4', title: 'QA collab part: Muse', createdAt: '2026-12-01T02:35:00.000Z' }, null, 'legacy'],
  [{ id: 'p5', title: 'QA collab part: Muse', createdAt: '2026-12-01T02:10:00.000Z' }, 'legacy', null],
  [{ id: 'p6', title: 'QA collaboration probe 2026-12-01T02', clientRef: 'qa-collab-20261201T02', createdAt: '2026-12-01T02:32:00.000Z' }, null, null],
  [{ id: 'p7', title: 'QA collab part: Muse', clientRef: 'qa-part-task_XXX-agent_muse', createdAt: '2026-12-01T02:36:00.000Z' }, null, null],
];
let fail = 0;
for (const [part, wantA, wantB] of cases) {
  const gotA = partMembership(part, jobA, jobs), gotB = partMembership(part, jobB, jobs);
  if (gotA !== wantA || gotB !== wantB) { console.error('FAIL ' + part.id + ': A=' + gotA + ' (want ' + wantA + ') B=' + gotB + ' (want ' + wantB + ')'); fail++; }
}
// A ref-less part older than every lead belongs to none of them.
const orphan = { id: 'p8', title: 'QA collab part: Muse', createdAt: '2026-12-01T01:00:00.000Z' };
if (partMembership(orphan, jobA, jobs) !== null || partMembership(orphan, jobB, jobs) !== null) { console.error('FAIL p8: pre-dating part should have no owner'); fail++; }
if (fail) process.exit(1);
console.log('PASS: ' + (cases.length + 1) + ' cases - overlapping cycles isolated, ref beats clock, ref-less only inferred.');
