import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Pure-Node PNG encoder (RGBA 8-bit)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

// Signed distance helpers (normalized -1..1 space)
function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function blend(dst, idx, r, g, b, a) {
  const sa = clamp01(a);
  if (sa <= 0) return;
  const da = dst[idx + 3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return;
  dst[idx] = Math.max(0, Math.min(255, Math.round((r * sa + dst[idx] * da * (1 - sa)) / outA)));
  dst[idx + 1] = Math.max(0, Math.min(255, Math.round((g * sa + dst[idx + 1] * da * (1 - sa)) / outA)));
  dst[idx + 2] = Math.max(0, Math.min(255, Math.round((b * sa + dst[idx + 2] * da * (1 - sa)) / outA)));
  dst[idx + 3] = Math.max(0, Math.min(255, Math.round(outA * 255)));
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const aa = 2.2 / size;

  for (let y = 0; y < size; y++) {
    const py = ((y + 0.5) / size) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const px = ((x + 0.5) / size) * 2 - 1;
      const idx = (y * size + x) * 4;

      // Squircle rounded-rect background
      const dBox = sdRoundedBox(px, py, 0.88, 0.88, 0.36);
      const boxAlpha = 1 - smoothstep(-aa, aa, dBox);
      if (boxAlpha <= 0) continue;

      // Rich deep-navy to studio-blue gradient
      const tGrad = clamp01((px * 0.4 + py * 0.6 + 1) * 0.5);
      let bgR = 15 + (11 - 15) * tGrad;
      let bgG = 35 + (22 - 35) * tGrad;
      let bgB = 82 + (46 - 82) * tGrad;

      // Top-left cyan/blue studio glow
      const glow = Math.exp(-((px + 0.25) ** 2 + (py + 0.45) ** 2) * 1.65);
      bgR += 28 * glow;
      bgG += 115 * glow;
      bgB += 195 * glow;

      // Subtle inner rim highlight
      const rim = smoothstep(-0.045, -0.008, dBox) * (1 - smoothstep(-0.008, 0.005, dBox));
      bgR += 56 * rim * 0.7;
      bgG += 189 * rim * 0.7;
      bgB += 248 * rim * 0.7;

      blend(rgba, idx, bgR, bgG, bgB, boxAlpha);

      // Subtle parabolic ballistic arc behind figure (y = 0.28 + 1.05 * x^2 - 0.52)
      const arcY = 0.85 * px * px - 0.12;
      const dArc = Math.abs(py - arcY) / Math.hypot(1, 1.7 * px);
      if (Math.abs(px) < 0.66) {
        const arcAlpha = (1 - smoothstep(0.016 - aa, 0.016 + aa, dArc)) * 0.55;
        blend(rgba, idx, 56, 189, 248, arcAlpha * boxAlpha);
      }

      // Ground balance ring ellipse
      const ellDist = Math.abs(Math.hypot(px / 0.44, (py - 0.57) / 0.095) - 1) * 0.14;
      const ringAlpha = (1 - smoothstep(0.014 - aa, 0.014 + aa, ellDist)) * 0.85;
      blend(rgba, idx, 34, 197, 94, ringAlpha * boxAlpha);

      // Stylized articulated humanoid skeleton (dynamic athletic pose)
      const limbs = [
        [0.0, -0.34, 0.0, 0.14, 0.072],    // Spine/Torso
        [0.0, -0.22, -0.36, -0.04, 0.052], // Left arm
        [0.0, -0.22, 0.38, -0.14, 0.052],  // Right arm raised
        [0.0, 0.14, -0.24, 0.52, 0.058],   // Left leg planted
        [0.0, 0.14, 0.34, 0.34, 0.058],    // Right leg kick
      ];

      for (const [ax, ay, bx, by, rad] of limbs) {
        const d = sdSegment(px, py, ax, ay, bx, by) - rad;
        const a = 1 - smoothstep(-aa, aa, d);
        blend(rgba, idx, 226, 238, 252, a * boxAlpha);
      }

      // Head
      const dHead = Math.hypot(px, py + 0.5) - 0.135;
      blend(rgba, idx, 240, 249, 255, (1 - smoothstep(-aa, aa, dHead)) * boxAlpha);

      // Cyan joint markers at extremities
      const joints = [
        [-0.36, -0.04, 0.052],
        [0.38, -0.14, 0.052],
        [-0.24, 0.52, 0.054],
        [0.34, 0.34, 0.054],
      ];
      for (const [jx, jy, jr] of joints) {
        const dj = Math.hypot(px - jx, py - jy) - jr;
        blend(rgba, idx, 56, 189, 248, (1 - smoothstep(-aa, aa, dj)) * boxAlpha);
      }

      // Golden Center of Mass (CoM) orb with soft halo at pelvis/core
      const dCom = Math.hypot(px, py - 0.04);
      const comGlow = Math.exp(-(dCom * dCom) * 18) * 0.55;
      blend(rgba, idx, 245, 158, 11, comGlow * boxAlpha);
      blend(rgba, idx, 245, 158, 11, (1 - smoothstep(0.115 - aa, 0.115 + aa, dCom)) * boxAlpha);
      blend(rgba, idx, 254, 243, 199, (1 - smoothstep(0.058 - aa, 0.058 + aa, dCom)) * 0.85 * boxAlpha);
    }
  }

  return encodePng(size, size, rgba);
}

