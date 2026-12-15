#!/usr/bin/env node
// 打包：node scripts/pack.mjs <index.json 的基地址>
// 产出 dist/<id>-v<version>.mustard 与 dist/index.json（含 sha256）。
// version 是语义化 `大.次.小`（如 1.11.0）或 `大.次.小-devN`（N 为正整数）；旧整数写法会被归一成 1.N.0 并打印警告。
// 纯 Node，无第三方依赖（自己写 store 模式的 zip）。

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { isLegacyVersion, isSemver, normalizeVersion } from './version.mjs';

const ROOT = path.resolve(process.cwd());
const PLUGINS = path.join(ROOT, 'plugins');
const DIST = path.join(ROOT, 'dist');
const BASE = process.argv[2] || '';

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (b) => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function zipStore(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, end]);
}

function collect(dir, base = '') {
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = base ? base + '/' + name : name;
    const st = fs.statSync(full);
    if (st.isDirectory()) out.push(...collect(full, rel));
    else out.push({ name: rel, data: fs.readFileSync(full) });
  }
  return out;
}

fs.mkdirSync(DIST, { recursive: true });
const index = { version: 1, generatedAt: new Date().toISOString(), plugins: [] };

for (const id of fs.readdirSync(PLUGINS)) {
  const dir = path.join(PLUGINS, id);
  if (!fs.statSync(dir).isDirectory()) continue;
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8'));
  if (isLegacyVersion(manifest.version)) {
    console.log(`  ! ${id} 的 version 还是旧整数 ${manifest.version}，已按 ${normalizeVersion(manifest.version)} 处理`);
  } else if (!isSemver(manifest.version)) {
    console.log(`  ! ${id} 的 version 不是 "大.次.小" 或 "大.次.小-devN"（${JSON.stringify(manifest.version)}），已按 ${normalizeVersion(manifest.version)} 处理`);
  }
  const version = normalizeVersion(manifest.version);
  const file = `${id}-v${version}.mustard`;
  const buf = zipStore(collect(dir));
  fs.writeFileSync(path.join(DIST, file), buf);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  console.log(`打包 ${file}  ${(buf.length / 1024).toFixed(1)} KB  sha256=${sha.slice(0, 12)}…`);
  index.plugins.push({
    id: manifest.id,
    name: manifest.name,
    version,
    spec: manifest.spec || '1.0',
    type: manifest.type,
    minApp: manifest.minApp || '2.0.0',
    desc: manifest.description || '',
    sha256: sha,
    url: `${BASE.replace(/\/$/, '')}/${file}`
  });
}

fs.writeFileSync(path.join(DIST, 'index.json'), JSON.stringify(index, null, 2));
console.log(`index.json: ${index.plugins.length} 个插件 -> ${path.join(DIST, 'index.json')}`);
