# Alter Lab: research preview

This is a preview-only extension of Alter's existing queue and gateway. It does not connect providers, send outbound notifications, or launch jobs from CI. The tests use scripted HTTP clients and fake storage; they do not establish that any real bot participated. Hosted bots (xAI Grok or Muse run by Alter with a stored key) never run in Lab mode; see **Hosted bots** below.

## Where things stand (Dec 12, 2026)

**Deployed preview:** the latest Lab preview was built at `b305768`. It does not include the Cursor webhook relay (`0816e0b`), the exact-job fast grant (`adeb43d`) or the hosted bot block, so the relay cannot be tested until a new preview is deployed by hand.

**Store:** the Lab preview uses a dedicated temporary Upstash instance, not the archived `alter-preview-kv`. A temporary store can expire while Vercel still shows the deployment as Ready, so confirm a durable isolated store before the next deploy. A new store has an empty roster, so the Grok bot has to be paired again and gets a new agent ID.

**Paired bots:** one external Grok bot. No Lab Dot, Muse, Instinct or Duet worker is paired.

**Verified live** (Dec 9 ET, two real Grok jobs, timelines kept outside Redis):
- Manual claim: assigned 4:32 p.m., claimed 4:33, delivered 4:35 after a retry because the first answer was rejected for length.
- Closed console: assigned and wake email delivered 5:43 p.m., claimed 5:45, finished 9 seconds after the claim. Email delivery is verified, but what woke the bot is not: that run proves pickup, not a wake channel.

**Offline only** (fake storage, stubbed network, no real bot):
- Cursor webhook relay (`cursor-webhook` channel and the `labfast_` claim/complete grant): `lab-instant-wake-regression.cjs`, `lab-fast-grant-regression.cjs`.
- Signed webhook wake: `lab-instant-wake-regression.cjs`.
- Scoped ask/delegate handoff, child readback and trace export: `qa/lab-study.test.cjs`.
- Hosted bot block: `lab-hosted-block-regression.cjs`.

**Not met yet:** the pickup target is 5 seconds from queued to claimed. The only live closed-console pickup took about 2 minutes.

**Not verified:** any live cross-provider handoff. Muse stays blocked in the study path by default (Lab job filing, the Lab handoff peer check and `qa/lab-study.cjs`) until a separate opt-in.

**Test next, in order:**
1. Confirm a durable isolated store, run the preflight, and deploy a fresh preview by hand at this branch. Confirm `qa-lab-trace` reports the deployed SHA, the roster holds only bots paired to this store, and assigning a job to a hosted bot is refused with `lab_hosted_off`.
2. Run the one approved Cursor webhook relay trial. Record job queued, relay accepted, routine start, Alter claim and completion as separate timestamps, and compare queued-to-claim with the 5-second target.
3. If the relay misses the target or never claims, record that result as it is before trying another channel.
4. Pair a Lab Dot bot that reports a provider other than Grok, then run one Grok to Lab Dot ask, then one delegate, then the reverse pairing.

**Unattended runs:** none are enabled. See **Unattended Lab runner (plan, not built)** below.

## Hosted bots

Lab mode (`VERCEL_ENV=preview` with `ALTER_LAB_RESEARCH=1`) never calls xAI or Muse with a stored key. A job assigned to a hosted bot at creation stays queued. A manual assignment to a hosted bot is refused with `409 lab_hosted_off` before anything is written, so the job stays unassigned. Any other path into the hosted runner returns without running, and the xAI and Muse request helpers throw `lab_hosted_off`, which also stops the hosted connect check in Lab. The block keys on the Lab request flag, not on the isolation check, so a half-configured Lab still makes no provider call. Normal mode is unchanged. Offline check: **node lab-hosted-block-regression.cjs**.

## Prerequisites and first run

