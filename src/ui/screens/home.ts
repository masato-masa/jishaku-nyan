import { heroHtml } from '../art.ts';
import { ALL_LEVELS } from '../../levels.ts';
import { iconGear, iconHelp } from '../icons.ts';
import { openDevSheet, openHelpSheet, openSettingsSheet } from '../sheets.ts';
import type { Deps } from '../types.ts';

export function renderHome(root: HTMLElement, deps: Deps): () => void {
  const { store } = deps;
  const draw = (): void => {
    const total = store.total();
    const nextNo = ALL_LEVELS.findIndex((l) => l.id === store.firstUncleared()) + 1;
    root.innerHTML = `
      <div class="app app-home home-screen">
        <div class="home-top">
          <button class="icon-btn help-btn" type="button" aria-label="遊び方">${iconHelp()}</button>
          <button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button>
        </div>
        <div class="home">
          <div class="home-hero">${heroHtml()}</div>
          <h1 class="home-title">じしゃくにゃん</h1>
          <div class="home-buttons">
            <button class="home-btn primary resume-btn" type="button">${total > 0 ? `続きから<span class="home-btn-sub">ステージ ${nextNo}</span>` : '始める'}</button>
            <button class="home-btn select-btn" type="button">ステージを選ぶ</button>
          </div>
        </div>
        <button class="dev-pill" type="button">テスト用</button>
      </div>`;
  };
  draw();
  const onClick = (ev: Event): void => {
    const t = ev.target as HTMLElement;
    if (t.closest('.resume-btn')) deps.go({ screen: 'play', levelId: store.firstUncleared() });
    else if (t.closest('.select-btn')) deps.go({ screen: 'select' });
    else if (t.closest('.help-btn')) openHelpSheet();
    else if (t.closest('.settings-btn')) openSettingsSheet();
    else if (t.closest('.dev-pill')) openDevSheet(store, draw);
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}
