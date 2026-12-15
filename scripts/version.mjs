// 插件版本号工具：语义化 `大.次.小`（如 `1.11.0`）/ `大.次.小-devN`（N 为正整数）+ 旧整数兼容。
// 口径与宿主 `Mustard/app/src/main/kotlin/com/mustard/app/plugin/PluginVersion.kt` 一致：
//   · 旧的整数 N（`1`、`6`、`11`）读成 `1.N.0`
//   · `v` 前缀、`+build` 与 `-beta` 等非规范后缀忽略；仅保留小写 `-devN`（N>0，无前导零）
//   · 先比三段核心；同核心时 dev < 正式，dev 之间按数字比较（dev10 > dev2）；缺段补 0，非数字段按 0
// 纯 Node，无第三方依赖。

/** 清单里没写 version 时的兜底 */
export const INITIAL_VERSION = '1.0.0';

const DEV_SUFFIX = /^dev([1-9]\d*)$/;

/** 是否是旧整数写法（纯数字） */
export function isLegacyVersion(raw) {
  const s = String(raw ?? '').trim().replace(/^[vV]/, '');
  return s.length > 0 && /^\d+$/.test(s);
}

/** 归一成 `大.次.小` 或 `大.次.小-devN` */
export function normalizeVersion(raw) {
  let s = String(raw ?? '').trim().replace(/^[vV]/, '');
  s = s.split('+')[0].trim();
  const dash = s.indexOf('-');
  const corePart = (dash < 0 ? s : s.slice(0, dash)).trim();
  const suffix = dash < 0 ? '' : s.slice(dash + 1);
  if (!corePart) return INITIAL_VERSION;
  if (/^\d+$/.test(corePart)) return `1.${BigInt(corePart).toString()}.0`; // 旧整数 N → 1.N.0
  const seg = corePart.split('.').map((part) => {
    const m = part.match(/^\d+/);
    return m ? BigInt(m[0]).toString() : '0';
  });
  const core = `${seg[0] ?? 0}.${seg[1] ?? 0}.${seg[2] ?? 0}`;
  const dev = DEV_SUFFIX.exec(suffix);
  return dev ? `${core}-dev${dev[1]}` : core;
}

/** 归一后是否带有效 `-devN` 测试版后缀 */
export function isDevVersion(raw) {
  return normalizeVersion(raw).includes('-');
}

/** 去掉测试版后缀后的核心版本（`1.12.0-dev3` → `1.12.0`） */
export function baseVersion(raw) {
  return normalizeVersion(raw).split('-')[0];
}

/** 是否是规范写法（严格三段数字，可选正整数 `-devN`，无前导零） */
export function isSemver(raw) {
  return /^\d+\.\d+\.\d+(?:-dev[1-9]\d*)?$/.test(String(raw ?? '').trim());
}

function parseNormalized(raw) {
  const normalized = normalizeVersion(raw);
  const dash = normalized.indexOf('-');
  const corePart = dash < 0 ? normalized : normalized.slice(0, dash);
  const core = corePart.split('.').map((part) => BigInt(part));
  const dev = dash < 0 ? null : BigInt(normalized.slice(dash + 4));
  return { core, dev };
}

/** 语义化比较：a 新于 b → 1，相等 → 0，a 旧于 b → -1 */
export function compareVersion(a, b) {
  const x = parseNormalized(a);
  const y = parseNormalized(b);
  const n = Math.max(x.core.length, y.core.length);
  for (let i = 0; i < n; i++) {
    const xd = x.core[i] ?? 0n;
    const yd = y.core[i] ?? 0n;
    if (xd !== yd) return xd > yd ? 1 : -1;
  }
  if (x.dev === null && y.dev === null) return 0;
  if (x.dev === null) return 1; // 同核心版本：正式版 > 测试版
  if (y.dev === null) return -1;
  if (x.dev === y.dev) return 0;
  return x.dev > y.dev ? 1 : -1; // dev10 > dev2，按数值而非字典序
}
