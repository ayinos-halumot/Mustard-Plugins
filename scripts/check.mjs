#!/usr/bin/env node
// 插件静态校验：node scripts/check.mjs
// 校验 manifest 必填项、match 正则、权限声明、入口文件、文件大小、<script> 语法。
// 纯 Node，无第三方依赖。

import fs from 'node:fs';
import path from 'node:path';
import { isLegacyVersion, isSemver, normalizeVersion } from './version.mjs';

const ROOT = path.resolve(process.cwd());
const PLUGINS = path.join(ROOT, 'plugins');
const MAX_FILE = 512 * 1024;
const MAX_FILES = 40;
const TYPES = new Set(['media', 'drive']);

let errors = 0;
let warnings = 0;
const err = (id, m) => { errors++; console.log(`  ✗ [${id}] ${m}`); };
const warn = (id, m) => { warnings++; console.log(`  ! [${id}] ${m}`); };

function walk(dir, base = '') {
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = base ? base + '/' + name : name;
    const st = fs.statSync(full);
    if (st.isDirectory()) out.push(...walk(full, rel));
    else out.push({ rel, full, size: st.size });
  }
  return out;
}

function checkScripts(id, html) {
  const blocks = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  blocks.forEach((code, i) => {
    try {
      new Function(code);
    } catch (e) {
      err(id, `index.html 第 ${i + 1} 个 <script> 语法错误：${e.message}`);
    }
  });
  if (!html.includes('mustard.finish')) warn(id, 'index.html 未调用 mustard.finish，解析会一直等到超时');
  if (!html.includes('URLSearchParams') && !html.includes('searchParams')) warn(id, '没有从 query 读取参数（宿主用 ?url= 传参，不是 hash）');
}

function checkOne(id) {
  console.log(`\n[${id}]`);
  const dir = path.join(PLUGINS, id);
  const mf = path.join(dir, 'plugin.json');
  if (!fs.existsSync(mf)) return err(id, '缺少 plugin.json');

  let m;
  try {
    m = JSON.parse(fs.readFileSync(mf, 'utf8'));
  } catch (e) {
    return err(id, `plugin.json 不是合法 JSON：${e.message}`);
  }

  for (const k of ['id', 'name', 'version', 'type']) {
    if (m[k] === undefined || m[k] === '') err(id, `缺少必填字段 ${k}`);
  }
  if (m.id && m.id !== id) err(id, `目录名与 id 不一致（${m.id}）`);
  if (m.type && !TYPES.has(m.type)) err(id, `type 非法：${m.type}（可选 media / drive）`);

  // version：语义化 `大.次.小`（如 "1.11.0"）或 `大.次.小-devN`（N 为正整数、无前导零，如 "1.12.0-dev3"）。
  //   旧整数写法宿主仍能读（归一成 1.N.0），但这里只警告，不再当合法写法。
  if (m.version !== undefined && m.version !== '') {
    if (isLegacyVersion(m.version)) {
      warn(id, `version 是旧整数写法 ${JSON.stringify(m.version)}，请改成 "${normalizeVersion(m.version)}"（大.次.小 或 大.次.小-devN）`);
    } else if (!isSemver(m.version)) {
      err(id, `version 非法：${JSON.stringify(m.version)}（应为 "大.次.小" 或 "大.次.小-devN"（N 为正整数），如 "1.11.0" / "1.12.0-dev3"）`);
    }
  }

  (Array.isArray(m.match) ? m.match : []).forEach((r, i) => {
    try {
      new RegExp(r);
    } catch (e) {
      err(id, `match[${i}] 正则非法：${e.message}`);
    }
  });
  if (!Array.isArray(m.match) || !m.match.length) warn(id, '没有 match，用户只能手动选用该插件');

  const perms = Array.isArray(m.permissions) ? m.permissions : [];
  if (!perms.length) warn(id, '没有声明 permissions，桥会拒绝所有能力');
  if (perms.includes('request:*')) warn(id, '使用了 request:*（任意域名）');
  if (!perms.includes('download')) warn(id, '没声明 download：只能解析、不能下载');
  if (m.type === 'drive' && !perms.includes('session')) warn(id, '网盘插件通常需要 session 权限读取登录态');

  const files = walk(dir);
  if (files.length > MAX_FILES) err(id, `文件数 ${files.length} 超过上限 ${MAX_FILES}`);
  files.forEach((f) => {
    if (f.size > MAX_FILE) err(id, `${f.rel} 超过 512KB`);
  });

  const entry = path.join(dir, 'ui/index.html');
  if (m.type === 'media' || m.type === 'drive') {
    if (!fs.existsSync(entry)) err(id, '缺少 ui/index.html');
    else checkScripts(id, fs.readFileSync(entry, 'utf8'));
  }

  if (m.login) {
    // 新契约：网页登录地址在 login.web.url，老字段 login.url 作为回落
    const lg = m.login;
    const mode = String(lg.mode || 'generic').trim().toLowerCase();
    const webUrl = (lg.web && lg.web.url) || lg.url || '';
    const smsApi = (lg.sms && lg.sms.api) || '';
    if (!['generic', 'web', 'cookie', 'page'].includes(mode)) {
      err(id, `login.mode 非法：${mode}（可选 generic / web / cookie / page）`);
    }
    if (mode === 'page') {
      if (!lg.page) err(id, 'login.mode=page 时必须声明 login.page');
      else if (!fs.existsSync(path.join(dir, lg.page))) err(id, `login.page 指向的文件不存在：${lg.page}`);
    }
    if (mode !== 'cookie' && mode !== 'page' && !webUrl && !lg.api && !smsApi) {
      err(id, '声明了 login 但没有登录入口（mode≠cookie 时至少要 web.url / url / api / sms.api 之一）');
    }
    if (lg.web && lg.web.requiredCookies !== undefined && !Array.isArray(lg.web.requiredCookies)) {
      err(id, 'login.web.requiredCookies 必须是字符串数组');
    }
    if (!perms.includes('login')) err(id, '声明了 login 但 permissions 没有 login');
  }

  // settings：key 唯一、type 合法、select 必须有 options（只认真实生效的选项）
  const seenKeys = new Set();
  (Array.isArray(m.settings) ? m.settings : []).forEach((s, i) => {
    if (!s || typeof s !== 'object' || !s.key) return err(id, `settings[${i}] 缺 key`);
    if (seenKeys.has(s.key)) err(id, `settings 里 key 重复：${s.key}`);
    seenKeys.add(s.key);
    if (s.type && !['switch', 'select', 'input', 'button'].includes(s.type)) {
      err(id, `settings[${i}].type 非法：${s.type}`);
    }
    if (s.type === 'select' && (!Array.isArray(s.options) || !s.options.length)) {
      err(id, `settings[${i}]（${s.key}）是 select 但没有 options`);
    }
  });

  console.log(`  文件 ${files.length} 个，权限 ${perms.length} 条`);
}

const ids = fs.existsSync(PLUGINS)
  ? fs.readdirSync(PLUGINS).filter((d) => fs.statSync(path.join(PLUGINS, d)).isDirectory())
  : [];
if (!ids.length) {
  console.log('没有插件目录');
  process.exit(1);
}
ids.forEach(checkOne);
console.log(`\n结果：${ids.length} 个插件，错误 ${errors} 条，警告 ${warnings} 条`);
process.exit(errors ? 1 : 0);
