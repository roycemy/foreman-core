# Alter QA bot (Explorbot) — setup

The QA bot is [Explorbot](https://github.com/testomatio/explorbot), an AI agent that clicks around the live Alter dashboard like a relentless QA engineer and writes reports on what it finds. It runs free on GitHub Actions, once an hour, and its reports land as downloadable artifacts on each run.

It can only explore and file small test jobs. A server-side QA mode (cookie set by `/api/qa-mode`) blocks every destructive control while it browses: no stop, dismiss, delete, kill switch, reset, disconnect, approvals, grants, or settings changes.

## One-time setup (about 5 minutes)

**1. Make a free Groq key (this powers the bot's brain, no card needed):**
1. Go to https://console.groq.com and sign up (Google sign-in works).
2. Click **API Keys** in the left menu.
3. Click **Create API Key**, give it any name (e.g. `alter-qa`), and copy the key (starts with `gsk_`).

**2. Put the key in this repo as a secret:**
1. Open this repo on GitHub.
2. Click **Settings** (top right of the repo page).
3. In the left menu, click **Secrets and variables**, then **Actions**.
4. Click **New repository secret**.
5. Name: `GROQ_API_KEY` (exactly this, all caps).
6. Secret: paste the `gsk_` key.
7. Click **Add secret**.

**3. Turn it on:**

Nothing else. The workflow file (`.github/workflows/alter-qa.yml`) runs every hour at minute 17, and you can start one by hand anytime: **Actions** tab → **Alter QA (Explorbot)** → **Run workflow**.

## Reading what it finds

1. Open the repo's **Actions** tab.
2. Click any run of **Alter QA (Explorbot)**.
3. Scroll to **Artifacts** at the bottom and download `alter-qa-reports-<number>`.
4. Inside, `reports/` has the written findings (markdown + HTML), `tests/` has any Playwright tests it saved, `screencasts/` when enabled.

## Notes

- Free Groq tier is rate-limited (roughly 30 requests/min, ~1K requests/day per model). Hitting the daily cap just fails that hour's run; the next hour retries. No cost ever.
- Test jobs the bot files are prefixed "QA" and are trivial by design. Real bots (Instinct, Grok, Muse) may claim and answer them — that is the point.
- To pause the QA bot: **Actions** tab → **Alter QA (Explorbot)** → **...** menu → **Disable workflow**.

## Delegation probe (alter-qa-delegation.yml)

Runs hourly at :47 (and on demand) from `qa/delegation-probe.cjs`. It files ONE
"QA collaboration probe" job through the same `/api/tasks` path the task box uses
(filing wakes the bot), assigned to a lead bot. The brief requires the lead to delegate
one "QA collab part" sub-job to every other active bot and combine their answers. The
probe then watches for up to 16 minutes: did the lead claim it, did parts appear, did the
other bots claim and finish theirs, did the lead finish with a combined result. Bots with
no instant wake (Muse today) are reported as awaiting manual pickup, not failures. The run
goes red when the lead or an instant-wake bot drops its work. Every run also measures
timing per step (wake+claim, handoff to each bot, each finish, the combine, total) and
names the bottleneck with a concrete "cut" suggestion. Reports land as the
`alter-delegation-report-*` artifact (`qa/delegation-report.md`).

Setup: one shared key `ALTER_QA_KEY` must exist both as a GitHub repository secret
(workflow side) and as a Vercel env var (server side). The server accepts only
"QA "-prefixed titles from this path and rate-limits it per IP.
