'use strict';
/* Owner completion notice, pure decision logic (tested in qa/owner-notify.test.cjs).
   When an owner's own job or plan reaches a terminal state, Alter can email that
   owner's configured inbox. The notice carries the job title and outcome only: the
   result body never leaves Alter. QA faucet jobs (server-enforced "QA " title
   prefix or a qa-* client ref), plan parts (their parent notifies instead),
   bot-registered work, and already-notified jobs never produce a notice.

   Destination resolves per task owner from OWNER_NOTIFY_EMAILS: a JSON object
   mapping the task's createdBy owner key to that owner's inbox, e.g.
   {"owner":"royce@example.com"}. A bare address is accepted as shorthand for the
   "owner" key only; it is never a global catch-all for other owner keys.
   No map entry for a task's owner means no notice for that owner. */
const OWNER_EMAIL_RE = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,120}\.[A-Za-z]{2,}$/;
function resolveOwnerDest(task, envRaw) {
  if (!task || typeof task !== 'object') return '';
  const raw = String(envRaw || '').trim();
  if (!raw) return '';
  const key = String(task.createdBy || '');
  if (!key) return '';
  if (raw[0] === '{') {
    try {
      const map = JSON.parse(raw);
      if (map && typeof map === 'object' && !Array.isArray(map)) {
        const v = String(map[key] || '').trim();
        return OWNER_EMAIL_RE.test(v) ? v : '';
      }
    } catch { return ''; }
    return '';
  }
  // bare-address shorthand: the default "owner" key only, never a global catch-all
  if (key === 'owner' && OWNER_EMAIL_RE.test(raw)) return raw;
  return '';
}
function ownerCompletionNotice(task, state, dest) {
  const to = String(dest || '').trim();
  if (!OWNER_EMAIL_RE.test(to)) return null; // no inbox resolved for this owner: notices are off
  if (!task || typeof task !== 'object') return null;
  if (task.ownerNotifiedAt) return null; // one successful notice per job: duplicate suppression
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
module.exports = { ownerCompletionNotice, resolveOwnerDest };
