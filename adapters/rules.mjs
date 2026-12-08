// Cursor → opencode adaptation rules.
//
// Every rule is data: a pattern, its replacement, and why it exists. The
// generated tree is scanned by scripts/check.mjs for anything these rules
// missed, so a new Cursor-ism upstream fails the build instead of shipping.
//
// Rules only touch prose. Code fences are skipped because they hold commands
// whose names are already opencode-native, and because rewriting example output
// would make the text lie about what a reader saw.

export const GAPS = [
  {
    feature: "/deslop",
    reason: "ships in cursor-team-kit, which has no opencode port; /unslop and /no-comments cover the same ground",
  },
  {
    feature: "control-ui / control-cli",
    reason: "ships in cursor-team-kit; use the project's verify-* skill or its own driver instead",
  },
  {
    feature: "Cursor Automations",
    reason: "no equivalent; automations/benny ships the prompts to run from cron or by hand",
  },
  {
    feature: "Bugbot",
    reason: "ordinary forge review threads; triage with gh or origin",
  },
  {
    feature: "Cursor cloud agents / Projects",
    reason: "no cloud machine; give each worker its own git worktree instead",
  },
  {
    feature: "Custom modes (option+enter)",
    reason: "replaced by sticky /poteto-mode until /pstack-off",
  },
  {
    feature: "/loop",
    reason: "replaced by /pstack-loop, a bounded re-prompt on session.idle",
  },
  {
    feature: "/create-skill",
    reason: "replaced by skills/poteto-mode/playbooks/authoring-a-skill.md",
  },
];

