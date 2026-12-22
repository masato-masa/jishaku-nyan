// アプリアイコン: ChatGPT 製の「磁石を持った猫」（public/art/cat-magnet.webp）を、にゃんどくと同じ地の色に置く。  npm run icons
import sharp from 'sharp';

const BG = { r: 246, g: 245, b: 239, alpha: 1 }; // #f6f5ef
const cat = 'public/art/cat-magnet.webp';
for (const [size, name, fill] of [[192, 'icon-192.png', 0.86], [512, 'icon-512.png', 0.86], [180, 'apple-touch-icon.png', 0.86], [64, 'favicon.png', 0.96], [512, 'icon-maskable-512.png', 0.66]]) {
  const inner = Math.round(size * fill);
  const piece = await sharp(cat).trim().resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: BG } })
    .composite([{ input: piece, gravity: 'center' }])
    .png({ compressionLevel: 9 })
    .toFile(`public/${name}`);
}
console.log('icons done');
