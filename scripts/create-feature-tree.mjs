#!/usr/bin/env node
/**
 * Create the nq.fleet L1/L2/L3 feature tree as GitHub issues + sub-issues,
 * managed in Project #5 "nq.fleet PI".
 *
 * The tree mirrors fleet/docs/feature-tree.md: L1 = capability domain,
 * L2 = feature, L3 = requirement. The wiki page is gone; the project is the
 * single place the tree lives.
 *
 * Idempotent: issues are deduped by title under the `feature-tree` label, so
 * re-running only creates what is missing and reuses existing numbers as parents.
 * The overnight-hardening L3 nodes reuse the existing issues #3-#8 (reparented,
 * never duplicated).
 *
 * Usage:
 *   node scripts/create-feature-tree.mjs --dry-run
 *   node scripts/create-feature-tree.mjs            # create + link + add to project
 *   node scripts/create-feature-tree.mjs --no-project
 *   node scripts/create-feature-tree.mjs --sync-fields
 */

import { execFileSync } from "node:child_process";

const REPO = "shuxiaoer/nq.fleet";
const OWNER = "shuxiaoer";
const PROJECT_NUMBER = 5;
const MARKER_LABEL = "feature-tree";

const LABELS = [
  ["feature-tree", "0e8a16", "nq.fleet 特性树（脚本管理，勿手工删标）"],
  ["area/fleet", "5319e7", "Fleet 治理引擎（fleet/）"],
  ["area/plugin", "1d76db", "Plugin 层（src/）"],
  ["area/pstack", "5319e7", "pstack 能力层（vendor/pstack + generated）"],
  ["area/hardening", "5319e7", "夜间长任务治理加固"],
  ["layer/L1", "fbca04", "能力域"],
  ["layer/L2", "fbca04", "特性"],
  ["layer/L3", "fbca04", "需求/任务"],
];

