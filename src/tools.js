import { execFile } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { countMessages, fetchMessages, renderTranscript } from "./history.js";
import { roleAgents } from "./models.js";

const run = promisify(execFile);

function cleanCell(value) {
  const text = String(value ?? "")
    .replace(/[\t\n\r]/g, " ")
    .trim();
  return /^[=+\-@]/.test(text) ? `'${text}` : text;
}

export function appendDecision(logfile, fields) {
  const path = logfile;
  mkdirSync(dirname(path), { recursive: true });
  const header = "ts\tphase\tdecision\twhy\tevidence\tresult\n";
  const row =
    [
      new Date().toISOString().replace(/\.\d+Z$/, "Z"),
      cleanCell(fields.phase),
      cleanCell(fields.decision),
      cleanCell(fields.why),
      cleanCell(fields.evidence),
      cleanCell(fields.result),
    ].join("\t") + "\n";
  const needsHeader = !existsSync(path) || statSync(path).size === 0;
  appendFileSync(path, (needsHeader ? header : "") + row);
  return { path, row };
}

export function createTools({ client, root, store, manifest, models, directory }) {
  return {
    pstack_history: {
      description:
        "Read this opencode session's transcript (roles, text, and optionally tool calls) through the client. Use it for recall, ketchup, session pickup, and mining your own history. Stays inside this workspace.",
      args: {
        session_id: z.string().optional().describe("Session to read; defaults to the current session."),
        limit: z.number().int().min(1).max(500).optional().describe("Messages to include, newest last. Default 40."),
        include_tools: z.boolean().optional().describe("Include one line per tool call."),
      },
      async execute(args, context) {
        const sessionID = args.session_id || context.sessionID;
        const messages = await fetchMessages(client, context.directory ?? directory, sessionID);
        const counts = countMessages(messages);
        const transcript = renderTranscript(messages, {
          limit: args.limit ?? 40,
          includeTools: Boolean(args.include_tools),
        });
        return `session ${sessionID}: ${counts.user} user, ${counts.assistant} assistant, ${counts.tools} tool calls\n\n${transcript}`;
      },
    },

    pstack_models: {
      description: "Show the pstack per-role model table, the file it came from, and the agents it registered.",
      args: {},
      async execute() {
        const rows = manifest.roles.map((role) => {
          const value = models.roles[role];
          const shown = Array.isArray(value) ? value.join(", ") : value || "(parent model)";
          const agents = roleAgents(manifest, models)
            .filter((entry) => entry.role === role)
            .map((entry) => entry.name);
          return `| ${role} | ${shown} | ${agents.join(", ") || "poteto-agent (inherits)"} |`;
        });
        return [
          `models file: ${models.file}${models.exists ? "" : " (not written; every role inherits the parent model)"}`,
          `budget: ${models.budget ?? "(unset)"}`,
          "",
          "| role | model | agent |",
          "| --- | --- | --- |",
          ...rows,
        ].join("\n");
      },
    },

    pstack_doctor: {
      description:
        "Report what the pstack plugin registered: skills, commands, agents, model roles, sticky sessions, armed loops, and the documented gaps.",
      args: {},
      async execute(_args, context) {
        const state = store.get();
        const sticky = Object.entries(state.sessions)
          .filter(([, value]) => value?.sticky)
          .map(([id]) => id);
        const loops = Object.entries(state.loops).map(([id, loop]) => `${id} (${loop.iterations}/${loop.max})`);
        return [
          `pstack-opencode ${manifest.version} (upstream ${manifest.upstream.pluginVersion} @ ${manifest.upstream.commit.slice(0, 7)})`,
          `package root: ${root}`,
          `counts: ${manifest.counts.skills} skills, ${manifest.counts.playbooks} playbooks, ${manifest.counts.agents} base agents, ${manifest.counts.commands} commands`,
          `model-invocable skills: ${manifest.skillsAuto.join(", ") || "(none)"}`,
          `models file: ${models.file}${models.exists ? "" : " (absent)"}`,
          `role agents: ${roleAgents(manifest, models).map((a) => a.name).join(", ") || "(none; every role inherits)"}`,
          `sticky sessions: ${sticky.join(", ") || "(none)"}`,
          `armed loops: ${loops.join(", ") || "(none)"}`,
          `current session: ${context.sessionID}`,
          `gaps: ${manifest.gaps.map((gap) => gap.feature).join(", ")}`,
        ].join("\n");
      },
    },

    pstack_decision_log: {
      description:
        "Append one row to a show-me-your-work decision log (TSV). Header is written once; cells are sanitized like the shipped log.sh.",
      args: {
        logfile: z.string().optional().describe("Path to the log; defaults to .pstack/decision.tsv in the worktree."),
        phase: z.string().describe("Phase or step the decision belongs to."),
        decision: z.string().describe("What was decided or changed."),
        why: z.string().describe("Why it was chosen."),
        evidence: z.string().describe("Command, output, or artifact that backs it."),
        result: z.string().describe("kept, reverted, pass, fail, and so on."),
      },
      async execute(args, context) {
        const base = context.worktree ?? context.directory ?? directory;
        const logfile = args.logfile
          ? resolve(base, args.logfile)
          : join(base, ".pstack", "decision.tsv");
        const { path } = appendDecision(logfile, args);
        return `appended to ${path}: ${args.phase} | ${args.result}`;
      },
    },

    pstack_worktree_audit: {
      description:
        "Read-only classification of every git worktree: size, age, merged state, uncommitted work, PR state, and last chat. Returns the table; never deletes.",
      args: {
        base: z.string().optional().describe("Ref to check MERGED against, e.g. origin/main."),
        repo: z.string().optional().describe("Repository path; defaults to this worktree."),
      },
      async execute(args, context) {
        const script = join(root, "skills/poteto-mode/scripts/worktree-audit.sh");
        const argv = [];
        if (args.base) argv.push("-b", args.base);
        argv.push(args.repo ?? context.worktree ?? context.directory ?? directory);
        try {
          const { stdout, stderr } = await run("bash", [script, ...argv], { maxBuffer: 8 * 1024 * 1024 });
          return [stderr.trim(), stdout.trim()].filter(Boolean).join("\n");
        } catch (error) {
          return `worktree audit failed: ${error.message}\n${error.stdout ?? ""}\n${error.stderr ?? ""}`.trim();
        }
      },
    },
  };
}
