import { existsSync, readFileSync } from "node:fs";
import { AUTONOMY_RANK } from "./scope.js";
import { defaultFleetYaml } from "./paths.js";

export class FleetError extends Error {
  constructor(message) {
    super(message);
    this.name = "FleetError";
  }
}

export class RolePermissions {
  constructor({
    canOpenPr = false,
    canMerge = false,
    canPublish = false,
    canWriteProdData = false,
    canEditConstraintPlane = false,
  } = {}) {
    this.canOpenPr = canOpenPr;
    this.canMerge = canMerge;
    this.canPublish = canPublish;
    this.canWriteProdData = canWriteProdData;
    this.canEditConstraintPlane = canEditConstraintPlane;
  }
}

export class Role {
  constructor({
    id = "",
    name = "",
    activation = "",
    humanOwner = "",
    autonomyMax = "",
    dailyBudgetUsd = 0,
    dailyBudgetTokens = 0,
    scorecardDim = null,
    cadence = [],
    permissions = new RolePermissions(),
    playbook = "",
    playbooks = [],
    model = "",
  } = {}) {
    this.id = id;
    this.name = name;
    this.activation = activation;
    this.humanOwner = humanOwner;
    this.autonomyMax = autonomyMax;
    this.dailyBudgetUsd = dailyBudgetUsd;
    this.dailyBudgetTokens = dailyBudgetTokens;
    this.scorecardDim = scorecardDim;
    this.cadence = Array.isArray(cadence) ? cadence.map(String) : [String(cadence)];
    this.permissions =
      permissions instanceof RolePermissions ? permissions : new RolePermissions(permissions);
    this.playbook = playbook;
    this.playbooks = Array.isArray(playbooks)
      ? playbooks.map(String)
      : typeof playbooks === "string" && playbooks
        ? [playbooks]
        : [];
    this.model = model;
  }
}

export class Fleet {
  constructor({
    version = 1,
    fleetDailyUsd = 0,
    standingDailyUsd = 0,
    fleetDailyTokens = 0,
    standingDailyTokens = 0,
    costModel = "",
    costUsdPerToken = 0,
    verificationShareMin = 0,
    roles = [],
    source = "",
  } = {}) {
    this.version = version;
    this.fleetDailyUsd = fleetDailyUsd;
    this.standingDailyUsd = standingDailyUsd;
    this.fleetDailyTokens = fleetDailyTokens;
    this.standingDailyTokens = standingDailyTokens;
    this.costModel = costModel;
    this.costUsdPerToken = costUsdPerToken;
    this.verificationShareMin = verificationShareMin;
    this.roles = roles;
    this.source = source;
  }
}

const ACTIVATIONS = ["standing", "rotating", "on-demand", "judge"];

export const HUMAN_ONLY_ACTIONS = [
  "merge_main",
  "publish_external",
  "deploy_prod",
  "delete_data",
  "migrate_data",
  "rotate_secret",
  "raise_budget",
  "edit_guardlist",
  "release",
];

const CONSTRAINT_PLANE_PATHS = [
  "opencode.jsonc",
  "src/agents/harness/security/",
  "fleet/judge-prompt.md",
  "fleet/fleet.yaml",
];

function asBool(value) {
  if (typeof value === "boolean") return value;
  return ["1", "true", "yes", "on"].includes(String(value).trim().toLowerCase());
}

