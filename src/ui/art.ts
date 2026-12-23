// 絵は ChatGPT 製の透明 WebP（public/art/、assets-src/ のシートから npm run art で切り出す）。コードで絵を描かない。
// N と S は 色だけでなく 小さな札（N = まる、S = しかく）でも見分けられる。札は文字の目印で、絵ではない。
const ART = `${import.meta.env.BASE_URL}art/`;
export const artUrl = (name: string): string => `${ART}${name}.webp`;

const img = (name: string, cls = ''): string => `<img class="art${cls ? ' ' + cls : ''}" src="${artUrl(name)}" alt="" draggable="false" decoding="async" />`;
/** 極の札（N = 赤いまる、S = 青いしかく） */
const badge = (pole: 1 | 2, where = ''): string => `<span class="pole-tag ${pole === 1 ? 'n' : 's'}${where ? ' ' + where : ''}">${pole === 1 ? 'N' : 'S'}</span>`;

/** 鉄。1 = N（赤いたま）、2 = S（青い箱） */
export function ballSvg(pole: 0 | 1 | 2): string {
  if (pole === 0) return img('ball');
  return img(pole === 1 ? 'ball-n' : 'box-s') + badge(pole, 'center');
}

/** 磁石（馬のひづめ形）。movable = 動く磁石（点線の台つき） */
export function magnetSvg(pole: 1 | 2, movable = false): string {
  const body = img(pole === 1 ? 'magnet-n' : 'magnet-s') + badge(pole, 'low');
  if (movable) return `<span class="mov-base"></span><span class="mov-in">${body}</span>`;
  return body;
}

/** 床の あな（鉄が 落ちる） */
export const holeSvg = (): string => img('hole');
/** いわ（ほかの ゲームと 同じ 石） */
export const wallSvg = (): string => img('rock');

/** ホームの絵: 磁石をかかえた猫（にゃんどくと同じく、ゆっくり上下にゆれる） */
export function heroHtml(): string {
  return `<img class="home-cat-img" src="${artUrl('cat-magnet')}" alt="磁石を持った猫" draggable="false" />`;
}
