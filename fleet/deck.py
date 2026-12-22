"""Generate the nq.fleet showcase deck (FDE-deck-style HTML slides).

    python3 fleet/deck.py
    python3 fleet/ontology.py --all   (includes --deck)

Reads real data from fleet/fleet.yaml + .fleet/ontology/{counts,queries}.json
and writes .fleet/ontology/deck.html. Read-only, no JS framework.
"""
from __future__ import annotations

import json
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / ".fleet" / "ontology" / "deck.html"
ONTO = ROOT / ".fleet" / "ontology"

CSS = r"""
  :root {
    --brand: #0f766e;
    --brand-dark: #115e59;
    --ink: #1f2937;
    --muted: #6b7280;
    --line: #e5e7eb;
    --paper: #ffffff;
    --paper-tint: #f6f8fa;
    --sans-zh: 'Noto Sans SC', 'Microsoft YaHei', system-ui, sans-serif;
    --mono: 'JetBrains Mono', 'Consolas', monospace;
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: var(--sans-zh); background: #e8e8e8; color: var(--ink); overflow: hidden; }
  .slide { display: none; width: 100vw; height: 100vh; position: fixed; top: 0; left: 0; background: var(--paper); padding: 4.5vh 6.4vw 3vh; overflow: hidden; }
  .slide.active { display: flex; flex-direction: column; }
  .chrome { display: flex; justify-content: space-between; align-items: center; padding-bottom: 1.1vh; border-bottom: 1px solid var(--line); color: var(--muted); font-size: 0.78vw; letter-spacing: 0.02em; min-height: 3.2vh; }
  .chrome .l { display: flex; align-items: center; gap: 0.72vw; font-weight: 600; color: var(--ink); }
  .chrome .square { width: 0.9vw; height: 0.9vw; background: var(--brand); box-shadow: -0.38vw -0.38vw 0 0 rgba(15,118,110,0.16); flex: none; }
  .brand-lockup { position: absolute; top: 4.6vh; right: 6.4vw; display: flex; align-items: center; gap: 0.58vw; color: var(--ink); font-weight: 800; font-size: 1.08vw; z-index: 3; }
  .brand-mark { width: 1.62vw; height: 1.62vw; flex: none; background: var(--brand); clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%); }
  .kicker { font-family: var(--mono); font-size: 0.78vw; line-height: 1; letter-spacing: 0.12em; text-transform: uppercase; color: var(--brand); font-weight: 600; }
  .h-xl { font-size: min(4vw, 7.4vh); line-height: 1.08; font-weight: 800; letter-spacing: 0; }
  .h-hero { font-size: min(5.8vw, 10.3vh); line-height: 1.02; font-weight: 900; }
  .lead { font-size: 1.25vw; line-height: 1.72; color: var(--muted); font-weight: 400; }
  .body-copy { font-size: 1vw; line-height: 1.82; color: #444b55; }
  .meta { font-family: var(--mono); font-size: 0.76vw; color: var(--muted); letter-spacing: 0.04em; }
  .card { background: var(--paper); border: 1px solid var(--line); border-radius: 4px; padding: 2.2vh 1.6vw; }
  .card.flat { background: var(--paper-tint); border: none; }
  .card-title { font-size: 1.3vw; line-height: 1.18; font-weight: 800; color: var(--ink); margin-bottom: 1.1vh; }
  .card-body { font-size: 1vw; line-height: 1.58; color: var(--muted); }
  .red-rule { height: 0.52vh; background: var(--brand); }
  .num-pill { display: inline-grid; place-items: center; min-width: 2.4vw; height: 2.4vw; border-radius: 999px; background: var(--brand); color: #fff; font-family: var(--mono); font-weight: 800; font-size: 1vw; margin-bottom: 1.4vh; }
  .quote-band { background: linear-gradient(90deg, var(--brand), var(--brand-dark)); color: #fff; padding: 3.4vh 3vw; font-size: 2.4vw; line-height: 1.24; font-weight: 900; }
  .content-stack { display: grid; gap: 1.2vh; }
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 2vw; }
  .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1.5vw; }
  .table { width: 100%; border-collapse: collapse; font-size: 0.92vw; }
  .table th { text-align: left; color: var(--muted); font-weight: 600; border-bottom: 1px solid var(--line); padding: 0.8vh 0.6vw; }
  .table td { border-bottom: 1px solid var(--line); padding: 0.7vh 0.6vw; color: #374151; }
  .table tr:last-child td { border-bottom: none; }
  .flow { display: flex; align-items: stretch; gap: 0.6vw; flex-wrap: wrap; }
  .flow .node { flex: 1 1 0; min-width: 8vw; background: var(--paper-tint); border: 1px solid var(--line); border-radius: 4px; padding: 1.4vh 0.8vw; text-align: center; }
  .flow .node .t { font-size: 0.9vw; font-weight: 700; }
  .flow .node .s { font-size: 0.72vw; color: var(--muted); margin-top: 0.4vh; }
  .flow .arrow { align-self: center; color: var(--brand); font-weight: 900; font-size: 1.2vw; }
  .kv { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1.2vw; }
  .kv .item { background: var(--paper-tint); border: 1px solid var(--line); border-radius: 4px; padding: 1.6vh 1vw; }
  .kv .n { font-size: 2.2vw; font-weight: 900; color: var(--brand); line-height: 1; }
  .kv .l { font-size: 0.78vw; color: var(--muted); margin-top: 0.8vh; }
  .pill { display: inline-block; font-family: var(--mono); font-size: 0.72vw; padding: 0.25vh 0.6vw; border-radius: 999px; background: var(--paper-tint); border: 1px solid var(--line); color: var(--muted); }
  .code { font-family: var(--mono); font-size: 0.86vw; line-height: 1.7; background: #0f172a; color: #e2e8f0; border-radius: 4px; padding: 1.6vh 1.2vw; white-space: pre-wrap; }
  .code .c { color: #6ee7b7; }
  .tag { display: inline-block; font-family: var(--mono); font-size: 0.68vw; padding: 0.2vh 0.5vw; border-radius: 3px; background: var(--brand); color: #fff; }
  .tag.gray { background: #9ca3af; }
  .tag.amber { background: #d97706; }

  .cover-shell { display: flex; align-items: center; min-height: 100vh; padding: 0 6.4vw; position: relative; }
  .cover-title-wrap { position: relative; z-index: 2; max-width: 62%; }
  .cover-badge { display: inline-flex; align-items: center; justify-content: center; width: 2.4vw; height: 2.4vw; background: var(--brand); border-radius: 4px; margin-bottom: 2vh; }
  .cover-badge .brand-mark { width: 1.4vw; height: 1.4vw; background: #fff; }
  .cover-subtitle { font-size: 1.1vw; margin-top: 2vh; }
  .cover-visual { position: absolute; right: 6.4vw; top: 10vh; width: 35vw; height: 50vh; }
  .cover-visual .orb { position: absolute; border-radius: 50%; background: #e5e7eb; }
  .cover-visual .orb.brand { background: var(--brand); opacity: 0.9; }
  .cover-wave { position: absolute; bottom: 0; left: 0; right: 0; height: 12vh; background: linear-gradient(180deg, transparent, var(--paper-tint)); }
  .cover-meta { position: absolute; bottom: 4vh; left: 6.4vw; font-size: 0.85vw; color: var(--muted); }

  .progress { position: fixed; left: 0; bottom: 0; height: 3px; background: var(--brand); width: 0; z-index: 50; transition: width .2s; }
  .counter { position: fixed; right: 6.4vw; bottom: 2.4vh; font-family: var(--mono); font-size: 0.75vw; color: var(--muted); z-index: 50; }
  .nav { position: fixed; bottom: 2.4vh; left: 6.4vw; display: flex; gap: 0.5vw; z-index: 50; }
  .nav button { font-family: var(--mono); font-size: 0.72vw; background: var(--paper); border: 1px solid var(--line); color: var(--ink); border-radius: 3px; padding: 0.5vh 0.7vw; cursor: pointer; }
  .nav button:hover { border-color: var(--brand); color: var(--brand); }
  .overview { display: none; position: fixed; inset: 0; background: rgba(4, 8, 12, 0.96); z-index: 100; padding: 6vh 6.4vw; overflow: auto; }
  .overview.open { display: block; }
  .ov-title { color: #fff; font-family: var(--mono); font-size: 0.8vw; letter-spacing: 0.12em; margin-bottom: 2vh; }
  .ov-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1vw; }
  .ov-item { background: #111923; border: 1px solid #223041; border-radius: 4px; padding: 1.4vh 1vw; color: #cbd5e1; cursor: pointer; }
  .ov-item:hover { border-color: var(--brand); }
  .ov-item .n { font-family: var(--mono); font-size: 0.7vw; color: var(--brand); }
  .ov-item .t { font-size: 0.9vw; margin-top: 0.6vh; }

  @media (max-width: 720px) {
    .slide { padding: 3vh 5vw 2vh; overflow: auto; }
    .chrome { font-size: 2.6vw; }
    .chrome .square { width: 3vw; height: 3vw; }
    .h-hero { font-size: 9vw; }
    .h-xl { font-size: 7vw; }
    .lead { font-size: 3.6vw; }
    .card-title { font-size: 3.6vw; }
    .card-body { font-size: 3vw; }
    .kicker { font-size: 2.4vw; }
    .grid-2, .grid-3, .kv { grid-template-columns: 1fr; }
    .table { font-size: 3vw; }
    .flow { flex-direction: column; }
    .flow .arrow { transform: rotate(90deg); }
    .code { font-size: 2.8vw; }
    .cover-title-wrap { max-width: 100%; }
    .cover-visual { display: none; }
    .brand-lockup { font-size: 3vw; }
    .brand-mark { width: 4vw; height: 4vw; }
    .nav button, .counter, .meta { font-size: 2.6vw; }
    .ov-grid { grid-template-columns: 1fr 1fr; }
    .ov-item .t { font-size: 3vw; }
  }
"""

