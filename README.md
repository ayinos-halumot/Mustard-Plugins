# Mustard-Plugins · 芥子插件库

芥子（Mustard）的**官方插件仓库**。宿主 APK 不内置任何站点解析与网盘插件，全部能力来自这里的插件包，由用户在应用内按需安装。

- 软件本体：<https://github.com/ayinos-halumot/Mustard>
- 应用内默认索引：`https://raw.githubusercontent.com/ayinos-halumot/Mustard-Plugins/main/dist/index.json`
- 插件开发完整契约：[docs/插件开发指南.md](docs/插件开发指南.md)
- 仓库 / AI 协作约定：[AGENTS.md](AGENTS.md)

## 目录结构

```
plugins/<id>/            每个插件一个目录（目录名必须与 plugin.json 的 id 一致）
  ├── plugin.json        清单（必填）
  ├── icon.png           图标（可选，缺省用首字母色块兜底）
  ├── ui/index.html      解析入口（必填）
  └── ui/login.html      自带登录页（可选，仅 login.mode = page 时）
dist/                    打包产物（<id>-v<version>.mustard + index.json）
docs/
  ├── 插件开发指南.md      完整契约（字段 / 权限 / 桥 API / 登录 / 调试 / 踩坑）
  └── 插件开发快速上手.md  最小示例与最短路径
scripts/
  ├── check.mjs          静态校验：node scripts/check.mjs
  ├── pack.mjs           打包：node scripts/pack.mjs <index.json 基地址>
  └── icons.mjs          部分插件图标的生成脚本（可选）
```

## 开发、校验与打包

环境：Node.js（脚本只使用 Node 内置模块，无需 `npm install`）。所有命令都在本仓库根目录执行（脚本用 `process.cwd()` 定位 `plugins/`）。

```bash
# 1. 静态校验
node scripts/check.mjs

# 2. 打包（基地址写 raw 直连地址，不要写 jsDelivr）
node scripts/pack.mjs https://raw.githubusercontent.com/ayinos-halumot/Mustard-Plugins/main/dist
```

`check.mjs` 检查：清单必填项、`id` 与目录名一致、`type` 合法（`media` / `drive`）、`match` 正则、权限声明提示、文件数与单文件大小（≤ 40 个、单文件 ≤ 512KB）、`ui/index.html` 存在、内联 `<script>` 语法、`login.page` 存在、`settings` 的 key / type / `select.options`。有错误时退出码为 1。

`pack.mjs` 会：把每个 `plugins/<id>/` 打成 `dist/<id>-v<version>.mustard`（store 模式 zip，例如 `dist/xiaohongshu-v1.11.0.mustard`，测试版保留后缀如 `dist/xiaohongshu-v1.12.0-dev3.mustard`），并重写 `dist/index.json`（包含 `id`、`name`、`version`、`spec`、`type`、`minApp`、`desc`、`sha256`、`url`；`version` 是字符串）。它不会自动清理 `dist/` 里的历史旧包。

> 应用默认从 `raw.githubusercontent.com` 读取索引（无 CDN 缓存，发版立即生效）。jsDelivr 有缓存（最长约 12 小时，可能出现「库里是新版、客户端还看到旧版」），宿主会做 raw 镜像回退，但**不要作为索引主地址**。

## 发布流程

1. 修改 `plugins/<id>/`；发布前按改动性质递增 `plugin.json` 的 `version`（正式版 `大.次.小`：大 = 大幅改动如 UI / 底层重构，次 = 功能添加，小 = bug 修复；测试版 `大.次.小-devN`，N 为正整数、无前导零，如 `1.12.0-dev3`）；
2. 按上面的命令跑 `node scripts/check.mjs` 与 `node scripts/pack.mjs https://raw.githubusercontent.com/ayinos-halumot/Mustard-Plugins/main/dist`；
3. 检查 `dist/index.json` 里对应条目的 `version`、`sha256`、`url` 正确；
4. 提交改动并推送（不要 force push）：
   ```bash
   git add plugins/<id> dist/index.json dist/<id>-v<version>.mustard
   git commit -m "<id> v<version>: 本次改动摘要"
   git push origin rewrite
   ```
