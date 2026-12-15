import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { splitFrontmatter } from "../adapters/frontmatter.mjs";
import { buildAgents } from "./agents.js";
import { buildCommands, parseLoopArgs } from "./commands.js";
import { createLoop, LOOP_MARKER } from "./loop.js";
import { readModels } from "./models.js";
import { packageRoot } from "./paths.js";
import { SessionRegistry } from "../fleet/sessions.js";
import { createStore } from "./store.js";
import { createTools } from "./tools.js";
import { createFleetTools } from "../fleet/tools.js";
import { buildFleetAgents, buildDecisionRightsSection, PSTACK_DELEGATE_ROLE, PSTACK_AMBITION_BLOCK } from "../fleet/agents.js";
import { FLEET_ROLE_METADATA } from "../fleet/metadata.js";
import { recoverQueue } from "../fleet/recover.js";
import { buildFleetSkillsCommands, fleetSkillsPath } from "./fleetSkills.js";

function skillBody(root, relPath) {
  return splitFrontmatter(readFileSync(join(root, relPath), "utf8")).body.trim();
}

// A tool call signature repeated more than this many times in a row (with no
// different call between) is treated as a spin and blocked. 3 tolerates a
// legitimate retry (e.g. a transient gh failure), then stops the loop.
const SPIN_LIMIT = 3;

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
  const roles = Object.entries(FLEET_ROLE_METADATA).map(([name, meta]) => {
    const triggers = meta.triggers.map((t) => `${t.domain}: ${t.trigger}`).join("; ");
    return `- \`${name}\` — ${meta.keyTrigger}\n  触发：${triggers}`;
  });
  return [
    "<fleet-delegation-table>",
    "Fleet 角色已注册为可派发 agent。Fleet 编队优先于 poteto-agent — 任何涉及代码的任务默认派发 Fleet 角色。",
    "派发规则：① 任何涉及编码/实现/重构/交付的任务 → fleet-luban（鲁班负责编码+commit+PR 全闭环）",
    "② 架构/技术选型 → fleet-ningque；③ UI/前端 → fleet-tingtingyuli 或 fleet-huashi；④ 代码审查/洞察 → fleet-maotouying 或 fleet-zhuomuniao",
    "⑤ 文档/SDD → fleet-moke；⑥ 需求闸 → fleet-suanpan；⑦ 验证裁决 → fleet-panguan",
    "鲁班（fleet-luban）拥有 git commit + 开 PR 的自主权，编码完成后自动 commit+PR，无需用户提醒。",
    "野心框架（Felix Rieseberg）：Fleet 角色按 Altitude（目标之上的目标）/ Depth（像领域专家那样用硬工具）/ Range（调多个领域组队）工作，不只完成任务。",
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
  const fleetSkillCommands = buildFleetSkillsCommands(root);
  const agents = buildAgents(root, manifest, models, { nestedTasks: options.nestedTasks === true });
  const loop = createLoop({ store, client: input.client, directory: input.directory });
  // A plugin restart must not lose an armed loop: resume the heartbeat so the
  // loop keeps ticking even if the session never goes idle again.
  if (Object.keys(store.get().loops).length > 0) {
    loop.startHeartbeat({ directory: input.directory });
  }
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
  const potetoAgentNames = new Set(["poteto-agent", ...Object.keys(agents).filter((n) => n.startsWith("pstack-")), ...Object.keys(fleetAgents).filter((n) => n.startsWith("fleet-"))]);

  return {
    config: async (cfg) => {
      cfg.skills = cfg.skills ?? {};
      const paths = new Set(cfg.skills.paths ?? []);
      paths.add(join(root, manifest.paths.skillsAuto));
      paths.add(fleetSkillsPath(root));
      cfg.skills.paths = [...paths];

      cfg.command = cfg.command ?? {};
      for (const [name, def] of Object.entries(commands)) {
        if (name in cfg.command) continue; // the user's own command wins
        cfg.command[name] = def;
      }
      for (const [name, def] of Object.entries(fleetSkillCommands)) {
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

      // Self-grant directory access for the fleet's runtime footprint, computed at
      // runtime (workspace/home/temp/package root) rather than hardcoded so it works
      // on any machine — incl. Windows. Merged after the user's rules so the fleet's
      // paths win; the user's "*" policy still governs everything else.
      const footprint = [input.directory, "~", tmpdir(), root]
        .filter(Boolean)
        .map((p) => String(p).replace(/[\\/]+$/, "") + "/**");
      cfg.permission = cfg.permission ?? {};
      const existing = cfg.permission.external_directory;
      const ed =
        existing && typeof existing === "object" && !Array.isArray(existing)
          ? { ...existing }
          : typeof existing === "string"
            ? { "*": existing }
            : {};
      for (const pattern of footprint) ed[pattern] = "allow";
      cfg.permission.external_directory = ed;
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
        // Keep the loop ticking even if the session never goes idle (turn-end-stop).
        loop.startHeartbeat({ directory: input.directory });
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
        // The heartbeat is one timer for every armed session; stop it only when
        // no loops remain.
        if (Object.keys(store.get().loops).length === 0) loop.stopHeartbeat();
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
      // Spin guard (all tools, not just task): detect the agent re-issuing an
      // identical call signature (tool + key args) many times in a row — the
      // failure mode where an empty-result probe loops while the user waits.
      // Blocking is done by throwing (per the plugin hook contract: errors
      // propagate and are seen by the model, returned values are not a block).
      const sid = hookInput.sessionID ?? hookInput.conversationID ?? "";
      if (sid && hookInput.tool) {
        let sig = String(hookInput.tool);
        try {
          sig += ":" + JSON.stringify(output?.args ?? {}).slice(0, 200);
        } catch {
          sig += ":?";
        }
        const n = store.noteSpin(sid, sig);
        if (n > SPIN_LIMIT) {
          store.clearSpin(sid);
          throw new Error(`Spin guard: identical ${hookInput.tool} call repeated ${n}× with no progress. Stop re-issuing it; report the result or ask the user.`);
        }
      } else if (sid) {
        store.clearSpin(sid);
      }
      if (hookInput.tool !== "task") return;
      const args = output.args ?? {};
      const name = String(args.subagent_type ?? "");
      // Fleet-dispatch guard: category-based dispatch falls back to Sisyphus-Junior,
      // not the user's fleet roles. Inject a corrective note before the early return.
      if (!name) {
        const category = String(args.category ?? "");
        if (category) {
          let prompt = String(args.prompt ?? "");
          const warn = `[fleet-dispatch-guard] category="${category}" 派发落到 Sisyphus-Junior 通用执行器，不是 AI 编队角色。Fleet 角色必须用 subagent_type="fleet-<roleId>"（fleet-huashi / fleet-luban / fleet-suanpan / fleet-panguan / fleet-ningque / fleet-moke / fleet-zhuomuniao / fleet-maotouying / fleet-tingtingyuli / fleet-xiaomantou）。请改用 subagent_type 重新派发。`;
          if (!prompt.includes("[fleet-dispatch-guard]")) {
            prompt = `${warn}\n\n${prompt}`;
          }
          output.args.prompt = prompt;
        }
        return;
      }
      if (!potetoAgentNames.has(name)) return;
      let prompt = String(args.prompt ?? "");
      if (name.startsWith("fleet-")) {
        // oh-my-openagent's session.create omits `agent`, so the Fleet role prompt
        // is never applied to the spawned subagent (it runs as opencode's default
        // agent). Inject the role's full prompt here to restore persona, decision
        // rights, ambition, and skills; without it the role's specialty is lost.
        const rolePrompt = fleetAgents[name]?.prompt;
        if (rolePrompt && !prompt.includes(rolePrompt)) {
          prompt = `${rolePrompt}\n\n${prompt}`;
        }
      } else {
        const lead = `Read ${join(root, manifest.paths.worker)} before anything else.`;
        if (!prompt.startsWith(lead)) prompt = `${lead}\n\n${prompt}`;
        const skill = join(root, manifest.paths.potetoMode);
        if (!prompt.includes(skill)) {
          prompt += `\n\nPackage root: ${root}. Read ${skill} in full before doing any work.`;
        }
        // pstack delegates carry the fleet-wide decision boundary in their task
        // prompt; fleet role prompts already carry their role-specific section.
        const block = buildDecisionRightsSection(PSTACK_DELEGATE_ROLE);
        if (!prompt.includes("决策权（Decision Rights）")) {
          prompt += `\n\n${block}`;
        }
        if (!prompt.includes("野心框架（Ambition Framework）")) {
          prompt += `\n\n${PSTACK_AMBITION_BLOCK}`;
        }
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
        // Stall recovery: a queue task left "running" whose run died is
        // recovered by disk-check (deliverable on disk + acceptance pass) and
        // marked done, or re-queued when the deliverable never landed.
        try {
          const dir = input.directory || process.cwd();
          recoverQueue(join(dir, ".fleet", "queue", "overnight-queue.yaml"), { root: dir });
        } catch {
          // Recovery failure must never break the session.
        }
        // Luban PR monitor: when session goes idle, check if there are
        // uncommitted own-files that are ready for a PR. This is the
        // automatic monitoring mechanism for luban's autonomous PR decision.
        try {
          const registry = new SessionRegistry(join(input.directory || process.cwd(), ".fleet"));
          const session = registry.list().find((m) => m.session_id === sessionID && m.status === "active");
          if (session && session.files && session.files.length > 0) {
            // Session has claimed files — check if they're all committed
            const { execSync } = await import("node:child_process");
            const dir = input.directory || process.cwd();
            const uncommitted = execSync(
              `git status --porcelain -- ${session.files.map((f) => `"${f}"`).join(" ")}`,
              { cwd: dir, encoding: "utf8" }
            ).trim();
            if (!uncommitted) {
              // All own files committed — dispatch luban to evaluate PR readiness
              const client2 = input.client;
              if (typeof client2.session.promptAsync === "function") {
                await client2.session.promptAsync({
                  path: { id: sessionID },
                  body: { parts: [{ type: "text", text: "[鲁班自动监测] 你的文件已全部提交。请评估是否满足 PR 条件（验收标准/自审通过/背压门）。如果满足，开 PR。" }] },
                  query: { directory: input.directory },
                });
              }
            }
          }
        } catch {
          // PR monitor failure must never break the session
        }
      } else if (event.type === "session.deleted") {
        const sessionID = event.properties?.info?.id ?? event.properties?.sessionID;
        if (sessionID) store.dropSession(sessionID);
      }
    },

    tool: allTools,
  };
}

