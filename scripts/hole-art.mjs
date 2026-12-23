// あなの絵（ChatGPT で描いた assets-src/hole.png。マゼンタ地）を public/art/hole.webp にする。  node scripts/hole-art.mjs
import sharp from 'sharp';
const { data, info } = await sharp('assets-src/hole.png').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const d = Float32Array.from(data);
for (let i = 0; i < d.length; i += 4) {
  // P = a·F + (1−a)·マゼンタ として F と a を戻す
  const m = Math.min(d[i], d[i + 2]) - d[i + 1];
  let a = m <= 0 ? 1 : 1 - m / 255;
  if (a < 0.1) a = 0;
  if (a > 0 && a < 1) {
    d[i] = Math.min(255, Math.max(0, (d[i] - (1 - a) * 255) / a));
    d[i + 2] = Math.min(255, Math.max(0, (d[i + 2] - (1 - a) * 255) / a));
    d[i + 1] = Math.min(255, d[i + 1] / a);
  }
  d[i + 3] = a * 255;
}
await sharp(Buffer.from(Uint8ClampedArray.from(d)), { raw: { width: info.width, height: info.height, channels: 4 } })
  .trim({ threshold: 1 })
  .resize(192, 192, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .webp({ quality: 88, alphaQuality: 90 })
  .toFile('public/art/hole.webp');
console.log('public/art/hole.webp');
