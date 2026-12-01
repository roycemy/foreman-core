// Which "QA collab part" jobs belong to a given probe lead job, and how certain that membership is.
// 'ref'    - proven: the part's clientRef ('qa-part-<leadId>-<botId>') or parentId names this lead.
// 'legacy' - inferred only: no refs recorded, so the part is attributed to the newest lead created
//            at/before it. Never treat this as proven membership in per-bot verdicts.
// null     - not this lead's part (wrong title shape, or refs that name a different lead).
function partMembership(part, job, jobs) {
  if (!/^QA collab part/i.test(String(part && part.title || ''))) return null;
  if (part.clientRef) return String(part.clientRef).indexOf('qa-part-' + job.id + '-') === 0 ? 'ref' : null;
  if (part.parentId) return part.parentId === job.id ? 'ref' : null;
  const tc = Date.parse(part.createdAt || 0);
  const owner = (jobs || []).filter(j => Date.parse(j.createdAt || 0) <= tc).sort((x, y) => Date.parse(y.createdAt) - Date.parse(x.createdAt))[0];
  return owner && owner.id === job.id ? 'legacy' : null;
}
module.exports = { partMembership };
