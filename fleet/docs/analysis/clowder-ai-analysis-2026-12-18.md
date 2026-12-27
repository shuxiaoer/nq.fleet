# clowder-ai → nq.fleet: adoption analysis

- **Author**: Sisyphus (orchestrator), with fleet-ningque (CTO) review of the model-config layer.
- **Date**: 2026-12-18.
- **Subject**: `zts212653/clowder-ai` (MIT, ~4.2k stars), a "platform layer" above agent CLIs
  (Claude Code, Codex, Gemini CLI, opencode) that turns isolated agents into a team.
- **Source of truth**: the repo at commit `e6478174c0662294b0f48beafb075edb8afa2eb4`. DeepWiki was
  unreachable during analysis (repeated transport failures), so every claim below is backed by a
  code entity in the repo, not by docs prose.
- **Scope**: read-only. No code was changed.

## 0. Executive summary

clowder-ai and nq.fleet solve the same problem from opposite ends. nq.fleet is an **opencode
plugin**: it registers agents and routes `task()` calls, but it has no durable state of its own —
everything lives in opencode's session store plus a small `state.json`. clowder-ai is a **standalone
platform** (Fastify + Next.js + Redis + SQLite) that owns the whole lifecycle: identity, memory,
review, approval, and isolation. The transferable value is not "become clowder-ai"; it is a handful
of specific mechanisms that close real gaps in nq.fleet.

Three premises in the original brief were tested against the code and **two do not hold at HEAD**:

1. **Cross-model review is *not* enforced in clowder-ai.** Code enforces only `reviewer ≠ author`
   (identity). The cross-family matcher (`reviewer-matcher.ts`) has **zero production callers**. The
   repo's own iron law permits a same-family reviewer (changed 2026-10-10). nq.fleet's `fleet_judge`
   already goes further (it takes `author_family` / `judge_family`). → do **not** adopt their model.
2. **The SOP Guardian is *not* a pre-action state machine.** It is a post-hoc, agent-invoked trace
   evaluator; the stage field is freely settable ("bulletin-board lanes, not a mandatory pipeline").
   → adopt the *predicate layer*, not a stage machine.
3. **The Approval Hub *is* a genuine hard-enforced CAS state machine** (Redis Lua: atomic
   approve + lease, envelope-digest binding, approval ≠ completion). → this is the strongest
   adoption candidate.

Two more brief premises were corrected by the A2A/worktree crew (M7): the "five-tuple handoff
protocol" is prose with no schema behind it, and the "runtime worktree" isolates the server binary,
not the agents (it does not stop agents from editing source).

The single most important structural fact: clowder-ai's "anti-compression identity" is **not** a
memory feature. The persona is recompiled from `CatConfig` on every invocation and delivered through
the CLI's **native system role** (`--system-prompt-file` / `--append-system-prompt` for Claude,
`-c developer_instructions` for Codex), which compaction does not rewrite; it is content-addressed by
`l0Hash`. Only dynamic state is restored post-compaction, by a PreCompact seal that re-injects a
"cold packet". nq.fleet currently has no equivalent: role prompts are static text rebuilt at plugin
init, with no content hash and no compaction-aware re-projection.

## 1. clowder-ai mechanisms (evidence-backed)

### M1 — Persistent identity via the native system role, content-addressed by `l0Hash`

**How it works.** `buildStaticIdentity` compiles identity, personality, rules, roster, and workflow
triggers from `CatConfig` on every invocation; only per-invocation "pack blocks" go in the user
message. The identity text is SHA-256 hashed (`l0Hash`); a changed identity produces a new agent name
and must start a new CLI session, and a mutated on-disk agent file fails launch.

**Code entities.**
- `packages/api/src/domains/cats/services/context/SystemPromptBuilder.ts` — `buildStaticIdentity`,
  `buildStaticIdentityPackOnly` (comment: the system role survives compression).
- `packages/shared/src/types/cat.ts` — `CatConfig` (`roleDescription`, `personality`, `restrictions`,
  `strengths`, `relationshipKey`).