// Build multi-resolution Windows .ico containing PNG frames
function buildIco(pngEntries) {
  const count = pngEntries.length;
  const header = Buffer.alloc(6 + count * 16);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(count, 4);

  let offset = header.length;
  for (let i = 0; i < count; i++) {
    const { size, data } = pngEntries[i];
    const entryOffset = 6 + i * 16;
    header[entryOffset] = size >= 256 ? 0 : size;
    header[entryOffset + 1] = size >= 256 ? 0 : size;
    header[entryOffset + 2] = 0;
    header[entryOffset + 3] = 0;
    header.writeUInt16LE(1, entryOffset + 4);  // color planes
    header.writeUInt16LE(32, entryOffset + 6); // bpp
    header.writeUInt32LE(data.length, entryOffset + 8);
    header.writeUInt32LE(offset, entryOffset + 12);
    offset += data.length;
  }

  return Buffer.concat([header, ...pngEntries.map((e) => e.data)]);
}

const buildDir = path.resolve('build');
fs.mkdirSync(buildDir, { recursive: true });

// 512x512 master PNG (fast to generate, high-res for macOS/Linux/Electron)
const png512 = renderIcon(512);
fs.writeFileSync(path.join(buildDir, 'icon.png'), png512);

// Multi-size Windows ICO (256, 64, 48, 32, 16)
const icoSizes = [256, 64, 48, 32, 16];
const icoEntries = icoSizes.map((s) => ({ size: s, data: renderIcon(s) }));
const icoBuf = buildIco(icoEntries);
fs.writeFileSync(path.join(buildDir, 'icon.ico'), icoBuf);

// Crisp SVG favicon for web + GitHub Pages
const svgFavicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1d4ed8"/>
      <stop offset="65%" stop-color="#0369a1"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="56" height="56" rx="14" fill="url(#bg)" stroke="#38bdf8" stroke-opacity="0.45" stroke-width="2"/>
  <path d="M12 44 Q32 16 52 44" fill="none" stroke="#38bdf8" stroke-width="2" stroke-opacity="0.55"/>
  <ellipse cx="32" cy="51" rx="13" ry="3.2" fill="none" stroke="#22c55e" stroke-width="2"/>
  <circle cx="32" cy="17" r="4.5" fill="#f0f9ff"/>
  <path d="M32 22v14m0-11-11 6m11-6 12-3m-12 14-8 12m8-12 11 6" fill="none" stroke="#e2eefc" stroke-width="3.6" stroke-linecap="round"/>
  <circle cx="32" cy="33" r="4.2" fill="#f59e0b" stroke="#fef3c7" stroke-width="1.5"/>
</svg>`;

fs.mkdirSync(path.resolve('public'), { recursive: true });
fs.writeFileSync(path.resolve('public/favicon.svg'), svgFavicon);
fs.writeFileSync(path.resolve('docs/favicon.svg'), svgFavicon);

console.log('Generated build/icon.png (512x512), build/icon.ico (multi-size), public/favicon.svg, docs/favicon.svg');
