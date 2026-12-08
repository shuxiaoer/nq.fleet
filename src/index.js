import { readFileSync } from "node:fs";
import { join } from "node:path";
import { splitFrontmatter } from "../adapters/frontmatter.mjs";
import { buildAgents } from "./agents.js";
import { buildCommands, parseLoopArgs } from "./commands.js";
import { createLoop, LOOP_MARKER } from "./loop.js";
import { readModels } from "./models.js";
import { packageRoot } from "./paths.js";
import { createStore } from "./store.js";
import { createTools } from "./tools.js";
import { createFleetTools } from "../fleet/tools.js";
import { buildFleetAgents } from "../fleet/agents.js";
import { FLEET_ROLE_METADATA } from "../fleet/metadata.js";

function skillBody(root, relPath) {
  return splitFrontmatter(readFileSync(join(root, relPath), "utf8")).body.trim();
}

function stickyBlock(root, manifest, mode) {
  const header = [
    "<pstack-sticky-mode>",
    "pstack poteto mode is ON for this session. It ends with /pstack-off.",
    `Package root: ${root}`,
    `Skill file: ${join(root, manifest.paths.potetoMode)}`,
    `Worker rules: ${join(root, manifest.paths.worker)}`,
    "",
  ];
  if (mode === "brief") {
    header.push(
      "Read the skill file in full before the next non-trivial step. Non-negotiables: restate the goal first; name each principle that shaped a decision; delegate with a task and give each kickoff the worker-rules path; unslop every reply; verify on the real artifact before declaring done.",
      "</pstack-sticky-mode>",
    );
    return header.join("\n");
  }
  header.push("Read it in full if it is not already in context. The rules follow.", "");
  return [...header, skillBody(root, manifest.paths.potetoMode), "</pstack-sticky-mode>"].join("\n");
}

function fleetBlock() {
  const roleDescs = {
    "fleet-xiaomantou": "全栈交付者，小功能/快速原型/端到端闭环",
    "fleet-ningque": "CTO，技术架构/技术选型/架构优化/三系统融合",
    "fleet-tingtingyuli": "前端设计，UI/UX/交互/视觉",
    "fleet-zhuomuniao": "仓库治理，代码审查/质量评估/技术债",
    "fleet-luban": "工程实现，编码/重构/模块拆分",
    "fleet-moke": "规格驱动，SDD/文档/PRD",
    "fleet-huashi": "React 开发，组件/页面实现",
    "fleet-suanpan": "需求闸，积压/准入/优先级",
    "fleet-maotouying": "工程洞察，代码审查/架构审视/风险发现（read-only）",
    "fleet-panguan": "判官，回执验证/账本校验/裁决（read-only）",
  };
  const roles = Object.entries(FLEET_ROLE_METADATA).map(([name, meta]) => {
    const desc = roleDescs[name] || "";
    const triggers = meta.triggers.map((t) => `${t.domain}: ${t.trigger}`).join("; ");
    return `- \`${name}\` — ${desc}\n  触发：${triggers}`;
  });
  return [
    "<fleet-delegation-table>",
    "Fleet 角色已注册为可派发 agent。当任务匹配以下领域时，优先派发 Fleet 角色。",
    "Fleet 角色是带人设的专业角色，可加载 pstack skills，角色之间可协同。",
    "",
    roles.join("\n"),
    "",
    "Fleet 角色与 oh-my-openagent 内置 agent（oracle/librarian/explore/metis/momus）可以并行派发。",
    "派发 Fleet 角色：`task(subagent_type=\"fleet-<roleId>\", ...)`",
    "</fleet-delegation-table>",
  ].join("\n");
}