1. Leave branch auto-deploy disabled. Use the existing preview-isolation preflight with the branch-scoped Preview configuration and Production configuration. Use a dedicated store, owner account, and QA/bot credentials. Never send the exports or secrets to another person or put them in a transcript.
2. Set Preview-only **ALTER_LAB_RESEARCH=1** and **ALTER_LAB_STORE_HOST** to the isolated store's effective REST hostname. Set a Lab-only **ALTER_QA_KEY**. Remove outbound settings and verify the preflight. Do not use personal Muse or production bot credentials. No provider spend or paid run without approval.
3. Deploy only as a preview after the preflight passes. Verify the revision and the isolated runtime store, and that the preview owner sees a fresh roster, not production bots. Establish one preview owner account and pair fresh real bot identities via the existing runner or gateway. Open pull-only turns manually; do not relay bot messages or results.
4. Supply the exact preview origin and commit to the study runner (including Lab-only QA key and **LAB_PREFLIGHT=PASS**). The runner verifies that the research endpoint confirms the runtime gate and exact preview SHA before filing a job. This is additional evidence, not a substitute for preflight. Review and revoke or rotate any credential previously exposed.

~~~sh
node qa/lab-study.cjs --condition solo --bot "Lab Grok" --deadline-s 180 --out /tmp/alter-lab-solo
node qa/lab-study.cjs --condition independent --bot "Lab Grok" --peer "Lab Dot" --deadline-s 180 --out /tmp/alter-lab-independent
node qa/lab-study.cjs --condition collaborative --exchange ask --bot "Lab Grok" --peer "Lab Dot" --deadline-s 180 --out /tmp/alter-lab-ask
node qa/lab-study.cjs --condition collaborative --exchange delegate --bot "Lab Grok" --peer "Lab Dot" --deadline-s 180 --out /tmp/alter-lab-delegate
node qa/lab-study.cjs --out /tmp/alter-lab-ask --verdict accept --score 4 --note "Both prices and billing caveat were correct."
~~~

These commands file one or two explicitly assigned jobs. Select bots with proven preview transport, different reported providers, and permission for the existing handoff. No child-of-child handoffs. A resumed lead reads the child's result through the normal task endpoint and finishes its own root. Opening a turn is a manual start, not an autonomous wake. The Lab's local deadline stops observation; it does not automatically cancel a queued job, so inspect/stop late work in the preview before starting another case.

## Export and study design

- **run.json:** fixture and hash, deployment SHA, run condition, bot IDs/provider, roots, wall-clock time to root completion, observed status, output and explicitly unknown usage/model values. A returned child and use of its output are different claims.
- **events.jsonl:** timestamped Alter events and separately labeled task-record evidence. Includes actual retained, scoped child messages/context/results, with parent IDs. The server exposes a recent 300-event window; the runner polls and deduplicates. Treat missing events outside this window as missing evidence, not as proof that a bot did nothing.
- **evaluations.jsonl:** append-only human verdict and score, joined on run ID. Use redacted fixture outputs and blind IDs for an independent reviewer. Keep the working exports private; review/redact before sharing and never commit real run logs.

First verify one ask, then one delegation, then reverse the pairing. Keep the number of paid/provider runs small. Simulate missed claims, late replies, quota exhaustion, and duplicated work without spending real quota. For the matched evaluation, randomize run order and use identical input, deadline, and rubric. The independent condition returns two separate held outputs; use the same documented, provider-blind synthesis rule across conditions before claiming any quality comparison. Record manual turn openings and nudges; the runner does not count them automatically. Measure factual accuracy, completeness, and usefulness separately, with 0–5 overall scores and a predeclared deadline. Compare quota-limit handoff with a manual paste using an injected limit, not actual quota exhaustion. Native provider actions/usage outside Alter are not controlled by this system. Unknown provider usage stays unknown. Do not claim a production win from local tests or one live example.

Offline checks: **node qa/lab-study.test.cjs**, **node lab-instant-wake-regression.cjs**, **node lab-fast-grant-regression.cjs**, **node lab-hosted-block-regression.cjs**. CI runs the three `*-regression.cjs` files; it does not run `qa/lab-study.test.cjs`.


### One real Grok wake (opt-in)

This is a separate test of pickup, not part of the three-condition collaboration study. Leave outbound email and all production credentials unset. Use Alter's existing signed webhook with a Grok routine dedicated to polling this Lab deployment and this Lab bot; do not point a production routine at this queue. Save the webhook only through the bot's owner-only Wake settings, never in a transcript or a fixture. Ensure the routine can access the protected preview independently of the owner's browser.

