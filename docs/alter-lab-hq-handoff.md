# Alter Lab: HQ to Instinct to Grok

Preview only. Leave job wake off at deploy. The HQ trial is opt-in through an
explicit `@Instinct` message and uses existing owner login and worker pairing.
Scope is stored on the owner-created root, not inferred from text the lead
writes. The gateway still requires the running lead, the exact root and peer,
the normal action policy, and a single linked child.

## Before a separately approved live run

- Configure `ALTER_LAB_INSTINCT_WAKE_BOT_ID` and
  `ALTER_LAB_INSTINCT_WAKE_MAIL_TO` for the enrolled Instinct bot and its
  confirmed Lab inbox. Keep Grok's existing Lab settings. Use email for both.
- Confirm the Instinct Gmail routine starts an unattended turn for this
  sender and exact subject, `Alter: job waiting for Instinct`. It must claim
  the exact root and wake IDs in its Lab pairing, not poll another queue.
- Confirm no running lead job. The earlier failed root may need to be stopped
  by the owner; don't edit it or reuse it. Observe the isolated Preview's
  preflight and configure the wake window and rollback before sending anything.
- In HQ, send one `@Instinct` message. Trace owner root → email → exact claim →
  linked Grok child → email → exact claim → completed child → completed root.
  Provider acceptance is not inbox delivery. If matching evidence is absent,
  report unknown. Compare the original child output with the root final before
  crediting reuse. Restore wake off and verify preflight after the trial.

`node lab-job-wake-regression.cjs` covers the chain with fake transport and
storage. It does not verify any live Gmail trigger, bot behavior or timing.