// Build-owned path policy. check.mjs imports these so parity and the build
// agree on exactly which upstream files are allowed to have no output.
export const BUILD_SKIP = [/^\.cursor-plugin\//, /^assets\//, /^plugin\.json$/];
export const BUILD_DELETED = new Set(["skills/poteto-mode/scripts/bootstrap.ts"]);

export const RENAMES = new Map([
  [
    "skills/poteto-mode/references/bugbot-triage.md",
    "skills/poteto-mode/references/bot-review-triage.md",
  ],
  // Keep Lauren's upstream README as provenance; the package ships its own.
  ["README.md", "docs/upstream-readme.md"],
]);

const P = (re, rep, note) => ({ re, rep, note, global: true });

export const RULES = [
  // ---- first-pass fixes for nested quoting and duplicated phrases -------------
  P(/`AskQuestion`/g, "the `question` tool", "opencode tool name, backticked"),
  P(/with `run_in_background: true`, each with/g, "each with", "opencode runs batched tasks concurrently"),
  P(/\bthe Bugbot\b/g, "the bot reviewer", "Bugbot is a Cursor product"),
  P(/Fable and the other Claude models are one vendor\./g, "The Claude models are one vendor.", "Cursor slug"),

  // ---- remaining Cursor prose (docs may override these; rules are the floor) --
  P(/whether a [Tt]ask subagent or a Project worker/g, "whether a task subagent or a coordinator's worker", "no Projects"),
  P(/not Cursor's built-in babysit skill/g, "not opencode's own handling", "harness name"),
  P(/\*\*create-skill\*\* skill \(Cursor's built-in for authoring SKILL\.md files\)/g, "the **authoring-a-skill** playbook", "create-skill is Cursor built-in"),
  P(/~\/Library\/Application Support\/Cursor/g, "~/.local/share/opencode", "opencode data dir"),
  P(/(Prefer )?configured Cursor Slack actions/g, "$1configured Slack actions", "harness name"),
  P(/Cursor model picker or supported model list/g, "opencode model list (`opencode models`)", "harness name"),
  P(/Cursor protocol deep link/g, "automation deep link", "harness name"),
  P(/pointing cursor at/g, "pointing opencode at", "harness name"),
  P(/restart Cursor/g, "restart opencode", "harness name"),
  P(/Cursor's built-in wake mechanism/g, "the plugin's wake mechanism", "loop is plugin-provided here"),
  P(/`\/in-cloud`/g, "ask for the worker's own worktree", "no cloud agent"),
  P(/\[cloud subagent\]\(https:\/\/cursor\.com\/docs\/subagents#cloud-subagents\)/g, "a worktree subagent", "no cloud agent"),
  P(/Each one gets its own VM and branch, so it can install dependencies, run your app, and record video of the result without touching your machine\./g, "Each one gets its own git worktree and branch, so it can install dependencies and run your app without touching your checkout.", "no cloud agent"),
  P(/A \[coordinator session\]\(https:\/\/cursor\.com\/blog\/projects\) gives one coordinator agent a persistent thread\. The coordinator doesn't write code\. It directs subagents, which run in the cloud by default, so the work continues when your laptop is closed\./g, "A coordinator session gives one coordinator agent a persistent thread. The coordinator doesn't write code. It directs subagents, each in its own git worktree, so the work continues as long as the session runs.", "no Cursor Projects"),
  P(/From here you can type normal follow-ups\. To keep `\/poteto-mode` on for the whole chat, pick it from the `\/` menu with Option\+Enter \(Mac\) or Alt\+Enter \(Windows\) instead of Enter\.[\s\S]*?fades as the chat moves on\./g, "From here you can type normal follow-ups. `/poteto-mode` stays on for the session, and the plugin injects it every turn until `/pstack-off`.", "no custom mode gesture"),
  P(/The \[Opening a PR playbook\]\(\.\.\/\.\.\/skills\/poteto-mode\/playbooks\/opening-a-pr\.md\) runs `\/deslop` on the diff before each commit, and poteto-mode applies \[`\/unslop`\]\(\.\.\/\.\.\/skills\/unslop\/SKILL\.md\) to the PR description and commit bodies\. `\/deslop` ships in the `cursor-team-kit` plugin, not in pstack\. If you don't have it, ask for the same outcome in plain words: remove narrating comments, unsupported guards, dead compatibility paths, and unrelated edits\./g, "The [Opening a PR playbook](../../skills/poteto-mode/playbooks/opening-a-pr.md) applies [`/unslop`](../../skills/unslop/SKILL.md) to the PR description and commit bodies and hands the comments to [`/no-comments`](../../skills/no-comments/SKILL.md). The code-side slop pass (`/deslop`) ships in `cursor-team-kit`, which has no opencode port; ask for the same outcome in plain words instead: remove narrating comments, unsupported guards, dead compatibility paths, and unrelated edits.", "documented gap"),

  // ---- links and file names -------------------------------------------------
  P(/\.\.\/references\/bugbot-triage\.md/g, "../references/bot-review-triage.md", "renamed reference"),
  P(/Bugbot triage/g, "Bot review triage", "renamed reference heading"),
  P(/\bBugbot(?:'s)?\b/g, "the bot reviewer", "Bugbot is a Cursor product"),
  P(/\bbugbot\b/g, "bot review", "Bugbot is a Cursor product"),
  P(/api2\.cursor\.sh\/automations\/webhook\/<id>/g, "the bot's own webhook URL (for example a Grok Bot webhook)", "Cursor-hosted webhook has no equivalent"),
  P(/Cursor-hosted routines?/g, "bot routines", "Cursor-hosted feature"),

  // ---- Cursor commands ------------------------------------------------------
  P(/`\/loop 1h`/g, "`/pstack-loop --max 40 <audit prompt>`", "loop is plugin-provided here"),
  P(/Cursor's `\/loop` command \(a built-in, not a pstack skill\)/g, "the `/pstack-loop` command (shipped by this plugin)", "loop is plugin-provided here"),
  P(/Cursor's `\/loop` command/g, "the `/pstack-loop` command", "loop is plugin-provided here"),
  P(/`\/loop`/g, "`/pstack-loop`", "loop is plugin-provided here"),
  P(/`\/deslop` from `cursor-team-kit`/g, "`/unslop` and the **no-comments** skill (`/deslop` ships in `cursor-team-kit`, which has no opencode port)", "documented gap"),
  P(/`\/deslop` from the `cursor-team-kit` plugin/g, "the **unslop** and **no-comments** skills (`/deslop` ships in `cursor-team-kit`, which has no opencode port)", "documented gap"),
  P(/the slop-strip \(the `deslop` skill from the `cursor-team-kit` plugin \(`\/deslop`\)\)/g, "the slop-strip (`/unslop` for prose and `/no-comments` for comments; `/deslop` ships in `cursor-team-kit`, which has no opencode port)", "documented gap"),
  P(/\bRun `\/deslop` from `cursor-team-kit` over the diff before commit\./g, "Run `/unslop` over the diff and hand the comments to `/no-comments` before commit. `/deslop` ships in `cursor-team-kit`, which has no opencode port.", "documented gap"),
  P(/(?:such as )?`control-ui` or `control-cli` from `cursor-team-kit`/g, "such as the project's `verify-*` skill or its own driver", "documented gap"),
  P(/`control-ui` or `control-cli` from `cursor-team-kit`/g, "the project's `verify-*` skill or its own driver", "documented gap"),
  P(/`control-ui`, `control-cli`, and `\/deslop`/g, "`verify-*` drivers, `/unslop`, and `/no-comments`", "documented gap"),
  P(/Cursor's built-in `create-skill` (?:flow|skill)/g, "the **authoring-a-skill** playbook", "create-skill is Cursor built-in"),
  P(/Cursor's built-in `create-skill`/g, "the **authoring-a-skill** playbook", "create-skill is Cursor built-in"),

  // ---- tool and agent vocabulary -------------------------------------------
  P(/with `subagent_type: generalPurpose` and `readonly: true`/g, 'with `subagent_type: "explore"`', "one read-only subagent"),
  P(/\bAskQuestion\b/g, "the `question` tool", "opencode tool name"),
  P(/`subagent_type: generalPurpose`/g, '`subagent_type: "general"`', "opencode subagent name"),
  P(/\bsubagent_type: generalPurpose\b/g, 'subagent_type: "general"', "opencode subagent name"),
  P(/\bgeneralPurpose\b/g, "general", "opencode subagent name"),
  P(/\bTask subagent\b/g, "task subagent", "opencode tool name"),
  P(/\bTask call\b/g, "task call", "opencode tool name"),
  P(/\bTask tool\b/g, "task tool", "opencode tool name"),
  P(/\bTask spawn\b/g, "task spawn", "opencode tool name"),
  P(/\bthe Task\b/g, "the task", "opencode tool name"),
  P(/\bSpawn Task\b/g, "Spawn a task", "opencode tool name"),
  P(/\bSpawn `Task`\b/g, "Spawn a `task`", "opencode tool name"),
  P(/\bTask\(/g, "task(", "opencode tool name"),
  P(/`readonly: true`/g, '`subagent_type: "explore"` for a read-only pass', "opencode has no readonly flag"),
  P(/readonly: true/g, 'the explore subagent', "opencode has no readonly flag"),
  P(/a readonly judge/g, "a read-only judge", "opencode has no readonly flag"),
  P(/because readonly strips MCP access/g, "because a read-only `explore` subagent may not see MCP tools", "opencode has no readonly flag"),
  P(/agent mode \(readonly strips MCP\)/g, "agent mode (a read-only `explore` subagent may not see MCP tools)", "opencode has no readonly flag"),
  P(/`environment: "cloud"`, `run_in_background: true`/g, "its own fresh `git worktree`, spawned in the same message", "no cloud environment"),
  P(/`environment: "cloud"`/g, "its own fresh `git worktree`", "no cloud environment"),
  P(/`environment: "local"` only when the worker needs access to something on the user's computer/g, "the parent checkout only when the worker needs access to something on the user's computer", "no environment switch"),
  P(/`run_in_background: true`/g, "spawned in one message", "opencode runs batched tasks concurrently"),
  P(/\bOpen a todolist\b/g, "Open a `todowrite` list", "opencode tool name"),
  P(/\bthe todolist tool\b/g, "the `todowrite` tool", "opencode tool name"),
  P(/\binto the todolist\b/g, "into the `todowrite` list", "opencode tool name"),
  P(/\ba todolist\b/g, "a `todowrite` list", "opencode tool name"),
  P(/\btodolist\b/g, "`todowrite` list", "opencode tool name"),

  // ---- model slugs and the models rule -------------------------------------
  P(/`~\/\.cursor\/rules\/pstack-models\.mdc`/g, "`~/.config/opencode/pstack-models.json`", "opencode config path"),
  P(/`pstack-models\.mdc`/g, "`pstack-models.json`", "opencode config path"),
  P(/No `~\/\.cursor\/rules\/pstack-models\.mdc`/g, "No `~/.config/opencode/pstack-models.json`", "opencode config path"),
  P(/`claude-opus-5-5-xhigh-fast`/g, "the role's configured model", "Cursor slug"),
  P(/`claude-opus-5-5-high-fast`/g, "the role's configured model", "Cursor slug"),
  P(/`claude-fable-5-2-high`/g, "the role's configured model", "Cursor slug"),
  P(/`gemini-4-neon-xhigh`/g, "the role's configured model", "Cursor slug"),
  P(/`gemini-4-neon-high`/g, "the role's configured model", "Cursor slug"),
  P(/`gemini-4-neon-medium`/g, "the role's configured model", "Cursor slug"),
  P(/`gemini-4-[a-z0-9-]+`/g, "the role's configured model", "Cursor slug"),
  P(/`claude-opus-5-5-[a-z0-9-]+`/g, "the role's configured model", "Cursor slug"),
  P(/`claude-fable-5-2-[a-z0-9-]+`/g, "the role's configured model", "Cursor slug"),
  P(/`claude-[a-z0-9-]+`/g, "the role's configured model", "Cursor slug"),
  P(/\bclaude-opus-5-5-xhigh-fast\b/g, "the role's configured model", "Cursor slug"),
  P(/\bclaude-opus-5-5-high-fast\b/g, "the role's configured model", "Cursor slug"),
  P(/\bclaude-fable-5-2-high\b/g, "the role's configured model", "Cursor slug"),
  P(/\bgemini-4-neon-xhigh\b/g, "the role's configured model", "Cursor slug"),
  P(/\bFable 5\.2\b/g, "the panel's secondary model", "Cursor slug"),
  P(/\bOpus 5\.5\b/g, "the code role model", "Cursor slug"),
  P(/\bOpus\b/g, "the code role model", "Cursor slug"),

  // ---- paths ---------------------------------------------------------------
  P(/`~\/\.cursor\/projects\/<slug>\/agent-transcripts\/<uuid>\/<uuid>\.jsonl`/g, "`pstack_history`", "transcripts are read through the opencode client"),
  P(/`~\/\.cursor\/projects\/<slug>\/agent-transcripts\/`/g, "`pstack_history`", "transcripts are read through the opencode client"),
  P(/`~\/\.cursor\/projects\/\*\/`/g, "another workspace", "no cross-workspace reads"),
  P(/under the active workspace's `agent-transcripts\/` directory \(the system prompt names the path\)/g, "through the `pstack_history` tool, scoped to this workspace", "transcripts are read through the opencode client"),
  P(/under the active workspace's `agent-transcripts\/` directory \(the system prompt names this path\)/g, "through the `pstack_history` tool, scoped to this workspace", "transcripts are read through the opencode client"),
  P(/under the active workspace's `agent-transcripts\/` directory/g, "through the `pstack_history` tool, scoped to this workspace", "transcripts are read through the opencode client"),
  P(/A local transcript under the active workspace's `pstack_history`/g, "The prior session's messages, read with `pstack_history`", "transcripts are read through the opencode client"),
  P(/`~\/\.cursor\/plugins\/`/g, "the installed `pstack-opencode` package", "no plugin cache path"),
  P(/`~\/\.cursor\/skills\//g, "`~/.config/opencode/skill/", "opencode skill path"),
  P(/`\.cursor\/skills\//g, "`.opencode/skill/", "opencode skill path"),
  P(/`~\/\.cursor\/worktrees\//g, "`worktrees/", "opencode has no cursor worktree root"),
  P(/`\.cursor\/worktrees\//g, "`worktrees/", "opencode has no cursor worktree root"),
  P(/`\.cursor\/rules\/\*\*`, `\.cursor\/skills\/\*\*`/g, "`.opencode/**`", "opencode config paths"),
  P(/`\.cursor\/rules\/\*\*`/g, "`opencode.json`", "opencode config paths"),
  P(/`\.cursor\/settings\.json`/g, "`opencode.json`", "opencode config file"),
  P(/`\.cursor\/automations\/benny\/`/g, "`automations/benny/`", "ships with this package"),
  P(/`\.cursor\/benny\/`/g, "`.opencode/benny-config/`", "user-owned config stays outside the pack"),
  P(/`\.cursor-plugin\/plugin\.json`/g, "`package.json`", "opencode plugin manifest"),
  P(/`plugins\/cache\/`/g, "the installed package", "no plugin cache path"),
  P(/https:\/\/github\.com\/cursor\/plugins\/blob\/main\/pstack\//g, "", "read the local copy"),
  P(/https:\/\/github\.com\/cursor\/plugins\/tree\/main\/harness\/pstack/g, "<pstack>", "local copy"),
  P(/`\.mdc` files/g, "`.mdc` files", "kept as a fact about Cursor"),

  // ---- custom mode / UI ----------------------------------------------------
  P(/pick it from the `\/` menu and press option\+enter \(mac\) or alt\+enter \(windows\) instead of enter/g, "the plugin keeps it on for the session once you invoke it", "no custom mode gesture"),
  P(/[Tt]hat makes it a \[custom mode\]\(https:\/\/cursor\.com\/docs\/skills#using-a-skill-as-a-custom-mode\), which cursor offers in the agents window and the cli\./g, "opencode has no custom mode; the plugin's sticky mode covers the same need.", "no custom mode gesture"),
  P(/cursor offers in the agents window and the cli/g, "opencode has no custom mode", "no custom mode gesture"),
  P(/Cursor's docs list Custom Modes in the Agents Window and the CLI\./g, "opencode has no custom mode.", "no custom mode gesture"),
  P(/Custom Modes and `\/loop` are Cursor features, so those parts may not work there\./g, "Neither exists in opencode, so this plugin provides sticky poteto mode and `/pstack-loop` instead.", "no custom mode gesture"),


  // ---- custom mode / automation prose --------------------------------------
  P(/^- Option\+Enter on Mac or Alt\+Enter on Windows, or Use as Mode from the skill entry, makes it a Custom Mode\. It stays in context every turn until the user exits the mode, and it stays out of casual turns\.$/gm,
    "- The plugin keeps `/poteto-mode` on from the turn you invoke it until you type `/pstack-off`. It stays in context every turn, and `/pstack-off` keeps it out of later turns.", "no custom mode gesture"),
  P(/It was started with Enter\. Start it as a Custom Mode, or start each task with `\/poteto-mode`\./g,
    "The session ended, or you typed `/pstack-off`. Type `/poteto-mode` again, or leave it on for the session.", "no custom mode gesture"),
  P(/and mention once that a Custom Mode keeps it on/g, "and mention once that `/poteto-mode` can stay on for the session", "no custom mode gesture"),
  P(/and a Custom Mode keeps `\/poteto-mode` in context on every turn\. \[Set up pstack\]\(\.\/01-setup\.md#run-your-first-task\) shows how to start one\./g,
    "and the plugin keeps `/poteto-mode` in context on every turn until `/pstack-off`. [Set up pstack](./01-setup.md#run-your-first-task) shows how to start it.", "no custom mode gesture"),
  P(/\.cursor\/automations\/benny\//g, "automations/benny/", "ships with this package"),
  P(/\.cursor\/benny\//g, ".opencode/benny-config/", "user-owned config"),
  P(/pointing Cursor at/g, "pointing opencode at", "harness name"),
  P(/Cursor Automations/g, "automation runs", "no automation product"),
  P(/cursor automations/g, "automation runs", "no automation product"),
  P(/a Cursor automation/g, "an automation run", "no automation product"),
  P(/Cursor automation/g, "an automation run", "no automation product"),
  P(/The division of labor is worth keeping straight\. `\/deslop` cleans slop out of the code, `\/unslop` cleans it out of prose, and `\/no-comments` hands the comments to a reviewer who didn't write them\./g,
    "The division of labor is worth keeping straight. `/unslop` cleans prose, and `/no-comments` hands the comments to a reviewer who didn't write them. The code-side slop pass (`/deslop`) ships in `cursor-team-kit`, which has no opencode port, so do it by hand.", "documented gap"),

  // ---- prose that would otherwise dangle ----------------------------------
  P(/Cursor cloud agent/g, "worktree subagent", "no cloud agent"),
  P(/Cursor cloud agents/g, "worktree subagents", "no cloud agent"),
  P(/Cursor Project/g, "coordinator session", "no Cursor Projects"),
  P(/pstack is built for Cursor/g, "pstack ships here as an opencode plugin and keeps its Cursor wording", "harness name"),
  P(/built for Cursor/g, "built for Cursor and ported to opencode", "harness name"),
  P(/In a Cursor chat, run:/g, "In any opencode session, add the plugin and run:", "harness name"),
  P(/Cursor confirms the plugin is installed\./g, "opencode loads the plugin at its next start.", "harness name"),
];

// Lines that must keep the Cursor reference because they state a gap or a fact.
// check.mjs uses this to separate "missed adaptation" from "deliberate mention".
export const ALLOWED_MENTIONS = [
  /customer[- ]facing/i,
  /Skipped in opencode:/,
  /has no opencode port/,
  /what Cursor called/,
  /Cursor-only/,
  /no custom mode/i,
  /Cursor slug/,
  /\.mdc/,
  /cursor\/plugins/,
  /cursor\.com/,
  /cursor-team-kit/,
];

export function applyRules(text, file) {
  let out = text;
  for (const rule of RULES) {
    if (rule.re.test(out)) out = out.replace(rule.re, rule.rep);
    rule.re.lastIndex = 0;
  }

  // Long-form paragraphs that describe Cursor's model ladder. Kept as explicit
  // sentence swaps because a regex over them would be unreadable.
  out = out.replace(
    "The defaults are the same as the `large` budget. Code, prose, and judgment run on the code role model at `xhigh` reasoning, and the review panels and swarm workers run at `high`. No role runs above `xhigh`. Outside a review panel, the panel's secondary model runs only when you name it for a task or after two the code role model runs of the same brief fail their check. `medium` lowers each role one level and `small` lowers it two, and both spend fewer tokens.",
    "With no file written, every role runs on the parent chat's model, which needs no setup at all. Give a role its own model and the plugin registers an agent for it at the next start. `large` keeps the strongest model you have for every role, `medium` moves routine roles down a tier, and `small` uses the cheapest model that still works, with the review panels keeping at least one strong seat. A panel list's length sets the fan-out, so three entries means three agents.",
  );

  if (file?.endsWith("poteto-help/SKILL.md")) {
    out = out.replace(
      /which the user may not be able to open, so give the user the file's public copy: `https:\/\/github\.com\/cursor\/plugins\/blob\/main\/pstack\/` followed by its path\./g,
      "so give the user its path in the installed package when they need to open it.",
    );
  }
  return out;
}