JS = r"""
  const slides = Array.from(document.querySelectorAll('.slide'));
  let current = 0;
  const bar = document.querySelector('.progress');
  const counter = document.querySelector('.counter');
  function show(i) {
    slides[current].classList.remove('active');
    current = Math.max(0, Math.min(i, slides.length - 1));
    slides[current].classList.add('active');
    bar.style.width = ((current + 1) / slides.length * 100) + '%';
    counter.textContent = String(current + 1).padStart(2, '0') + ' / ' + String(slides.length).padStart(2, '0');
    location.hash = 'p' + (current + 1);
  }
  function next() { show(current + 1); }
  function prev() { show(current - 1); }
  document.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') next();
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') prev();
    else if (e.key === 'Home') show(0);
    else if (e.key === 'End') show(slides.length - 1);
    else if (e.key === 'o' || e.key === 'O') toggleOverview();
    else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
  });
  document.addEventListener('click', e => {
    if (e.target.closest('a,button,.ov-item,.overview')) return;
    const x = e.clientX;
    if (x > window.innerWidth * 0.62) next();
    else if (x < window.innerWidth * 0.38) prev();
  });
  let touchX = null;
  document.addEventListener('touchstart', e => { touchX = e.touches[0].clientX; }, { passive: true });
  document.addEventListener('touchend', e => {
    if (touchX === null) return;
    const dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 50) { dx < 0 ? next() : prev(); }
    touchX = null;
  }, { passive: true });
  const overview = document.createElement('div');
  overview.className = 'overview';
  overview.innerHTML = '<div class="ov-title">OVERVIEW · O to close</div><div class="ov-grid">' +
    slides.map((s, i) => {
      const t = (s.querySelector('h1,h2') || {}).textContent || s.querySelector('.kicker')?.textContent || ('Slide ' + (i + 1));
      return '<div class="ov-item" data-i="' + i + '"><div class="n">' + String(i + 1).padStart(2, '0') + '</div><div class="t">' + t.trim().replace(/\s+/g, ' ') + '</div></div>';
    }).join('') + '</div>';
  document.body.appendChild(overview);
  overview.addEventListener('click', e => {
    const item = e.target.closest('.ov-item');
    if (item) { show(Number(item.dataset.i)); toggleOverview(); }
  });
  function toggleOverview() { overview.classList.toggle('open'); }
  function toggleFullscreen() { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.(); else document.exitFullscreen?.(); }
  const hash = location.hash.match(/^#p(\d+)$/);
  show(hash ? Number(hash[1]) - 1 : 0);
"""


