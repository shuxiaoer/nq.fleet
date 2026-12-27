# HarmonyOS / ArkTS capability

> What the plugin loads when the workspace contains a HarmonyOS project, and what it deliberately does not touch.

The `fleet/harmonyos.js` module is a capability layer, not a second plugin. It gates on detection:
a general repository gets nothing, and an ArkTS project gets the official rule pack, the bundled
HarmonyOS skills, the DevEco MCP servers, and a short system-prompt block. Everything else in nq.fleet
(skills, commands, governance) is unchanged.

## 1. Detection

`detectHarmonyProject(startDir)` walks up from any directory to the nearest project root. A directory
is a project root when it has a `build-profile.json5` that declares an `app` block. A module-level
`build-profile.json5` (for example `entry/`) does not match, so a nested module never stops the walk.

`detectHarmonyContext(startDir)` returns one of:

| Return | Meaning |
| --- | --- |
| `null` | Not a HarmonyOS project or workspace. Nothing is injected. |
| `{ kind: "project", projectRoot, projects }` | One project root, resolved directly or found among the children. |
| `{ kind: "workspace", projectRoot: null, projects }` | Several child projects. Rules and skills are injected; no single-project MCP. |

Children are scanned one level deep, and grandchildren one more level, so a workspace such as
`watchface/niuma-box` or `finance/ipo-pulse` resolves to the project instead of the parent. Hidden
directories and `node_modules`, `oh_modules`, `build`, `dist` are skipped.

## 2. What gets injected

Only when a project is detected, and only for keys the user's own config has not already set:

- **Skill paths** — `<nq.fleet>/fleet/harmonyos/skills`. This directory ships the seven skills listed
  below, so no external checkout is required.
- **Instructions** — `<nq.fleet>/fleet/harmonyos/rules/ArkTS_Rules.md` and `arkts-codegen-rules.md`.
  ArkTS rules are mandatory project policy, not optional guidance.
- **MCP servers** — `deveco-mcp` (local, `devecocli serve mcp`, with `PROJECT_PATH` bound to the detected
  project root) and `harmonyos_developer_knowledge` (remote). A user-defined entry for either name is
  kept verbatim. Workspace mode injects neither, because there is no single `PROJECT_PATH`.
- **System prompt** — a `<harmonyos-arkts>` block naming the rules, the MCP tools, the skills, and the
  Fleet roles that own ArkTS coding, ArkUI pages, docs, and review.

## 3. Bundled skills

| Skill | Use |
| --- | --- |
| `deveco-cli` | Toolchain: `devecocli build`, `check arkts`, `check lint`, device and emulator commands. |
| `hmos-arkui-develop-skill` | Load before writing any `.ets` file; ArkUI struct and state rules. |
| `hmos-arkts-syntax-checker` | Syntax/build errors and ArkTS static checks. |
| `hmos-arkts-deprecated-interface-checker` | Deprecated APIs and their replacements. |
| `hmos-arkts-knowledge-retriever` | Grounded ArkTS language/API references from the packaged docs. |
| `deveco-studio-codelinter` | Code Linter rules and findings. |
| `deveco-autobugfix` | Reproduce, diagnose, fix, and verify a HarmonyOS bug. |

`hmos-arkts-knowledge-retriever` bundles a `linter-cli`. Its runtime dependencies are not committed
(the file count is dominated by a nested `node_modules`); install them once before first use:

```bash
cd fleet/harmonyos/skills/hmos-arkts-knowledge-retriever/linter-cli
npm install && npm run install-runtime-deps
```

## 4. Loader gates

- `test/harmonyos.test.mjs` covers upward walking, module-level profiles, workspace mode, the single- and
  multi-project resolution, the config hook, MCP precedence for a user-defined `deveco-mcp`, and that the
  prompt block appears only for HarmonyOS work.
- `scripts/check.mjs` and the full unit suite run the regenerated trees against the added module.
- To prove the real surface, load the plugin with the project directory and inspect the config:

```js
import plugin from "src/plugin.js";
const hooks = await plugin({ client: { /* host stub */ }, directory: "/path/to/ipo-pulse" }, {});
const cfg = {};
await hooks.config(cfg);
// cfg.instructions includes fleet/harmonyos/rules/*.md
// cfg.skills.paths includes fleet/harmonyos/skills
// cfg.mcp["deveco-mcp"].environment.PROJECT_PATH === "/path/to/ipo-pulse"
```

## 5. Out of scope

- No rewrite of an existing project's `opencode.json`. The plugin injects at load time; per-project files
  stay user-owned.
- No per-role persona changes. Role routing for ArkTS work is added to `fleet/metadata.js` trigger data;
  the prompt block tells every session which Fleet role owns which ArkTS task.
- No device or fold-state branching. The HarmonyOS team's breakpoint rules are applied at the app layer.
