# 公众号「寕缺01」发布管线 — 凭证获取与发布 SOP
<!-- lint: no-author-required -->

> 用途：把 nq.fleet 的 md 文章一键推到公众号「寕缺01」草稿箱，你在后台手动点「发表」。
> 维护：nq.fleet 开源者（寕缺01）· 更新：2026-12
> 脚本：`scripts/wechat-publish.mjs`（stable_token → uploadimg → draft/add；另有 list-drafts / delete-draft / update-cover）

---

## 一、凭证获取指引（一次性）

公众号「寕缺01」是订阅号。订阅号的开发者凭证（AppID + AppSecret）在后台「基本配置」页对**所有订阅号可见**，未认证也能拿到——但能调哪些接口另说（见第三节）。

### 步骤

1. 登录公众号后台：https://mp.weixin.qq.com （扫码登录「寕缺01」）。
2. 左侧菜单 → **设置与安全 / 设置** → **公众号设置** → **基本配置**。
3. 页面里能看到 **AppID**（账号唯一凭证）。
4. 找到 **AppSecret（开发者密码）** → 点「启用」或「重置」→ 管理员扫码验证 → 平台生成一个新 Secret。
   - ⚠️ AppSecret 只显示一次，立刻复制存进 `.env`，关掉就看不到了。看不到就重置。
5. **IP 白名单**（API 调用安全）→ 在同一页找到「IP 白名单」→ 把你运行发布脚本那台机器的**公网出口 IP**加进去。
   - 查公网 IP：`curl -s ifconfig.me`（脚本从这台机器发起，微信看到的是这个出口 IP）。
   - IP 不在白名单 → 调 API 返回 `40164 invalid ip not in whitelist`。
   - 家庭宽带 IP 会变 → 白名单要跟着更新，或放进一个稳定出口（如固定 IP 的云主机）。

### 填进 `.env`

仓库根目录建 `.env`（已被 `.gitignore` 保护，不会提交）：

```bash
WECHAT_APPID=wx.........................
WECHAT_APPSECRET=........................
# 可选：脚本会自动从 ifconfig.me 取出口 IP，若你想手动指定
# WECHAT_PUBLISH_IP=<你的公网IP>
```

---

## 二、发布 SOP（每篇文章）

### 第 0 步：过发布门（脚本自动做）

`node scripts/wechat-publish.mjs --article <file> --dry-run` 会先跑三道门，任一不过就中止：

1. **配图门**：文章必须有 `![]()`/`<img>`（`npm run check` 的 `article-image` 规则已保证）。
2. **诚实边界门**：正文不得出现「一键安装 / 判官理解语义 / 治理运行时生效 / 成熟稳定」等红线词。
3. **标题门**：公众号标题上限 32 字，超了会报错（脚本截断并警告）。

### 第 1 步：预览 dry-run（不发任何东西）

```bash
node scripts/wechat-publish.mjs --article fleet/docs/公众号/G1-10个同事每个有编制.md --dry-run
```

输出：将上传的图片清单、转换后的 HTML 前 N 字预览、标题/作者/摘要、调用的 API 序列。**不发任何请求**。

### 第 2 步：建草稿（推到公众号草稿箱，不发布）

```bash
node scripts/wechat-publish.mjs --article fleet/docs/公众号/G1-10个同事每个有编制.md --draft
```

脚本做三件事：

1. `POST /cgi-bin/stable_token`（AppID+AppSecret → access_token，有效期 7200s）。
2. 每张图片 `POST /cgi-bin/media/uploadimg`（multipart 上传 PNG → 拿到 `mmbiz.qpic.cn` URL）。
   - 公众号正文里的图片必须是微信托管 URL，外部 URL 会被过滤——所以每张图都要先上传。
3. `POST /cgi-bin/draft/add`（HTML 正文 + 封面 thumb_media_id → 草稿 media_id）。

成功输出 `media_id`，文章进入「寕缺01」草稿箱。

### 第 3 步：后台手动「发表」（人来做）

1. 登录 mp.weixin.qq.com → 左侧 **草稿箱**。
2. 看到刚推进来的草稿（标题 = 文章 H1）→ 点「编辑」检查排版/配图。
3. 确认无误 → 点「发表」→ 扫码验证 → 群发给订阅者。

> 为什么手动发表而不让脚本 `freepublish/submit`：个人订阅号的「发布/群发」有频率与认证限制，手动点发表是最稳、最不容易触发限制的路径。草稿由脚本建，发表权留在人手里——也符合 nq.fleet「不可逆动作人类专属」的治理原则。

---