5. 按本仓库约定，在 `rewrite` 分支提交后，通过 GitHub API（或 PR / 合并）把 `main` 更新到该提交，使 `https://raw.githubusercontent.com/ayinos-halumot/Mustard-Plugins/main/dist/index.json` 生效；
6. 在应用「插件」页刷新来源库或等待自动检查更新（进入插件页 6 小时内只自动检查一次）。

> **版本规则**：`check.mjs` 接受 `大.次.小` 与 `大.次.小-devN`（N 为正整数，小写 `dev`、无前导零），`-beta` / `-dev0` / `-dev01` 等判错误；旧整数 `1`、`6`、`11` 仍只警告并归一为 `1.N.0`（`11` → `1.11.0`）。比较时先比核心三段，同核心 `1.12.0-dev3 < 1.12.0-dev4 < 1.12.0`，dev 数字按数值比较（`dev10 > dev2`），不同核心按原三段（`1.12.0 < 1.13.0-dev1`）；只改代码不涨版本，用户不会收到更新。
>
> **测试版默认屏蔽**：应用「设置 → 网络与更新 → 接受测试版插件（-devN）」默认关闭。关闭时来源库列表不显示 `-devN`，自动检查、单插件检查、来源库「检查并更新」都跳过测试版，从文件安装会弹确认框；已安装的测试版仍可升级到更高正式版。打开后测试版正常出现在列表与更新里，文件安装不再弹该确认。发布测试版时请提醒用户开启该开关。

## 插件列表（20 个）

版本号读取自各 `plugins/<id>/plugin.json`，正式版写法是语义化 `大.次.小`（大 = 大幅改动，次 = 功能添加，小 = bug 修复），测试版可加 `-devN` 后缀；早期整数版本 `N` 对应 `1.N.0`。

### 媒体解析（media，10 个）

| id | 名称 | 版本 |
|---|---|---|
| `acfun` | AcFun | 1.1.0 |
| `bilibili` | 哔哩哔哩 | 1.6.0 |
| `douyin` | 抖音 | 1.1.0 |
| `instagram` | Instagram | 1.2.0 |
| `kuaishou` | 快手 | 1.1.0 |
| `pixiv` | Pixiv | 1.2.0 |
| `twitter` | X（推特） | 1.1.0 |
| `wechat-mp` | 微信公众号 | 1.4.0 |
| `weibo` | 微博 | 1.8.0 |
| `xiaohongshu` | 小红书 | 1.11.0 |

### 网盘（drive，10 个）

| id | 名称 | 版本 |
|---|---|---|
| `baidu` | 百度网盘 | 1.2.0 |
| `c139` | 139 云盘 | 1.2.0 |
| `guangya` | 光鸭云盘 | 1.3.0 |
| `ilanzou` | 蓝奏云优享版 | 1.3.0 |
| `lanzou` | 蓝奏云 | 1.4.0 |
| `pan115` | 115 网盘 | 1.2.0 |
| `pan123` | 123 云盘 | 1.3.0 |
| `quark` | 夸克网盘 | 1.3.0 |
| `uc` | UC 网盘 | 1.2.0 |
| `xunlei` | 迅雷网盘 | 1.4.0 |

## 约定

- `id` 必须与目录名一致；建议使用小写字母 / 数字 / 短横线。
- 清单没有 `ui` 字段，解析入口固定是 `ui/index.html`；`icon` 默认 `icon.png`。
- 权限未声明即拒绝；所有需要访问的域名都必须写进 `permissions`（`request:<domain>`），宿主用 `allowsHost` 校验。
- 插件不在 JS 里写死 Cookie / token / 账号；登录态从 `mustard.session()` 取。
- 失败必须如实返回 `{ ok:false, error:{ code, message } }`，不能假装成功。
- 插件自带登录页（`login.mode = "page"`）只对 Mustard 官方库来源（`raw.githubusercontent.com` 上本仓库）开放；`login.page` 写 `ui/login.html`。
- 插件不能直接使用原生能力（BT / 磁力、相册写入、原生 SDK、下载内核）；这些由宿主完成。插件通过桥调用宿主能力。

完整的字段、权限、桥 API、登录配置、设置项、调试与踩坑清单见 [docs/插件开发指南.md](docs/插件开发指南.md)。
