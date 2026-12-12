# VoiceRoom Phase 3: revised contribution trace

**Pinned base:** `lab-wake-v1` at `e601aded29bdc714237c89c3bf090a458670a9c2`. The remote head matched before and after the work. The patch applies cleanly to that exact base. This is an uncommitted local patch for review, with no push, merge, deploy, or live run.

The patch changes only `createCapture` in `qa/lab-study.cjs` and adds fixtures to `qa/lab-study.test.cjs` without replacing existing assertions. The trace endpoint and deployment preflight are unchanged. Baseline: [capture](https://github.com/roycemy/foreman-core/blob/e601aded29bdc714237c89c3bf090a458670a9c2/qa/lab-study.cjs#L28-L46), [preflight](https://github.com/roycemy/foreman-core/blob/e601aded29bdc714237c89c3bf090a458670a9c2/qa/lab-study.cjs#L63-L64), [metadata endpoint](https://github.com/roycemy/foreman-core/blob/e601aded29bdc714237c89c3bf090a458670a9c2/api/index.js#L3013-L3032).

## Schema

| Fields | Meaning |
|---|---|
| `schema`, `runId`, `at`, `type` | Version `1`, run ID, observation time and type `contribution`. A row is a complete snapshot of the observed state, emitted when the evidence changes. |
| `taskId`, `parentId`, `from`, `to`, `contributionId` | Child, direct root, sender, intended recipient, and `brief:<childTaskId>`. The intended recipient comes from the handoff event or the root's pinned Lab peer if the child ID matches. No current-assignee fallback when intent is unknown. |
| `queued` | Direct child exists, has `createdAt`, and its recorded assignee matches the intended recipient. |
| `claimed`, `misdelivered`, `actualAssignee` | `claimed` requires a `startedAt` stamp and matching assignee. A different recorded assignee sets `misdelivered`, keeps the actual assignee, and never gets a delivery stamp. |
| `claimed_used` | A report by the intended bot on the child, or the intended child's result, names the contribution ID or contains the full normalized distinctive brief. This is self-report evidence. A child result that only echoes the original brief is excluded; an intended child report naming the contribution ID still counts. |
| `verified_used` | The intended, claimed child's distinctive result appears in the completed root's final. Proves text reuse, not causality. The whole retained child result is the excerpt, not a selected prefix. Missing output, brief-only echoes, unclaimed or misdelivered output, fewer than 10 normalized characters, and more than 1,000 raw characters do not qualify. |
| `evidencePointer` | IDs for child, handoff or pinned-peer root, reported use or child-result evidence. On a verified match, `verifiedUseTaskId` is the root ID and `verifiedExcerptSource` is `child_result`; otherwise both are null. No raw text added to the contribution row. |

The existing writer also adds `id` and `observedAt`. `queued`, `relay_accepted`, `claimed`, and `finished` timing stamps are separate rows and carry source timestamps, not a combined delta. Relay acceptance is a recorded provider acceptance, not a claim. Legacy offer and valid claim rows remain available. `run.json.usedInFinal` stays unchanged; the new verdicts belong to the contribution rows.

## Offline tests

| Case | What passed |
|---|---|
| 1 | Queued child without a claim has a queue stamp and no delivery stamp. |
| 2 | A claim does not imply claimed use; four latency stamps appear separately. |
| 3 | The intended child's report or result can assert use, but only the completed root result matching the claimed peer output can verify it. Wrong-task and wrong-bot reports, plus HTML comments/templates in the root, do not count. |
| 4 | Reassignment preserves the intended and actual identities without crediting delivery. State isn't emitted twice on replay. The root's pinned peer provides intent when the handoff event isn't present. |
| 5 | A matching 300-character prefix cannot hide an invented suffix. |
| 6 | An oversize excerpt cannot verify use even if the root contains it. |
| 7 | Sending metadata alone to `ingest` throws `Trace payload malformed`. |
| 8 | The same metadata shape passes the separate deployment-SHA preflight. The mock stops at roster lookup, before any job submission or file write. |

### Revision checks

- A completed root echoing its own brief, or a child with no result, cannot verify use.
- A completed root reusing the intended and claimed peer's distinctive result verifies use and points to the root. Verification does not make `claimed_used` true.
- Exact and partial child brief echoes count for neither field. A child-scoped report naming the contribution ID still counts as claimed use, but not verified use.
- A result appearing in the root does not qualify if the child was misdelivered or never claimed. A running root and short excerpts do not qualify either.

The three-test offline command and full output are in the attached test log. These are fixture results, not a live Grok claim or native handoff.