- `packages/api/src/domains/cats/services/agents/providers/agy-native/agy-native-agent-file.ts` —
  `materializeAgyNativeAgentFile` (Antigravity/Gemini path): `l0Hash`, agent name, immutability check.
- `packages/shared/src/types/session.ts` — `NativeSessionBinding.l0Hash`.
- `packages/api/src/domains/cats/services/agents/providers/CodexAgentService.ts` —
  `-c developer_instructions:developer_instructions=agent`.

**nq.fleet today.** Role prompts are static strings assembled once at plugin init from
`fleet/agents.js` (`buildFleetRolePrompt`, `buildFleetAgents`) + `fleet/fleet.yaml`; they are not
content-hashed and carry no compaction-aware separation between identity and dynamic state.

**Recommendation (P1).** Make each Fleet role prompt a pure function of `fleet/registry.js` + a
content hash, and keep dynamic state (goal, todos, decision-log path) out of the identity prompt.
Concretely: add a `promptHash(role)` to `fleet/agents.js` and store it on the agent definition; use
the hash to detect a role prompt changing mid-run. This is cheap and closes the "identity is just a
string" gap.

### M2 — Context epoch + post-compaction "cold packet" re-projection

**How it works.** Each `user::cat::thread` scope has a generation counter and a `cold|hot` mode. Only
a **provider-emitted compaction event** advances the epoch (token/message drops are telemetry and
never advance it). A new epoch is `cold`, forcing a full rebuild of projected context instead of an
unseen delta. A PreCompact hook seals the session; a SessionStart(compact) hook re-injects a "cold
packet" (identity + role + memory cues + SOP bookmark) via `additionalContext`.

**Code entities.**
- `packages/api/src/domains/cats/services/session/context/ContextEpochOwner.ts` — epoch scope,
  `applyAuthoritativeCompactionToEpoch`, `resolve` (CAS), `observeCompaction`.
- `packages/api/src/domains/cats/services/stores/redis/RedisContextEpochStore.ts` — Lua CAS.
- `packages/api/src/domains/cats/services/session/context/PresentationLedger.ts` — per-epoch dedupe
  (reserve/commit/release; commit only on a provider receipt).
- `packages/api/src/routes/session-seal-handler.ts` — `createSealOnPreCompact`.
- `packages/api/src/routes/session-compaction-surface.ts` — latest-digest route +
  `postCompactContextFor`.
- `packages/api/src/domains/cats/services/agents/routing/post-compact-context-projector.ts`.
- `.claude/hooks/f24-pre-compact.sh`, `.claude/hooks/f24-post-compact-bootstrap.sh`.

**nq.fleet today.** `src/store.js` has no generation counter; nothing re-projects goal/decision state
after a compaction. The `pstack_history` / `recall` skills read transcripts but are not
compaction-hook-driven.

**Recommendation (P2).** Add a `contextEpoch` / `contextMode` per `(session, role)` to
`src/store.js`, and treat a compaction event as a signal to re-read the goal + decision log rather
than trust an unseen delta. This is a design principle more than a feature: never let a compaction
silently drop state the agent was relying on.

### M3 — Hybrid evidence store (SQLite FTS5 + sqlite-vec, RRF fusion) + pull-based memory cues

**How it works.** Evidence items carry `anchor`, `kind`, `status`, `provenance` tier, `authority`,
`supersededBy`. Retrieval is hybrid: FTS5 lexical + sqlite-vec nearest-neighbour fused by reciprocal
rank fusion (k=60) with a CJK up-weight. Retrieval is **pull-based**: a compact "cue" envelope
(title, summary, anchor, revision, whyNow) is injected, and the agent must call a drill tool to fetch
the full record at an exact revision; the read is revision-checked
(`source_corrected` / `superseded` / `source_forgotten`) and consumption-tracked.

**Code entities.**
- `packages/api/src/domains/memory/SqliteEvidenceStore.ts` — `hybridPassageRRFSearch`,
  `searchWithMeta`.