// [id, title, area, file, status, desc, children, existingIssueNumber]
// existingIssueNumber: reuse + reparent an already-open issue instead of creating one.
const TREE = [
  ["L1-1", "Fleet 治理引擎（fleet/）", "fleet", "fleet/", "shipped",
    "确定性函数治理引擎：角色注册、预算、账本、判官、需求、队列、会话、工具。", [
      ["L1-1.1", "角色注册与校验", "fleet", "fleet/fleet.yaml · fleet/registry.js · fleet/scope.js", "shipped",
        "10 角色注册表 + 加载校验 + 自治等级。", [
          ["L1-1.1.1", "角色注册表（fleet/fleet.yaml）", "fleet", "fleet/fleet.yaml", "shipped",
            "声明 10 角色的人格、激活方式、自治上限、每日预算、权限旗标。"],
          ["L1-1.1.2", "注册加载与校验（fleet/registry.js）", "fleet", "fleet/registry.js", "shipped",
            "loadFleet 解析 YAML；validateFleet 强制注册规则（L3 禁用、standing ≤ 4、judge 在场、预算上限）；checkPermission 判自治/权限；isConstraintPlane 守保护路径。"],
          ["L1-1.1.3", "自治等级（fleet/scope.js）", "fleet", "fleet/scope.js", "shipped",
            "AUTONOMY_RANK / AUTONOMY_NAMES 定义 L0 Observe → L1 Recommend → L2 Act-with-approval → L3 Act-autonomous。"],
        ]],
      ["L1-1.2", "人格与派发", "fleet", "fleet/agents.js · fleet/metadata.js", "shipped",
        "角色 prompt 构建 + 派发元数据注入。", [
          ["L1-1.2.1", "人格 prompt 构建（fleet/agents.js）", "fleet", "fleet/agents.js", "shipped",
            "buildFleetAgents 注册 fleet-<id>；buildFleetRolePrompt 拼人格 + pstack worker rules + 技能指引 + 协作指南；judge agent 带 edit: deny。"],
          ["L1-1.2.2", "派发元数据（fleet/metadata.js）", "fleet", "fleet/metadata.js", "shipped",
            "FLEET_ROLE_METADATA 存类别/成本档/触发词/useWhen/avoidWhen，渲染进注入的 <fleet-delegation-table>。"],
        ]],
      ["L1-1.3", "预算", "fleet", "fleet/budget.js", "shipped",
        "每日预算信封与预检。", [
          ["L1-1.3.1", "预算信封（fleet/budget.js）", "fleet", "fleet/budget.js", "shipped",
            "BudgetLedger 按日记账 .fleet/budget/；preflight 预检 ALLOWED / BUDGET_EXCEEDED / DEGRADED_H3；record / recordFailure / verificationShare 跟踪 20% 验证线。"],
        ]],
      ["L1-1.4", "运行账本与判官", "fleet", "fleet/ledger.js · fleet/judge.js · fleet/engine.js · fleet/receipt.js", "shipped",
        "六件套运行记录 + 判官台 + 判官引擎 + 回执链。", [
          ["L1-1.4.1", "运行账本（fleet/ledger.js）", "fleet", "fleet/ledger.js", "shipped",
            "写 .fleet/runs/<run_id>/ 六件套（run.yaml、plan.md、actions.jsonl、evidence/、verdict.json、cost.json）；checkComplete 是完整性门。"],
          ["L1-1.4.2", "判官台（fleet/judge.js）", "fleet", "fleet/judge.js", "shipped",
            "judge 是 fail-closed 门序列（author ≠ judge、证据在场、引擎可跑）；judgeSwarm 聚合 N 个独立验证者；isStale 绑定 commit SHA；verifierProviders 列独立家族。"],
          ["L1-1.4.3", "判官引擎（fleet/engine.js）", "fleet", "fleet/engine.js", "shipped",
            "DeterministicEngine 按证据评估验收标准（无 LLM）；LLMEngine 是 fail-closed 桩；createEngine 选一个。"],
          ["L1-1.4.4", "回执链（fleet/receipt.js）", "fleet", "fleet/receipt.js", "shipped",
            "ReceiptLedger 以 prev_hash 链式回执；verify / chain_valid 离线校验记录。"],
        ]],
      ["L1-1.5", "需求与日报", "fleet", "fleet/demand.js · fleet/report.js", "shipped",
        "需求闸 + 日报。", [
          ["L1-1.5.1", "需求闸（fleet/demand.js）", "fleet", "fleet/demand.js", "shipped",
            "evaluate 从 open auto/* PR 返回 writer_allowed / backlog / stale（cap + WIP + 陈旧）；triageActions 列 close/review 动作。"],
          ["L1-1.5.2", "日报（fleet/report.js）", "fleet", "fleet/report.js", "shipped",
            "buildReport 收集人工队列、花费/验证拆分、需求状态；renderMarkdown 格式化；writeReport 写 .fleet/latest.md 与 .fleet/daily/<day>.md。"],
        ]],
      ["L1-1.6", "夜间队列与优化", "fleet", "fleet/queue.js · fleet/optimize.js", "shipped",
        "夜间队列 + 轴播种。", [
          ["L1-1.6.1", "夜间队列（fleet/queue.js）", "fleet", "fleet/queue.js", "shipped",
            ".fleet/queue/overnight-queue.yaml 读写门面（JSON 回退）：listTasks、addTask、policy、roleMap、summaryRows，内置 YAML 解析器。"],
          ["L1-1.6.2", "轴播种（fleet/optimize.js）", "fleet", "fleet/optimize.js", "shipped",
            "读 .fleet/axes/ontology-axes.yaml；planSeeds 把 RED/YELLOW 轴转成低风险队列任务；按 source=fleet-optimize:<axis> 幂等。"],
        ]],
      ["L1-1.7", "多终端会话", "fleet", "fleet/sessions.js", "shipped",
        "文件归属注册表。", [
          ["L1-1.7.1", "文件归属注册表（fleet/sessions.js）", "fleet", "fleet/sessions.js", "shipped",
            "SessionRegistry 基于 .fleet/sessions/<id>/manifest.json：claim / release / heartbeat / sweep / ownerOf / list，锁保护，并行终端不撞文件。"],
        ]],
      ["L1-1.8", "共享原语", "fleet", "fleet/journal.js · fleet/paths.js", "shipped",
        "原子日志 + 路径助手。", [
          ["L1-1.8.1", "原子日志（fleet/journal.js）", "fleet", "fleet/journal.js", "shipped",
            "atomic_write（tempfile + rename）、append_jsonl、read_jsonl —— 每个引擎模块复用的崩溃安全写原语。"],
          ["L1-1.8.2", "路径助手（fleet/paths.js）", "fleet", "fleet/paths.js", "shipped",
            "fleetRoot、fleetDataDir、defaultFleetYaml 解析包 fleet/ 目录与项目 .fleet/ 目录。"],
        ]],
      ["L1-1.9", "治理工具", "fleet", "fleet/tools.js", "shipped",
        "十个治理工具。", [
          ["L1-1.9.1", "治理工具（fleet/tools.js）", "fleet", "fleet/tools.js", "shipped",
            "createFleetTools 暴露 fleet_registry、fleet_ledger、fleet_budget、fleet_demand、fleet_report、fleet_judge、fleet_queue、fleet_waves、fleet_precheck、fleet_checkpoint。"],
        ]],
    ]],
  ["L1-2", "Plugin 层（src/）", "plugin", "src/", "shipped",
    "插件钩子与工具：唯一同时知道 Fleet 引擎与 pstack 能力层的代码。", [
      ["L1-2.1", "插件入口与钩子", "plugin", "src/plugin.js · src/index.js", "shipped",
        "单默认导出入口 + 钩子接线。", [
          ["L1-2.1.1", "插件入口（src/plugin.js）", "plugin", "src/plugin.js", "shipped",
            "单一默认导出调用 createPlugin；opencode 把每个命名导出当作第二个插件。"],
          ["L1-2.1.2", "钩子接线（src/index.js）", "plugin", "src/index.js", "shipped",
            "createPlugin 接 config（agents + commands + skills path）、command.execute.before、chat.message、experimental.chat.system.transform（派发表 + sticky 块）、experimental.session.compacting、tool.execute.before（worker-rule 注入）、event（session.idle 循环 tick + luban PR 监视）。"],
        ]],
      ["L1-2.2", "自动续跑循环", "plugin", "src/loop.js", "shipped",
        "有界自动续跑。", [
          ["L1-2.2.1", "自动续跑循环（src/loop.js）", "plugin", "src/loop.js", "shipped",
            "createLoop 暴露 arm / cancel / status / tick；8s 冷却；session.idle 触发；continuation 构建重提示；LOOP_MARKER 防自触发。"],
        ]],
      ["L1-2.3", "pstack 工具", "plugin", "src/tools.js", "shipped",
        "五个 pstack 工具。", [
          ["L1-2.3.1", "pstack 工具（src/tools.js）", "plugin", "src/tools.js", "shipped",
            "createTools 暴露 pstack_history、pstack_models、pstack_doctor、pstack_decision_log、pstack_worktree_audit。"],
        ]],
      ["L1-2.4", "Agent/命令构建", "plugin", "src/agents.js · src/commands.js · src/extras.js", "shipped",
        "agent 构建 + 命令构建 + 命令模板。", [
          ["L1-2.4.1", "Agent 构建（src/agents.js）", "plugin", "src/agents.js", "shipped",
            "buildAgents 注册 poteto-agent、comment-sicko，以及每个已配置 pstack 模型角色一个 agent。"],
          ["L1-2.4.2", "命令构建（src/commands.js）", "plugin", "src/commands.js", "shipped",
            "buildCommands + commandTemplate 把 manifest 条目转成 @path + $ARGUMENTS 模板；parseLoopArgs 解析 /pstack-loop 旗标。"],
          ["L1-2.4.3", "命令模板（src/extras.js）", "plugin", "src/extras.js", "shipped",
            "EXTRAS 存 15 个插件命令模板（9 个 /pstack-* + 6 个 /fleet-*）。"],
        ]],
      ["L1-2.5", "模型角色", "plugin", "src/models.js", "shipped",
        "模型角色映射。", [
          ["L1-2.5.1", "模型角色（src/models.js）", "plugin", "src/models.js", "shipped",
            "readModels 解析 pstack-models.json；roleAgents 把每个角色映射到 agent；modelFor 解析角色模型。"],
        ]],
      ["L1-2.6", "状态与历史", "plugin", "src/store.js · src/history.js · src/paths.js", "shipped",
        "粘性/循环状态 + 转录访问 + 路径助手。", [
          ["L1-2.6.1", "粘性与循环状态（src/store.js）", "plugin", "src/store.js", "shipped",
            "createStore 用原子写把 sticky 模式与 armed loop 持久化到 state.json。"],
          ["L1-2.6.2", "转录访问（src/history.js）", "plugin", "src/history.js", "shipped",
            "fetchMessages、renderTranscript、countMessages 通过 opencode client 读会话转录。"],
          ["L1-2.6.3", "路径助手（src/paths.js）", "plugin", "src/paths.js", "shipped",
            "packageRoot、opencodeConfigDir、stateDir、modelsPath、atPath。"],
        ]],
    ]],
  ["L1-3", "pstack 能力层（vendor/pstack/ + generated）", "pstack", "vendor/pstack/ + skills/ + agents/ + commands/", "shipped",
    "上游 pstack 快照 + 适配规则生成的技能/剧本/agent/命令树。", [
      ["L1-3.1", "技能", "pstack", "skills/", "shipped",
        "60 技能（24 个 principle-*）。", [
          ["L1-3.1.1", "技能（skills/）", "pstack", "skills/", "shipped",
            "60 个技能，其中 24 个 principle-* 可在任务中点名。"],
        ]],
      ["L1-3.2", "剧本", "pstack", "skills/poteto-mode/playbooks/", "shipped",
        "22 个剧本。", [
          ["L1-3.2.1", "剧本（skills/poteto-mode/playbooks/）", "pstack", "skills/poteto-mode/playbooks/", "shipped",
            "22 个剧本（bug-fix、feature、shipping、investigation、autopilot-full 等）。"],
        ]],
      ["L1-3.3", "工作规则", "pstack", "skills/poteto-mode/worker.md", "shipped",
        "pstack worker 规则。", [
          ["L1-3.3.1", "工作规则（skills/poteto-mode/worker.md）", "pstack", "skills/poteto-mode/worker.md", "shipped",
            "每个 pstack worker 遵循的规则：kickoff 首行、PR 开箱即审、固定 PR-body 标题。"],
        ]],
      ["L1-3.4", "poteto-agent", "pstack", "agents/poteto-agent.md", "shipped",
        "pstack 委托 agent。", [
          ["L1-3.4.1", "poteto-agent（agents/poteto-agent.md）", "pstack", "agents/poteto-agent.md", "shipped",
            "pstack 的代码工作与助手任务委托 agent。"],
        ]],
      ["L1-3.5", "模型角色 agents", "pstack", "agents/ + src/models.js", "shipped",
        "每个已配置 pstack 角色一个 agent。", [
          ["L1-3.5.1", "模型角色 agents（agents/ + src/models.js）", "pstack", "agents/ + src/models.js", "shipped",
            "每个已配置 pstack 角色（bug-fix、perf-issue、arena runners 等）一个 agent。"],
        ]],
      ["L1-3.6", "构建管线", "pstack", "scripts/build.mjs + adapters/", "shipped",
        "生成输出树 + 一致性检查。", [
          ["L1-3.6.1", "构建管线（scripts/build.mjs + adapters/）", "pstack", "scripts/build.mjs + adapters/", "shipped",
            "从 vendored 快照 + 适配规则生成 skills/、agents/、docs/、commands/、manifest.json。"],
          ["L1-3.6.2", "一致性检查（scripts/check.mjs）", "pstack", "scripts/check.mjs", "shipped",
            "漂移 / cursor-isms / frontmatter / 确定性 / 计数检查；生成物与构建不一致即失败。"],
        ]],
    ]],
  ["L1-4", "治理加固（夜间长任务）", "hardening", "fleet/ + src/", "in progress",
    "夜间长任务跑出的 6 条建议，映射到引擎既有模块与插件钩子面。", [
      ["L1-4.1", "波次与依赖", "hardening", "fleet/waves.js · fleet/deps.js", "in progress",
        "波次门控 + 依赖预检。", [
          ["L1-4.1.1", "波次引擎（fleet/waves.js）", "hardening", "fleet/waves.js", "in progress",
            "loadWaves、addWave、waveState、waveReady、checkWaveGates、nextReadyWave、detectCycle —— 波次在 .fleet/queue/waves.yaml；所有 depends_on 波次 done 才跑；环检测防死锁。", null, 5],
          ["L1-4.1.2", "依赖预检（fleet/deps.js）", "hardening", "fleet/deps.js", "in progress",
            "probeDeps（import 探测）、installDeps（注入 runner 的 npm）、precheckWave 组合探测 → 安装 → 复探；安装失败即阻塞波次。", null, 7],
        ]],
      ["L1-4.2", "恢复与韧性", "hardening", "fleet/recover.js · fleet/ledger.js", "in progress",
        "停滞恢复 + 断点续跑。", [
          ["L1-4.2.1", "停滞恢复（fleet/recover.js + fleet/queue.js）", "hardening", "fleet/recover.js + fleet/queue.js", "in progress",
            "deliverableOnDisk、acceptancePasses、recoverTask、recoverQueue + queue.setStatus —— session.idle 时把停滞 running 任务在交付物 + 验收确认后标 done（mark-after-success）。", null, 3],
          ["L1-4.2.2", "断点续跑（fleet/ledger.js）", "hardening", "fleet/ledger.js", "in progress",
            "writeCheckpoint、loadCheckpoint、resumeRun —— 每波结束原子 checkpoint.json；断电后可续。", null, 8],
        ]],
      ["L1-4.3", "决策与循环", "hardening", "fleet/agents.js · src/loop.js", "in progress",
        "决策权 + 循环心跳。", [
          ["L1-4.3.1", "决策权（fleet/agents.js）", "hardening", "fleet/agents.js", "in progress",
            "buildDecisionRightsSection 渲染自治上限、权限旗标、可自主决策清单、升级人工清单到每个 fleet 角色 prompt。", null, 4],
          ["L1-4.3.2", "循环心跳（src/loop.js）", "hardening", "src/loop.js", "in progress",
            "startHeartbeat / stopHeartbeat 定时 tick，让 loop 在 turn-end-stop 后存活（无 session.idle 事件）；/pstack-loop 武装，取消/完成停止。", null, 6],
        ]],
      ["L1-4.4", "工具与接线", "hardening", "fleet/tools.js · src/index.js", "in progress",
        "新治理工具 + 钩子接线。", [
          ["L1-4.4.1", "新治理工具（fleet/tools.js）", "hardening", "fleet/tools.js", "in progress",
            "fleet_queue、fleet_waves、fleet_precheck、fleet_checkpoint —— 只加工具不加 slash 命令，97 命令计数保持钉死。"],
          ["L1-4.4.2", "加固钩子接线（src/index.js）", "hardening", "src/index.js", "in progress",
            "session.idle → recoverQueue；tool.execute.before → 给 pstack prompt 追加决策权块；/pstack-loop → startHeartbeat，取消 → stopHeartbeat。"],
        ]],
    ]],
];

