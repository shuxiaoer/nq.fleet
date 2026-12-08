import { atPath } from "./paths.js";
import { EXTRAS } from "./extras.js";

export function commandTemplate(command, root) {
  if (command.kind === "extra") {
    const extra = EXTRAS[command.name];
    if (!extra) throw new Error(`no template for extra command ${command.name}`);
    return extra.template;
  }
  if (!command.path) throw new Error(`command ${command.name} has no skill path`);
  const attach = atPath(`${root}/${command.path}`);
  if (command.kind === "playbook") {
    return `Follow this playbook's steps in order, copying them into the todowrite list first.\n\n${attach}\n\n$ARGUMENTS`;
  }
  return `${attach}\n\n$ARGUMENTS`;
}

export function buildCommands(manifest, root) {
  const commands = {};
  for (const command of manifest.commands) {
    commands[command.name] = {
      description: command.description,
      template: commandTemplate(command, root),
    };
  }
  return commands;
}

// Parse the arguments of /pstack-loop. `--max N` caps iterations, `--until "TEXT"`
// sets the completion phrase. Everything else is the goal.
export function parseLoopArgs(args = "") {
  const result = { max: 20, until: "<promise>COMPLETE</promise>", goal: "" };
  let rest = args.trim();
  const max = /--max[=\s]+(\d+)/.exec(rest);
  if (max) {
    result.max = Math.max(1, Math.min(200, Number(max[1])));
    rest = rest.replace(max[0], " ");
  }
  const until = /--until[=\s]+(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(rest);
  if (until) {
    result.until = until[1] ?? until[2] ?? until[3];
    rest = rest.replace(until[0], " ");
  }
  result.goal = rest.replace(/\s+/g, " ").trim();
  return result;
}
