#!/usr/bin/env node
// 插件「应用图标」生成器：256×256 RGBA，3× 超采样抗锯齿，圆角方块底 + 白色品牌符号。
// 全部纯 Node（zlib 写 PNG），无第三方依赖。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const S = 256;          // 输出尺寸
const SS = 3;           // 超采样倍数
const N = S * SS;

const SPEC = {
  bilibili: { bg: [0xfb, 0x72, 0x99], glyph: 'tv' },
  'wechat-mp': { bg: [0x07, 0xc1, 0x60], glyph: 'chat' },
  weibo: { bg: [0xe6, 0x16, 0x2e], glyph: 'eye' },
  xiaohongshu: { bg: [0xff, 0x24, 0x42], glyph: 'note' }
};

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

// 归一化坐标工具
const ROUND = (v, r) => Math.round(v * N);
function inRoundedRect(u, v, x0, y0, x1, y1, r) {
  if (u < x0 || u > x1 || v < y0 || v > y1) return false;
  const cx = Math.min(Math.max(u, x0 + r), x1 - r);
  const cy = Math.min(Math.max(v, y0 + r), y1 - r);
  return (u - cx) ** 2 + (v - cy) ** 2 <= r * r;
}
function ring(u, v, cx, cy, rx, ry, w) {
  const d = ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2;
  const inner = ((u - cx) / (rx - w)) ** 2 + ((v - cy) / (ry - w)) ** 2;
  return d <= 1 && inner >= 1;
}
function circle(u, v, cx, cy, r) {
  return (u - cx) ** 2 + (v - cy) ** 2 <= r * r;
}
function lineSeg(u, v, x0, y0, x1, y1, w) {
  const dx = x1 - x0, dy = y1 - y0;
  const t = Math.max(0, Math.min(1, ((u - x0) * dx + (v - y0) * dy) / (dx * dx + dy * dy)));
  const px = x0 + t * dx, py = y0 + t * dy;
  return (u - px) ** 2 + (v - py) ** 2 <= w * w;
}

function glyph(kind, u, v) {
  switch (kind) {
    case 'tv': {
      // bilibili 风格：电视外框 + 天线 + 两只眼睛
      const body = ring(u, v, 0.5, 0.58, 0.34, 0.25, 0.055);
      const a1 = lineSeg(u, v, 0.30, 0.20, 0.43, 0.34, 0.028);
      const a2 = lineSeg(u, v, 0.70, 0.20, 0.57, 0.34, 0.028);
      const e1 = circle(u, v, 0.40, 0.54, 0.045);
      const e2 = circle(u, v, 0.60, 0.54, 0.045);
      const mouth = ring(u, v, 0.5, 0.63, 0.1, 0.07, 0.03);
      return body || a1 || a2 || e1 || e2 || mouth;
    }
    case 'chat': {
      // 微信风格：两个气泡
      const b1 = inRoundedRect(u, v, 0.14, 0.18, 0.66, 0.58, 0.16);
      const tail1 = lineSeg(u, v, 0.24, 0.56, 0.20, 0.66, 0.045);
      const b2 = inRoundedRect(u, v, 0.40, 0.44, 0.88, 0.80, 0.15);
      const tail2 = lineSeg(u, v, 0.78, 0.78, 0.84, 0.88, 0.04);
      return b1 || tail1 || b2 || tail2;
    }
    case 'eye': {
      // 微博风格：眼睛
      const outline = ring(u, v, 0.5, 0.5, 0.36, 0.22, 0.075);
      const pupil = circle(u, v, 0.5, 0.5, 0.085);
      return outline || pupil;
    }
    case 'note': {
      // 小红书风格：笔记本（圆角矩形 + 三条文字线 + 左侧书脊）
      const body = inRoundedRect(u, v, 0.22, 0.20, 0.78, 0.80, 0.10);
      const inner = inRoundedRect(u, v, 0.28, 0.26, 0.72, 0.74, 0.07);
      const spine = lineSeg(u, v, 0.30, 0.20, 0.30, 0.80, 0.012);
      const l1 = lineSeg(u, v, 0.36, 0.40, 0.66, 0.40, 0.016);
      const l2 = lineSeg(u, v, 0.36, 0.52, 0.66, 0.52, 0.016);
      const l3 = lineSeg(u, v, 0.36, 0.64, 0.56, 0.64, 0.016);
      return (body && !inner) || spine || l1 || l2 || l3;
    }
    default:
      return false;
  }
}

function render(spec) {
  // 先在 SS 倍画布上算，再盒子下采样到 S
  const big = new Uint8Array(N * N); // 1 = 前景（白），2 = 底（品牌色），0 = 透明
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N, v = (y + 0.5) / N;
      if (!inRoundedRect(u, v, 0.02, 0.02, 0.98, 0.98, 0.22)) { big[y * N + x] = 0; continue; }
      big[y * N + x] = glyph(spec.glyph, u, v) ? 1 : 2;
    }
  }

  const raw = Buffer.alloc((S * 4 + 1) * S);
  const [r, g, b] = spec.bg;
  for (let y = 0; y < S; y++) {
    const row = y * (S * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < S; x++) {
      let cover = 0, white = 0, base = 0;
      for (let dy = 0; dy < SS; dy++) {
        for (let dx = 0; dx < SS; dx++) {
          const v = big[(y * SS + dy) * N + (x * SS + dx)];
          if (v === 0) continue;
          cover++;
          if (v === 1) white++; else base++;
        }
      }
      const p = row + 1 + x * 4;
      if (cover === 0) { raw[p] = 0; raw[p + 1] = 0; raw[p + 2] = 0; raw[p + 3] = 0; continue; }
      const total = SS * SS;
      let cr = r, cg = g, cb = b;
      if (white > 0) {
        const w = white / (white + base);
        cr = Math.round(r * (1 - w) + 255 * w);
        cg = Math.round(g * (1 - w) + 255 * w);
        cb = Math.round(b * (1 - w) + 255 * w);
      }
      // 顶部轻微高光，避免死板
      const shade = 0.94 + 0.06 * (1 - y / S);
      raw[p] = Math.min(255, Math.round(cr * shade));
      raw[p + 1] = Math.min(255, Math.round(cg * shade));
      raw[p + 2] = Math.min(255, Math.round(cb * shade));
      raw[p + 3] = Math.round((cover / total) * 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4);
  ihdr[8] = 8; ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const root = 'Mustard-Plugins/plugins';
for (const id of fs.readdirSync(root)) {
  const dir = path.join(root, id);
  if (!fs.statSync(dir).isDirectory()) continue;
  const spec = SPEC[id];
  if (!spec) { console.log('skip', id); continue; }
  fs.writeFileSync(path.join(dir, 'icon.png'), render(spec));
  console.log('icon', id, spec.glyph, fs.statSync(path.join(dir, 'icon.png')).size + 'B');
}