const DRY = process.argv.includes("--dry-run");
const NO_PROJECT = process.argv.includes("--no-project");
const SYNC_FIELDS = process.argv.includes("--sync-fields");

function sleep(ms) {
  execFileSync("sleep", [String(ms / 1000)], { stdio: "ignore" });
}

function gh(args, { check = true, retries = 3 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      return execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    } catch (err) {
      lastErr = err;
      const msg = typeof err.stderr === "string" ? err.stderr : err.message;
      if (!/TLS handshake timeout|timeout|net\/http|EOF/i.test(msg)) break;
      sleep(1000 * (attempt + 1));
    }
  }
  if (check) {
    const stderr = typeof lastErr.stderr === "string" ? lastErr.stderr : lastErr.message;
    throw new Error(`gh ${args.join(" ")} failed: ${stderr.trim()}`);
  }
  return null;
}

function ghJson(args) {
  return JSON.parse(gh(args));
}

function ensureLabels() {
  for (const [name, color, desc] of LABELS) {
    if (DRY) {
      console.log(`[dry] label ${name}`);
      continue;
    }
    gh(["label", "create", name, "--color", color, "--description", desc, "--force", "-R", REPO], { check: false });
    console.log(`[label] ${name}`);
  }
}

function existingTitles() {
  const out = gh(["issue", "list", "-R", REPO, "--label", MARKER_LABEL, "--state", "all",
    "--limit", "1000", "--json", "number,title"], { check: false });
  if (!out || !out.trim()) return {};
  const items = JSON.parse(out);
  return Object.fromEntries(items.map((i) => [i.title, i.number]));
}

