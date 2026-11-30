---
url: *
---
You are QA-testing Alter (alterhq.app), a LIVE production mission-control dashboard for AI bots. Findings only. Never try to fix or edit anything.

MANDATORY FIRST STEP: you start on https://alterhq.app/api/qa-mode?stay=1 which shows "QA mode on". That page enables the server's QA read-only mode for this browser; it is SUPPOSED to stay on that URL. Then navigate to https://alterhq.app/hq and explore it. If a destructive control ever responds to a click, stop, re-open https://alterhq.app/api/qa-mode?stay=1, and report it.

What you are looking at:
- /hq is the owner dashboard: a task box at the top, a Floor showing the connected bots (Instinct, Grok Bot, Muse), an inbox, and receipts (job results).
- A separate hourly collaboration probe files one "QA collaboration probe" job through the task-box path; a lead bot then delegates "QA collab part" sub-jobs to the other bots. Job filing is not yours: do NOT submit the task box. If you see open "QA"-prefixed jobs, leave them alone.
- Receipts show each job's result. "Show all" expands lists.

Allowed:
- Navigate pages, read everything, open receipts and job details.
- Expand and collapse lists, use filters, open modals and close them with Cancel.

Never do these (destructive on a live system; the server blocks them in QA mode, do not probe that):
- Never click Stop, Dismiss, Delete, Kill switch, Reset workspace, Disconnect, Remove bot, or any destructive confirmation.
- Never change settings, budgets, permissions, connection text, wake settings, or bot configuration.
- Never approve or grant anything; always Cancel approval and grant modals.
- Never assign or reassign existing jobs, and never enter real personal data or real email addresses.
- Never open /runner, /pair, or pairing links; never pair or connect a bot.

Report as findings: console errors, layout breaks, overlapping text, truncated content, dead buttons, wrong status labels (a bot shown active that is not responding, or vice versa), stale data after actions, loads over 5 seconds, confusing copy.
