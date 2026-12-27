// nq.fleet model profiles — 3 switchable provider configurations.
// Each profile names one model per (a) main session, (b) small/fast role,
// (c) each Fleet role (fleet/fleet.yaml roles[].id), (d) each pstack role
// (pstack-models.json roles keys). A profile entry may be "cannbot/<model>" or
// "Go/<go-model>". apply_profile.py rewrites the five consumer files here
// (model lines, pstack roles, active profile, fleet.yaml budget block, fleet models).
//
// Why: the OpenCode Go subscription is capped weekly/monthly; when the Go quota
// runs out, switch to profile 1 (all-pangu, free) and keep working.
//
// CANNBOT provider (id "cannbot", was "H") models verified live on 2026-12-25
// via `opencode models`:
//   auto, Pangu_505B_ultra, glm-5.4, glm-5.3, glm-5.3-flash,
//   deepseek-v4-pro, deepseek-v4-flash, deepseek-v4.1-flash,
//   qwen3.8-max, qwen3.8-flash
//
// Fleet roles (fleet/fleet.yaml roles[].id — 11 total):
//   xiaomantou  ningque  tingtingyuli  zhuomuniao  luban  moke  huashi  suanpan
//   maotouying  panguan  yanzhe
//
// Per-profile fleet budget envelope (rewrites fleet.yaml budget: block):
//   pangu-free = free pangu, token quota; usd = Go subscription, USD cap;
//   hybrid = free fleet + 2 paid Go roles (USD sub-envelope).
//
// pstack roles:
//   feature,refactoring | bug-fix | perf-issue | hillclimb | judgment and prose
//   | swarm workers | arena runners | arena cross-judge pool | interrogate reviewers

export type ProfileEntry = string | string[];

export interface FleetBudget {
  costModel: string;
  costUsdPerToken: number;
  fleetDailyUsd: number;
  standingDailyUsd: number;
  fleetDailyTokens: number;
  standingDailyTokens: number;
  verificationShareMin: number;
}

export interface ModelProfile {
  id: string;
  label: string;
  main: ProfileEntry;
  small: ProfileEntry;
  budget: FleetBudget;
  fleetRoles: Record<string, ProfileEntry>;
  pstackRoles: Record<string, ProfileEntry>;
}