function issueId(number) {
  return ghJson(["issue", "view", String(number), "-R", REPO, "--json", "id"]).id;
}

function bodyFor(node, depth, parentTitle) {
  const [, title, area, file, status, desc] = node;
  const level = `L${depth + 1}`;
  return [
    `层级：${level} · 模块：${area} · 文件：${file}`,
    `状态：${status}`,
    "",
    `说明：${desc}`,
    "",
    `父节点：${parentTitle || "顶层能力域"}`,
    "",
    "验收：本节点完成即关闭；父节点在其全部子节点 Done 后关闭。",
  ].join("\n");
}

function labelsFor(node, depth) {
  const [, , area] = node;
  return [MARKER_LABEL, `area/${area}`, `layer/L${depth + 1}`].join(",");
}

function addToProject(url) {
  if (NO_PROJECT) return;
  gh(["project", "item-add", String(PROJECT_NUMBER), "--owner", OWNER, "--url", url], { check: false });
}

function reparent(parentNumber, childNumber) {
  const parentId = issueId(parentNumber);
  const childId = issueId(childNumber);
  const query = `mutation { addSubIssue(input: {issueId: "${parentId}", subIssueId: "${childId}", replaceParent: true}) { subIssue { id } } }`;
  gh(["api", "graphql", "-f", `query=${query}`], { check: false });
}

