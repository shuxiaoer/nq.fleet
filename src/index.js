import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { splitFrontmatter } from "../adapters/frontmatter.mjs";
import { buildAgents } from "./agents.js";
import { buildCommands, parseLoopArgs } from "./commands.js";
import { createLoop, LOOP_MARKER } from "./loop.js";
import { readModels } from "./models.js";
import { packageRoot, stateDir } from "./paths.js";
import { recordDispatch } from "./dispatch-ledger.js";
import { SessionRegistry } from "../fleet/sessions.js";
import { createStore } from "./store.js";
import { createTools } from "./tools.js";
import { createFleetTools } from "../fleet/tools.js";
import { buildFleetAgents, buildDecisionRightsSection, PSTACK_DELEGATE_ROLE, PSTACK_AMBITION_BLOCK, NO_IDLE_WAIT_BLOCK } from "../fleet/agents.js";
import { FLEET_ROLE_METADATA, routeFleetRole, OMO_CATEGORY_NAMES } from "../fleet/metadata.js";
import { detectHarmonyContext, applyHarmonyConfig, harmonyBlock } from "../fleet/harmonyos.js";
import { recoverQueue } from "../fleet/recover.js";
import { buildFleetSkillsCommands, fleetSkillsPath } from "./fleetSkills.js";
import { BudgetLedger } from "../fleet/budget.js";
import { defaultFleetYaml } from "../fleet/paths.js";
import { loadFleet } from "../fleet/registry.js";
import { assistantTotals, spendDeltas, fleetRecords, budgetKey, isVerificationAgent } from "./spend.js";

function skillBody(root, relPath) {
  return splitFrontmatter(readFileSync(join(root, relPath), "utf8")).body.trim();
}

// A tool call signature repeated more than this many times in a row (with no
// different call between) is treated as a spin and blocked. 3 tolerates a
// legitimate retry (e.g. a transient gh failure), then stops the loop.
const SPIN_LIMIT = 3;
// Hard per-session budget on multimodal-looker dispatches. The vision gate
// redirects every image-bearing look_at to a vision agent; a session iterating
// over dozens of rendered images (a deck review) would otherwise fan out one
// vision child per image. 8 covers a batched review; the 9th is blocked.
const VISION_LIMIT = 8;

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

