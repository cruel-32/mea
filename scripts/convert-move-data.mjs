import fs from 'node:fs';
import path from 'node:path';

const inputPath = path.resolve('sample/motions/move_data.gd');
const outputPath = path.resolve('sample/motions/hero_motions.json');

const lines = fs.readFileSync(inputPath, 'utf8').split(/\r?\n/);
const out = {};

for (const line of lines) {
  const m = line.match(/^\s*"([^"]+)"\s*:\s*(\{.*\}),?\s*$/);
  if (m) {
    const key = m[1];
    const data = JSON.parse(m[2]);
    out[key] = data;
    console.log(`${key} | ${data.source} | frames: ${data.frames} | fps: ${data.fps}`);
  }
}

fs.writeFileSync(outputPath, JSON.stringify(out));
console.log(`Wrote ${Object.keys(out).length} clips to ${outputPath}`);