function walk(nodes, depth, parentNumber, parentTitle, known) {
  for (const node of nodes) {
    const [id, title, , , , , children, existing] = node;
    const fullTitle = `[L${depth + 1}] ${title}`;
    let number;

    if (existing != null) {
      number = existing;
      if (DRY) {
        console.log(`[dry] reuse #${number} ${fullTitle} (reparent under ${parentTitle || "root"})`);
      } else {
        const current = ghJson(["issue", "view", String(number), "-R", REPO, "--json", "title"]).title;
        const prefixed = current.startsWith("[L3]") ? current : `[L3] ${current}`;
        gh(["issue", "edit", String(number), "-R", REPO, "--title", prefixed], { check: false });
        gh(["issue", "edit", String(number), "-R", REPO, "--add-label", labelsFor(node, depth)], { check: false });
        if (parentNumber != null) reparent(parentNumber, number);
        const url = `https://github.com/${REPO}/issues/${number}`;
        addToProject(url);
        console.log(`[reuse] #${number} ${prefixed}`);
      }
    } else if (known[fullTitle]) {
      number = known[fullTitle];
      console.log(`[skip] #${number} ${fullTitle}`);
    } else if (DRY) {
      console.log(`[dry] create ${fullTitle} (type=${depth >= 2 ? "Task" : "Feature"}, parent=${parentTitle || "root"}, labels=${labelsFor(node, depth)})`);
    } else {
      const kind = depth >= 2 ? "Task" : "Feature";
      const args = ["issue", "create", "-R", REPO, "--title", fullTitle,
        "--body", bodyFor(node, depth, parentTitle), "--type", kind,
        "--label", labelsFor(node, depth)];
      if (parentNumber != null) args.push("--parent", String(parentNumber));
      const url = gh(args).trim().split("\n").pop();
      number = Number(url.split("/").pop());
      console.log(`[create] #${number} ${fullTitle}`);
      addToProject(url);
    }

    if (children && children.length) {
      walk(children, depth + 1, number, fullTitle, known);
    }
  }
}

