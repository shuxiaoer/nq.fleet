#!/usr/bin/env bash
# nq.fleet CMO daily driver — launchd 调度安装器。
#
# 把 scripts/cmo-daily.mjs --push 注册为 launchd 代理，每天 09:00–21:00 整点触发
# （Program §七：每小时一次，推飞书今日任务+改进建议）。幂等：重复安装只覆盖 plist。
#
# 用法:
#   bash scripts/install-cmo-launchd.sh              # 安装 + 加载（写入 ~/Library/LaunchAgents）
#   bash scripts/install-cmo-launchd.sh --uninstall  # 卸载 + 删除 plist
#   bash scripts/install-cmo-launchd.sh --status     # 查看是否已加载
#   bash scripts/install-cmo-launchd.sh --print      # 打印生成的 plist（校验用，不安装）
#   bash scripts/install-cmo-launchd.sh --generate <path>  # 写入 plist 到指定路径（不安装）
#
# 环境覆盖: CMO_LAUNCHD_LABEL（默认 com.nq.fleet.cmo-daily）
set -euo pipefail

LABEL="${CMO_LAUNCHD_LABEL:-com.nq.fleet.cmo-daily}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NODE_BIN="$(command -v node)"
PLIST_DIR="${HOME}/Library/LaunchAgents"
PLIST_PATH="${PLIST_DIR}/${LABEL}.plist"
LOG_DIR="${REPO_ROOT}/.run"
LOG_PATH="${LOG_DIR}/cmo-daily.log"

# plist 内容（StartCalendarInterval: 09–21 整点，共 13 次/天）
render_plist() {
  cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${NODE_BIN}</string>
    <string>${REPO_ROOT}/scripts/cmo-daily.mjs</string>
    <string>--push</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${REPO_ROOT}</string>
  <key>StartCalendarInterval</key>
  <array>
EOF
  for h in $(seq 9 21); do
    printf '    <dict>\n      <key>Hour</key>\n      <integer>%s</integer>\n      <key>Minute</key>\n      <integer>0</integer>\n    </dict>\n' "$h"
  done
  cat <<EOF
  </array>
  <key>StandardOutPath</key>
  <string>${LOG_PATH}</string>
  <key>StandardErrorPath</key>
  <string>${LOG_PATH}</string>
</dict>
</plist>
EOF
}

cmd="${1:-install}"
case "${cmd}" in
  --print)
    render_plist
    ;;
  --generate)
    path="${2:?--generate needs a path}"
    mkdir -p "$(dirname "$path")"
    render_plist > "$path"
    echo "wrote ${path}"
    ;;
  --status)
    if launchctl list 2>/dev/null | grep -q "${LABEL}"; then
      echo "loaded: ${LABEL}"
      launchctl list | grep "${LABEL}" || true
    else
      echo "not loaded: ${LABEL}"
    fi
    ;;
  --uninstall)
    launchctl unload "${PLIST_PATH}" 2>/dev/null || true
    rm -f "${PLIST_PATH}"
    echo "uninstalled ${LABEL} (${PLIST_PATH})"
    ;;
  install)
    mkdir -p "${PLIST_DIR}" "${LOG_DIR}"
    launchctl unload "${PLIST_PATH}" 2>/dev/null || true
    render_plist > "${PLIST_PATH}"
    plutil -lint "${PLIST_PATH}" >/dev/null
    launchctl load "${PLIST_PATH}"
    echo "installed + loaded ${LABEL}"
    echo "  plist: ${PLIST_PATH}"
    echo "  schedule: hourly 09:00–21:00"
    echo "  log: ${LOG_PATH}"
    echo "  status: bash scripts/install-cmo-launchd.sh --status"
    echo "  uninstall: bash scripts/install-cmo-launchd.sh --uninstall"
    ;;
  *)
    echo "unknown command: ${cmd} (install | --uninstall | --status | --print | --generate <path>)" >&2
    exit 2
    ;;
esac
