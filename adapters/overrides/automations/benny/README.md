# benny

benny is pstack's dormant automation pack for issue reports: one run triages a
report, the other reproduces a confirmed bug and may prepare a small draft fix.
Upstream ships it for Cursor Automations. opencode has no automations product, so
here it runs as two prompts you start from cron, a CI job, or by hand.

The pack is part of this package at `automations/benny/`. Its `SKILL.md` files are
run instructions, not registered plugin skills, so they never appear in the slash
menu.

## What each run does

- **Triage** (`skills/triage-issue-reports/SKILL.md`) reads the report and its
  thread, classifies it as a bug, performance issue, feature request, question, or
  reroute, traces the likely owning layer, searches the tracker for duplicates,
  and replies once with a short verdict and a marker.
- **Reproduce and fix** (`skills/reproduce-and-fix-issues/SKILL.md`) waits for a
  trusted triage marker, reproduces the symptom twice through the real UI with
  evidence, verifies any existing fix instead of competing with it, and may
  attempt one bounded root-cause fix and open a draft pull request.

Both fail closed when the channel coordinates, tracker access, the control
adapter, or the feature map are missing.

## Set it up

1. Keep user-owned configuration outside the pack. Adapt
   [`templates/configuration.example.yaml`](./templates/configuration.example.yaml)
   into your own file, for example `.opencode/benny-config/configuration.yaml`,
   and fill the feature map from
   [`skills/reproduce-and-fix-issues/references/feature-map.example.md`](./skills/reproduce-and-fix-issues/references/feature-map.example.md).
   Neither is overwritten when the package updates.
2. Keep secrets in your environment or a secret manager. The prompts read them
   from there.
3. Fill both prompt templates in
   [`templates/`](./templates) with the paths and channel names from your
   configuration.

## Run it

By hand, in the target repository:

```bash
opencode run --agent build "$(cat automations/benny/templates/triage-automation-prompt.md)"
opencode run --agent build "$(cat automations/benny/templates/reproduce-automation-prompt.md)"
```

From cron, every ten minutes while a channel is active:

```cron
*/10 * * * * cd /path/to/repo && opencode run --agent build "$(cat automations/benny/templates/triage-automation-prompt.md)" >> .opencode/benny.log 2>&1
```

## What has no opencode equivalent

- Cursor's `SendToUser` secret request: export the secret before the run.
- `update_state` routine calls: write state to your own file or tracker.
- Cursor-hosted routine webhooks: a Slack bridge is on you. The prompts still
  work when a human or a bot starts them.
- The Automations editor and its readiness check: validate your configuration
  yourself, then run the two prompts once by hand before arming cron.

Upstream's [FOR_AGENTS.md](./FOR_AGENTS.md) still describes the merge-into-repo
setup. Use it only as a description of the pack's intent; this page is the
opencode setup.
