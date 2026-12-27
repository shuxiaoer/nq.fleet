// Template bodies for the plugin's own commands. Skill and playbook commands are
// generated from manifest.json; these are the handful that act on the plugin.
export const EXTRAS = {
  "pstack-off": {
    template:
      "Sticky poteto mode is off for this session. Acknowledge in one line, then continue normally.",
  },
  "pstack-status": {
    template:
      "Call the `pstack_doctor` tool and summarize, in at most five lines: sticky mode, any armed loop, and the model role table.",
  },
  "pstack-doctor": {
    template:
      "Call the `pstack_doctor` tool and report what it returns. Name any gap that applies to the user's next step.",
  },
  "pstack-models": {
    template:
      "Call the `pstack_models` tool and show its table. Say which role agents exist and which roles inherit the parent model.",
  },
  "pstack-loop": {
    template:
      "A pstack loop is armed for this session. Work on the goal below. When the exit condition holds, reply with <promise>COMPLETE</promise> and stop. If you are blocked on something only the user can do, say so and stop.\n\n$ARGUMENTS",
  },
  "pstack-loop-cancel": {
    template: "The pstack loop is cancelled. Confirm in one line and stop looping.",
  },
  "pstack-history": {
    template:
      "Call `pstack_history` for this session and summarize what happened, oldest first. Cite the message order, not timestamps.",
  },
  "pstack-decision-log": {
    template:
      "Append one row to the decision log with the `pstack_decision_log` tool. Split the details below into phase, decision, why, evidence, and result; ask only if one is missing.\n\n$ARGUMENTS",
  },
  "pstack-worktree-audit": {
    template:
      "Run `pstack_worktree_audit` and report its table. Do not delete anything; the audit is read-only.",
  },
  "fleet-status": {
    template:
      "Call the `fleet_registry` tool and show the fleet role table. Report standing count, judge count, and any validation errors.",
  },
  "fleet-judge": {
    template:
      "Call the `fleet_judge` tool with the diff, evidence, and acceptance criteria. Report the verdict, receipt hash, and any findings.",
  },
  "fleet-ledger": {
    template:
      "Call the `fleet_ledger` tool to inspect or create a run ledger. Report the run status, missing files, and completion state.",
  },
  "fleet-budget": {
    template:
      "Call the `fleet_budget` tool to check budget status. Report remaining budget, verification share, and any degraded agents.",
  },
  "fleet-demand": {
    template:
      "Call the `fleet_demand` tool to check the demand-side gate. Report writer_allowed, backlog, and stale PRs.",
  },
  "fleet-report": {
    template:
      "Call the `fleet_report` tool and show the daily report. Summarize hitl items, spend, and demand status.",
  },
  "fleet-needs-you": {
    template:
      "Call the `fleet_needs_you` tool and show the prioritised awaiting-decision list (verdict-blocked runs first, then incomplete runs, demand backlog, stale PRs, failed overnight tasks, degraded agents). Report only what the tool output contains.",
  },
  "fleet-dispatch": {
    template:
      "Call the `fleet_progress` tool (or `pstack_progress`) and show the dispatch summary: fleet dispatched vs omo dispatched, per-agent counts, running vs finished sessions, and overnight queue state. Do not count anything you did not read from the tool output.",
  },
};