def _load() -> dict:
    fleet = yaml.safe_load((ROOT / "fleet" / "fleet.yaml").read_text()) or {}
    counts = json.loads((ONTO / "counts.json").read_text()) if (ONTO / "counts.json").exists() else {}
    queries = json.loads((ONTO / "queries.json").read_text()) if (ONTO / "queries.json").exists() else {}
    q = queries.get("queries", {})
    models = q.get("Q8", {}).get("rows", [])
    billing = sum(float(m.get("estimated_cost_usd") or 0) for m in models)
    top = sorted(models, key=lambda m: float(m.get("estimated_cost_usd") or 0), reverse=True)[:3]
    dispatches = q.get("Q10", {}).get("rows", [])
    judges = [d for d in dispatches if d.get("subagent_type") in ("fleet-panguan", "fleet-maotouying")]
    judge_share = (len(judges) / len(dispatches)) if dispatches else 0.0
    return {
        "fleet": fleet,
        "counts": counts.get("counts", {}),
        "q": q,
        "models": models,
        "billing": billing,
        "allowance": billing / 200.0,
        "judge_share": judge_share,
        "top": top,
        "runs": q.get("Q5", {}).get("rows", []),
        "issues": q.get("Q9", {}).get("rows", []),
        "fleet_row": (q.get("Q1", {}).get("rows") or [{}])[0],
    }


ARTICLE_LABELS = {
    "G1": "10 个同事，每个有编制",
    "G2": "预算烧光那晚，三道闸",
    "G3": "从 git 装到第一次派发",
    "G4": "AI 读懂长任务",
    "G5": "五个权限位，不能乱 merge",
    "G6": "作者≠判官 + SHA 回执",
    "G7": "判官为什么用关键词",
    "G8": "一套治理，从长任务跑出来",
    "G9": "把方法开源成武器",
    "G10": "写作角色五种人设",
    "G11": "一个 terminal 管 11 仓",
    "G12": "脑子手分开，merge-watch 进 CLI",
    "G13": "完整架构：四层楼 + 电梯",
    "G14": "完整教程：空机器到派活",
    "G15": "workspace.yaml 配置指南",
}


def _articles() -> list[dict]:
    d = ROOT / "fleet" / "docs" / "公众号"
    if not d.exists():
        return []
    items: list[tuple[int, str]] = []
    for p in d.glob("G*.md"):
        if "-升级版" in p.stem:
            continue
        gid = p.stem.split("-")[0]
        num = gid[1:]
        items.append((int(num) if num.isdigit() else 0, gid))
    items.sort()
    return [{"id": gid, "label": ARTICLE_LABELS.get(gid, gid)} for _, gid in items]