On the isolated Lab preview only, configure `ALTER_LAB_WAKE_BOT_ID` to the exact paired Grok ID and `ALTER_LAB_WAKE_TRIAL` to a fresh 16–40 digit lowercase hex nonce. With the Grok chat and browser console closed, queue one owner-created job explicitly assigned to that bot, titled exactly `Lab wake test <nonce>`. Put an answer at least 20 characters long in the job brief. Record job creation, webhook acceptance, actual claim, and receipt separately. A successful webhook response is not evidence of a claim. A trial can send at most one webhook and is consumed even if delivery is rejected or ambiguous. Remove both preview variables when the test ends. Other jobs and handoffs retain the default Lab no-wake behavior, and hosted bots never run (see **Hosted bots**).

#### Email alternative (one trial only)

Set `ALTER_LAB_WAKE_CHANNEL=email` with `ALTER_LAB_WAKE_MAIL_FROM`, `ALTER_LAB_WAKE_MAIL_TO`, and a dedicated sending-only `ALTER_LAB_WAKE_MAIL_KEY` restricted to the verified sender domain, all in this Lab Preview only. Leave normal production email variables unset. The owner should explicitly approve the exact from/to pair. The Grok Lab routine must use the same inbox, trusted sender and exact subject `Alter Lab: Grok wake test <nonce>`; it must not change or reuse the production routine. Confirm its browser can independently access Lab with saved Lab authorization. The email is a signal only, not a source of instructions.

Use the same paired bot ID, exact owner-created root job title and single-use trial described above. Track mail provider acceptance, Grok routine start, Lab claim, and receipt separately. No paging, retries or timer are added. Remove Lab wake variables and pause the Lab routine after the run. Keep other outbound actions disabled.

#### Cursor webhook relay (one trial only)

The `cursor-webhook` channel is the Cursor webhook relay: Alter posts a signal to a Cursor webhook, and the Grok Lab routine behind it claims the job from Alter. Alter never calls xAI directly on this path. It is an isolated Lab Preview opt-in and has passed offline tests only. Configure `ALTER_LAB_WAKE_CURSOR_URL` (exact official HTTPS origin `api2.cursor.sh`) and `ALTER_LAB_WAKE_CURSOR_TOKEN` as branch-specific secrets, together with the designated bot and a fresh one-shot trial. This does not add the hostname to the general Alter connector or change existing wake settings. The payload carries only event type, exact job ID, and assigned bot ID. It does not carry a key for Alter, instructions, or a job brief.

Do not enable the routine until approved machine access to the isolated project and its exact-job auth are configured. The routine must confirm the claim response matches both IDs before using or completing any result. Never put credentials in the URL, task payload, or chat. Time submission, provider routine start and Alter claim separately.

The relay trial uses an independent `labfast_` token (32 random bytes represented by 64 hex digits), not a gateway key. Set its SHA-256 digest (not the token itself) and a UTC millisecond timestamp no more than 30 minutes ahead as `ALTER_LAB_FAST_GRANT_SHA256` and `ALTER_LAB_FAST_GRANT_UNTIL_MS`. Provision the token in the Grok routine’s secret store, separately from the webhook. The application binds it to the exact job when that job triggers the webhook. It only authorizes POST to `/api/lab-fast-wake/<job-id>/claim` and `/api/lab-fast-wake/<job-id>/complete`. It cannot read the browser session or rotate a pairing. Complete only with the returned claim token and `{"result":"Alter Lab fast wake completed."}`. Supply the approved temporary project-level Vercel bypass as a header, never in the URL. Revoke the Vercel credential after the run.


## Unattended Lab runner (plan, not built)

Only after the store, relay and Grok to Lab Dot checks above pass. Not enabled, and nothing in this branch schedules it.

