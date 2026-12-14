#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""nq.fleetcli.py - 多仓工作区调度器（nq fleet workspace）

一个 terminal 管所有仓库：你只报仓库 id，nq.fleetcli 负责
  1. 把 id 解析成绝对路径（读 workspace.yaml 的路由表）
  2. 注入该工作区共享的运行时环境（interpreter / pythonpath）
  3. 按 mode / classification 做写保护，并拦截不可逆动作

用法
  nq.fleetcli <id> -- <command ...>     在 <root>/<local> 目录下执行命令
  nq.fleetcli <id> <command ...>        分隔符 "--" 可省略
  nq.fleetcli list                      列出全部仓库（id / group / role / mode / class）
  nq.fleetcli show                      打印完整路由表（含 remote 与 note）
  nq.fleetcli which <id>                打印 id 解析出的路径与将注入的环境
  nq.fleetcli merge-status [--json] [--repos id1,id2]
                                        扫工作区仓库的待合并 PR（BLOCKED/READY）
  nq.fleetcli auto-backlog [--json]     auto/* PR 积压 + 需求闸评估
  nq.fleetcli merge-watch [--dry-run] [--once] [--loop] [--ack-path PATH] [--json]
                                        merge-watch 一轮/循环（台账 + 飞书推送）

全局选项（写在 <id> 之前）
  --config <path>  指定 workspace.yaml（默认自 cwd 向上递归查找）
  --root <path>    覆盖 yaml 里的 root
  --no-env         不注入 interpreter / PYTHONPATH
  -n, --dry-run    只打印将要执行的内容，不真正跑
  --force          越过只读仓写保护（必须同时 --yes）
  -y, --yes        预授权不可逆动作；无 tty 或 CI 环境下必需

护栏设计（给 AI 参考时重点看这四组常量）
  WRITE_VERBS / WRITE_GIT_SUBCMDS / WRITE_SUBCMDS  判定「会不会写」
  IRREVERSIBLE_RULES   判定「难以撤销」，对齐 worker.md 的四条停线：
                       部署 / 删数据 / force-push / 对外发消息
  READONLY_MODES       只读投影仓，命中写操作直接阻断
  push_guard()         按 classification 提示远端泄露风险（告警不阻断）
"""

import json
import os
import re
import shlex
import subprocess
import sys
import time

CONFIG_NAMES = ('workspace.yaml', 'workspace.yml')
PROG = 'nq.fleetcli'

# 不同分组语义不同，条目字段一致；摊平成一张 id -> 记录 的表
REPO_GROUPS = (
    ('repos', 'active'),
    ('product_repos', 'product'),
    ('reference_repos', 'reference'),
    ('local_access_points', 'access'),
)


def die(msg, code=2):
    sys.stderr.write('%s: %s\n' % (PROG, msg))
    sys.exit(code)


# ---------------------------------------------------------------- 配置发现
def find_config(explicit=None):
    """优先级：--config > 环境变量 NF_CONFIG > 自 cwd 向上逐级查找 > HOME"""
    if explicit:
        p = os.path.abspath(os.path.expanduser(explicit))
        if not os.path.isfile(p):
            die('找不到配置文件: %s' % p)
        return p
    env = os.environ.get('NF_CONFIG')
    if env:
        p = os.path.abspath(os.path.expanduser(env))
        if os.path.isfile(p):
            return p
        die('NF_CONFIG 指向的文件不存在: %s' % p)
    d = os.getcwd()
    while True:
        for n in CONFIG_NAMES:
            cand = os.path.join(d, n)
            if os.path.isfile(cand):
                return cand
        parent = os.path.dirname(d)
        if parent == d:
            break
        d = parent
    for n in CONFIG_NAMES:
        cand = os.path.expanduser(os.path.join('~', n))
        if os.path.isfile(cand):
            return cand
    die('未找到 workspace.yaml。可用 --config 指定，或设置环境变量 NF_CONFIG。')


def load_yaml(path):
    """优先 PyYAML；缺失时退回内置极简解析（覆盖本 schema 足够）。"""
    try:
        import yaml
        with open(path, 'r', encoding='utf-8') as f:
            return yaml.safe_load(f) or {}
    except ImportError:
        return mini_yaml(path)


def unquote(v):
    v = v.strip()
    if len(v) >= 2 and v[0] == v[-1] and v[0] in ('"', "'"):
        return v[1:-1]
    return v


def parse_inline_list(val):
    inner = val.strip()
    if inner.startswith('['):
        inner = inner[1:]
    if inner.endswith(']'):
        inner = inner[:-1]
    return [unquote(x) for x in inner.split(',') if x.strip()]


def strip_comment(line):
    """去掉行尾注释，但不误伤引号内的 #。"""
    out, in_s, q = [], False, ''
    for ch in line:
        if in_s:
            out.append(ch)
            if ch == q:
                in_s = False
        elif ch in ('"', "'"):
            in_s, q = True, ch
            out.append(ch)
        elif ch == '#':
            break
        else:
            out.append(ch)
    return ''.join(out).rstrip()


def mini_yaml(path):
    """
    无第三方依赖时的降级解析器，只支持本仓 workspace.yaml 用到的子集：
    顶层 scalar、顶层 list of dict、内联 list、纯字符串 list、行内注释。
    复杂 YAML 请安装 pyyaml：pip install pyyaml
    """
    root, cur_key, cur_item, last_field = {}, None, None, None
    with open(path, 'r', encoding='utf-8') as f:
        lines = f.read().splitlines()
    for raw in lines:
        if not raw.strip():
            last_field = None
            continue
        s = strip_comment(raw)
        if not s.strip():
            continue
        indent = len(s) - len(s.lstrip(' '))
        body = s.strip()

        # 顶层 key（无缩进）
        if indent == 0 and re.match(r'^[\w.-]+\s*:', body):
            key, _, val = body.partition(':')
            key, val = key.strip(), val.strip()
            cur_item, last_field = None, None
            if val == '':
                root[key], cur_key = [], key
            elif val.startswith('['):
                root[key], cur_key = parse_inline_list(val), None
            else:
                root[key], cur_key = unquote(val), None
            continue

        # 列表项起始
        if body == '-' or body.startswith('- '):
            item_body = body[1:].strip()
            if cur_key is None:
                die('workspace.yaml 解析失败：出现游离列表项 %r' % item_body)
            if not isinstance(root.get(cur_key), list):
                root[cur_key] = []
            if ':' in item_body:
                k, _, v = item_body.partition(':')
                cur_item = {k.strip(): unquote(v)}
                root[cur_key].append(cur_item)
                last_field = None
            else:
                root[cur_key].append(unquote(item_body))
                cur_item, last_field = None, None
            continue

        # 列表项内字段（缩进 >= 2）
        if cur_item is not None and indent >= 2 and ':' in body:
            k, _, v = body.partition(':')
            k, v = k.strip(), v.strip()
            if v == '':
                cur_item[k], last_field = '', k
            elif v.startswith('['):
                cur_item[k], last_field = parse_inline_list(v), None
            else:
                cur_item[k], last_field = unquote(v), k
            continue

        # 空值字段的续行
        if cur_item is not None and last_field and indent >= 2:
            cur_item[last_field] = (str(cur_item[last_field]) + ' ' + body).strip()
    return root


def build_index(cfg, root_override=None):
    """摊平各分组条目 -> (root, id -> 记录)"""
    root = os.path.abspath(os.path.expanduser(
        root_override or cfg.get('root') or os.getcwd()))
    idx = {}
    for key, group in REPO_GROUPS:
        for item in cfg.get(key) or []:
            if not isinstance(item, dict) or not item.get('id'):
                continue
            local = item.get('local') or item['id']
            rec = {
                'id': item['id'], 'group': group, 'local': local,
                'path': os.path.normpath(os.path.join(root, local)),
                'github': item.get('github', '') or '',
                'role': item.get('role', '') or '',
                'mode': item.get('mode', 'source') or 'source',
                'classification': item.get('classification', '') or '',
                'note': item.get('note', '') or '',
            }
            idx[rec['id']] = rec
    return root, idx


# ---------------------------------------------------------------- 护栏判定
WRITE_VERBS = {
    'rm', 'mv', 'cp', 'install', 'touch', 'mkdir', 'rmdir', 'ln', 'tee',
    'truncate', 'dd', 'patch', 'rsync', 'tar', 'unzip', 'convert', 'shred',
    'chmod', 'chown', 'chgrp', 'unlink',
}
# 首 token 相同、但只有带原地改写开关才算写
INPLACE_TOOLS = {'sed', 'awk', 'perl'}
WRITE_GIT_SUBCMDS = {
    'add', 'am', 'apply', 'checkout', 'cherry-pick', 'clean', 'commit', 'gc',
    'merge', 'mv', 'pull', 'push', 'rebase', 'reset', 'restore', 'rm',
    'stash', 'switch', 'tag', 'worktree',
}
WRITE_SUBCMDS = {
    'pip': {'install', 'uninstall', 'download', 'wheel'},
    'uv': {'add', 'remove', 'sync', 'pip', 'venv', 'compile', 'publish'},
    'poetry': {'add', 'remove', 'install', 'update', 'lock', 'build', 'publish'},
    'conda': {'install', 'remove', 'uninstall', 'update', 'create', 'env'},
    'npm': {'install', 'i', 'add', 'uninstall', 'remove', 'update', 'ci',
            'publish', 'link'},
    'pnpm': {'add', 'install', 'i', 'remove', 'update', 'publish', 'patch',
             'link', 'fetch'},
    'yarn': {'add', 'install', 'remove', 'upgrade', 'publish', 'patch'},
    'bun': {'add', 'install', 'remove', 'update', 'pm'},
    'cargo': {'add', 'remove', 'update', 'build', 'fix', 'publish', 'clean'},
    'brew': {'install', 'uninstall', 'upgrade', 'update', 'tap', 'link'},
    'docker': {'build', 'compose', 'rm', 'rmi', 'prune', 'system', 'run'},
    'go': {'mod', 'get', 'install', 'work'},
}
EDITOR_HINT = {'vim', 'vi', 'nvim', 'nano', 'emacs', 'code', 'cursor'}
REDIRECT_RE = re.compile(r'[^0-9<&](>>?|<<)|^\s*(>>?)|\bexec\s*>')

READONLY_MODES = {'reference-readonly', 'snapshot-readonly', 'readonly', 'ro'}


def split_pipeline(tokens):
    """把 a | b && c 切成若干段命令，逐段判定。"""
    segs, cur = [], []
    for t in tokens:
        if t in ('&&', '||', ';', '|'):
            if cur:
                segs.append(cur)
            cur = []
        else:
            cur.append(t)
    if cur:
        segs.append(cur)
    return [s for s in segs if s]


def first_subcmd(tokens):
    """返回首命令之后的第一个非选项 token。"""
    for t in tokens[1:]:
        if not t.startswith('-'):
            return t
    return ''


def seg_is_write(seg):
    """单段命令是否会写入？返回 (bool, 原因)"""
    base = os.path.basename(seg[0])
    if REDIRECT_RE.search(' '.join(seg)):
        return True, '输出重定向 > / >>'
    if base in WRITE_VERBS:
        return True, '写命令 %s' % base
    if base in INPLACE_TOOLS:
        if any(t in ('-i', '--in-place') or (t.startswith('-') and 'i' in t
                 and len(t) <= 4 and t != '-') for t in seg[1:]):
            return True, '%s 原地改写' % base
        return False, ''
    if base == 'git':
        sub = first_subcmd(seg)
        if sub in WRITE_GIT_SUBCMDS:
            return True, 'git %s' % sub
        return False, ''
    if base in WRITE_SUBCMDS:
        sub = first_subcmd(seg)
        if sub in WRITE_SUBCMDS[base]:
            return True, '%s %s' % (base, sub)
        return False, ''
    if base in ('python', 'python3') and '-m' in seg:
        i = seg.index('-m')
        if i + 1 < len(seg) and seg[i + 1] in ('pip', 'uv'):
            return True, 'python -m %s' % seg[i + 1]
    if base in EDITOR_HINT:
        return True, '编辑器 %s（可能原地保存）' % base
    return False, ''


def is_write(tokens):
    for seg in split_pipeline(tokens):
        w, why = seg_is_write(seg)
        if w:
            return True, why
    return False, ''


# ---- 不可逆规则：谓词收整段命令行字符串，便于写正则
def irr_hit(tokens):
    """命中则返回人类可读标签，否则空串。顺序即优先级。"""
    segs = split_pipeline(tokens)
    joined = ' '.join(tokens)
    for seg in segs:
        base = os.path.basename(seg[0])
        opts = ' '.join(t for t in seg[1:] if t.startswith('-'))
        if base == 'git':
            sub = first_subcmd(seg)
            if sub == 'push' and re.search(r'(^|\s)(-f|--force)', opts):
                return 'force-push 到远端'
            if sub == 'push' and '--delete' in opts:
                return '删除远端分支'
            if sub == 'reset' and '--hard' in opts:
                return 'git reset --hard（丢弃工作树）'
            if sub == 'clean' and re.search(r'-[a-z]*f', opts):
                return 'git clean -f（删除未跟踪文件）'
            if sub == 'branch' and re.search(r'-D|--delete', opts):
                return 'git branch -D（强删分支）'
            if sub == 'filter-branch':
                return 'git filter-branch（重写历史）'
        if base in ('rm', 'shred', 'unlink') and re.search(r'-[a-zA-Z]*r', opts) \
                and re.search(r'-[a-zA-Z]*f', opts):
            return '递归强删 rm -rf'
        if base in ('dd', 'mkfs', 'fdisk'):
            return '磁盘级写入 %s' % base
        if re.search(r'\bdrop\s+(table|database|schema|column|index)\b', joined, re.I):
            return 'DROP TABLE/DATABASE'
        if re.search(r'\btruncate\s+table\b', joined, re.I):
            return 'TRUNCATE TABLE'
        if re.search(r'\bdelete\s+from\b', joined, re.I) and not re.search(r'\bwhere\b', joined, re.I):
            return '无 WHERE 的 DELETE FROM'
        if re.search(r'(alembic|django).*\bmigrate\b', joined) or \
                re.search(r'\bmigrate(\.py|-up|-down)\b', joined):
            return 'schema 迁移（改约束平面）'
        if base in ('npm', 'pnpm', 'yarn', 'twine', 'cargo') and \
                first_subcmd(seg) == 'publish':
            return '对外发布包 %s publish' % base
        if base == 'docker' and 'push' in seg[1:]:
            return 'docker push（对外发布镜像）'
        if re.search(r'(deploy|rollback)\b', joined) and base in (
                'kubectl', 'helm', 'terraform', 'pulumi', 'vercel', 'netlify',
                'fly', 'heroku', 'aws', 'gcloud', 'az', 'systemctl'):
            return '部署 %s' % base
        if re.search(r'rotate[_-]?(secret|key|credential)', joined):
            return '密钥轮换'
        if base in ('curl', 'wget') and re.search(r'-X\s*(POST|PUT|DELETE)|--data', joined):
            return '对外写请求（curl 非 GET）'
    return ''


def push_guard(rec, tokens):
    """推送目标与 classification 不符时的泄露告警（只提示不阻断）。"""
    if not tokens or os.path.basename(tokens[0]) != 'git' or 'push' not in tokens:
        return []
    cls, gh, note = rec['classification'], rec['github'], rec['note']
    warns = []
    if cls in ('company-internal', 'company-upstream') and gh.startswith('shuxiaoer/'):
        warns.append('classification=%s 但远端是个人公开账号 %s；推送前确认已脱敏。'
                     % (cls, gh))
    if cls == 'external':
        warns.append('classification=external（第三方代码），不要推到自己的远端。')
    if 'never CodeHub' in note and 'codehub' not in ' '.join(tokens).lower():
        warns.append("note 标注 never CodeHub：确认推送 remote 没有指向内网 CodeHub。")
    return warns


# ---------------------------------------------------------------- 环境注入
def dedupe_path(entries):
    """按 os.pathsep 拼接并去重（保留首次出现的顺序，空项丢弃）。

    workspace.yaml 的 pythonpath 条目可能与父进程已导出的 PYTHONPATH 重叠
    （例如 interpreter 就在 ontonexus/.venv 里，src 已被注入过一次）。
    不去重会让子进程拿到 "a:b:a:b"，某些工具按重复路径重复加载。
    """
    seen, out = set(), []
    for e in entries:
        if not e or not e.strip():
            continue
        p = os.path.normpath(e)
        if p in seen:
            continue
        seen.add(p)
        out.append(p)
    return os.pathsep.join(out)


def build_env(cfg, root, no_env=False):
    """注入共享运行时：venv/bin 进 PATH 头部，pythonpath 条目进 PYTHONPATH。"""
    env = dict(os.environ)
    env['NF_ROOT'] = root
    notes = []
    if no_env:
        return env, notes
    bin_dirs, pp_dirs = [], []
    interp = cfg.get('interpreter')
    if interp:
        venv_bin = os.path.normpath(os.path.join(root, os.path.dirname(interp)))
        if os.path.isdir(venv_bin):
            bin_dirs.append(venv_bin)
            env['NF_VENV'] = os.path.dirname(venv_bin)
        else:
            notes.append('venv 不存在，已跳过: %s' % venv_bin)
    for pp in cfg.get('pythonpath') or []:
        full = os.path.normpath(os.path.join(root, pp))
        if os.path.isdir(full):
            pp_dirs.append(full)
        else:
            notes.append('pythonpath 条目不存在，已跳过: %s' % full)
    if bin_dirs:
        env['PATH'] = dedupe_path(bin_dirs + [env.get('PATH', '')])
    if pp_dirs:
        cur = env.get('PYTHONPATH', '')
        existing = [p for p in cur.split(os.pathsep) if p.strip()]
        env['PYTHONPATH'] = dedupe_path(pp_dirs + existing)
    return env, notes


# ---------------------------------------------------------------- 子命令
def confirm(prompt, assume_yes):
    if assume_yes:
        return True
    if not sys.stdin.isatty() or os.environ.get('CI'):
        sys.stderr.write('%s: 非交互环境且未加 --yes，拒绝执行不可逆动作。\n' % PROG)
        return False
    return input(prompt + ' [y/N] ').strip().lower() in ('y', 'yes')


def cmd_run(rec, tokens, opts, cfg, root):
    if not tokens:
        die('用法: %s %s -- <command ...>' % (PROG, rec['id']))
    path = rec['path']
    if not os.path.isdir(path):
        die('仓库目录不存在: %s（id=%s）；确认 workspace.yaml 的 local 字段。'
            % (path, rec['id']))

    wrote, why = is_write(tokens)

    # 护栏 A：只读投影仓禁写
    if rec['mode'] in READONLY_MODES and wrote:
        if not (opts['force'] and opts['yes']):
            die('只读仓 %s (mode=%s) 拒绝写操作: %s\n'
                '        命令: %s\n'
                '        正确做法: 改动提交到上游源仓后用 git -C 同步，'
                '本仓只是投影。\n'
                '        确需强写: %s --force --yes %s -- ...'
                % (rec['id'], rec['mode'], why, ' '.join(tokens), PROG, rec['id']))
        sys.stderr.write('%s: 已用 --force 越过只读保护: %s\n' % (PROG, rec['id']))

    # 护栏 B：不可逆动作需人类显式批准
    irr = irr_hit(tokens)
    if irr:
        if not confirm('不可逆动作 [%s] @ %s\n  $ %s\n确认执行?'
                       % (irr, rec['id'], ' '.join(tokens)), opts['yes']):
            die('已拒绝执行。', 3)
        sys.stderr.write('%s: 不可逆动作已批准: %s\n' % (PROG, irr))

    # 护栏 C：推送泄露告警
    for msg in push_guard(rec, tokens):
        sys.stderr.write('%s: [WARN] %s\n' % (PROG, msg))

    env, notes = build_env(cfg, root, opts['no_env'])
    if notes and not os.environ.get('NF_QUIET'):
        for n in notes:
            sys.stderr.write('%s: [warn] %s\n' % (PROG, n))

    if opts['dry_run']:
        print('[dry-run] id=%s mode=%s' % (rec['id'], rec['mode']))
        print('[dry-run] cwd=%s' % path)
        print('[dry-run] PYTHONPATH=%s' % (env.get('PYTHONPATH') or '(未注入)'))
        print('[dry-run] cmd=%s' % ' '.join(shlex.quote(t) for t in tokens))
        print('[dry-run] 写判定=%s(%s) 不可逆=%s'
              % (wrote, why or '-', irr or '-'))
        return 0

    if not os.environ.get('NF_QUIET'):
        sys.stderr.write('%s: [%s] %s %% %s\n'
                         % (PROG, rec['id'], path, ' '.join(tokens)))
    try:
        return subprocess.call(tokens, cwd=path, env=env)
    except FileNotFoundError:
        die('命令不存在: %s（在 %s 的 PATH 中未找到）'
            % (tokens[0], path))
    except PermissionError:
        die('无权限执行: %s' % tokens[0])


def cmd_list(idx):
    head = ('ID', 'GROUP', 'ROLE', 'MODE', 'CLASS', 'REMOTE')
    rows = [(r['id'], r['group'], r['role'], r['mode'],
             r['classification'], r['github']) for r in idx.values()]
    w = [max(len(str(h)), *(len(str(r[i])) for r in rows)) if rows else len(str(h))
         for i, h in enumerate(head)]
    print('  '.join(str(h).ljust(w[i]) for i, h in enumerate(head)))
    print('  '.join('-' * x for x in w))
    for r in rows:
        print('  '.join(str(c).ljust(w[i]) for i, c in enumerate(r)))


def cmd_show(idx):
    for rid in sorted(idx):
        r = idx[rid]
        print('%s' % rid)
        print('   path=%s' % r['path'])
        print('   role=%s mode=%s class=%s' % (r['role'], r['mode'], r['classification']))
        print('   remote=%s' % (('github.com/' + r['github']) if r['github'] else '-'))
        print('   note=%s' % (r['note'] or '-'))
        print('')


def cmd_which(rec):
    print('id=%s' % rec['id'])
    print('path=%s' % rec['path'])
    print('exists=%s' % os.path.isdir(rec['path']))
    print('mode=%s' % rec['mode'])
    print('readonly=%s' % (rec['mode'] in READONLY_MODES))
    print('classification=%s' % rec['classification'])
    print('remote=%s' % (('github.com/' + rec['github']) if rec['github'] else '-'))


# ------------------------------------------------ 仓库机械（gh 扫描 / 台账 / 推送）
# fleet=brain / CLI=hands：repo 机械从 Node fleet 层移到这里；report.js 与
# fleet_sentinel.mjs 通过 spawn 本 CLI 复用同一实现。
MAX_AUTO_PRS = 2
MAX_WIP = 10
STALE_HOURS = 72


def _flag_value(args, name):
    if name in args:
        i = args.index(name)
        if i + 1 < len(args):
            return args[i + 1]
    return None


def _resolve_repo_paths(idx, repos_csv=None):
    """把目标仓库解析成绝对路径：--repos id > NF_ROOTS env > 全部工作区仓库。"""
    if repos_csv:
        ids = [x.strip() for x in repos_csv.split(',') if x.strip()]
        paths = []
        for i in ids:
            if i not in idx:
                die('未知仓库 id: %r；可选: %s' % (i, ', '.join(sorted(idx))))
            paths.append(idx[i]['path'])
        return paths
    env_roots = os.environ.get('NF_ROOTS')
    if env_roots:
        return [x.strip() for x in env_roots.split(',') if x.strip()]
    return [r['path'] for r in idx.values()]


def _evaluate_demand(prs, wip_count=0):
    """与 fleet/demand.js evaluate 同口径：auto/* 积压 + 过期 + 写闸。"""
    auto = [p for p in prs if str(p.get('branch') or '').startswith('auto/')]
    backlog = len(auto)
    stale = [p for p in auto if float(p.get('age_hours') or 0) >= STALE_HOURS]
    if backlog > MAX_AUTO_PRS:
        allowed, reason = False, 'BACKLOG_GATE'
    elif wip_count > MAX_WIP:
        allowed, reason = False, 'WIP_LIMIT'
    else:
        allowed, reason = True, 'ALLOWED'
    return {'writer_allowed': allowed, 'reason_code': reason, 'backlog': backlog, 'stale': stale}


def cmd_merge_status(idx, env, args):
    import merge_watch
    as_json = '--json' in args
    paths = _resolve_repo_paths(idx, _flag_value(args, '--repos'))
    result = merge_watch.collect_merge_needed(repos=paths, sticky={})
    if as_json:
        print(json.dumps({'ok': result['ok'], 'prs': result['prs']}, ensure_ascii=False))
        return 0
    prs = result['prs']
    if not prs:
        print('no open PRs awaiting merge (or gh unavailable).')
        return 0
    rows = [('REPO#NUM', 'PRIORITY', 'BRANCH', 'AGE', 'TITLE')]
    for p in prs:
        rows.append((
            '%s#%s' % (os.path.basename(str(p['repo'])), p['number']),
            p['priority'], p['branch'], '%.0fh' % p['age_hours'], p['title']))
    w = [max(len(str(r[i])) for r in rows) for i in range(len(rows[0]))]
    for r in rows:
        print('  '.join(str(c).ljust(w[i]) for i, c in enumerate(r)))
    return 0


def cmd_auto_backlog(idx, env, args):
    import merge_watch
    as_json = '--json' in args
    paths = _resolve_repo_paths(idx)
    now_ms = time.time() * 1000.0
    prs = []
    any_ok = False
    for target in paths:
        ok, out = merge_watch._gh(
            ['pr', 'list', '--state', 'open', '--limit', '100',
             '--json', 'number,title,headRefName,createdAt'],
            cwd=target, timeout=30)
        if not ok:
            continue
        any_ok = True
        try:
            raw = json.loads(out or '[]')
        except Exception:
            continue
        for pr in raw if isinstance(raw, list) else []:
            if not isinstance(pr, dict):
                continue
            pr = dict(pr)
            pr['branch'] = str(pr.get('headRefName') or pr.get('branch') or '')
            pr['age_hours'] = merge_watch.age_hours(pr.get('createdAt'), now_ms)
            prs.append(pr)
    result = _evaluate_demand(prs)
    ok = any_ok
    if as_json:
        print(json.dumps({
            'ok': ok, 'prs': prs, 'backlog': result['backlog'],
            'stale': len(result['stale']), 'writer_allowed': result['writer_allowed'],
            'reason_code': result['reason_code'],
        }, ensure_ascii=False))
        return 0
    print('auto/* backlog: %d (max %d); gate: %s (%s); stale: %d; gh: %s' % (
        result['backlog'], MAX_AUTO_PRS,
        'allow' if result['writer_allowed'] else 'deny', result['reason_code'],
        len(result['stale']), 'ok' if ok else 'unavailable'))
    return 0


def cmd_merge_watch(idx, env, args):
    import merge_watch
    dry = '--dry-run' in args
    loop = '--loop' in args
    as_json = '--json' in args
    ack = _flag_value(args, '--ack-path') or env.get('MERGE_ACK_PATH') or merge_watch.merge_ack_path()
    paths = _resolve_repo_paths(idx)
    while True:
        result = merge_watch.run_merge_watch(roots=paths, env=env, dry_run=dry, ack_path=ack)
        if as_json:
            print(json.dumps(result, ensure_ascii=False))
        else:
            print('[%s] outstanding=%s pushed=%s push_ok=%s' % (
                result['status'], result['outstanding'],
                ','.join(result['pushed']) or '-', result['push_ok']))
            if result.get('detail'):
                print('  ' + result['detail'])
        if not loop:
            break
        time.sleep(900)
    return 0


def parse_opts(argv):
    """
    全局选项只认 <id> 之前的部分；一旦遇到第一个非选项 token（即 id 或子命令名），
    其余 token 全部原样保留 —— 否则 `nq.fleetcli repo -- git push --force` 里的 --force
    会被这里当自己的选项吃掉，命令被静默改写（曾实测踩过，属危险 bug）。
    """
    opts = {'config': None, 'root': None, 'no_env': False, 'dry_run': False,
            'force': False, 'yes': False}
    rest, i = [], 0
    while i < len(argv):
        a = argv[i]
        if a == '--config':
            i += 1
            if i >= len(argv):
                die('--config 需要一个路径参数')
            opts['config'] = argv[i]
        elif a == '--root':
            i += 1
            if i >= len(argv):
                die('--root 需要一个路径参数')
            opts['root'] = argv[i]
        elif a == '--no-env':
            opts['no_env'] = True
        elif a in ('-n', '--dry-run'):
            opts['dry_run'] = True
        elif a == '--force':
            opts['force'] = True
        elif a in ('-y', '--yes'):
            opts['yes'] = True
        elif a in ('-h', '--help'):
            print(__doc__)
            sys.exit(0)
        elif a.startswith('-') and i == 0:
            die('未知选项 %s（放在 <id> 之后才会原样传给命令；-h 看帮助）' % a)
        else:
            rest = argv[i:]          # 第一个非选项 token 起，整段透传
            break
        i += 1
    return opts, rest


def main(argv):
    opts, rest = parse_opts(argv)
    if not rest:
        print(__doc__)
        return 0
    cfg = load_yaml(find_config(opts['config']))
    root, idx = build_index(cfg, opts['root'])
    quiet = bool(os.environ.get('NF_QUIET'))
    if not quiet:
        sys.stderr.write('%s: config=%s root=%s repos=%d\n'
                         % (PROG, find_config(opts['config']), root, len(idx)))

    head = rest[0]
    if head in ('list', 'ls'):
        cmd_list(idx)
        return 0
    if head == 'show':
        cmd_show(idx)
        return 0
    if head == 'which':
        if len(rest) < 2 or rest[1] not in idx:
            die('用法: %s which <id>；可选 id: %s'
                % (PROG, ', '.join(sorted(idx))))
        cmd_which(idx[rest[1]])
        return 0
    if head == 'merge-status':
        return cmd_merge_status(idx, dict(os.environ), rest[1:])
    if head == 'auto-backlog':
        return cmd_auto_backlog(idx, dict(os.environ), rest[1:])
    if head == 'merge-watch':
        return cmd_merge_watch(idx, dict(os.environ), rest[1:])
    if head in ('run', 'exec'):
        head = rest[1] if len(rest) > 1 else ''
        rest = rest[2:] if len(rest) > 2 else []
    if head not in idx:
        die('未知仓库 id: %r\n      可选: %s' % (head, ', '.join(sorted(idx))))
    tokens = rest[1:]
    if tokens and tokens[0] == '--':
        tokens = tokens[1:]
    return cmd_run(idx[head], tokens, opts, cfg, root)


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
