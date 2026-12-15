// 插件版本号工具：语义化 `大.次.小`（如 `1.11.0`）+ 旧整数兼容。
// 口径与宿主 `Mustard/app/src/main/kotlin/com/mustard/app/plugin/PluginVersion.kt` 一致：
//   · 旧的整数 N（`1`、`6`、`11`）读成 `1.N.0`
//   · `v` 前缀、`-beta` / `+build` 尾巴不参与比较；缺段补 0；非数字段按 0，不抛异常
// 纯 Node，无第三方依赖。

/** 清单里没写 version 时的兜底 */
export const INITIAL_VERSION = '1.0.0';

/** 是否是旧整数写法（纯数字） */
export function isLegacyVersion(raw) {
  const s = String(raw ?? '').trim().replace(/^[vV]/, '');
  return s.length > 0 && /^\d+$/.test(s);
}

/** 归一成 `大.次.小` */
export function normalizeVersion(raw) {
  let s = String(raw ?? '').trim().replace(/^[vV]/, '');
  s = s.split('+')[0].split('-')[0].trim();
  if (!s) return INITIAL_VERSION;
  if (/^\d+$/.test(s)) return `1.${Number(s)}.0`; // 旧整数 N → 1.N.0
  const seg = s.split('.').map((part) => {
    const m = part.match(/^\d+/);
    return m ? Number(m[0]) : 0;
  });
  return `${seg[0] ?? 0}.${seg[1] ?? 0}.${seg[2] ?? 0}`;
}

/** 是否是规范写法（严格三段数字） */
export function isSemver(raw) {
  return /^\d+\.\d+\.\d+$/.test(String(raw ?? '').trim());
}

/** 语义化比较：a 新于 b → 1，相等 → 0，a 旧于 b → -1 */
export function compareVersion(a, b) {
  const x = normalizeVersion(a).split('.').map(Number);
  const y = normalizeVersion(b).split('.').map(Number);
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}