def _role_rows(roles: list[dict]) -> str:
    out = []
    for r in roles:
        l2 = ' style="color:#0f766e;font-weight:700"' if r.get("autonomy_max") == "L2" else ""
        out.append(
            "<tr><td><code>{id}</code></td><td>{name}</td><td>{activation}</td>"
            "<td{cls}>{autonomy}</td><td>${usd:.1f}</td><td>{model}</td></tr>".format(
                id=r.get("id", ""),
                name=r.get("name", ""),
                activation=r.get("activation", ""),
                cls=l2,
                autonomy=r.get("autonomy_max", ""),
                usd=float(r.get("daily_budget_usd") or 0),
                model=r.get("model") or "—",
            )
        )
    return "\n".join(out)


def _top_rows(top: list[dict]) -> str:
    out = []
    for m in top:
        out.append(
            "<tr><td><code>{id}</code></td><td>{sessions}</td><td>${cost:.2f}</td><td>{allow:.1%}</td></tr>".format(
                id=m.get("id", ""),
                sessions=m.get("sessions", 0),
                cost=float(m.get("estimated_cost_usd") or 0),
                allow=float(m.get("allowance_pct") or 0),
            )
        )
    return "\n".join(out)


def _issue_rows(issues: list[dict]) -> str:
    out = []
    for i in issues:
        out.append(
            "<tr><td><code>{run}</code></td><td>{crit}</td><td>{sev}</td><td>{finding}</td></tr>".format(
                run=i.get("run_id", ""),
                crit=i.get("criterion", ""),
                sev=i.get("severity", ""),
                finding=(i.get("finding", "") or "")[:90],
            )
        )
    return "\n".join(out)


def _run_rows(runs: list[dict]) -> str:
    out = []
    for r in runs:
        out.append(
            "<tr><td><code>{name}</code></td><td>{role}</td><td>{verdict}</td><td>{p}/{t}</td><td>{degraded}</td></tr>".format(
                name=r.get("name", ""),
                role=r.get("role_id", ""),
                verdict=r.get("verdict", ""),
                p=r.get("criteria_passed", 0),
                t=r.get("criteria_total", 0),
                degraded="yes" if r.get("degraded_independence") else "no",
            )
        )
    return "\n".join(out)


