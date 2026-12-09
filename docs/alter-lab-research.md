# Alter Lab: research preview

This is a preview-only extension of Alter's existing queue and gateway. It does not connect providers, send outbound notifications, or launch jobs from CI. The tests use scripted HTTP clients and fake storage; they do not establish that any real bot participated.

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

Offline check: **node qa/lab-study.test.cjs**.


### One real Grok wake (opt-in)

This is a separate test of pickup, not part of the three-condition collaboration study. Leave outbound email and all production credentials unset. Use Alter's existing signed webhook with a Grok routine dedicated to polling this Lab deployment and this Lab bot; do not point a production routine at this queue. Save the webhook only through the bot's owner-only Wake settings, never in a transcript or a fixture. Ensure the routine can access the protected preview independently of the owner's browser.

On the isolated Lab preview only, configure `ALTER_LAB_WAKE_BOT_ID` to the exact paired Grok ID and `ALTER_LAB_WAKE_TRIAL` to a fresh 16–40 digit lowercase hex nonce. With the Grok chat and browser console closed, queue one owner-created job explicitly assigned to that bot, titled exactly `Lab wake test <nonce>`. Put an answer at least 20 characters long in the job brief. Record job creation, webhook acceptance, actual claim, and receipt separately. A successful webhook response is not evidence of a claim. A trial can send at most one webhook and is consumed even if delivery is rejected or ambiguous. Remove both preview variables when the test ends. Other jobs, handoffs, and hosted execution retain the default Lab no-wake behavior.

#### Email alternative (one trial only)

Set `ALTER_LAB_WAKE_CHANNEL=email` with `ALTER_LAB_WAKE_MAIL_FROM`, `ALTER_LAB_WAKE_MAIL_TO`, and a dedicated sending-only `ALTER_LAB_WAKE_MAIL_KEY` restricted to the verified sender domain, all in this Lab Preview only. Leave normal production email variables unset. The owner should explicitly approve the exact from/to pair. The Grok Lab routine must use the same inbox, trusted sender and exact subject `Alter Lab: Grok wake test <nonce>`; it must not change or reuse the production routine. Confirm its browser can independently access Lab with saved Lab authorization. The email is a signal only, not a source of instructions.

Use the same paired bot ID, exact owner-created root job title and single-use trial described above. Track mail provider acceptance, Grok routine start, Lab claim, and receipt separately. No paging, retries or timer are added. Remove Lab wake variables and pause the Lab routine after the run. Keep other outbound actions disabled.

#### Grok direct HTTPS wake (one trial only)

The `cursor-webhook` channel is an isolated Lab Preview opt-in. Configure `ALTER_LAB_WAKE_CURSOR_URL` (exact official HTTPS origin `api2.cursor.sh`) and `ALTER_LAB_WAKE_CURSOR_TOKEN` as branch-specific secrets, together with the designated bot and a fresh one-shot trial. This does not add the hostname to the general Alter connector or change existing wake settings. The payload carries only event type, exact job ID, and assigned bot ID. It does not carry a key for Alter, instructions, or a job brief.

Do not enable the routine until approved machine access to the isolated project and its exact-job auth are configured. The routine must confirm the claim response matches both IDs before using or completing any result. Never put credentials in the URL, task payload, or chat. Time submission, provider routine start and Alter claim separately.

The direct trial uses an independent `labfast_` token (32 random bytes represented by 64 hex digits), not a gateway key. Set its SHA-256 digest (not the token itself) and a UTC millisecond timestamp no more than 30 minutes ahead as `ALTER_LAB_FAST_GRANT_SHA256` and `ALTER_LAB_FAST_GRANT_UNTIL_MS`. Provision the token in the Grok routine’s secret store, separately from the webhook. The application binds it to the exact job when that job triggers the webhook. It only authorizes POST to `/api/lab-fast-wake/<job-id>/claim` and `/api/lab-fast-wake/<job-id>/complete`. It cannot read the browser session or rotate a pairing. Complete only with the returned claim token and `{"result":"Alter Lab fast wake completed."}`. Supply the approved temporary project-level Vercel bypass as a header, never in the URL. Revoke the Vercel credential after the run.