- `packages/api/src/domains/memory/schema.ts` — `evidence_docs`, `evidence_fts`, `evidence_passages`,
  `evidence_vectors` (vec0), `edges`, `entity_registry`, `reflection_outputs`, `task_trajectories`,
  `summary_segments`, `recall_events`.
- `packages/api/src/domains/memory/interfaces.ts` — `EvidenceItem`, `EVIDENCE_KINDS`, `SearchOptions`.
- `packages/api/src/domains/memory/CoverageSearchService.ts` — two-scope search with explicit
  `gaps` / `degraded` reporting.
- `packages/api/src/domains/memory/cue/format-memory-cues.ts` — cue envelope + drill instructions.
- `packages/api/src/domains/memory/cue/sources/DecisionMemoryCueSource.ts` — revision-checked read.
- `packages/api/src/domains/memory/consumption-prior.ts` — Bayesian-shrunk CTR rerank.

**nq.fleet today.** Decision log is a TSV (`.pstack/decision.tsv`, written by `pstack_decision_log` /
`src/tools.js`) with no status/supersession/provenance fields; there is no semantic search, no
evidence store, and no cue/drill mechanism. Dispatch history (`dispatches.jsonl`) stores only a
120-char prompt preview, not outcomes.

**Recommendation (P1).** Add `status`, `superseded_by`, and `source` columns to the decision-log
schema (or move it to SQLite with FTS5). This is the cheapest way to make decisions queryable and
time-aware. The cue/drill pattern is a larger lift; note it as a direction, not an immediate change.

### M4 — Cross-model review: enforced as `reviewer ≠ author`, not `different family`

**How it works.** The README claims "Claude writes, GPT reviews. Built-in". The code only blocks the
same identity reviewing itself: `RequestReviewUseReceiptService.prepare` returns `reason:
'self_review'` when `scope.catId === reviewerCatId`. The cross-family matcher
(`reviewer-matcher.ts`: `resolveReviewer`, `canReview`) has **no production callers** (only its own
file + a test). The repo's iron law (`cat-cafe-skills/manifest.yaml`) permits a same-family
different-individual reviewer, dated 2026-10-10.

**Code entities.**
- `packages/api/src/infrastructure/capability-evolution/adapters/request-review/request-review-use-receipt.ts`
  — `prepare` (self_review), `matchesLocalReview`, `bindCurrentReviewer`.
- `packages/api/src/domains/cats/services/collaboration/reviewer-matcher.ts` — `resolveReviewer`,
  `canReview` (uncalled).
- `packages/api/src/routes/callback-skill-consumption-routes.ts` — 409 on `self_review`.
- `packages/api/src/routes/native-thread-review-routes.ts` — the file named in the brief; it is a
  user-triggered "start a review on a native session" endpoint with **no** author/family check.

**nq.fleet today.** `fleet_judge` (`fleet/tools.js`) takes `author_family` / `judge_family` and
`fleet/engine.js` computes a `degraded_independence` flag — but it is advisory (not enforced in the
single-judge path), and all 10 roles run on the same provider family (`H/`), so by the code's own
family definition a Fleet judge can never be independent of a Fleet author.

**Recommendation (P2).** Do not adopt clowder-ai's model. Adopt the *enforcement shape*: a
prepare → bind → record ledger that ties a review to one reviewer invocation, and make
`degraded_independence` a hard gate in the merge path (reject a degraded verdict), not a flag.

### M5 — SOP Guardian: a post-hoc, agent-invoked trace evaluator (not a gate)

**How it works.** The YAML declares stages are "bulletin-board lanes, not a mandatory serial
pipeline"; the type file says "存信息，不控制流程" (store information, don't control the flow). The
`PUT /api/backlog/:itemId/workflow-sop` route accepts any stage with only a version-conflict check.
The evaluator runs ten predicate types over a `SopTrace` (commands, git state, env, handles, changed
files, diff context) and produces a `fix` / `keep_observe` packet routed to the rule owner. It is
invoked by the agent via the `publish_verdict` tool, not by a blocking hook. Many blocker rules are
`manual_only` (evaluator returns `skipped`).

