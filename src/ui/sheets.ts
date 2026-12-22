// 遊びかた・設定・開発者メニュー。素の DOM で、開くときに作って body に足し、閉じるときに外す。
// 出入りはにゃんどくと同じバネ（下から少し持ち上がって止まる）。
import { artUrl } from './art.ts';
import { isBgmOn, isOn, setBgmOn, setOn, sfx } from './sfx.ts';
import type { Progress } from './storage.ts';

function openSheet(body: string, wire?: (root: HTMLElement, close: () => void) => void): void {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `<div class="sheet">${body}</div>`;
  document.body.appendChild(overlay);
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const card = overlay.firstElementChild as HTMLElement;
  if (!calm && overlay.animate) {
    overlay.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
    card.animate([{ transform: 'translateY(18px) scale(0.92)' }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.15)' });
  }
  let closing = false;
  const close = (): void => {
    if (closing) return;
    closing = true;
    document.removeEventListener('keydown', onKey);
    sfx.back();
    overlay.style.pointerEvents = 'none'; // 閉じる途中で下のボタンを押させない
    if (calm || !overlay.animate) overlay.remove();
    else overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140 }).finished.then(() => overlay.remove());
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (t === overlay || t.closest('.sheet-close')) close();
  });
  wire?.(overlay, close);
}

const pic = (name: string, label: string): string =>
  `<div class="lg-cell"><img class="lg-pic" src="${artUrl(name)}" alt="" draggable="false" /><span class="lg-name">${label}</span></div>`;

export function openHelpSheet(): void {
  openSheet(
    `<h2 class="sheet-title">遊び方</h2>
     <ul class="help-list">
       <li>磁石を押すと、上下左右の線でいちばん手前の鉄が動きます。</li>
       <li>色ちがいの極と灰色の鉄は引き寄せられ、同じ極ははじかれます。</li>
       <li>金色の磁石は、並んだ鉄をまとめて引き寄せます。</li>
       <li>鉄を全部、猫のおさらに入れたらクリアです。</li>
     </ul>
     <div class="legend">${pic('magnet-n', 'N の磁石')}${pic('ball', '鉄')}${pic('bowl', 'おさら')}${pic('ice', '氷（割れる）')}${pic('wall', 'かべ')}${pic('magnet-strong', '強い磁石')}</div>
     <h3 class="help-sub">操作</h3>
     <ul class="help-list"><li>磁石をタップで選ぶと、行き先が出ます。もう一度タップで動かします。</li></ul>
     <button class="sheet-btn sheet-close" type="button">閉じる</button>`,
  );
}

export function openSettingsSheet(): void {
  openSheet(
    `<h2 class="sheet-title">設定</h2>
     <div class="sheet-row static">
       <span>効果音</span>
       <button class="switch mute-toggle" type="button" role="switch" aria-checked="${isOn()}" aria-label="効果音の入切"></button>
     </div>
     <div class="sheet-row static">
       <span>BGM</span>
       <button class="switch bgm-toggle" type="button" role="switch" aria-checked="${isBgmOn()}" aria-label="BGM の入切"></button>
     </div>
     <button class="sheet-btn sheet-close" type="button">閉じる</button>`,
    (root) => {
      const t = root.querySelector<HTMLButtonElement>('.mute-toggle')!;
      t.addEventListener('click', () => {
        const next = !isOn();
        setOn(next);
        t.setAttribute('aria-checked', String(next));
      });
      const b = root.querySelector<HTMLButtonElement>('.bgm-toggle')!;
      b.addEventListener('click', () => {
        const next = !isBgmOn();
        setBgmOn(next);
        b.setAttribute('aria-checked', String(next));
      });
    },
  );
}

export function openDevSheet(store: Progress, refresh: () => void): void {
  openSheet(
    `<h2 class="sheet-title">テストツール</h2>
     <p class="dev-note">本番では使わない、動作確認用のボタンです。</p>
     <button class="sheet-row unlock-all" type="button">全ステージ開放</button>
     <button class="sheet-row danger clear-all" type="button">記録を全部消す</button>
     <p class="dev-status"></p>
     <button class="sheet-link sheet-close" type="button">閉じる</button>`,
    (root) => {
      const status = root.querySelector<HTMLElement>('.dev-status')!;
      root.querySelector('.unlock-all')!.addEventListener('click', () => {
        store.unlockAll();
        status.textContent = '全ステージを開放しました。';
        refresh();
      });
      root.querySelector('.clear-all')!.addEventListener('click', () => {
        if (!window.confirm('記録を全部消しますか？')) return;
        store.clear();
        status.textContent = '記録を消しました。';
        refresh();
      });
    },
  );
}
