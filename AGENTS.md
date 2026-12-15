# AGENTS.md — Mustard-Plugins AI 开发指南

本文件面向后续接手 / 协作的 AI 编码代理。开始改动前先读本文与 [docs/插件开发指南.md](docs/插件开发指南.md)。**遇到文档与宿主源码不一致时，以宿主源码为准**，并顺手把文档改对。

## 1. 项目是什么

- **芥子（Mustard）** 是 YunX（云析）的插件分支，Android 应用（包名 `com.mustard.app`），当前宿主版本 `2.0.0`，插件契约 `spec = 1`。
- 宿主保留 UI、插件容器与桥、登录引擎、下载内核、账号与设置存储；**站点解析与网盘 HTTP 编排放在插件里**，不随 APK 分发，由用户在应用内从插件库安装。
- 本仓库 `Mustard-Plugins` 是官方插件库：当前 20 个插件（10 个 `media` + 10 个 `drive`），以 `.mustard` 包发布，索引为 `dist/index.json`。

## 2. 两个仓库的分工

| 仓库 | 负责 | 不该放的东西 |
|---|---|---|
| `Mustard`（宿主） | Kotlin / Compose 应用：插件运行时与桥 API、权限校验、登录引擎与通用登录页、WebView 容器、下载器、设置 / 账号存储、插件管理 UI、版本闸门 | 具体站点的解析规则、某平台的签名 / 端点编排（应做成插件） |
| `Mustard-Plugins`（本仓库） | 各插件的 `plugin.json`、`ui/index.html`（及可选 `ui/login.html`）、图标，打包产物 `dist/`，插件文档 | 宿主代码、原生能力实现、用户私有凭证 |

宿主源码关键位置（改动前先 Read，不要凭记忆）：

- `Mustard/app/src/main/kotlin/com/mustard/app/plugin/`：`PluginManifest.kt`、`PluginPermissions.kt`、`PluginRuntime.kt`、`PluginHostContract.kt`、`PluginVideoParser.kt`、`PluginGenericLogin.kt`、`PluginOrigin.kt`、`PluginStore.kt`、`PluginRepo.kt`、`PluginWebHost.kt` 等
- `Mustard/app/src/main/kotlin/com/mustard/app/data/repository/PluginDriveResolveRepository.kt`、`VideoParseRepository.kt`

## 3. 硬约束（不可违反）

1. **只认插件**
   - 媒体解析运行期只走 `media` 插件；没有匹配插件就报「未安装插件」，不再回落到宿主内置视频解析器。
   - 网盘优先走已安装的 `drive` 插件；只有没有匹配插件时才回退宿主内置仓库。
   - 新平台能力优先实现为插件；只有契约 / 桥 / 宿主确有能力缺口时才改宿主。
2. **宿主 UI 尽量不动**：不要为了某个插件改插件管理页、登录页、解析页的布局或交互；能通过 `plugin.json`（`login` / `settings` / `match`）与桥解决的就用配置解决。
3. **权限白名单**
   - 插件访问的每个域名都必须声明 `request:<domain>`；宿主用 `allowsHost` 硬校验，不要试图绕过。
   - 不滥用 `request:*`；`private` 只在确实需要访问私网时声明，且调用时显式传 `allowPrivate:true`。
   - 未声明即拒绝；缺权限返回 `E_PERM`，不要静默失败，也不要在 JS 里吞掉权限错误。
4. **不写死凭证**：Cookie / token / 账号 / session 一律从 `mustard.session()` 取，或通过 `mustard.session.save` / `openWeb` 回写。不要在插件 JS、测试 fixture、文档示例里提交真实凭证。
5. **失败要如实报错，不许假装成功**
   - 失败返回 `{ok:false, error:{code, message}}`；`ok:true` 但没有任何可用 `media` / 有效 `url` 会被宿主当成没有结果，绝不能拿空成功糊弄。
   - 限流、被风控、接口改版、降级、产生临时文件等情况要带明确的 `error.code` / `message` 或 `notice`，让用户和排障者能看出来。
   - 超时前自己设 deadline，不把问题拖成宿主超时。
6. **不手改 `dist/`**：打包产物只由 `node scripts/pack.mjs <基地址>` 生成；改完插件必须涨 `version` 才会被宿主更新。
7. **不 force push**：不重写已推送的历史；按仓库约定走 `rewrite` 分支 + 更新 `main`。

## 4. 改动的标准流程

1. **先读原版 Kotlin 解析器（或旧实现）**
   - 找到对应平台的 `data/network/video/*Parser.kt`、`data/network/*Api.kt`、`data/repository/*ResolveRepository.kt` 等，确认链接形态、接口、签名、请求头、图片 / 视频档位、分轨 / 动图、错误语义。
   - 同时核对当前宿主契约：`PluginVideoParser.kt`、`PluginDriveResolveRepository.kt`、`PluginRuntime.kt`、`PluginManifest.kt`、`PluginPermissions.kt`。
