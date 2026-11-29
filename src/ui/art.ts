// 絵はすべてコード製の SVG（画像ファイルは持たない）。viewBox は 0 0 100 100 で、1 マスに ぴったり入る。
// N と S は 色だけでなく 文字（N / S）と 形（N = まる、S = しかく）でも見分けられる。
const RED = '#d9455a';
const RED_L = '#ff8c9a';
const BLUE = '#3f7fd6';
const BLUE_L = '#8fbaf5';
const GOLD = '#e8a91e';
const INK = '#4a3a3f';

const wrap = (body: string, cls = ''): string => `<svg viewBox="0 0 100 100" aria-hidden="true" class="${cls}">${body}</svg>`;

/** 鉄。pole 0 = 極なし（灰色のたま）、1 = N（赤いまる）、2 = S（青いしかく） */
export function ballSvg(pole: 0 | 1 | 2): string {
  if (pole === 0)
    return wrap(
      `<circle cx="50" cy="52" r="33" fill="#7d8594" /><circle cx="50" cy="50" r="33" fill="#b7bdc9" stroke="#6b7384" stroke-width="3" />` +
        `<ellipse cx="38" cy="36" rx="11" ry="7" fill="#fff" opacity=".75" transform="rotate(-30 38 36)" /><circle cx="50" cy="50" r="33" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="2" />`,
    );
  if (pole === 1)
    return wrap(
      `<circle cx="50" cy="52" r="34" fill="#a02a3c" /><circle cx="50" cy="50" r="34" fill="${RED}" stroke="#fff" stroke-width="3.5" />` +
        `<ellipse cx="37" cy="33" rx="10" ry="6" fill="#fff" opacity=".45" transform="rotate(-30 37 33)" />` +
        `<text x="50" y="63" text-anchor="middle" font-size="38" font-weight="800" fill="#fff" font-family="system-ui,sans-serif">N</text>`,
    );
  return wrap(
    `<rect x="17" y="19" width="66" height="66" rx="15" fill="#25579f" /><rect x="17" y="16" width="66" height="66" rx="15" fill="${BLUE}" stroke="#fff" stroke-width="3.5" />` +
      `<rect x="25" y="23" width="22" height="9" rx="4" fill="#fff" opacity=".4" />` +
      `<text x="50" y="61" text-anchor="middle" font-size="38" font-weight="800" fill="#fff" font-family="system-ui,sans-serif">S</text>`,
  );
}

/** 磁石（馬のひづめ形）。strong = 金色のつよい磁石、movable = 台つきで うごく */
export function magnetSvg(pole: 1 | 2, strong = false, movable = false): string {
  const body = strong ? GOLD : pole === 1 ? RED : BLUE;
  const dark = strong ? '#9a6a0a' : pole === 1 ? '#8e2535' : '#245096';
  const light = strong ? '#ffe28a' : pole === 1 ? RED_L : BLUE_L;
  const letter = strong ? '強' : pole === 1 ? 'N' : 'S';
  const badge = pole === 1 || strong ? `<circle cx="50" cy="52" r="15" fill="#fff" stroke="${dark}" stroke-width="3" />` : `<rect x="35" y="37" width="30" height="30" rx="7" fill="#fff" stroke="${dark}" stroke-width="3" />`;
  const fs = strong ? 20 : 22;
  const horse =
    `<path d="M27 16 V50 a23 23 0 0 0 46 0 V16" fill="none" stroke="${dark}" stroke-width="24" stroke-linecap="butt" transform="translate(0 3)" />` +
    `<path d="M27 16 V50 a23 23 0 0 0 46 0 V16" fill="none" stroke="${body}" stroke-width="21" stroke-linecap="butt" />` +
    `<path d="M20 16 H34 M66 16 H80" stroke="#f1f1f6" stroke-width="3" opacity="0" />` +
    `<rect x="16.5" y="14" width="21" height="14" fill="#f4f4f8" stroke="${dark}" stroke-width="2.5" /><rect x="62.5" y="14" width="21" height="14" fill="#f4f4f8" stroke="${dark}" stroke-width="2.5" />` +
    `<path d="M21 36 V50" stroke="${light}" stroke-width="3.5" stroke-linecap="round" opacity=".8" />` +
    badge +
    `<text x="50" y="${59}" text-anchor="middle" font-size="${fs}" font-weight="800" fill="${dark}" font-family="system-ui,sans-serif">${letter}</text>`;
  if (strong) {
    return wrap(
      `<circle cx="50" cy="50" r="46" fill="${GOLD}" opacity=".22" /><circle cx="50" cy="50" r="46" fill="none" stroke="${GOLD}" stroke-width="3" stroke-dasharray="4 5" />` + `<g transform="translate(5 3) scale(.9)">${horse}</g>`,
      'strong',
    );
  }
  if (movable) {
    return wrap(
      `<rect x="7" y="7" width="86" height="86" rx="18" fill="#fffdf6" stroke="${dark}" stroke-width="3" stroke-dasharray="7 5" />` +
        `<path d="M50 11 l-5 6 h10 z M50 89 l-5 -6 h10 z M11 50 l6 -5 v10 z M89 50 l-6 -5 v10 z" fill="${dark}" opacity=".55" />` +
        `<g transform="translate(15 15) scale(.7)">${horse}</g>`,
      'movable',
    );
  }
  return wrap(`<g transform="translate(2 3) scale(.96)">${horse}</g>`);
}