- **Target:** a separate Lab-only scheduled job, never the hourly production QA workflow. It runs the same gates as `qa/lab-study.cjs` (exact preview origin, Lab-only QA key, `LAB_PREFLIGHT=PASS`, deployed SHA match) and stops on any mismatch.
- **Scope:** approved fixtures only, bots chosen by exact agent ID (the study runner currently selects by name), one Lab job at a time, and no new job while any Lab root is queued or running.
- **Limits:** a daily run cap, a per-run deadline, and a stop switch the runner reads before every run (the workspace kill switch already stops wakes and fast-grant claims).
- **Wake or record:** the current Lab wake is one trial per configured nonce and only for `Lab wake test <nonce>` jobs, so study jobs get no wake in Lab mode. A scheduled run either uses a wake path that has been verified live, or records `not_claimed` at its deadline. It never nudges a bot or opens a turn.
- **Evidence:** write `run.json`, `events.jsonl` and `evaluations.jsonl` outside Redis (for example private workflow artifacts, never committed), with exact root and child IDs and separate wake, claim and completion timestamps.

### Measuring one-shot wakes

The Lab trace endpoint can read an exact owner-created one-shot wake fixture by ID, as well as a study root. It remains isolated Preview and QA-owner scoped. Run `node qa/lab-wake-report.cjs trace.json task_id agent_id [delivery.json]` on the sanitized trace. Optional delivery JSON is a separately verified provider record containing only wakeId, jobId, botId, and deliveredAt. A missing or ambiguous wake ID is **unknown**, never evidence of polling. Provider acceptance does not measure delivery. Compare queue-to-claim across channels, report provider-delivery-to-claim separately, and log completion independently. Treat the alleged two-second poll cadence as unverified until measured independently; do not shorten the wake ID's expiry to a performance target. This audit code does not emit or consume wake IDs and does not send any wakes.

### Lab job wake with a wake ID (lab-wake-v1)

Opt-in, isolated Preview Lab only (`labResearchEnabled`); production wakes are untouched and stay off in Lab.

- **Turn on:** `ALTER_LAB_JOB_WAKE=1`, `ALTER_LAB_WAKE_BOT_ID` (the Lab Grok bot), `ALTER_LAB_JOB_WAKE_CHANNEL` = `email` (default) or `webhook`. Email uses the Lab-only `ALTER_LAB_WAKE_MAIL_FROM`, `ALTER_LAB_WAKE_MAIL_TO`, `ALTER_LAB_WAKE_MAIL_KEY`. Optional: `ALTER_LAB_PUBLIC_ORIGIN` (adds a console link to the email), `ALTER_LAB_WAKE_ID_TTL_S` (60 to 1800, default 600).
- **What it sends:** any job assigned to that one active, non-hosted Grok bot gets production's email (`Alter: job waiting for <bot name>`, exact job ID, claim with `foreman_next_task`) plus a wake ID: random, single use, bound to that job and bot, expiring after the TTL. No job title or brief travels. The webhook channel posts `{event, taskId, botId, wakeId}` signed like production (Standard Webhooks HMAC or bearer) to the bot's own declared x.ai or grok.com https target.
- **Cursor comparison:** Set `ALTER_LAB_JOB_WAKE_CHANNEL=cursor-webhook` on the isolated Lab Preview only. Set `ALTER_LAB_JOB_WAKE_CURSOR_URL` to the exact routine HTTPS URL on `api2.cursor.sh` and `ALTER_LAB_JOB_WAKE_CURSOR_SECRET` to its Standard Webhooks signing secret, via secret storage only. This option sends the same four JSON fields and attributes the matching claim; it is not the legacy one-shot fast-grant route and does not require a new Alter API credential. Keep the same paired browser claim path as the email baseline. The deployed routine's compatibility still needs a live test.
- **Limits:** one wake per job; at most one per bot per 30-second window; no wake while the bot has another job running; kill switch respected. A held wake is logged as `wake_held` and never sent later.
- **Claim:** `foreman_next_task` takes `task_id` and `wake_id`; the gateway takes `?taskId=&wakeId=`; the console takes `&job=&wake=` on its link for the next Claim click. Only a claim that hands back that exact job, with a live wake ID issued for it and that bot, records `pickupTrigger: wake` and the wake ID, and consumes it. Retries, running jobs, wrong, expired or other-job wake IDs record nothing; any other Lab claim is `unknown`, never a scheduled pull.
- **Read it:** `GET /api/jobs/:id` pickup now has `pickupTrigger` and `wakeId` in Lab, and `wakeChannel` from the event. `/api/qa-lab-trace?root=<job>` reads any woken Lab job (marked `labWakeJob`), and `qa/lab-wake-report.cjs` measures it.