function projectId() {
  return ghJson(["project", "view", String(PROJECT_NUMBER), "--owner", OWNER, "--format", "json"]).id;
}

function ensureField(name, options) {
  const fields = ghJson(["project", "field-list", String(PROJECT_NUMBER), "--owner", OWNER, "--format", "json"]).fields;
  const found = fields.find((f) => f.name === name && f.type === "ProjectV2SingleSelectField");
  if (found) return { id: found.id, options: Object.fromEntries(found.options.map((o) => [o.name, o.id])) };
  const created = ghJson(["project", "field-create", String(PROJECT_NUMBER), "--owner", OWNER,
    "--name", name, "--data-type", "SINGLE_SELECT", "--single-select-options", options.join(","), "--format", "json"]);
  return { id: created.id, options: Object.fromEntries(created.options.map((o) => [o.name, o.id])) };
}

function syncFields() {
  const pid = projectId();
  const layer = ensureField("Layer", ["L1", "L2", "L3"]);
  const area = ensureField("Area", ["fleet", "plugin", "pstack", "hardening"]);
  const items = ghJson(["project", "item-list", String(PROJECT_NUMBER), "--owner", OWNER,
    "--format", "json", "--limit", "1000"]).items;
  let synced = 0;
  for (const it of items) {
    const labels = (it.labels || []).map((l) => (typeof l === "string" ? l : l.name));
    const layerName = labels.find((l) => l.startsWith("layer/"))?.split("/")[1];
    const areaName = labels.find((l) => l.startsWith("area/"))?.split("/")[1];
    if (!layerName || !layer.options[layerName]) continue;
    if (DRY) {
      console.log(`[dry] fields #${it.content.number} Layer=${layerName} Area=${areaName}`);
      synced++;
      continue;
    }
    gh(["project", "item-edit", "--project-id", pid, "--id", it.id,
      "--field-id", layer.id, "--single-select-option-id", layer.options[layerName]], { check: false });
    if (areaName && area.options[areaName]) {
      gh(["project", "item-edit", "--project-id", pid, "--id", it.id,
        "--field-id", area.id, "--single-select-option-id", area.options[areaName]], { check: false });
    }
    synced++;
  }
  console.log(`project fields synced: ${synced}`);
}

ensureLabels();
const known = DRY ? {} : existingTitles();
walk(TREE, 0, null, null, known);
if (SYNC_FIELDS) syncFields();
console.log(`\nDone. dry_run=${DRY} no_project=${NO_PROJECT} sync_fields=${SYNC_FIELDS}`);