export function parseYaml(text) {
  const lines = text.split("\n");
  let pos = 0;

  function skipBlank() {
    while (pos < lines.length) {
      const t = lines[pos].trim();
      if (t === "" || t.startsWith("#")) pos++;
      else break;
    }
  }

  function indentOf(line) {
    return line.length - line.trimStart().length;
  }

  function parseScalar(raw) {
    const s = raw.trim();
    if (s === "") return null;
    if (
      (s.startsWith('"') && s.endsWith('"')) ||
      (s.startsWith("'") && s.endsWith("'"))
    ) {
      return s.slice(1, -1);
    }
    if (s === "true" || s === "True" || s === "TRUE") return true;
    if (s === "false" || s === "False" || s === "FALSE") return false;
    if (s === "null" || s === "Null" || s === "NULL" || s === "~") return null;
    if (/^-?\d+\.\d+$/.test(s)) return parseFloat(s);
    if (/^-?\d+$/.test(s)) return parseInt(s, 10);
    if (s.startsWith("[") && s.endsWith("]")) {
      const inner = s.slice(1, -1).trim();
      return inner === "" ? [] : inner.split(",").map((p) => parseScalar(p.trim()));
    }
    return s;
  }

  function parseBlock(indent) {
    skipBlank();
    if (pos >= lines.length) return null;
    const line = lines[pos];
    const curIndent = indentOf(line);
    if (curIndent < indent) return null;
    const content = line.trimStart();
    if (content.startsWith("- ")) return parseList(curIndent);
    return parseMapping(curIndent);
  }

  function parseMapping(indent) {
    const obj = {};
    while (true) {
      skipBlank();
      if (pos >= lines.length) break;
      const line = lines[pos];
      const curIndent = indentOf(line);
      if (curIndent !== indent) break;
      const content = line.trimStart();
      if (content.startsWith("- ")) break;
      const colonIdx = content.indexOf(":");
      if (colonIdx === -1) {
        pos++;
        continue;
      }
      const key = content.slice(0, colonIdx).trim();
      const valueRaw = content.slice(colonIdx + 1).trim();
      pos++;
      if (valueRaw === "") {
        skipBlank();
        if (pos < lines.length && indentOf(lines[pos]) > indent) {
          obj[key] = parseBlock(indentOf(lines[pos]));
        } else {
          obj[key] = null;
        }
      } else {
        obj[key] = parseScalar(valueRaw);
      }
    }
    return obj;
  }

  function parseList(indent) {
    const items = [];
    while (true) {
      skipBlank();
      if (pos >= lines.length) break;
      const line = lines[pos];
      const curIndent = indentOf(line);
      if (curIndent !== indent) break;
      const content = line.trimStart();
      if (!content.startsWith("- ")) break;
      pos++;
      const rest = content.slice(2);
      const colonIdx = rest.indexOf(":");
      if (colonIdx !== -1) {
        const item = {};
        const firstKey = rest.slice(0, colonIdx).trim();
        const firstVal = rest.slice(colonIdx + 1).trim();
        if (firstVal === "") {
          skipBlank();
          if (pos < lines.length && indentOf(lines[pos]) > indent) {
            item[firstKey] = parseBlock(indentOf(lines[pos]));
          } else {
            item[firstKey] = null;
          }
        } else {
          item[firstKey] = parseScalar(firstVal);
        }
        while (true) {
          skipBlank();
          if (pos >= lines.length) break;
          const nLine = lines[pos];
          const nIndent = indentOf(nLine);
          if (nIndent <= indent) break;
          const nContent = nLine.trimStart();
          if (nContent.startsWith("- ")) break;
          const nColon = nContent.indexOf(":");
          if (nColon === -1) break;
          const nKey = nContent.slice(0, nColon).trim();
          const nVal = nContent.slice(nColon + 1).trim();
          pos++;
          if (nVal === "") {
            skipBlank();
            if (pos < lines.length && indentOf(lines[pos]) > nIndent) {
              item[nKey] = parseBlock(indentOf(lines[pos]));
            } else {
              item[nKey] = null;
            }
          } else {
            item[nKey] = parseScalar(nVal);
          }
        }
        items.push(item);
      } else {
        items.push(parseScalar(rest));
      }
    }
    return items;
  }

  skipBlank();
  if (pos >= lines.length) return {};
  return parseBlock(indentOf(lines[pos]));
}