function textOfParts(parts) {
  return (parts ?? [])
    .filter((part) => part?.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("\n")
    .trim();
}

export async function createPlugin(input, options = {}) {
  const root = packageRoot();
  const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
  const store = createStore(options.stateFile);
  const models = readModels(options.modelsFile);
  const commands = buildCommands(manifest, root);
  const agents = buildAgents(root, manifest, models, { nestedTasks: options.nestedTasks === true });
  const loop = createLoop({ store, client: input.client, directory: input.directory });
  const tools = createTools({
    client: input.client,
    root,
    store,
    manifest,
    models,
    directory: input.directory,
  });
  const fleetTools = createFleetTools({ directory: input.directory });
  const fleetAgents = buildFleetAgents(root);
  const allTools = { ...tools, ...fleetTools };
  const stickyInjection = options.stickyInjection === "brief" ? "brief" : "full";
  const potetoAgentNames = new Set(["poteto-agent", ...Object.keys(agents).filter((n) => n.startsWith("pstack-"))]);

  return {
    config: async (cfg) => {
      cfg.skills = cfg.skills ?? {};
      const paths = new Set(cfg.skills.paths ?? []);
      paths.add(join(root, manifest.paths.skillsAuto));
      cfg.skills.paths = [...paths];

      cfg.command = cfg.command ?? {};
      for (const [name, def] of Object.entries(commands)) {
        if (name in cfg.command) continue; // the user's own command wins
        cfg.command[name] = def;
      }

      cfg.agent = cfg.agent ?? {};
      for (const [name, def] of Object.entries(agents)) {
        if (name in cfg.agent) continue; // the user's own agent wins
        cfg.agent[name] = def;
      }
      for (const [name, def] of Object.entries(fleetAgents)) {
        if (name in cfg.agent) continue; // the user's own agent wins
        cfg.agent[name] = def;
      }
    },

    "command.execute.before": async (hookInput, output) => {
      const sessionID = hookInput.sessionID;
      const name = String(hookInput.command ?? "").replace(/^\//, "");
      if (name === "poteto-mode") {
        store.setSticky(sessionID, true);
      } else if (name === "pstack-off") {
        store.setSticky(sessionID, false);
      } else if (name === "pstack-loop") {
        const parsed = parseLoopArgs(hookInput.arguments ?? "");
        loop.arm(sessionID, parsed);
        // The static template cannot know --until or the goal, so write the
        // real prompt into the parts the model is about to receive.
        const text = [
          "A pstack loop is armed for this session. Work on the goal below.",
          `When the exit condition holds, reply with ${parsed.until} and stop.`,
          "If you are blocked on something only the user can do, say so and stop.",
          "",
          `Goal: ${parsed.goal}`,
        ].join("\n");
        const part = (output?.parts ?? []).find((item) => item?.type === "text");
        if (part) {
          part.text = text;
        } else if (output) {
          output.parts = output.parts ?? [];
          output.parts.push({ type: "text", text });
        }
      } else if (name === "pstack-loop-cancel") {
        loop.cancel(sessionID);
      }
    },

    "chat.message": async (hookInput, output) => {
      const sessionID = hookInput.sessionID;
      const text = textOfParts(output.parts);
      if (text.startsWith(LOOP_MARKER)) return;
      if (text.includes("A pstack loop is armed for this session.")) return;
      if (!store.loop(sessionID)) return;
      // A real user message takes the wheel back; the loop stops.
      store.clearLoop(sessionID);
    },

    "experimental.chat.system.transform": async (hookInput, output) => {
      const sessionID = hookInput.sessionID;
      output.system.push(fleetBlock());
      if (!sessionID || !store.sticky(sessionID)) return;
      output.system.push(stickyBlock(root, manifest, stickyInjection));
    },

    "experimental.session.compacting": async (hookInput, output) => {
      const sessionID = hookInput.sessionID;
      if (sessionID && store.sticky(sessionID)) {
        output.context.push(
          `pstack sticky poteto mode is ON. Follow ${join(root, manifest.paths.potetoMode)}. ` +
            `Keep the worker rules at ${join(root, manifest.paths.worker)}.`,
        );
      }
      const armed = sessionID ? store.loop(sessionID) : null;
      if (armed) {
        output.context.push(
          `A pstack loop is armed (${armed.iterations}/${armed.max}). Goal: ${armed.goal}. ` +
            `Reply with ${armed.until} when the exit condition holds.`,
        );
      }
    },

    "tool.execute.before": async (hookInput, output) => {
      if (hookInput.tool !== "task") return;
      const args = output.args ?? {};
      const name = String(args.subagent_type ?? "");
      if (!potetoAgentNames.has(name)) return;
      const lead = `Read ${join(root, manifest.paths.worker)} before anything else.`;
      let prompt = String(args.prompt ?? "");
      if (!prompt.startsWith(lead)) prompt = `${lead}\n\n${prompt}`;
      const skill = join(root, manifest.paths.potetoMode);
      if (!prompt.includes(skill)) {
        prompt += `\n\nPackage root: ${root}. Read ${skill} in full before doing any work.`;
      }
      output.args.prompt = prompt;
    },

    event: async ({ event }) => {
      if (!event || typeof event.type !== "string") return;
      if (event.type === "session.idle") {
        const sessionID = event.properties?.sessionID;
        if (!sessionID) return;
        try {
          await loop.tick(sessionID);
        } catch {
          // A failed tick must never break the session; the next idle retries.
        }
      } else if (event.type === "session.deleted") {
        const sessionID = event.properties?.info?.id ?? event.properties?.sessionID;
        if (sessionID) store.dropSession(sessionID);
      }
    },

    tool: allTools,
  };
}