function appendNoIdleWait(prompt) {
  return prompt.includes("【权限拒绝处置】") ? prompt : `${prompt}\n\n${NO_IDLE_WAIT_BLOCK}`;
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
  // Dispatch ledger lives beside the state file so tests isolate it for free.
  const ledgerDir = options.stateFile ? dirname(options.stateFile) : stateDir();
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
  const harmony = detectHarmonyContext(input.directory);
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

      applyHarmonyConfig(cfg, root, harmony);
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
      const harmonyPrompt = harmonyBlock(harmony, root);
      if (harmonyPrompt) output.system.push(harmonyPrompt);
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
          // Hash the FULL args, not a head-slice: oh-my-openagent's non-interactive-env
          // hook prepends a fixed ~200-char env prefix to every bash command, so a
          // head-slice is identical across all bash calls and the guard misreads distinct
          // commands as a spin. Hashing keeps identical-command loops caught.
          const full = JSON.stringify(output?.args ?? {});
          sig += ":" + createHash("sha1").update(full).digest("hex").slice(0, 16);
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
      // Vision gate: the main model is text-only, so an image-bearing look_at must
      // be redirected to a vision agent instead of failing on the parent model.
      if (hookInput.tool === "look_at") {
        const a = output.args ?? {};
        const isImage = (p) => typeof p === "string" && /\.(png|jpe?g|webp|gif|bmp|tiff?)$/i.test(p);
        const hasImage =
          Boolean(a.image_data || (Array.isArray(a.image_data_list) && a.image_data_list.length)) ||
          isImage(a.file_path) ||
          (Array.isArray(a.file_paths) && a.file_paths.some(isImage));
        if (hasImage) {
          throw new Error(
            '[fleet-vision-gate] look_at carries image input but the main model is text-only. Do NOT dispatch one vision agent per image. Batch: collect every image path you need, then ONE task(subagent_type="multimodal-looker", prompt="analyze: <p1> <p2> ..."). Cap: 8 vision dispatches per session. For follow-ups on the same images, reuse the existing vision session with background_output(session_id=...) — that read is free.',
          );
        }
        return;
      }
      if (hookInput.tool !== "task") return;
      const args = output.args ?? {};
      const name = String(args.subagent_type ?? "");
      const category = String(args.category ?? "");
      const taskPrompt = String(args.prompt ?? "");
      const promptPreview = taskPrompt.slice(0, 120);

      // Fleet dispatch router. oh-my-openagent's task tool forces
      // subagent_type="sisyphus-junior" whenever `category` is set, so a
      // category-based call never reaches a fleet role and Sisyphus-Junior cannot
      // re-delegate. Rewrite the call here — before omo's execute reads the args —
      // so a fleet role is pinned and `category` is stripped. Explicit built-in
      // agents are left untouched.
      if (name.startsWith("fleet-")) {
        // Strip category even when explicit: omo overrides subagent_type whenever category is present.
        delete args.category;
        const rolePrompt = fleetAgents[name]?.prompt;
        if (rolePrompt) {
          let prompt = String(args.prompt ?? "");
          if (!prompt.includes(rolePrompt)) prompt = `${rolePrompt}\n\n${prompt}`;
          output.args.prompt = appendNoIdleWait(prompt);
        }
        recordDispatch({ sessionID: sid, category, subagent_type: name, guardAction: "inject", promptPreview }, ledgerDir);
        return;
      }
      if (name && potetoAgentNames.has(name)) {
        // pstack delegate (poteto-agent / pstack-*): worker rules + skill path.
        let prompt = String(args.prompt ?? "");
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
        output.args.prompt = appendNoIdleWait(prompt);
        recordDispatch({ sessionID: sid, category, subagent_type: name, guardAction: "pstack", promptPreview }, ledgerDir);
        return;
      }
      // Router (issue #130): run BEFORE the allow-foreign short-circuit. omo forces
      // subagent_type="sisyphus-junior" whenever `category` is set, and the model
      // may pass a category name as subagent_type (e.g. "visual-engineering").
      // Route when either signals a category, so the call reaches a fleet role.
      const routeCategory = category || (OMO_CATEGORY_NAMES.has(name) ? name : "");
      if (routeCategory) {
        const role = routeFleetRole(routeCategory, taskPrompt);
        if (role) {
          delete args.category;
          args.subagent_type = "fleet-" + role;
          const rolePrompt = fleetAgents["fleet-" + role]?.prompt;
          let prompt = String(args.prompt ?? "");
          if (rolePrompt && !prompt.includes(rolePrompt)) prompt = `${rolePrompt}\n\n${prompt}`;
          output.args.prompt = appendNoIdleWait(prompt);
          recordDispatch({ sessionID: sid, category, subagent_type: "fleet-" + role, guardAction: "rewrite", promptPreview }, ledgerDir);
          return;
        }
      }
      // Vision dispatch cap: a multimodal-looker task is the cost-bearing call
      // (the image look_at itself is already blocked above). Allow up to
      // VISION_LIMIT per session, then block so a deck review cannot fan out one
      // vision child per image. The model is told to batch instead.
      if (name === "multimodal-looker") {
        delete args.category;
        const n = store.noteVision(sid);
        if (n > VISION_LIMIT) {
          throw new Error(
            "[fleet-vision-gate] vision dispatch cap reached (8/session). No new multimodal-looker task. Batch remaining images into a dispatch you have not used yet, or reuse the existing vision session via background_output. Per-image fan-out is a cost defect.",
          );
        }
        recordDispatch({ sessionID: sid, category, subagent_type: name, guardAction: "vision", promptPreview }, ledgerDir);
        return;
      }
      // Any other explicitly named agent (explore/librarian/momus/metis/custom) is
      // left to oh-my-openagent; only a call with NO agent is rewritten below.
      if (name) {
        recordDispatch({ sessionID: sid, category, subagent_type: name, guardAction: "allow-foreign", promptPreview }, ledgerDir);
        return;
      }
      // No agent, no category: infer the fleet role from the prompt text alone.
      const role = routeFleetRole("", taskPrompt);
      if (!role) {
        recordDispatch({ sessionID: sid, category, subagent_type: "", guardAction: "allow-default", promptPreview }, ledgerDir);
        return;
      }
      delete args.category;
      args.subagent_type = "fleet-" + role;
      const rolePrompt = fleetAgents["fleet-" + role]?.prompt;
      let prompt = String(args.prompt ?? "");
      if (rolePrompt && !prompt.includes(rolePrompt)) {
        prompt = `${rolePrompt}\n\n${prompt}`;
      }
      output.args.prompt = appendNoIdleWait(prompt);
      recordDispatch({ sessionID: sid, category, subagent_type: "fleet-" + role, guardAction: "rewrite", promptPreview }, ledgerDir);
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
        // Fleet budget recorder: charge this session's new assistant spend to the day
        // ledger (.fleet/budget/<day>.json) so fleet_budget stops reading zeros. The
        // cumulative watermark per session makes repeated idle events idempotent.
        try {
          const dir = input.directory || process.cwd();
          const resp = await input.client.session.messages({ path: { id: sessionID }, query: { directory: dir } });
          const msgs = resp?.data ?? resp ?? [];
          const totals = assistantTotals(msgs);
          const delta = spendDeltas(totals, store.budgetWatermark(sessionID));
          const records = fleetRecords(delta.records);
          const kept = {};
          for (const [agent, t] of Object.entries(totals)) if (agent.startsWith("fleet-")) kept[agent] = t;
          if (records.length) {
            const ledger = BudgetLedger.fromFleet(defaultFleetYaml(), join(dir, ".fleet", "budget"));
            let fleet = null;
            try { fleet = loadFleet(defaultFleetYaml()); } catch { /* fallback covers it */ }
            for (const r of records) {
              ledger.record(budgetKey(r.agent), r.usd, { actualTokens: r.tokens, verification: isVerificationAgent(r.agent, fleet) });
            }
            store.setBudgetWatermark(sessionID, kept);
          } else if (Object.keys(kept).length) {
            store.setBudgetWatermark(sessionID, kept); // adopt shrunk history
          }
        } catch {
          // Budget recording must never break the session.
        }
        // Stall recovery: a queue task left "running" whose run died is
        // recovered by disk-check (deliverable on disk + acceptance pass) and
        // marked done, or re-queued when the deliverable never landed.
        // Skip recovery when other sessions are still active — a running task
        // may belong to them and resetting it would steal their work.
        try {
          const dir = input.directory || process.cwd();
          const statusResp = await input.client.session.status({ query: { directory: dir } });
          const statusMap = statusResp?.data ?? statusResp ?? {};
          const othersActive = Object.entries(statusMap).some(
            ([sid, s]) => sid !== sessionID && (s.type === "busy" || s.type === "running" || s.type === "retry"),
          );
          if (!othersActive) {
            recoverQueue(join(dir, ".fleet", "queue", "overnight-queue.yaml"), { root: dir });
          }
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