/** 猫のおさら。kind 1 = どれでも、2 = N だけ（赤いまる）、3 = S だけ（青いしかく） */
export function bowlSvg(kind: 1 | 2 | 3): string {
  const rim = kind === 1 ? '#c58f6c' : kind === 2 ? RED : BLUE;
  const badge =
    kind === 1
      ? `<path d="M50 72 c-5 -1 -9 3 -8 6 c1 3 4 3 8 3 s7 0 8 -3 c1 -3 -3 -7 -8 -6 z" fill="#b57a58" /><circle cx="38" cy="68" r="3" fill="#b57a58" /><circle cx="46" cy="63" r="3" fill="#b57a58" /><circle cx="54" cy="63" r="3" fill="#b57a58" /><circle cx="62" cy="68" r="3" fill="#b57a58" />`
      : kind === 2
        ? `<circle cx="50" cy="72" r="12" fill="#fff" stroke="${RED}" stroke-width="3" /><text x="50" y="79" text-anchor="middle" font-size="19" font-weight="800" fill="${RED}" font-family="system-ui,sans-serif">N</text>`
        : `<rect x="38" y="60" width="24" height="24" rx="6" fill="#fff" stroke="${BLUE}" stroke-width="3" /><text x="50" y="79" text-anchor="middle" font-size="19" font-weight="800" fill="${BLUE}" font-family="system-ui,sans-serif">S</text>`;
  return wrap(
    `<path d="M13 56 C13 80 30 92 50 92 C70 92 87 80 87 56 Z" fill="#f4dcc6" stroke="${rim}" stroke-width="4" stroke-linejoin="round" />` +
      `<ellipse cx="50" cy="54" rx="38" ry="15" fill="#f9ead9" stroke="${rim}" stroke-width="4" />` +
      `<ellipse cx="50" cy="55" rx="30" ry="10" fill="#7a5a4a" /><ellipse cx="50" cy="53" rx="30" ry="9" fill="#6a4a3c" />` +
      `<path d="M27 54 q6 -6 12 0 q-6 6 -12 0 z M39 54 l5 -4 v8 z" fill="#ffd9a0" opacity=".9" />` +
      badge,
    'bowl',
  );
}

