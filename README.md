# Mustard-Plugins · 芥子插件库

芥子（Mustard）的**插件仓库**。宿主不含任何站点解析与网盘逻辑，全部能力来自这里的插件包。

- 软件本体：<https://github.com/ayinos-halumot/Mustard>
- 插件规范：见本体仓库 `docs/插件化改造方案.md`

## 目录

```
plugins/<id>/            每个插件一个目录
  ├── plugin.json        清单（必填）
  ├── icon.png           图标（可选，512×512）
  └── ui/index.html      解析逻辑（type = media / drive 时必填）
dist/                    打包产物（.mustard + index.json）
scripts/
  ├── pack.mjs           打包：node scripts/pack.mjs <index.json 基地址>
  └── check.mjs          校验：node scripts/check.mjs
```

## 两类插件

| 类型 | 作用 | 宿主提供 |
|---|---|---|
| `media` | 媒体解析：链接 → 媒体列表 | WebView 容器、HTTP 代理、下载内核 |
| `drive` | 网盘：分享链接 → 文件列表/直链 | 登录 WebView、账号存储、下载内核 |

## 最小媒体插件（`plugins/example-media/`）

`plugin.json`：

```json
{
  "id": "example-media",
  "name": "示例站点",
  "version": 1,
  "spec": "1.0",
  "type": "media",
  "match": ["^https?://example\\.com/v/"],
  "permissions": ["request:*.example.com", "download"],
  "timeoutSec": 30
}
```

`ui/index.html`：

```html
<script>
(async function () {
  var url = new URL(location.href).searchParams.get('url');
  var r = await mustard.request({ url: url });
  var html = r.body || '';

  var title = (html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '未命名';
  var imgs = [...html.matchAll(/<img[^>]+src="([^"]+)"/g)].map(m => m[1]);

  mustard.finish({
    ok: imgs.length > 0,
    title: title,
    meta: { platform: 'example', title: title },
    media: imgs.map(function (u, i) {
      return { url: u, kind: 'image', index: i + 1, total: imgs.length };
    })
  });
})();
</script>
```

## 最小网盘插件（`plugins/example-drive/`）

`plugin.json` 关键字段：

```json
{
  "type": "drive",
  "match": ["^https?://pan\\.example\\.com/s/"],
  "permissions": ["request:*.example.com", "session", "login", "download"],
  "login": {
    "mode": "web",
    "title": "示例网盘登录",
    "web": {
      "url": "https://pan.example.com/",
      "requiredCookies": ["sid"]
    },
    "cookieDomains": ["example.com"]
  },
  "settings": [
    { "key": "preferOriginal", "label": "优先原图", "type": "switch", "default": "true" }
  ]
}
```

`login` 新契约（老字段 `url` / `domains` / `ua` / `script` 仍兼容，`url` 作为 `web.url` 的回落）：

- `web.url`：网页登录地址；`login.api` 非空时登录页才多出「账号登录」tab（接口没核实就不要填）
- `web.requiredCookies`：**登录后才会下发**的 Cookie 名，全部出现才算登录完成；不确定就留空，走「离开登录页 + Cookie 有变化」的保守判定
- `cookieDomains`：宿主按它去 `CookieManager` 抓整域 Cookie —— 漏了就是「假登录」（存了空 Cookie 还以为登上了）
- `web.extract`：`{"token": "localStorage.getItem('xxx')"}`，登录态只存在 localStorage 的平台靠它补 token
- `mode`：`generic`（默认）/ `web`（只网页 + Cookie）/ `cookie`（只手动填 Cookie）

`settings` 的值由宿主存储，插件用 `mustard.setting(key)` 读（读不到时回落到清单里的 `default`）。
只声明插件**真的会读**的项：用户在界面上能改、改了必须真的影响行为，否则就是装饰品。
`type` 可选 `switch` / `select`（必须带 `options`）/ `input` / `button`。

插件需实现两个动作（宿主按需调用，参数从 `?action=` 传入）：

```js
(async function () {
  var q = new URL(location.href).searchParams;
  var action = q.get('action');       // 'list' | 'direct'
  var share = q.get('url');

  if (action === 'list') {
    var r = await mustard.request({ url: share });
    mustard.finish({ ok: true, files: parseFiles(r.body) });
  } else if (action === 'direct') {
    var fid = q.get('fid');
    var d = await mustard.request({ url: share + '?fid=' + fid });
    mustard.finish({
      ok: true,
      url: JSON.parse(d.body).download_url,
      headers: { 'Referer': 'https://pan.example.com/' }
    });
  }
})();
```

## 打包与发布

```bash
node scripts/check.mjs
node scripts/pack.mjs https://cdn.jsdelivr.net/gh/ayinos-halumot/Mustard-Plugins@main/dist
```

把 `dist/` 推到本仓库，把 `dist/index.json` 的地址填进应用「插件来源」，即可在应用内浏览安装。

## 约定

- `id` 必须与目录名一致；`spec` 主版本为 `1` 时宿主保证向后兼容
- 权限未声明 = 直接拒绝（`request:<域名>`、`download`、`session`、`login`、`webview`）
- 插件不能访问原生能力（BT/磁力、相册写入、设备指纹）——那些由宿主完成