**Code entities.**
- `sop-definitions/development.yaml` — lanes-not-pipeline.
- `packages/shared/src/types/workflow-sop.ts` — store-information philosophy.
- `packages/api/src/routes/workflow-sop.ts`, `callback-workflow-sop-routes.ts` — freely settable stage.
- `packages/api/src/infrastructure/harness-eval/sop/sop-predicate-evaluator.ts` — `evaluatePredicate`.
- `packages/api/src/infrastructure/harness-eval/sop/sop-predicate-types.ts` — 10 predicate types.
- `packages/api/src/infrastructure/harness-eval/sop/sop-design-gate-evidence.ts` — review packet bound
  to exact HEAD SHA + self-check receipt.
- `packages/api/src/infrastructure/harness-eval/sop/sop-state-predicates.ts` — `reviewer_not_author`.
- `packages/api/src/infrastructure/harness-eval/publish-verdict/sop-generator-adapter.ts` — the only
  runtime caller.

**nq.fleet today.** No SOP state machine; the closest is the queue task status enum
(`fleet/queue.js`) + wave states/gates (`fleet/waves.js`) + the loop exit condition
(`src/loop.js`). Playbooks are prose.

**Recommendation (P3).** Adopt the *predicate layer*, not a stage machine: a typed predicate per rule
over a command + git trace. Treat rules with no machine predicate as unenforced. This fits nq.fleet's
existing `fleet/engine.js` deterministic-judge philosophy.

### M6 — Approval Hub: a real CAS state machine (the strongest adoption candidate)

**How it works.** An agent's cross-thread `assign_work` message is held as a proposal and delivered
only after the owner approves. Proposal states `pending → approved | rejected`, with rollback to
`pending` and `superseded`; publication `staged → anchored | tombstoned`; a lifecycle projection
(resolution × materialization) where only an accepted approval may have a materialization state; and
an epoch `legacy_active → draining → fenced → v1_active`. Approval and the side effect are **atomic**
(Lua: check owner + `envelopeDigest` + pending, then flip to approved and write the execution lease
in one script; a repeated approve returns `replayed`). Approval is **not** completion: a legacy
"approved" row is recorded as `outcome_unknown` unless an effect proof exists.

**Code entities.**
- `packages/api/src/domains/approval-hub/ApprovalIngress.ts` — `publishOnce` (two-phase commit),
  `validateOrigin`.
- `packages/api/src/domains/approval-hub/ApprovalProducerRegistry.ts` — 11 producers behind one
  `IApprovalAdapter` port.
- `packages/api/src/routes/dispatch-proposal-routes.ts` — approve / reject (403 unless owner).
- `packages/api/src/routes/callbacks.ts` — agent requests approval (retry-key + envelope validation).
- `packages/api/src/domains/approval-hub/stores/redis/RedisDispatchProposalLifecycle.ts` — Lua CAS.
- `packages/api/src/domains/approval-hub/stores/redis/RedisDispatchActionApproval.ts` —
  `APPROVE_AND_CLAIM_ACTION_LUA` (atomic approve + lease).
- `packages/shared/src/types/approval-hub.ts`, `approval-lifecycle.ts`, `dispatch-proposal.ts`.

**nq.fleet today.** Approval is advisory: `fleet/demand.js` (PR cap) + `fleet/budget.js` (token/USD
budget) are read-only snapshots; the dispatch router in `src/index.js` does not call a budget
preflight. There is no proposal store, no CAS transition, no approval-vs-execution separation.

**Recommendation (P1).** This is the highest-value adoption. Build a proposal store for
fleet-initiated actions that need human approval (e.g. opening a PR, merging, spending budget), with
CAS transitions and an envelope digest binding approval to the exact action proposed. Reuse the
existing `fleet/demand.js` / `fleet/budget.js` gates as the predicate layer. Approval must be
separate from execution, and a repeated approve must be idempotent (`replayed`).

### M7 — A2A handoff + runtime worktree isolation

