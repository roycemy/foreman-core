# VoiceRoom Phase 4: one Lab handoff

**Prep only.** Start `0d19fd650cd413eccf46142d5bd6e25661ff94a1`; the candidate is the exact review-branch commit containing this plan and the branch-specific no-auto-deploy rule. It includes `lab-wake-v1` at `e601aded29bdc714237c89c3bf090a458670a9c2`. No Lab deploy is authorized yet. After separate approval, confirm the exact intended SHA and manually deploy only that tree to isolated Lab Preview. No merge into `lab-safety` or `main`, other branch change, production setting, alias change or production deploy. This checks the study/gateway handoff, not the separate VoiceRoom UI or a native provider task link.

**No-go until ready:** Check the isolated Lab runtime and empty queue, exact deployment SHA, clear Lab kill switch, and live roster. `agent_272fff2d19` must still be the active external Grok seat. A different active external lead with a proven Lab transport and permission to hand off must be paired; none is verified here. The study CLI requires the lead and peer to report different providers. Confirm the approved Lab-only Grok email routine can reach the protected Preview and invoke exact-ID MCP without opening Grok's console. If any check fails, stop without creating a job.

| Lab Preview setting | During the approved window | Afterward |
|---|---|---|
| `ALTER_LAB_JOB_WAKE` | `1` | Unset first |
| `ALTER_LAB_WAKE_BOT_ID` | `agent_272fff2d19` | Unset trial value |
| `ALTER_LAB_JOB_WAKE_CHANNEL` | `email` | Unset; no webhook/Cursor fallback |
| `ALTER_LAB_WAKE_MAIL_FROM`, `ALTER_LAB_WAKE_MAIL_TO`, `ALTER_LAB_WAKE_MAIL_KEY` | Approved Lab sender, approved Grok routine inbox, dedicated send-only credential via secret settings | Unset all three; pause Lab routine |

Keep required isolated Preview config (`VERCEL_ENV=preview`, `ALTER_LAB_RESEARCH=1`, pinned `ALTER_LAB_STORE_HOST`, isolated store REST credentials, Lab-only `ALTER_QA_KEY`). Never copy production wake/mail/model settings. Leave optional runner link and trial nonce unset; default wake ID lifetime 600 seconds. Verify preflight with `LAB_PREFLIGHT=PASS`, Lab QA access, exact `LAB_BASE` and `LAB_DEPLOYMENT_SHA` before submission. Apply and verify wake-off cleanup on the active Preview, not just its future settings.

**One run:** With Grok's console closed, run one `qa/lab-study.cjs` collaborative `delegate` case with the verified lead and Grok as peer, once, 180-second observation deadline. One root submission and exactly one child are the single handoff; no separate probe, manual rescue, or repeat. Lead claims root, hands one scoped arithmetic check to Grok using the existing gateway. The provider accepts the Lab email; the native Grok routine claims that exact child using the supplied wake ID and completes with a distinctive sentence under 1,000 characters. Lead reads the returned child and finishes the root. If needed, opening the lead's turn is logged as manual; never nudge Grok.

**Evidence and decision:** Trace must show an exact linked child assigned to Grok (`queued`), email `relay_accepted` (not inbox delivery), the matching child/bot/wake ID at `claimed`, and child then root `finished`. Keep separate timestamps. `claimed_used` is the child's scoped report or result naming the contribution. `verified_used` is the completed root containing the intended, claimed child's distinctive result. It will be false for an answer over 1,000 characters; check `claimed_used` and review the retained raw results privately, but do not promote that to automatic verification. Demo PASS needs one legitimate child, correlated native claim within 5,000 ms of queueing, and useful child/root completions with demonstrable reuse. Missing or late claim, wrong executor/ID, or a missing completion or usable evidence fails that acceptance check. Record actual timings once, no retries. Deadline stops observation, not work.

**Kill:** In isolated Lab Emergency Controls, choose **Pause all bots now**; verify paused and inspect any running job separately (this does not recall email or cancel native work).

**Rollback:** Keep Lab paused, disable the wake env/routine, restore the pre-trial wake-off Preview or redeploy it explicitly with wake off, and verify the prior Lab SHA and no pending work; never touch production.

**Royce only:** 1. Approve the exact Preview build, one run and Lab sender/inbox scope. 2. Confirm the intended real lead and Grok seat/routine are available in Lab, keep Grok closed and do not nudge it. 3. Review the trace before any second run or provider switch.