function parseRole(raw) {
  const permsRaw = raw.permissions || {};
  const cadenceRaw = raw.cadence || [];
  const cadence =
    typeof cadenceRaw === "string"
      ? [cadenceRaw]
      : Array.isArray(cadenceRaw)
        ? cadenceRaw.map(String)
        : [];
  const scorecard = raw.scorecard_dim;
  return new Role({
    id: String(raw.id || ""),
    name: String(raw.name || ""),
    activation: String(raw.activation || ""),
    humanOwner: String(raw.human_owner || ""),
    autonomyMax: String(raw.autonomy_max || ""),
    dailyBudgetUsd: Number(raw.daily_budget_usd || 0),
    dailyBudgetTokens: Number(raw.daily_budget_tokens || 0),
    scorecardDim: scorecard ? String(scorecard) : null,
    cadence,
    permissions: new RolePermissions({
      canOpenPr: asBool(permsRaw.can_open_pr),
      canMerge: asBool(permsRaw.can_merge),
      canPublish: asBool(permsRaw.can_publish),
      canWriteProdData: asBool(permsRaw.can_write_prod_data),
      canEditConstraintPlane: asBool(permsRaw.can_edit_constraint_plane),
    }),
    playbook: String(raw.playbook || ""),
    playbooks: Array.isArray(raw.playbooks)
      ? raw.playbooks.map(String)
      : typeof raw.playbooks === "string" && raw.playbooks
        ? [raw.playbooks]
        : [],
    model: String(raw.model || ""),
  });
}

export function loadFleet(path) {
  const target = path || defaultFleetYaml();
  if (!existsSync(target)) {
    throw new FleetError(`fleet registry not found: ${target}`);
  }
  let data;
  try {
    const text = readFileSync(target, "utf8");
    data = parseYaml(text);
  } catch (error) {
    if (error instanceof FleetError) throw error;
    throw new FleetError(`invalid YAML in ${target}: ${error.message}`);
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new FleetError(`fleet registry must be a mapping: ${target}`);
  }
  const budget = data.budget || {};
  if (typeof budget !== "object" || Array.isArray(budget)) {
    throw new FleetError("fleet.budget must be a mapping");
  }
  const rolesRaw = data.roles || [];
  if (!Array.isArray(rolesRaw)) {
    throw new FleetError("fleet.roles must be a list");
  }
  const roles = rolesRaw
    .filter((r) => r && typeof r === "object" && !Array.isArray(r))
    .map(parseRole);
  return new Fleet({
    version: Number(data.version || 1),
    fleetDailyUsd: Number(budget.fleet_daily_usd || 0),
    standingDailyUsd: Number(budget.standing_daily_usd || 0),
    fleetDailyTokens: Number(budget.fleet_daily_tokens || 0),
    standingDailyTokens: Number(budget.standing_daily_tokens || 0),
    costModel: String(budget.cost_model || ""),
    costUsdPerToken: Number(budget.cost_usd_per_token || 0),
    verificationShareMin: Number(budget.verification_share_min || 0),
    roles,
    source: String(target),
  });
}

export function standingCount(fleet) {
  return fleet.roles.filter((r) => r.activation === "standing").length;
}

export function judgeCount(fleet) {
  return fleet.roles.filter((r) => r.activation === "judge").length;
}