**How it works (A2A).** Messages enter a durable queue scoped by `threadId:userId`; each entry must
declare an explicit kind (`conversation_input` / `message_wake` / `private_input`) and, for the
non-conversation kinds, an exact target. After a cat's reply completes, line-start `@mention`s are
parsed from the text and the next hop is published as a `message_wake` entry carrying
`a2aParentInvocationId`, with a chain-depth cap (`MAX_A2A_DEPTH`, default 15). Holding the ball is a
separate MCP tool (`cat_cafe_hold_ball`) that registers a wake; the server re-invokes the holder in
the same thread, keyed `ball-custody-wake:<taskId>:<ts>` so retries are idempotent.

**Code entities (A2A).**
- `packages/api/src/domains/cats/services/agents/invocation/InvocationQueue.ts` — `scopeKey`
  (thread+user), `requireAdmissionContract` (kind + exact target).
- `packages/api/src/domains/cats/services/agents/invocation/InvocationTracker.ts` — `slotKey`
  (`threadId:catId`), one active slot per thread+role.
- `packages/api/src/domains/cats/services/agents/routing/a2a-mentions.ts` — `analyzeA2AMentions`
  (max 2 targets, self-filter, longest-match token boundary).
- `packages/api/src/domains/cats/services/agents/routing/route-serial.ts` — depth cap + durable
  `message_wake` publish after the response completes.
- `packages/mcp-server/src/tools/callback-tools.ts` — `cat_cafe_hold_ball` (`reason` + `nextStep`
  required; `wakeAfterMs` or `wakeWhen`).
- `packages/api/src/domains/cats/services/agents/routing/void-hold-detect.ts` — `evaluateVoidHold`
  (a hold claimed in text without the tool call is flagged).
- `packages/api/src/domains/ball-custody/BallCustodyWakeSender.ts` — idempotent wake delivery.
- `packages/api/src/domains/cats/services/agents/routing/multi-mention-state-machine.ts` —
  `pending → running → {partial, done, timeout, failed}`.
- `packages/api/src/domains/ball-custody/OrdinaryTaskHandoffContract.ts` — `OrdinaryTaskHandoffRequest`
  (strict v1 schema: task id, expected owner revision, issuer, target role/thread, owner role,
  `stopPrevious`). This is the **enforced** handoff envelope.

**Premise correction (A2A).** The "five-tuple handoff protocol (What / Why / Tradeoff / Open
Questions / Next Action)" is **prose, not code**: it appears only in
`docs/decisions/002-collaboration-protocol.md` and `site/i18n.js` (marketing). The nearest code is an
optional `why` on the task-creation tool. If nq.fleet wants the five-tuple, it must be built as a
schema; there is nothing to copy. The enforced envelope is `OrdinaryTaskHandoffRequest`.

**How it works (runtime worktree).** `init` fetches `origin/main` once into a private ref and adds a
sibling worktree at that commit (default `../cat-cafe-runtime`, branch `runtime/main-sync`). `start`
syncs it by fast-forward only, refuses to launch unless HEAD == target, no tracked file is modified,
and the build stamps match, then runs the server from there with `CAT_CAFE_RUNTIME_ROOT` pointing at
the checkout and `CAT_CAFE_WORKSPACE_ROOT` at the dev tree.

**Code entities (worktree).**
- `scripts/runtime-worktree.sh` — `create_runtime_worktree_checkout`, `init_runtime_worktree`,
  `freeze_remote_runtime_target`, `sync_runtime_worktree` (ff-only), `assert_runtime_tree_target`,
  `assert_runtime_build_target`.
- `packages/api/src/utils/persistent-project-path.ts` — runtime-root paths are remapped to the
  workspace root ("an internal disposable checkout, not a user-selectable project").
- `packages/mcp-server/src/utils/path-validator.ts` — file tools limited to `ALLOWED_WORKSPACE_DIRS`.

**Premise correction (worktree).** The runtime worktree isolates the **server binary**, not the
agents. Agents work in the dev tree; the script comment at L1018-1021 says their shell tools are
scoped to that tree. It does **not** stop agents from editing source — it keeps the running server
on a known commit. The transferable piece for nq.fleet is the **identity gate** (HEAD == expected
SHA + clean tracked tree + matching build stamps), which turns luban's "am I in the right worktree"
prompt rule into a script-checkable precondition. (Per-task agent worktrees live elsewhere:
`scripts/worktree-new.mjs`, `scripts/alpha-worktree.sh` — not analyzed here.)