def build(data: dict) -> str:
    roles = data["fleet"].get("roles", [])
    counts = data["counts"]
    q = data["q"]
    fleet_row = data["fleet_row"]
    billing = data["billing"]
    top = data["top"]
    runs = data["runs"]
    issues = data["issues"]
    l2_roles = [r for r in roles if r.get("autonomy_max") == "L2"]
    sessions = counts.get("FleetSession", 0)
    dispatches = counts.get("FleetDispatch", 0)
    n_runs = counts.get("FleetRun", 0)
    n_issues = counts.get("FleetIssue", 0)
    n_models = counts.get("FleetModel", 0)
    allowance = data["allowance"]
    judge_share = data["judge_share"]

    def slide(label: str, body: str, layout: str = "H04") -> str:
        return (
            '<section class="slide" data-layout="{layout}" data-animate="body">'
            '<div class="chrome"><div class="l"><span class="square"></span>'
            '<span style="margin-left:1vw;font-size:0.6vw;color:#6b7280;font-family:var(--mono)">V1.0</span>'
            "<span>{label}</span></div><div></div></div>"
            '<div class="brand-lockup"><span class="brand-mark" aria-hidden="true"></span><span>nq.fleet</span></div>'
            "{body}</section>"
        ).format(layout=layout, label=label, body=body)

    cover = """
<section class="slide" data-layout="H01" data-animate="cover">
  <div class="brand-lockup"><span class="brand-mark" aria-hidden="true"></span><span>nq.fleet</span></div>
  <div class="cover-shell">
    <div class="cover-title-wrap">
      <div class="cover-badge"><span class="brand-mark"></span></div>
      <div class="kicker">NQ.FLEET / OPS SHOWCASE / 2026-12-21</div>
      <div style="display:inline-block;margin-top:1.5vh;background:#0f766e;color:#fff;font-size:0.6vw;font-weight:700;padding:0.3vh 0.8vw;border-radius:2px;letter-spacing:.05em;font-family:var(--mono)">V1.0 · READ-ONLY</div>
      <h1 class="h-hero">把舰队变成<br/>可观测的系统</h1>
      <p class="lead cover-subtitle">10 个角色 · {dispatches} 次派发 · {sessions} 个会话 · 一张只读地图</p>
    </div>
    <div class="cover-visual" aria-hidden="true">
      <span class="orb brand" style="width:6vw;height:6vw;right:10vw;top:3vh"></span>
      <span class="orb" style="width:12vw;height:12vw;right:0;top:16vh"></span>
      <span class="orb brand" style="width:2.6vw;height:2.6vw;right:18vw;top:34vh"></span>
      <span class="orb" style="width:5vw;height:5vw;right:26vw;top:8vh"></span>
    </div>
  </div>
  <div class="cover-wave" aria-hidden="true"></div>
  <div class="cover-meta">只读 · 可拔插 · 不写源数据 · 不加服务</div>
</section>""".format(dispatches=dispatches, sessions=sessions)

    agenda = slide("目录", """
  <div class="content-stack" style="padding-top:5vh">
    <div class="kicker">AGENDA</div>
    <h2 class="h-xl">五个问题</h2>
    <div class="red-rule" style="width:8vw"></div>
  </div>
  <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:1.5vw;margin-top:3vh;align-content:center">
    <div class="card"><div class="num-pill">01</div><div class="card-title">为什么</div><p class="card-body">角色多、计费黑箱、问题散落。</p></div>
    <div class="card"><div class="num-pill">02</div><div class="card-title">是什么</div><p class="card-body">opencode 插件 + 只读看板，不写源数据。</p></div>
    <div class="card"><div class="num-pill">03</div><div class="card-title">怎么跑</div><p class="card-body">dispatch → task → session → judge。</p></div>
    <div class="card"><div class="num-pill">04</div><div class="card-title">怎么看</div><p class="card-body">本体 12 类 + 看板 12 KPI + Go Plus 计费。</p></div>
    <div class="card"><div class="num-pill">05</div><div class="card-title">怎么用</div><p class="card-body">一条命令、三个 URL、四个查询。</p></div>
    <div class="card flat"><div class="num-pill" style="background:#0f766e;color:#fff">06</div><div class="card-title">公众号</div><p class="card-body">G1–G15 系列，把方法写成文章。</p></div>
  </div>""")

    why = slide("为什么", """
  <div class="content-stack" style="padding-top:5vh">
    <div class="kicker">WHY</div>
    <h2 class="h-xl">舰队跑起来了，但看不见</h2>
    <div class="red-rule" style="width:8vw"></div>
  </div>
  <div class="grid-3" style="margin-top:3vh">
    <div class="card"><div class="card-title">角色多</div><p class="card-body">10 个角色、4 个 L2、3 种 activation。谁在跑、跑多少、花多少，没有一张表。</p></div>
    <div class="card"><div class="card-title">计费黑箱</div><p class="card-body">Go Plus $40/月，token 按 1M 计价。没有按模型/角色的成本视图。</p></div>
    <div class="card"><div class="card-title">问题散落</div><p class="card-body">runs、issues、dispatches 各存一处。判官结论、criteria、blocker 不在同一页。</p></div>
  </div>
  <div class="quote-band" style="margin-top:3vh">没有观测，就没有舰队，<br/>只有一堆 prompt。</div>""")

    what = slide("是什么", """
  <div class="content-stack" style="padding-top:5vh">
    <div class="kicker">WHAT</div>
    <h2 class="h-xl">一个插件，一张只读地图</h2>
    <div class="red-rule" style="width:8vw"></div>
  </div>
  <div class="grid-2" style="margin-top:3vh">
    <div class="card">
      <div class="card-title">定位</div>
      <p class="card-body">nq.fleet 是 opencode 插件（<b>src/</b>），负责角色、权限、派发、判官。<br/>
      看板是独立 Python 只读工具（<b>fleet/</b>），把运行数据收进 ontoloom，再呈现。</p>
      <div style="margin-top:1.5vh"><span class="tag">插件</span> <span class="tag">本体</span> <span class="tag">看板</span></div>
    </div>
    <div class="card flat">
      <div class="card-title">三条边界</div>
      <div class="content-stack" style="gap:1vh">
        <div class="card" style="padding:1vh 1vw">不写 <code>.fleet/</code> 源数据</div>
        <div class="card" style="padding:1vh 1vw">不加服务，不进 <code>src/</code></div>
        <div class="card" style="padding:1vh 1vw">不替代舰队，只做观测</div>
      </div>
    </div>
  </div>
  <div class="meta" style="margin-top:2vh">数据：fleet.yaml + .fleet/runs/* + opencode.db（只读）+ dispatches.jsonl</div>""")

    arch = slide("架构", """
  <div class="content-stack" style="padding-top:5vh">
    <div class="kicker">ARCHITECTURE</div>
    <h2 class="h-xl">四层，单向</h2>
    <div class="red-rule" style="width:8vw"></div>
  </div>
  <div class="flow" style="margin-top:4vh;align-items:center">
    <div class="node"><div class="t">角色层</div><div class="s">fleet.yaml<br/>10 roles</div></div>
    <div class="arrow">→</div>
    <div class="node"><div class="t">运行层</div><div class="s">dispatch → task<br/>→ session → judge</div></div>
    <div class="arrow">→</div>
    <div class="node"><div class="t">观测层</div><div class="s">opencode.db<br/>read-only</div></div>
    <div class="arrow">→</div>
    <div class="node"><div class="t">呈现层</div><div class="s">dashboard<br/>+ ontology</div></div>
  </div>
  <div class="grid-3" style="margin-top:3vh">
    <div class="card flat"><div class="card-title">角色层</div><p class="card-body">activation、autonomy、budget、permissions、playbooks。</p></div>
    <div class="card flat"><div class="card-title">运行层</div><p class="card-body">董事长派发、角色执行、判官验收、dispatch 回流。</p></div>
    <div class="card flat"><div class="card-title">观测层</div><p class="card-body">只读 opencode.db，不写库；session/dispatch 全量。</p></div>
  </div>""")

    roles_table = slide("角色矩阵", """
  <div class="content-stack" style="padding-top:4vh">
    <div class="kicker">ROLES</div>
    <h2 class="h-xl">10 个角色，4 个 L2</h2>
    <div class="red-rule" style="width:8vw"></div>
  </div>
  <table class="table" style="margin-top:2.5vh">
    <thead><tr><th>ID</th><th>名称</th><th>ACTIVATION</th><th>AUTONOMY</th><th>DAILY USD</th><th>MODEL</th></tr></thead>
    <tbody>
    {role_rows}
    </tbody>
  </table>
  <div class="meta" style="margin-top:1.5vh">L2 = 可开 PR、不可合并；L0 = 判官/猫头鹰，只读。</div>""".format(role_rows=_role_rows(roles)))

    loop = slide("运行闭环", """
  <div class="content-stack" style="padding-top:5vh">
    <div class="kicker">LOOP</div>
    <h2 class="h-xl">一次派发的完整路径</h2>
    <div class="red-rule" style="width:8vw"></div>
  </div>
  <div class="flow" style="margin-top:4vh">
    <div class="node"><div class="t">董事长</div><div class="s">需求</div></div>
    <div class="arrow">→</div>
    <div class="node"><div class="t">dispatch</div><div class="s">guard</div></div>
    <div class="arrow">→</div>
    <div class="node"><div class="t">role</div><div class="s">task</div></div>
    <div class="arrow">→</div>
    <div class="node"><div class="t">session</div><div class="s">model</div></div>
    <div class="arrow">→</div>
    <div class="node"><div class="t">judge</div><div class="s">criteria</div></div>
    <div class="arrow">→</div>
    <div class="node"><div class="t">dispatch</div><div class="s">回流</div></div>
  </div>
  <div class="kv" style="margin-top:3vh">
    <div class="item"><div class="n">{runs}</div><div class="l">runs · 判官验收</div></div>
    <div class="item"><div class="n">{dispatches}</div><div class="l">dispatches · 派发记录</div></div>
    <div class="item"><div class="n">{sessions}</div><div class="l">sessions · 全量会话</div></div>
    <div class="item"><div class="n">{issues}</div><div class="l">issues · 发现的问题</div></div>
  </div>""".format(runs=n_runs, dispatches=dispatches, sessions=sessions, issues=n_issues))

    obs = slide("观测链路", """
  <div class="content-stack" style="padding-top:5vh">
    <div class="kicker">PIPELINE</div>
    <h2 class="h-xl">从 opencode.db 到 ontoloom</h2>
    <div class="red-rule" style="width:8vw"></div>
  </div>
  <div class="flow" style="margin-top:4vh">
    <div class="node"><div class="t">opencode.db</div><div class="s">read-only</div></div>
    <div class="arrow">→</div>
    <div class="node"><div class="t">ontology_extract</div><div class="s">真实实例</div></div>
    <div class="arrow">→</div>
    <div class="node"><div class="t">ontoloom</div><div class="s">Registry</div></div>
    <div class="arrow">→</div>
    <div class="node"><div class="t">OLDK</div><div class="s">只读查询</div></div>
    <div class="arrow">→</div>
    <div class="node"><div class="t">dashboard</div><div class="s">+ ontology</div></div>
  </div>
  <div class="grid-3" style="margin-top:3vh">
    <div class="card flat"><div class="card-title">12 个 Fleet* 类</div><p class="card-body">Fleet、Role、Run、Task、Session、TokenUsage、Budget、Model、Wave、QueueItem、Issue、Dispatch。</p></div>
    <div class="card flat"><div class="card-title">真实实例</div><p class="card-body">session {sessions}、dispatch {dispatches}、run {runs}、model {models}、issue {issues}。</p></div>
    <div class="card flat"><div class="card-title">可查询</div><p class="card-body">--find / --get / --links / --traverse，全部只读。</p></div>
  </div>""".format(sessions=sessions, dispatches=dispatches, runs=n_runs, models=n_models, issues=n_issues))

    ontology = slide("本体", """
  <div class="content-stack" style="padding-top:4vh">
    <div class="kicker">ONTOLOGY</div>
    <h2 class="h-xl">12 类，一张关系图</h2>
    <div class="red-rule" style="width:8vw"></div>
  </div>
  <div class="grid-2" style="margin-top:2vh;align-items:start">
    <div class="card flat">
      <div class="card-title">核心关系</div>
      <div class="content-stack" style="gap:0.8vh">
        <div><span class="tag">Fleet</span> <span class="pill">has_role</span> <span class="tag gray">FleetRole</span></div>
        <div><span class="tag">FleetRole</span> <span class="pill">has_run</span> <span class="tag gray">FleetRun</span></div>
        <div><span class="tag">FleetRole</span> <span class="pill">has_dispatch</span> <span class="tag gray">FleetDispatch</span></div>
        <div><span class="tag">FleetRole</span> <span class="pill">uses_model</span> <span class="tag gray">FleetModel</span></div>
        <div><span class="tag">FleetModel</span> <span class="pill">has_token_usage</span> <span class="tag gray">FleetTokenUsage</span></div>
        <div><span class="tag">FleetRun</span> <span class="pill">has_issue</span> <span class="tag gray">FleetIssue</span></div>
        <div><span class="tag">FleetWave</span> <span class="pill">depends_on</span> <span class="tag gray">FleetWave</span></div>
      </div>
    </div>
    <div class="card">
      <div class="card-title">快速查询</div>
      <div class="code"><span class="c">$</span> python3 fleet/ontology.py --find FleetRole
<span class="c">$</span> python3 fleet/ontology.py --find FleetRole --where autonomy_max=L2
<span class="c">$</span> python3 fleet/ontology.py --get FleetRole ningque
<span class="c">$</span> python3 fleet/ontology.py --links FleetRole ningque --rel has_run
<span class="c">$</span> python3 fleet/ontology.py --traverse Fleet nq.fleet --rel has_run --depth 1</div>
    </div>
  </div>""")

    dash = slide("看板", """
  <div class="content-stack" style="padding-top:5vh">
    <div class="kicker">DASHBOARD</div>
    <h2 class="h-xl">12 KPI + 9 表 + Go Plus 计费</h2>
    <div class="red-rule" style="width:8vw"></div>
  </div>
  <div class="grid-2" style="margin-top:3vh">
    <div class="card">
      <div class="card-title">KPI</div>
      <div class="kv" style="grid-template-columns:repeat(2,1fr)">
        <div class="item"><div class="n">{sessions}</div><div class="l">sessions</div></div>
        <div class="item"><div class="n">{dispatches}</div><div class="l">dispatches</div></div>
        <div class="item"><div class="n">${billing:.2f}</div><div class="l">Go Plus est.</div></div>
        <div class="item"><div class="n">{allow:.1%}</div><div class="l">allowance</div></div>
      </div>
    </div>
    <div class="card flat">
      <div class="card-title">表格</div>
      <p class="card-body">Billing / Models / Sessions / Dispatches / Runs / Issues / Roles / Budget / Fleet。<br/>
      全部只读，桌面与移动端都无横向溢出。</p>
      <div style="margin-top:1.2vh"><span class="tag">dashboard.html</span> <span class="tag amber">ontology.html</span></div>
    </div>
  </div>
  <div class="meta" style="margin-top:2vh">http://127.0.0.1:8092/dashboard.html</div>""".format(
        sessions=sessions, dispatches=dispatches, billing=billing, allow=allowance
    ))

    numbers = slide("实测", """
  <div class="content-stack" style="padding-top:5vh">
    <div class="kicker">NUMBERS</div>
    <h2 class="h-xl">当前舰队，一页看清</h2>
    <div class="red-rule" style="width:8vw"></div>
  </div>
  <div class="kv" style="margin-top:3.5vh;grid-template-columns:repeat(4,1fr)">
    <div class="item"><div class="n">{sessions}</div><div class="l">sessions</div></div>
    <div class="item"><div class="n">{dispatches}</div><div class="l">dispatches</div></div>
    <div class="item"><div class="n">{runs}</div><div class="l">runs</div></div>
    <div class="item"><div class="n">{issues}</div><div class="l">issues</div></div>
    <div class="item"><div class="n">{models}</div><div class="l">models</div></div>
    <div class="item"><div class="n">${billing:.2f}</div><div class="l">Go Plus est.</div></div>
    <div class="item"><div class="n">{allow:.1%}</div><div class="l">Go Plus allowance</div></div>
    <div class="item"><div class="n">{judge:.1%}</div><div class="l">judge share</div></div>
  </div>
  <table class="table" style="margin-top:3vh">
    <thead><tr><th>TOP MODEL</th><th>SESSIONS</th><th>EST. COST</th><th>ALLOWANCE</th></tr></thead>
    <tbody>{top_rows}</tbody>
  </table>""".format(
        sessions=sessions,
        dispatches=dispatches,
        runs=n_runs,
        issues=n_issues,
        models=n_models,
        billing=billing,
        allow=allowance,
        judge=judge_share,
        top_rows=_top_rows(top),
    ))

    runs_table = slide("判官记录", """
  <div class="content-stack" style="padding-top:5vh">
    <div class="kicker">RUNS</div>
    <h2 class="h-xl">3 次 run，2 个 issue</h2>
    <div class="red-rule" style="width:8vw"></div>
  </div>
  <table class="table" style="margin-top:3vh">
    <thead><tr><th>RUN</th><th>ROLE</th><th>VERDICT</th><th>CRITERIA</th><th>DEGRADED</th></tr></thead>
    <tbody>{run_rows}</tbody>
  </table>
  <table class="table" style="margin-top:3vh">
    <thead><tr><th>RUN</th><th>CRITERION</th><th>SEVERITY</th><th>FINDING</th></tr></thead>
    <tbody>{issue_rows}</tbody>
  </table>""".format(run_rows=_run_rows(runs), issue_rows=_issue_rows(issues)))

    opt = slide("优化", """
  <div class="content-stack" style="padding-top:5vh">
    <div class="kicker">OPTIMIZE</div>
    <h2 class="h-xl">13 项，先修根因</h2>
    <div class="red-rule" style="width:8vw"></div>
  </div>
  <div class="grid-3" style="margin-top:3vh">
    <div class="card"><div class="num-pill">1-5</div><div class="card-title">必修</div><p class="card-body">run 真实时间、判官 criteria、degraded 标记、dispatch 类别、wave/queue 落库。</p></div>
    <div class="card"><div class="num-pill">6-8</div><div class="card-title">应修</div><p class="card-body">模型成本看板、Go Plus allowance、session 时间轴。</p></div>
    <div class="card"><div class="num-pill">9-13</div><div class="card-title">后续</div><p class="card-body">角色预算告警、判官独立性、wave 依赖、dispatch 分类、本体版本化。</p></div>
  </div>
  <div class="quote-band" style="margin-top:3vh">先修根因，<br/>再谈优化。</div>""")

    use = slide("怎么用", """
  <div class="content-stack" style="padding-top:5vh">
    <div class="kicker">USE</div>
    <h2 class="h-xl">一条命令，三个 URL</h2>
    <div class="red-rule" style="width:8vw"></div>
  </div>
  <div class="grid-2" style="margin-top:3vh">
    <div class="card">
      <div class="card-title">刷新数据</div>
      <div class="code"><span class="c">$</span> python3 fleet/ontology.py --all
<span class="c">#</span> load + query + verify + deck</div>
      <div class="card-body" style="margin-top:1.2vh">解释器：<code>/Volumes/codebase/ontonexus/.venv/bin/python</code></div>
    </div>
    <div class="card">
      <div class="card-title">访问</div>
      <div class="code">http://127.0.0.1:8092/dashboard.html
http://127.0.0.1:8092/ontology.html
http://127.0.0.1:8092/deck.html</div>
      <div class="card-body" style="margin-top:1.2vh">服务：<code>python3 fleet/serve_cockpit.py</code></div>
    </div>
  </div>
  <div class="meta" style="margin-top:2vh">← → 翻页 · O 总览 · F 全屏 · 点击左右区域翻页</div>""")

    articles = _articles()
    article_cards = "\n".join(
        '<div class="card flat" style="padding:1vh 0.8vw">'
        '<div class="meta" style="color:#0f766e">{id}</div>'
        '<div class="card-title" style="font-size:0.95vw;margin:0.4vh 0 0">{label}</div>'
        "</div>".format(id=a["id"], label=a["label"])
        for a in articles
    )
    art = slide("公众号文章", """
  <div class="content-stack" style="padding-top:4vh">
    <div class="kicker">WECHAT</div>
    <h2 class="h-xl">G1–G15：把方法写成文章</h2>
    <div class="red-rule" style="width:8vw"></div>
  </div>
  <div class="grid-3" style="margin-top:2.5vh;gap:1vw">
    {article_cards}
  </div>
  <div class="meta" style="margin-top:1.5vh">公众号「寕缺01」· 系列 G1–G15 · 事实真源在 fleet/docs/wiki/</div>
""".format(article_cards=article_cards))

    end = slide("结束", """
  <div style="height:100%;display:grid;place-items:center;padding-top:7vh">
    <div class="content-stack" style="text-align:center">
      <div class="kicker">THANK YOU</div>
      <h2 class="h-xl">把舰队变成<br/>可观测的系统</h2>
      <div class="red-rule" style="width:4vw;margin:2vh auto"></div>
      <p class="lead">nq.fleet · 只读 · 可拔插 · 不写源数据</p>
      <p class="meta" style="margin-top:2vh">dashboard.html · ontology.html · deck.html</p>
    </div>
  </div>""", layout="H08")

    slides = [
        cover,
        agenda,
        why,
        what,
        arch,
        roles_table,
        loop,
        obs,
        ontology,
        dash,
        numbers,
        runs_table,
        opt,
        use,
        art,
        end,
    ]
    body = "\n".join(slides)
    html = (
        "<!DOCTYPE html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"UTF-8\">\n"
        "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n"
        "<title>nq.fleet · showcase deck</title>\n"
        "<link rel=\"preconnect\" href=\"https://fonts.googleapis.com\">\n"
        "<link href=\"https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700;900&family=Inter:wght@400;500;700&display=swap\" rel=\"stylesheet\">\n"
        "<style>" + CSS + "</style>\n</head>\n<body>\n"
        + body
        + "\n<div class=\"progress\"></div><div class=\"counter\"></div>\n"
        "<div class=\"nav\"><button onclick=\"prev()\">←</button>"
        "<button onclick=\"next()\">→</button>"
        "<button onclick=\"toggleOverview()\">O</button>"
        "<button onclick=\"toggleFullscreen()\">F</button></div>\n"
        "<script>" + JS + "</script>\n</body>\n</html>\n"
    )
    return html


def write_deck() -> str:
    data = _load()
    html = build(data)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")
    return str(OUT)


def main() -> int:
    print(json.dumps({"ok": True, "path": write_deck()}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
