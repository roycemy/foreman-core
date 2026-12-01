'use strict';
/* Owner completion notice, pure decision logic (tested in qa/owner-notify.test.cjs).
   When the owner's own job or plan reaches a terminal state, Alter can email the
   deployment-configured owner inbox. The notice carries the job title and outcome
   only: the result body never leaves Alter. QA faucet jobs (server-enforced "QA "
   title prefix or a qa-* client ref), plan parts (their parent notifies instead),
   bot-registered work, and already-notified jobs never produce a notice.
   Disabled unless OWNER_NOTIFY_EMAIL is configured in the deployment. */
const OWNER_EMAIL_RE = /^[^@\s]{1,64}@[^@\s]{1,120}\.[^@\s]{2,}$/;
function ownerCompletionNotice(task, state, ownerEmail) {
  const to = String(ownerEmail || '').trim();
  if (!OWNER_EMAIL_RE.test(to)) return null; // no owner inbox configured: notices are off
  if (!task || typeof task !== 'object') return null;
  if (task.ownerNotifiedAt) return null; // one notice per job: duplicate suppression
  if (task.createdBy !== 'owner') return null; // bot-registered or adapter work is not owner-facing
  if (task.parentId) return null; // a part never notifies on its own; the parent plan does
  if (/^qa[ :\-]/i.test(String(task.title || ''))) return null; // QA faucet marker, enforced server-side
  if (/^qa-/i.test(String(task.clientRef || ''))) return null; // probe client refs stay plumbing-only
  const title = String(task.title || 'Untitled').slice(0, 120);
  const failed = state === 'failed';
  return {
    to,
    subject: ('Alter: job ' + (failed ? 'failed' : 'finished') + ' - ' + title).slice(0, 140),
    text: 'Your Alter job ' + (failed ? 'failed' : 'finished') + ': ' + title + '\n\nOpen https://www.alterhq.app/hq to read the full result.'
  };
}
module.exports = { ownerCompletionNotice };