2. **移植到插件 JS**
   - 在 `plugins/<id>/ui/index.html` 里用 `mustard.request` / `webviewEval` / `session()` 等实现；配置写进 `plugin.json`；需要登录就按指南 §6 配置 `login`。
   - 不依赖宿主没有的 API；先用 `mustard.caps()` 或查 `PluginHostContract.APIS` 确认。
3. **Node 模拟桥对拍**
   - 按指南 §9.3 写临时 harness（不要提交），用真实响应的 fixture 对照原版 Kotlin 解析结果：标题 / 作者 / 时间 / 图片档位 / 视频清晰度 / 音轨 / 动图 / notice / 错误码。
   - 纯 HTTP 路径可先本地跑通；依赖 WebView、CookieManager、`webviewEval` 的路径必须在 App 里验证。
4. **静态校验与打包**
   ```bash
   cd Mustard-Plugins
   node scripts/check.mjs
   node scripts/pack.mjs https://raw.githubusercontent.com/ayinos-halumot/Mustard-Plugins/main/dist
   ```
   确认 `dist/index.json` 的版本、`sha256`、`url` 正确。`pack.mjs` 只新增 / 覆盖包，不清理旧包：同一插件在 `dist/` 里只应留一份（历史上的旧版本号包要手动删掉，避免一个插件两份包）。
5. **改 `version`**
   - `plugins/<id>/plugin.json` 的 `version` 是语义化字符串 `大.次.小`（如 `"1.11.0"`）或测试版 `大.次.小-devN`（N 为**正整数**、小写 `dev`、无前导零，如 `"1.12.0-dev3"`）：**大版本**= 大幅改动（UI、底层重构），**次版本**= 功能添加，**小版本**= bug 修复；不涨版本宿主不会提示更新。
   - **比较规则**：先比 `大.次.小` 三段；同核心时 `dev3 < dev4 < 正式版`，dev 数字按数值比较（`dev10 > dev2`），不同核心按原三段规则（`1.12.0-dev3 < 1.12.0 < 1.13.0-dev1`）。旧整数 `N` 仍归一成 `1.N.0`（`11` → `1.11.0`）。
   - **测试版默认屏蔽**：应用「设置 → 网络与更新 → 接受测试版插件（-devN）」默认关闭。关闭时来源库列表不显示 `-devN`，自动检查更新、单插件检查、来源库「检查并更新」都跳过它，从文件安装会先弹风险确认框；已装测试版仍可升级到更高正式版。只有用户打开该开关，测试版才正常出现在列表/更新里，从文件安装也不再弹确认。
   - `check.mjs` 接受 `大.次.小` 与 `大.次.小-devN`；旧整数写法（`1`、`6`、`11`）只报警告；`-beta`、`-dev0`、`-dev01`、`-dev` 等其余写法判错误。`minApp` 契约不受影响，仍按核心三段比较、忽略后缀，当前库统一 `2.0.0`。
6. **提交**
   - 提交内容：`plugins/<id>/`、对应的 `dist/<id>-v<version>.mustard`、`dist/index.json`（以及需要同步的文档）。
   - 提交信息写清插件 id 与版本，例如 `weibo 1.9.0: 图片探测预算修正`。
   - 禁止 force push。仓库约定：先在 `rewrite` 分支提交并推送，再通过 GitHub API（或 PR / 合并）把 `main` 更新到该提交；确认 `https://raw.githubusercontent.com/ayinos-halumot/Mustard-Plugins/main/dist/index.json` 已反映新版本。
   - 不要提交临时 harness、fixture 里的敏感 Cookie、本地日志。

## 5. 验收标准

- **功能等价（能力 / 规格）**：与原版解析器对照——支持同样的链接形态、清晰度 / 图片档位、分轨 / 动图、子目录 / 提取码、登录要求；降级路径有明确说明。
- **观感一致**：`title`、`meta`（作者 / 作者 ID / 头像 / 正文 / 时间）、`cover`、`media[].quality`、`name`、`thumbnail`、`notice` 与原版结果基本一致；时间戳单位正确（秒，毫秒会被宿主归一）。
- **错误语义**：`NEED_LOGIN` / `BLOCKED` / `NOT_FOUND` / `UNSUPPORTED` / `BAD_ARGS` 等码与原版语义一致，`message` 带可排查信息；宿主超时与插件报错能区分。
- **契约对齐**：插件返回字段完全按指南 §4；所有访问域名都有 `permissions`；`plugin.json` 通过 `check.mjs`；`login` / `settings` 只声明真实生效的项。
- **无严重 bug**：
  - 任何路径都会在 `timeoutSec` 内 `finish`（或注册 `onCancel` 自己收尾）；
  - 不出现 `ok:true` 但无媒体 / 无直链的假成功；
  - 不泄漏 / 不写死凭证；
  - 多账号与未登录场景都能走通。