export function wallSvg(): string {
  return wrap(
    `<rect x="4" y="4" width="92" height="92" rx="10" fill="#a79f94" /><rect x="4" y="4" width="92" height="88" rx="10" fill="#c3bbaf" />` +
      `<path d="M4 34 H96 M4 64 H96 M38 4 V34 M70 34 V64 M30 64 V92" stroke="#8f877b" stroke-width="3" fill="none" />` +
      `<rect x="4" y="4" width="92" height="88" rx="10" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2" />`,
  );
}
export function iceSvg(): string {
  return wrap(
    `<rect x="6" y="6" width="88" height="88" rx="14" fill="#bfe6ff" stroke="#6fb8e6" stroke-width="3.5" />` +
      `<path d="M16 22 L40 16 M16 36 L28 32" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".8" />` +
      `<path d="M62 14 L50 44 L66 52 L54 86 M50 44 L30 58" stroke="#5aa6d6" stroke-width="3.2" fill="none" stroke-linejoin="round" stroke-linecap="round" />`,
    'ice',
  );
}

/** 猫のかお（ホーム・アイコン用） */
const catFace = (): string =>
  `<path d="M20 38 L24 8 L46 26 Z M80 38 L76 8 L54 26 Z" fill="#f2a65a" stroke="#c9772e" stroke-width="3" stroke-linejoin="round" />` +
  `<path d="M26 28 L28 16 L38 26 Z M74 28 L72 16 L62 26 Z" fill="#ffc9c9" />` +
  `<ellipse cx="50" cy="52" rx="34" ry="30" fill="#f2a65a" stroke="#c9772e" stroke-width="3" />` +
  `<circle cx="38" cy="48" r="4.5" fill="#3b2a1c" /><circle cx="62" cy="48" r="4.5" fill="#3b2a1c" /><circle cx="39.6" cy="46.4" r="1.5" fill="#fff" /><circle cx="63.6" cy="46.4" r="1.5" fill="#fff" />` +
  `<path d="M46 56 h8 l-4 4 z" fill="#e5586b" /><path d="M50 60 q-6 7 -12 2 M50 60 q6 7 12 2" fill="none" stroke="#3b2a1c" stroke-width="2.2" stroke-linecap="round" />` +
  `<path d="M24 56 l-14 -3 M24 61 l-14 3 M76 56 l14 -3 M76 61 l14 3" stroke="#c9772e" stroke-width="2" stroke-linecap="round" />`;

/** アプリアイコン: 猫の頭の上に 馬のひづめ形の磁石、まわりに鉄のたま */
export function iconSvg(): string {
  return (
    `<rect width="100" height="100" fill="#f6f5ef" />` +
    `<g transform="translate(14 30) scale(.72)">${catFace()}</g>` +
    `<path d="M32 38 V18 a18 18 0 0 1 36 0 V38" fill="none" stroke="#8e2535" stroke-width="15" transform="translate(0 2)" />` +
    `<path d="M32 38 V18 a18 18 0 0 1 36 0 V38" fill="none" stroke="${RED}" stroke-width="13" />` +
    `<rect x="24.5" y="30" width="15" height="9" fill="#f4f4f8" stroke="#8e2535" stroke-width="2" /><rect x="60.5" y="30" width="15" height="9" fill="#f4f4f8" stroke="#8e2535" stroke-width="2" />` +
    `<circle cx="14" cy="84" r="8" fill="#b7bdc9" stroke="#6b7384" stroke-width="2" /><circle cx="86" cy="84" r="8" fill="#b7bdc9" stroke="#6b7384" stroke-width="2" /><circle cx="86" cy="18" r="6" fill="#b7bdc9" stroke="#6b7384" stroke-width="2" />`
  );
}

/** ホームの絵: 鉄のたまが 磁石に ひきよせられて、おさらへ（CSS で動かす） */
export function heroHtml(): string {
  return (
    `<div class="hero" role="img" aria-label="磁石が 鉄のたまを ひきよせる絵">` +
    `<div class="hero-floor"></div>` +
    `<div class="hero-mag">${magnetSvg(1)}</div>` +
    `<div class="hero-b hero-b1">${ballSvg(0)}</div><div class="hero-b hero-b2">${ballSvg(2)}</div><div class="hero-b hero-b3">${ballSvg(1)}</div>` +
    `<div class="hero-bowl">${bowlSvg(1)}</div>` +
    `</div>`
  );
}