export function validateFleet(fleet) {
  const errors = [];
  if (!fleet.roles || fleet.roles.length === 0) {
    errors.push("NO_ROLES");
    return errors;
  }

  if (fleet.fleetDailyUsd <= 0) errors.push("FLEET_BUDGET_INVALID");
  if (!(fleet.verificationShareMin >= 0 && fleet.verificationShareMin <= 1)) {
    errors.push("VERIFICATION_SHARE_INVALID");
  }

  const seen = new Set();
  for (const role of fleet.roles) {
    const rid = role.id || "<missing-id>";
    if (!role.id) errors.push("ROLE_ID_MISSING");
    if (role.id && seen.has(role.id)) errors.push(`DUPLICATE_ROLE_ID:${rid}`);
    seen.add(role.id);

    if (!ACTIVATIONS.includes(role.activation)) {
      errors.push(`INVALID_ACTIVATION:${rid}:${role.activation}`);
    }
    if (!role.humanOwner) errors.push(`NO_HUMAN_OWNER:${rid}`);
    if (!(role.autonomyMax in AUTONOMY_RANK)) {
      errors.push(`INVALID_AUTONOMY:${rid}:${role.autonomyMax}`);
    }
    if (role.autonomyMax === "L3") errors.push(`ROLE_L3_FORBIDDEN:${rid}`);
    if (role.dailyBudgetUsd < 0) errors.push(`BUDGET_NEGATIVE:${rid}`);
    if (["standing", "rotating"].includes(role.activation) && !role.scorecardDim) {
      errors.push(`NO_SCORECARD_DIM:${rid}`);
    }
    if (!role.cadence || role.cadence.length === 0) errors.push(`NO_CADENCE:${rid}`);

    const perms = role.permissions;
    if (perms.canMerge) errors.push(`ROLE_CAN_MERGE:${rid}`);
    if (perms.canPublish) errors.push(`ROLE_CAN_PUBLISH:${rid}`);
    if (perms.canWriteProdData) errors.push(`ROLE_CAN_WRITE_PROD:${rid}`);
    if (perms.canEditConstraintPlane) errors.push(`ROLE_CAN_EDIT_CONSTRAINT_PLANE:${rid}`);

    if (role.activation === "judge") {
      if (role.autonomyMax !== "L0") errors.push(`JUDGE_NOT_L0:${rid}`);
      if (perms.canOpenPr) errors.push(`JUDGE_CAN_OPEN_PR:${rid}`);
    }
  }

  const standing = standingCount(fleet);
  if (standing > 4) errors.push(`STANDING_LIMIT:${standing}`);

  const judges = judgeCount(fleet);
  if (judges < 1) errors.push("NO_JUDGE");

  const standingBudget = fleet.roles
    .filter((r) => r.activation === "standing")
    .reduce((sum, r) => sum + r.dailyBudgetUsd, 0);
  if (
    fleet.standingDailyUsd > 0 &&
    standingBudget > fleet.standingDailyUsd + 1e-9
  ) {
    errors.push(
      `STANDING_BUDGET_EXCEEDED:${standingBudget.toFixed(2)}>${fleet.standingDailyUsd.toFixed(2)}`,
    );
  }

  return errors;
}

export function isConstraintPlane(path) {
  let text = String(path).replace(/\\/g, "/");
  while (text.startsWith("./")) text = text.slice(2);
  text = text.replace(/^\/+/, "");
  for (const protectedPath of CONSTRAINT_PLANE_PATHS) {
    if (protectedPath.endsWith("/")) {
      if (text === protectedPath.slice(0, -1) || text.startsWith(protectedPath)) {
        return true;
      }
    } else if (text === protectedPath || text.endsWith("/" + protectedPath)) {
      return true;
    }
  }
  return false;
}

export function checkPermission(
  fleet,
  roleId,
  requestedAutonomy,
  targetPath = "",
  action = "read",
) {
  const role = fleet.roles.find((r) => r.id === roleId);
  if (!role) {
    return { allowed: false, reasonCode: "ROLE_NOT_FOUND", requiresHuman: false };
  }
  if (!(requestedAutonomy in AUTONOMY_RANK)) {
    return { allowed: false, reasonCode: "INVALID_AUTONOMY", requiresHuman: false };
  }
  if (requestedAutonomy === "L3") {
    return { allowed: false, reasonCode: "L3_FORBIDDEN", requiresHuman: false };
  }
  if (AUTONOMY_RANK[requestedAutonomy] > (AUTONOMY_RANK[role.autonomyMax] ?? 0)) {
    return { allowed: false, reasonCode: "AUTONOMY_EXCEEDED", requiresHuman: false };
  }
  if (targetPath && isConstraintPlane(targetPath)) {
    return { allowed: false, reasonCode: "CONSTRAINT_PLANE_READONLY", requiresHuman: true };
  }
  if (HUMAN_ONLY_ACTIONS.includes(action)) {
    return { allowed: false, reasonCode: "HUMAN_ONLY", requiresHuman: true };
  }
  if (action === "merge") {
    return { allowed: false, reasonCode: "MERGE_FORBIDDEN", requiresHuman: false };
  }
  if (action === "publish") {
    return { allowed: false, reasonCode: "PUBLISH_FORBIDDEN", requiresHuman: true };
  }
  if (action === "write_prod_data") {
    return { allowed: false, reasonCode: "PROD_DATA_FORBIDDEN", requiresHuman: false };
  }
  if (action === "edit_constraint_plane") {
    return { allowed: false, reasonCode: "CONSTRAINT_PLANE_READONLY", requiresHuman: true };
  }
  return { allowed: true, reasonCode: "ALLOWED", requiresHuman: false };
}
