# -*- mode: zsh; -*-
# nq.fleetcli.zsh — nq.fleet CLI 的 shell 入口：nq.fleetcli / nqc（切目录）/ nqg / zsh 补全
# 用法：source 进 ~/.zshrc；先装好 CLI（node scripts/install-cli.mjs，或 cp 到 ~/.local/bin）。
# 设计：本文件只做“调用 nq.fleetcli.py + 解析它的输出”，不复制任何路由/护栏逻辑，
#       所以 nq.fleetcli.py 升级后这里无需改动。
# 别名：安装脚本会在 ~/.local/bin/nf 放一个指向 nq.fleetcli 的软链，日常可敲 nf。

# 定位 nq.fleetcli：优先已安装的 ~/.local/bin/nq.fleetcli，其次 $NF_HOME/nq.fleetcli.py
nq.fleetcli() {
  if [[ -x "$HOME/.local/bin/nq.fleetcli" ]]; then
    command "$HOME/.local/bin/nq.fleetcli" "$@"
  elif [[ -n "${NF_HOME:-}" && -f "${NF_HOME}/nq.fleetcli.py" ]]; then
    python3 "${NF_HOME}/nq.fleetcli.py" "$@"
  else
    print -u2 "nq.fleetcli: 未找到 CLI（~/.local/bin/nq.fleetcli 或 \$NF_HOME/nq.fleetcli.py）；先跑 node scripts/install-cli.mjs"
    return 127
  fi
}

# nqc <id>：切进该仓目录（同一个 terminal，cwd 留在根也能直达）
nqc() {
  local id="$1" p
  if [[ -z "$id" ]]; then
    print -u2 "用法: nqc <id>"
    return 1
  fi
  p=$(nq.fleetcli which "$id" 2>/dev/null | sed -n 's/^path=//p')
  if [[ -z "$p" ]]; then
    print -u2 "nqc: 未知 id 或解析失败: $id"
    return 1
  fi
  if [[ ! -d "$p" ]]; then
    print -u2 "nqc: 目录不存在: $p"
    return 1
  fi
  cd -- "$p"
}

# nqg <id> <git-args...>：nq.fleetcli <id> -- git ... 的速写
nqg() {
  local id="$1"
  if [[ -z "$id" ]]; then
    print -u2 "用法: nqg <id> <git-args...>"
    return 1
  fi
  shift
  nq.fleetcli "$id" -- git "$@"
}

# zsh 补全：动态列 id（nq.fleetcli list 的表头两行跳过）
_nq.fleetcli_ids() {
  nq.fleetcli list 2>/dev/null | awk 'NR>2 && $1 {print $1}'
}

_nq.fleetcli() {
  local -a a
  a=($(_nq.fleetcli_ids))
  _describe 'nq.fleetcli repo id' a
}

if (( $+functions[compdef] )); then
  compdef _nq.fleetcli nq.fleetcli
  compdef _nq.fleetcli nqg
fi