**nq.fleet relevance.** A2A: adopt the typed `OrdinaryTaskHandoffRequest` envelope + the
`threadId:catId` slot key + idempotent wake key for the dispatch router, replacing free-text task
prompts. Worktree: adopt the identity gate as a checkable precondition; do **not** adopt the
"runtime worktree" as an agent sandbox (it is not one).

## 2. Gap map (nq.fleet today → clowder-ai → recommendation)

| Dimension | nq.fleet today (verified) | clowder-ai | Priority |
|---|---|---|---|
| Identity | static role prompts, no hash, no compaction-aware split | L0 in native system role, `l0Hash` content-addressed | P1 |
| Memory / evidence | TSV decision log, no semantic search, no supersession | SQLite hybrid store, RRF, cues, revision-checked drill | P1 (schema) / P2 (cues) |
| Review / judge | `degraded_independence` advisory; all roles same family | identity-only `reviewer ≠ author`; matcher uncalled | P2 |
| SOP | none (queue/wave status only) | post-hoc predicate evaluator, agent-invoked | P3 |
| Approval | advisory demand/budget snapshots | CAS proposal store, atomic approve+lease | P1 |
| Dispatch / handoff | regex router, no structured envelope | typed `OrdinaryTaskHandoffRequest` + `threadId:catId` slots + idempotent wake key | P2 (envelope) / P3 (wake) |
| Skills | 60 skills on demand, no skill-sync service | skill-sync engine, manifest registration | P3 |
| Worktree / isolation | prompt-only; broad home write grant | runtime worktree (server binary, not agent sandbox) + identity gate | P3 (gate only) |

## 3. Recommended adoption order

1. **P1 — Approval Hub proposal store** (M6). Highest leverage: turns nq.fleet's advisory gates into
   a real, idempotent, CAS-enforced approval path for PR/merge/budget actions.
2. **P1 — Identity content hash** (M1). Cheap; detects role-prompt drift mid-run.
3. **P1 — Decision-log schema upgrade** (M3, partial). Add `status` / `superseded_by` / `source`.
4. **P2 — Hard `degraded_independence` gate** (M4). Make the existing flag a merge-path rejection.
5. **P2 — Context epoch principle** (M2). Never let a compaction silently drop relied-on state.
6. **P3 — SOP predicate layer** (M5). Typed predicates over a command + git trace.
7. **P3 — Skills registration/sync** (M7, partial). File-drop + build is fine; a sync service is not
   needed at nq.fleet's scale.
8. **P2 — Typed handoff envelope** (M7). Adopt `OrdinaryTaskHandoffRequest`-style strict schema +
   `threadId:catId` slot key for the dispatch router, replacing free-text task prompts. Do not adopt
   the "five-tuple" (prose) or the "runtime worktree as agent sandbox" (it is not one); do adopt the
   worktree **identity gate** as a script-checkable precondition for luban's worktree discipline.

## 4. Method notes / caveats

- DeepWiki was unreachable (3 transport failures/timeouts); the repo was the only source.
- `packages/api/src/domains/cats/config/cat-account-binding.ts` (named in the brief) does not exist;
  the real file is `packages/api/src/config/cat-account-binding.ts` and it binds a cat to a provider
  auth account, not to a persona.
- Four of the brief's premises are false at HEAD and are corrected above: cross-family review is not
  enforced; the SOP is not a gate; the five-tuple handoff is prose; the runtime worktree is not an
  agent sandbox.
- The nq.fleet "today" column was verified by reading `src/` + `fleet/` (see the crew explore report);
  it is not assumed from the brief.
- A2A/worktree items not verified by the crew: the queue drain loop (`QueueProcessor.ts`), the hold
  exclusivity handler (`handleHoldBall`), the cross-thread `coordination.phase` producer, and the
  per-task agent worktree scripts (`worktree-new.mjs`, `alpha-worktree.sh`).
