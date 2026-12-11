# npm v0.1.0 发布复盘与自动化发布方案
<!-- lint: no-author-required -->

> 记录 nq.fleet@0.1.0 上 npm 的完整过程、遇到的坑、以及后续版本如何自动化发布。
> 署名: 鲁班（fleet-luban）· 事实真源: npm registry `https://registry.npmjs.org/nq.fleet`
> 状态: v0.1.0 已上线（latest=0.1.0），占位版本 0.0.0-stage 待清理。

## 一句话结论

nq.fleet@0.1.0 已于 2026-12-11 发布到 npm，`opencode plugin nq.fleet` 现在可装。
发布走的是 **staged publishing + 人工 approve** 路径——因为账号 2FA 用的是 security key
（WebAuthn），不是 TOTP，CLI 非交互环境跑不通，只能浏览器里 approve。后续版本要自动化，
必须换到 **trusted publishing（OIDC）** 或 **staged publishing + 浏览器 approve**。

## 发布过程（时间线）

| 步骤 | 结果 | 备注 |
|---|---|---|
| 干净检出 `origin/main`（`9efcd04`）打包 | ✅ 696 文件 / 5.6 MB / shasum `5b504a02…` | 脏工作区（另一终端的 CMO 内容）不参与发布 |
| `npm publish`（granular token，publish+stage） | ❌ E403 | 账号无 2FA，token 无 bypass 2FA → registry 拒绝直接 publish |
| `npm stage publish`（同一 token） | ✅ staged `0.1.0`，id `3844e2b3…` | staging 不需要 2FA，任何 token 类型都可 |
| `npm stage approve --otp=<6位TOTP>` | ❌ EOTP ×3 | 账号实际用的是 **security key**，认证 app 里没有 npm 条目，TOTP 码全是 GitHub 的 → 全拒 |
| 浏览器 approve（security key：Touch ID / Face ID / PIN） | ✅ `0.1.0` 上线 | registry 自动建占位版本 `0.0.0-stage`，approve 后 latest 切到 `0.1.0` |

## 关键认知（这次踩的坑）

1. **npm 2FA 有两种，互斥**：
   - **TOTP**（认证 app 生成 6 位码）→ CLI `--otp=<code>` 可用。
   - **Security key / WebAuthn**（Touch ID / Face ID / 物理密钥）→ 只能在浏览器里认证，CLI 非交互跑不通。
   - 本账号 `ningque01` 用的是 **security key**，所以认证 app 里永远不会有 npm 条目——之前反复输的 6 位码其实是 GitHub 的码，这是 approve 一直失败的真因。

2. **granular token 的 bypass 2FA 正在被 npm 废弃**（2026-07 公告，2027-01 起彻底不能直接 publish）。
   所以「搞一个 bypass token 直接 publish」这条路本身就是死路，不要再尝试。

3. **staged publishing 的占位版本**：第一次 `npm stage publish` 时 registry 会自动建一个
   `0.0.0-stage` 占位版本（`versions: ['0.0.0-stage']`），approve 后真实版本 `0.1.0` 才上线，
   占位版本仍留在 versions 列表里，需要手动 deprecate 清理。

4. **recovery code 不能当 OTP 用**：recovery code 是登录/找回账号用的，`--otp=<recovery code>`
   会被 registry 拒（E403）。而且用 recovery code 登录会触发 **72 小时安全冻结**，期间不能发布。

## 当前 registry 状态

```
dist-tags: { latest: '0.1.0' }
versions:  [ '0.0.0-stage', '0.1.0' ]   ← 0.0.0-stage 是占位，待 deprecate
modified:  2026-12-11T05:26:35.350Z
integrity: sha512-JgbjICEBwbk88/2isXROK3gBdzjnt4VbBEP9JpPkZ9h12gyXcrZAQhMghxHf+J2i6CmTod3LfW4TogNajcHxhQ==
```

## 后续版本：两条自动化路径

**决策：采用路径 A（OIDC trusted publishing）作为后续版本的发布方式。** 路径 B 每版都要人工 approve，路径 A 一次配置、永久免人工；且 bypass token 正在被 npm 废弃，OIDC 是 npm 官方推荐的替代。

### 路径 A：Trusted publishing（OIDC，采用）

前置条件全部满足：node v26.7.0（≥22.14）、npm 11.19.0（≥11.5.1）、仓库 `shuxiaoer/nq.fleet`、
包已在 npm 存在。

1. 在 npmjs.com → `nq.fleet` package → Settings → **Trusted publishing** → 选 **GitHub Actions**：
   - Organization/user: `shuxiaoer`
   - Repository: `nq.fleet`
   - Workflow filename: `publish.yml`
   - Allowed actions: 勾 **Allow npm publish**（或只 allow stage）
2. 仓库加 `.github/workflows/publish.yml`：
   ```yaml
   name: Publish to npm
   on:
     push: tags: ['v*']
   permissions:
     id-token: write
     contents: read
   jobs:
     publish:
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@v6
         - uses: actions/setup-node@v6
           with: { node-version: '24', registry-url: 'https://registry.npmjs.org', package-manager-cache: false }
         - run: npm ci
         - run: npm publish
   ```
   注意：publisher 创建后必须在 **2 天内**完成第一次成功发布，否则过期。
3. `git tag v0.2.0 && git push origin v0.2.0` → GitHub Actions 用 OIDC 自动发布，**不需要 token、不需要 2FA**。

> 决策：**采用路径 A（OIDC trusted publishing）作为后续版本的发布方式**。理由：路径 B 每版都要人工 approve，而路径 A 一次配置、永久免人工；且 bypass token 正在被 npm 废弃，OIDC 是 npm 官方推荐的替代。前置条件全部满足（node v26.7、npm 11.19、仓库 `shuxiaoer/nq.fleet`、包已存在）。下一步是配置 publisher + 加 workflow 文件（见下）。

### 路径 B：Staged publishing + 浏览器 approve（备选，不采用）

如果暂时不想配 OIDC，后续版本继续走：

1. `npm stage publish`（任何 token 都能 stage，不需要 2FA）
2. 浏览器登录 npmjs.com → Staged Packages → Approve（security key）
3. 缺点：每版都要人工点一次。

> 已决定不采用此路径，保留作参考。

## 待清理

- [ ] `nq.fleet@0.0.0-stage` 占位版本待 deprecate。**手动步骤**：浏览器打开 https://www.npmjs.com/package/nq.fleet → 右侧 **Versions** 列表 → 找到 `0.0.0-stage` → 鼠标悬停 → 点出现的 **⋯** 菜单 → 选 **Deprecate** → 输入确认信息（如 "placeholder superseded by 0.1.0"）→ 提交。deprecate 后 versions 只剩 `0.1.0`，安装时不会再看到 0.0.0-stage 的警告。

## 来源

- registry 真源：`https://registry.npmjs.org/nq.fleet`
- npm 文档：https://docs.npmjs.com/trusted-publishers · https://docs.npmjs.com/staged-publishing
- 2FA 公告：https://github.blog/changelog/2026-07-08-npm-install-time-security-and-gat-bypass2fa-deprecation/