- **真机验证**：至少验证正常解析、需要登录、未登录、错误链接（内容删除 / 风控 / 不支持）与下载 / 预览；必要时看插件设置里的「最近调用」错误码。

## 6. 常见坑

见 **[docs/插件开发指南.md §10 踩坑清单](docs/插件开发指南.md#10-踩坑清单)**，那里维护唯一一份。要点包括：`<\/script>`、Kotlin 注释 `/*`、`${name}账号`、小红书 UA / 原图路径 / https、微博组件接口与去前缀、抖音限流退化、115 临时文件与纯 JS 加密、权限域名、超时预算、不写死凭证、自带登录页限制、raw 索引地址等。

AI 代理特别容易再犯的两条：

- 把旧教程里的 `mustard.settings.get` / `mustard.downloadBatch` / `webviewEval({readyJs, extractJs})` 抄进来——现在是 `mustard.setting(key)`、`mustard.download(o)`、`mustard.webviewEval({url, script, waitFor, hook, ...})`。
- 只看 `plugin.json` 字段名就推断行为（例如 `login.ua: "desktop"` 实际被当作未设置；顶层 `accountLabel` 实际不被解析；`login.web.extract` 在 `mode=page` 不走）——以指南字段表和宿主源码为准。

## 7. 多智能体协作约定

- **并行改同一文件先划界**：派活时先明确每个代理负责的文件 / 区间 / 插件 id；同一插件目录或同一个 `dist/index.json` 同一时刻只让一个代理写。
- **增量编辑**：先读最新内容再改；用小块精准修改，不要整文件覆盖别人的改动；合并前 review 最终 diff。
- **`dist/` 单写者**：`pack.mjs` 会重写整个 `dist/index.json`，并行打包会互相覆盖；只在所有插件改动收敛后由一个代理统一打包。
- **改完要独立审查**：实现者自检之外，至少让一个未参与该改动的代理按 §5 验收标准复核（读 diff + 跑 `check.mjs` + 对拍关键路径）；审查者发现问题要让实现者修，不直接大改别人的半成品。
- **测试与验证留痕**：在提交 / 交接说明里写清改了哪个插件哪个版本、怎么验证的、哪些没验证（例如没在真机验证 WebView 路径）。
- **子代理同样受本文件与宿主仓库规则约束**：派活时把硬约束、目标文件、验收标准写进提示词，并按其产出验收。

## 8. 文档维护

契约（宿主代码、桥 API、权限、`plugin.json` 字段、登录配置、设置项、限制值）变化时，同步更新：

| 变化内容 | 要同步改的文档 |
|---|---|
| 插件包结构 / 安装限制 / `plugin.json` 字段 | `Mustard-Plugins/docs/插件开发指南.md` §1、§2；`Mustard-Plugins/docs/插件开发快速上手.md` 的最小示例 |
| 权限名 / 权限语义 / 域名校验 | 指南 §3；`Mustard-Plugins/README.md` 的「约定」；宿主 `PluginPermissions.kt` 注释 |
| 桥 API / 返回形状 / 错误码 / 超时预算 | 指南 §5、§10（踩坑）、§12；宿主 `PluginHostContract.APIS` 列表 |
| media / drive 契约 | 指南 §4；宿主 `PluginVideoParser.kt` / `PluginDriveResolveRepository.kt` |
| 登录配置 / 登录流程 / 官方来源判定 | 指南 §6、§7；`Mustard/README.md` 的登录体系描述 |
| 设置项类型 / 存储 / 按钮动作 | 指南 §8；`PluginManifest.kt` 注释 |
| 调试方式 / 日志入口 | 指南 §9；`Mustard/README.md` 的常见问题（如涉及用户操作路径） |
| 插件列表 / 版本 / 发布方式 | `Mustard-Plugins/README.md`（含 20 个插件的版本表）；本文件 §2 / §4 |
| 宿主功能状态 / 插件化进度 / 许可 | `Mustard/README.md`；`Mustard/docs/插件化改造方案.md`；`Mustard/Agent.md` 顶部状态说明 |

文档里不要写「todo 待补充」，不要编造不存在的字段 / API；改完文档核对一次命令可复制、路径可打开、示例 JSON 合法。

## 9. 命令速查

```bash
# 静态校验
cd Mustard-Plugins && node scripts/check.mjs

# 打包（必须用 raw 直连基地址）
node scripts/pack.mjs https://raw.githubusercontent.com/ayinos-halumot/Mustard-Plugins/main/dist

# 查看插件版本
node -e "const fs=require('fs');for(const d of fs.readdirSync('plugins')){const m=JSON.parse(fs.readFileSync('plugins/'+d+'/plugin.json','utf8'));console.log(m.type.padEnd(5),m.id.padEnd(14),'v'+m.version)}"

# 宿主构建（在 Mustard 仓库）
./gradlew :app:assembleDebug
./gradlew :app:testDebugUnitTest
```

Windows 上用 `gradlew.bat` 代替 `./gradlew`。