export const PROFILES: Record<string, ModelProfile> = {
  // 配置 1：全部 pangu (H)。免费，无 Go 依赖，Go 限额时的兜底配置。
  'all-pangu': {
    id: 'all-pangu',
    label: '配置 1：全部使用 pangu provider（免费，应对 Go 限额）',
    main: 'cannbot/Pangu_505B_ultra',
    small: 'cannbot/deepseek-v4.1-flash',
    budget: {
      costModel: 'pangu-free',
      costUsdPerToken: 0.0,
      fleetDailyUsd: 10.0,
      standingDailyUsd: 6.0,
      fleetDailyTokens: 3000000000,
      standingDailyTokens: 1730000000,
      verificationShareMin: 0.20,
    },
    fleetRoles: {
      xiaomantou: 'cannbot/deepseek-v4.1-flash',
      ningque: 'cannbot/Pangu_505B_ultra',
      tingtingyuli: 'cannbot/glm-5.4',
      zhuomuniao: 'cannbot/Pangu_505B_ultra',
      luban: 'cannbot/deepseek-v4-pro',
      moke: 'cannbot/glm-5.4',
      huashi: 'cannbot/glm-5.4',
      suanpan: 'cannbot/deepseek-v4-pro',
      maotouying: 'cannbot/glm-5.4',
      panguan: 'cannbot/glm-5.4',
      yanzhe: 'cannbot/glm-5.4',
    },
    pstackRoles: {
      'feature, refactoring': 'cannbot/deepseek-v4.1-flash',
      'bug-fix': 'cannbot/deepseek-v4.1-flash',
      'perf-issue': 'cannbot/deepseek-v4.1-flash',
      hillclimb: 'cannbot/deepseek-v4.1-flash',
      'judgment and prose': 'cannbot/glm-5.4',
      'swarm workers': 'cannbot/deepseek-v4.1-flash',
      'arena runners': ['cannbot/deepseek-v4.1-flash', 'cannbot/glm-5.3-flash', 'cannbot/qwen3.8-flash'],
      'arena cross-judge pool': ['cannbot/glm-5.4', 'cannbot/qwen3.8-flash'],
      'interrogate reviewers': ['cannbot/deepseek-v4.1-flash', 'cannbot/glm-5.4', 'cannbot/qwen3.8-flash'],
    },
  },

  // 配置 2：优先 pangu；只有两类能力（视觉/前端）落到 Go/gemini-4-argon。
  'pangu-priority': {
    id: 'pangu-priority',
    label: '配置 2：优先 pangu，视觉/前端用 Go gemini-4-argon',
    main: 'cannbot/Pangu_505B_ultra',
    small: 'cannbot/deepseek-v4.1-flash',
    budget: {
      costModel: 'hybrid',
      costUsdPerToken: 0.0,
      fleetDailyUsd: 2.0,
      standingDailyUsd: 6.0,
      fleetDailyTokens: 3000000000,
      standingDailyTokens: 1730000000,
      verificationShareMin: 0.20,
    },
    fleetRoles: {
      xiaomantou: 'cannbot/deepseek-v4.1-flash',
      ningque: 'cannbot/Pangu_505B_ultra',
      tingtingyuli: 'Go/gemini-4-argon',
      zhuomuniao: 'cannbot/Pangu_505B_ultra',
      luban: 'cannbot/deepseek-v4-pro',
      moke: 'cannbot/glm-5.4',
      huashi: 'Go/gemini-4-argon',
      suanpan: 'cannbot/deepseek-v4-pro',
      maotouying: 'cannbot/glm-5.4',
      panguan: 'cannbot/glm-5.4',
      yanzhe: 'Go/gemini-4-argon',
    },
    pstackRoles: {
      'feature, refactoring': 'cannbot/deepseek-v4.1-flash',
      'bug-fix': 'cannbot/deepseek-v4.1-flash',
      'perf-issue': 'cannbot/deepseek-v4.1-flash',
      hillclimb: 'cannbot/deepseek-v4.1-flash',
      'judgment and prose': 'cannbot/glm-5.4',
      'swarm workers': 'cannbot/deepseek-v4.1-flash',
      'arena runners': ['cannbot/deepseek-v4.1-flash', 'cannbot/glm-5.3-flash', 'cannbot/qwen3.8-flash'],
      'arena cross-judge pool': ['cannbot/glm-5.4', 'cannbot/qwen3.8-flash'],
      'interrogate reviewers': ['cannbot/deepseek-v4.1-flash', 'cannbot/glm-5.4', 'cannbot/qwen3.8-flash'],
    },
  },

  // 配置 3：全部 opencode Go（额度受限时的原始配置）。
  'all-go': {
    id: 'all-go',
    label: '配置 3：全部使用 opencode Go（订阅，有限额）',
    main: 'Go/deepseek-v4.1-flash',
    small: 'Go/glm-5.3-flash',
    budget: {
      costModel: 'usd',
      costUsdPerToken: 0.0,
      fleetDailyUsd: 10.0,
      standingDailyUsd: 6.0,
      fleetDailyTokens: 0,
      standingDailyTokens: 0,
      verificationShareMin: 0.20,
    },
    fleetRoles: {
      xiaomantou: 'Go/deepseek-v4.1-flash',
      ningque: 'Go/deepseek-v4.1-flash',
      tingtingyuli: 'Go/gemini-4-argon',
      zhuomuniao: 'Go/deepseek-v4.1-flash',
      luban: 'Go/deepseek-v4.1-flash',
      moke: 'Go/glm-5.3',
      huashi: 'Go/gemini-4-argon',
      suanpan: 'Go/deepseek-v4.1-flash',
      maotouying: 'Go/glm-5.3',
      panguan: 'Go/glm-5.3',
      yanzhe: 'Go/gemini-4-argon',
    },
    pstackRoles: {
      'feature, refactoring': 'Go/deepseek-v4.1-flash',
      'bug-fix': 'Go/deepseek-v4.1-flash',
      'perf-issue': 'Go/deepseek-v4.1-flash',
      hillclimb: 'Go/deepseek-v4.1-flash',
      'judgment and prose': 'Go/glm-5.3',
      'swarm workers': 'Go/deepseek-v4.1-flash',
      'arena runners': ['Go/deepseek-v4.1-flash', 'Go/glm-5.3-flash', 'Go/qwen3.8-flash'],
      'arena cross-judge pool': ['Go/glm-5.3', 'Go/qwen3.8-flash'],
      'interrogate reviewers': ['Go/deepseek-v4.1-flash', 'Go/glm-5.3', 'Go/qwen3.8-flash'],
    },
  },
};
