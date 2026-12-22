// ChatGPT に描かせた素材シート（assets-src/、白い無地の背景）から、駒の絵を透明 WebP に切り出す。  npm run art
//
// 1. 縁から白をたどって背景にする（輪郭の内側の白、たとえば磁石の先の銀色は残る）。
//    背景の縁の うすい画素は、白との混ざり具合から透明度を出して、色を白から引きもどす。
// 2. 残った画素を連結成分に分け、小さな成分（ノイズ）を捨てる。
// 3. 成分の中心がどのマス（列 × 行）にあるかで名前をつけ、外接矩形で切って、透明な正方形に共通の余白で置く。
//
// シートは Chrome の画面で拡大して撮ったもの（ChatGPT のページから画像を取り出せないため）。
//   sheet1-top.png    … 1 行目（磁石 赤・青・金、鉄のたま）が全部入っている帯
//   sheet1-bottom.png … 2・3 行目が全部入っている帯
//   sheet2.png        … 追加（無地の青い鉄の箱、岩）

import sharp from 'sharp';
import { mkdirSync, existsSync } from 'node:fs';

const OUT = 'public/art';
const SRC = 'assets-src';
mkdirSync(OUT, { recursive: true });

/** fill = 正方形の一辺に対する、絵の長い辺の割合 */
const JOBS = [
  { file: 'sheet1-top.png', cols: 4, rows: [[0, 0.62]], names: [['magnet-n', 'magnet-s', 'magnet-strong', 'ball']] },
  {
    file: 'sheet1-bottom.png',
    cols: 4,
    rows: [
      [0, 0.5],
      [0.5, 1],
    ],
    names: [
      ['ball-n', null, 'bowl', 'bowl-n'],
      ['bowl-s', 'wall', 'ice', 'cat-magnet'],
    ],
  },
  { file: 'sheet2.png', minArea: 3000, cols: 2, rows: [[0, 1]], names: [['box-s', 'rock']] },
];
const FILL = { 'magnet-n': 0.9, 'magnet-s': 0.9, 'magnet-strong': 0.9, ball: 0.8, 'ball-n': 0.8, 'box-s': 0.8, bowl: 0.94, 'bowl-n': 0.94, 'bowl-s': 0.94, wall: 1, ice: 1, rock: 0.9, 'cat-magnet': 1 };
const SIZE = { 'cat-magnet': 640 };

function removeWhite(data, w, h) {
  const D = 34; // 白からの距離がこれ未満なら背景候補
  const dist = (i) => 255 - Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  const bg = new Uint8Array(w * h);
  const st = [];
  for (let x = 0; x < w; x++) st.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) st.push(y * w, y * w + w - 1);
  while (st.length) {
    const p = st.pop();
    if (bg[p] || dist(p) >= D) continue;
    bg[p] = 1;
    const x = p % w;
    const y = (p / w) | 0;
    if (x > 0) st.push(p - 1);
    if (x < w - 1) st.push(p + 1);
    if (y > 0) st.push(p - w);
    if (y < h - 1) st.push(p + w);
  }
  for (let p = 0; p < w * h; p++) {
    if (!bg[p]) continue;
    const a = Math.max(0, (dist(p) - 6) / (D - 6));
    if (a <= 0.02) {
      data[p * 4 + 3] = 0;
      continue;
    }
    for (let k = 0; k < 3; k++) data[p * 4 + k] = Math.max(0, Math.min(255, Math.round((data[p * 4 + k] - 255 * (1 - a)) / a)));
    data[p * 4 + 3] = Math.round(a * 255);
  }
}

function components(data, w, h) {
  const lab = new Int32Array(w * h);
  const comps = [];
  const st = [];
  for (let s = 0; s < w * h; s++) {
    if (lab[s] || data[s * 4 + 3] < 128) continue;
    const c = { id: comps.length + 1, area: 0, x0: w, y0: h, x1: 0, y1: 0, sx: 0, sy: 0 };
    lab[s] = c.id;
    st.push(s);
    while (st.length) {
      const p = st.pop();
      const x = p % w;
      const y = (p / w) | 0;
      c.area++;
      c.sx += x;
      c.sy += y;
      if (x < c.x0) c.x0 = x;
      if (x > c.x1) c.x1 = x;
      if (y < c.y0) c.y0 = y;
      if (y > c.y1) c.y1 = y;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (lab[q] || data[q * 4 + 3] < 128) continue;
          lab[q] = c.id;
          st.push(q);
        }
    }
    comps.push(c);
  }
  return comps;
}

for (const job of JOBS) {
  const path = `${SRC}/${job.file}`;
  if (!existsSync(path)) {
    console.log(`- ${job.file} が無いので飛ばす`);
    continue;
  }
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  removeWhite(data, w, h);
  const comps = components(data, w, h).filter((c) => c.area > (job.minArea ?? 400));
  // マスごとに成分をまとめる（磁石のきらめきのように離れた小さな成分も同じマスなら同じ絵）
  const boxes = new Map();
  for (const c of comps) {
    const cx = c.sx / c.area / w;
    const cy = c.sy / c.area / h;
    const col = Math.min(job.cols - 1, Math.floor(cx * job.cols));
    const ri = job.rows.findIndex(([a, b]) => cy >= a && cy < b);
    if (ri < 0) continue;
    const name = job.names[ri][col];
    if (!name) continue;
    const b = boxes.get(name) ?? { x0: w, y0: h, x1: 0, y1: 0, area: 0 };
    b.x0 = Math.min(b.x0, c.x0);
    b.y0 = Math.min(b.y0, c.y0);
    b.x1 = Math.max(b.x1, c.x1);
    b.y1 = Math.max(b.y1, c.y1);
    b.area += c.area;
    boxes.set(name, b);
  }
  const rgba = await sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
  for (const [name, b] of boxes) {
    if (b.y0 <= 1 || b.y1 >= h - 2) console.warn(`! ${name} が帯の端に触れている`);
    const pad = 3;
    const x0 = Math.max(0, b.x0 - pad);
    const y0 = Math.max(0, b.y0 - pad);
    const bw = Math.min(w, b.x1 + pad + 1) - x0;
    const bh = Math.min(h, b.y1 + pad + 1) - y0;
    const S = SIZE[name] ?? 256;
    const k = (S * (FILL[name] ?? 0.9)) / Math.max(bw, bh);
    const iw = Math.round(bw * k);
    const ih = Math.round(bh * k);
    const piece = await sharp(rgba).extract({ left: x0, top: y0, width: bw, height: bh }).resize(iw, ih, { kernel: 'lanczos3' }).png().toBuffer();
    await sharp({ create: { width: S, height: S, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: piece, left: Math.round((S - iw) / 2), top: Math.round((S - ih) / 2) }])
      .webp({ quality: 90, alphaQuality: 100 })
      .toFile(`${OUT}/${name}.webp`);
    console.log(`✓ ${name}.webp ${S}px（元 ${bw}×${bh}）`);
  }
}