## 三、未认证订阅号的限制（诚实交代）

- **凭证可见性**：AppID/AppSecret 对未认证订阅号可见，能拿到。
- **接口可用性**：`stable_token` / `media/uploadimg` / `draft/add` 是订阅号基础接口，未认证一般可用；但微信对部分接口有「仅认证」限制（如 OCR 类）。**draft/发布类接口确切的未认证可用性以实测为准**——脚本的 `--dry-run` 先验证，真发一次 `--draft` 看返回码，再决定是否走手动。
- **个人订阅号无法开通微信认证**（2026-12 确认）：认证要营业执照/组织资质，个人主体走不了微信认证，第三方审核公司（倍通/创宇后天/世纪恒通/众信）只服务企业/组织。→ **个人号的 API 自动建草稿能力基本拿不到，手动发表是唯一且常态的路径。**
- **当前账号状态**：寕缺01 = 个人主体、暂未认证、尚未完成实名 → AppSecret 生成被实名阻塞，`--draft` 走不通。**第一篇用 `--html` 手动粘贴发表**（见下）。
- **常见错误码**：
  - `40164` — IP 不在白名单（第一节第 5 步）。
  - `48001` — 接口未认证/无权限（未认证账号遇到 → 走纯手动排版，见下）。
  - `45009` — 当日调用频率超限。
  - `40007` / `41033` — 图片/封面 media_id 问题。
- **API 走不通（48001 或实名阻塞）**：走 `--html` 手动粘贴——脚本把 md 转成公众号兼容 HTML（存 `fleet/docs/publish/out/<file>-wechat.html`），图片手动插进后台编辑器，复制 HTML 粘贴发表。零认证风险，个人号主路径。

---

## 三·五、社区调研要点（AI 发布 / 更新 / 删除公众号）

> 来源：GitHub 自动化库（WxJava / wechatpy / silenceper/wechat / WeiXinMPSDK）+ 中文社区踩坑帖 + 官方接口文档。
> 这些是「用 AI 跑公众号接口」最容易踩的坑，脚本已按此实现。

- **`draft/update` 是整篇替换，不是局部 patch**：body 为 `{media_id, index, articles: <单对象，不是数组>}`，`content` 必须完整重发。只改封面也要把标题/正文/摘要一起带上。
- **`thumb_media_id` 实际必填**：省略或传空，社区实测容易吃 `40007 invalid media_id`。封面走 `material/add_material` 上传拿永久 `media_id` 再引用；复用别的草稿的 `thumb_media_id` 也行（同一 material）。
- **`draft/delete` 可用**：body `{media_id}`，实测 `errcode 0`。之前报 `40007` 是 media_id 写错/过期，不是接口坏了。
- **`draft/batchget` 参数放 JSON body**（`offset/count/no_content`），放 query string 会 `43002`。
- **`freepublish/submit`、`freepublish/batchget` 仅认证**：未认证个人订阅号永久 `48001`，自动发布拿不到 → 手动发表是唯一路径。
- **超时不要重试副作用接口**（`draft/add` / `draft/update` / `material/add_material`）：网络超时但服务端已落库，重试会产生重复草稿/重复素材。
- **发 UTF-8 原文，不要 `\uXXXX` 转义**：中文转义后正文会变乱码。
- **`40164` 在换 token 时就触发**（不在业务接口），先确认出口 IP 在白名单。

---

## 四、脚本选项速查

| 命令 | 作用 |
|---|---|
| `--article <file>` | 指定要发的 md 文章 |
| `--dry-run` | 预览：图片清单 + HTML + API 序列，不发请求 |
| `--draft` | 真建草稿（需 `.env` 凭证） |
| `--html` | 只输出公众号兼容 HTML（不调 API，手动粘贴用） |
| `--title "..."` | 覆盖默认标题（默认取文章 H1） |
| `--author "..."` | 覆盖默认作者（默认「寕缺01」） |
| `--digest "..."` | 摘要（默认抓正文前 54 字） |
| `--list-drafts` | 列出草稿箱：`media_id` / 标题 / `thumb_media_id` / 封面标记 |
| `--delete-draft <media_id>` | 删除一篇草稿（重推前清旧版） |
| `--update-cover <media_id> <path>` | 换一篇草稿的封面图，其余字段（标题/正文/摘要）原样保留 |

---

## 五、相关

- 脚本：`scripts/wechat-publish.mjs`
- 环境模板：`.env.example`
- 发布门：`scripts/check.mjs` 的 `article-image` 规则
- 选题与排期：`fleet/docs/marketing-topic-matrix.md`
