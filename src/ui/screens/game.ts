import { getLevel, nextLevelId, ALL_LEVELS } from '../../levels.ts';
import { GONE, compile, isSolved, press, ballsLeft, type Trace } from '../../logic.ts';
import { Table } from '../../table.ts';
import { artUrl, ballSvg, bowlSvg, iceSvg, magnetSvg, wallSvg } from '../art.ts';
import { iconBack, iconGear, iconHelp, iconHint, iconPaw, iconReset, iconUndo } from '../icons.ts';
import { openHelpSheet, openSettingsSheet } from '../sheets.ts';
import { sfx } from '../sfx.ts';
import type { Deps } from '../types.ts';


/** 画面の見出し用: 全ステージを通した番号（1 始まり） */
const stageNo = (id: string): number => ALL_LEVELS.findIndex((l) => l.id === id) + 1;
/** 難易度の肉球（1〜5）。面はワールド順に難しくなるので、40 面を 8 面ごとに 1 段（にゃんどくと同じ表示） */
const bandOf = (id: string): number => Math.min(5, Math.max(1, Math.ceil(stageNo(id) / 8)));
const reduced = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const MAX_T = 96; // 1 マスの最大（px）
const MIN_T = 44; // 1 マスの最小（これより小さくしない）
const SPRING_K = 240; // バネの強さ（マス単位）
const SPRING_Z = 0.72; // 減衰（1 未満で少し行き過ぎて戻る）

interface Snap {
  state: Uint8Array;
}

export function renderGame(root: HTMLElement, levelId: string, deps: Deps): () => void {
  const def = getLevel(levelId);
  if (!def) {
    deps.go({ screen: 'home' });
    return () => {};
  }
  const level = def;
  const C = compile(level);
  const { rows, cols, n, P } = C;
  const next = nextLevelId(level.id);
  const noMotion = reduced();

  // ---- 状態 ----
  let snaps: Snap[] = [{ state: C.start }];
  let moves: number[] = [];
  let stash: { snaps: Snap[]; moves: number[] } | null = null; // やりなおしを取り消す用
  let cleared = false;
  let disposed = false;
  let sel = -1; // えらんでいる磁石
  let hintMove = -1;
  let hintTimer = 0;
  let noteTimer = 0;
  let overlayTimer = 0;
  const timers = new Set<number>();
  let raf = 0;
  let t = 60; // 1 マスの大きさ（px）
  const table = new Table(level);
  const cur = (): Uint8Array => snaps[snaps.length - 1]!.state;
  const later = (fn: () => void, ms: number): void => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
  };

  // ---- DOM ----
  root.innerHTML = `
    <div class="app game-screen">
      <header class="header">
        <div class="header-row">
          <div class="header-left"><button class="icon-btn back-btn" type="button" aria-label="戻る">${iconBack()}</button></div>
          <h1 class="title">ステージ ${stageNo(level.id)}</h1>
          <div class="header-actions">
            <button class="icon-btn help-btn" type="button" aria-label="遊びかた">${iconHelp()}</button>
            <button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button>
          </div>
        </div>
        <div class="status-bar">
          <span class="stat"><span class="stat-label">手数</span><span class="stat-num moves">0</span><span class="stat-label">/ 目安 ${level.par}</span></span>
          <span class="stat"><span class="stat-label">残り</span><span class="stat-num left">0</span><span class="stat-label">こ</span></span>
          <span class="stat" aria-label="難易度 ${bandOf(level.id)} / 5"><span class="stat-label">難易度</span><span class="difficulty-paws">${[1, 2, 3, 4, 5].map((i) => iconPaw(i <= bandOf(level.id))).join('')}</span></span>
        </div>
      </header>
      <div class="board-wrap"><div class="stage"><div class="board" role="group" aria-label="鉄の駒の盤。磁石をタップして選び、もう一度タップで引きよせる・弾く"></div></div></div>
      <p class="msg" aria-live="polite"></p>
      <p class="sr-only" aria-live="polite"></p>
      <footer class="footer tools">
        <button class="tool undo-btn" type="button" aria-label="一つ戻す" disabled>${iconUndo()}</button>
        <button class="tool retry-btn" type="button" aria-label="やり直し">${iconReset()}</button>
        <button class="tool hint-btn" type="button" aria-label="ヒント">${iconHint()}</button>
      </footer>
      <div class="overlay game-message" hidden>
        <div class="sheet message-card">
          <div class="clear-cats" aria-hidden="true"><img class="cc-cat" src="${artUrl('cat-magnet')}" alt="" draggable="false" /></div>
          <p class="message-title">クリア！</p>
          <p class="message-sub"></p>
          <div class="message-buttons">
            <button class="sheet-btn next-btn" type="button">次へ</button>
            <button class="sheet-link home-btn2" type="button">ホームへ</button>
          </div>
        </div>
      </div>
    </div>`;
  const q = <T extends HTMLElement>(s: string): T => root.querySelector<T>(s)!;
  const wrap = q('.board-wrap');
  const stage = q('.stage');
  const board = q('.board');
  const msgEl = q('.msg');
  const srEl = q('.sr-only');
  const undoBtn = q<HTMLButtonElement>('.undo-btn');
  if (!next) q('.next-btn').setAttribute('hidden', '');

  // ゆか・かべ・おさら・かためた磁石（動かない）
  const statics: { el: HTMLElement; cell: number }[] = [];
  const addStatic = (cell: number, cls: string, html: string, tag = 'div'): HTMLElement => {
    const el = document.createElement(tag);
    el.className = cls;
    el.innerHTML = `<span class="pi">${html}</span>`;
    board.appendChild(el);
    statics.push({ el, cell });
    return el;
  };
  const poleName = (p: number): string => (p === 1 ? 'N 極' : 'S 極');
  for (let i = 0; i < n; i++) {
    if (C.wall[i]) addStatic(i, 'obj wall', wallSvg());
    else if (C.bowl[i]) addStatic(i, `obj bowl k${C.bowl[i]}`, bowlSvg(C.bowl[i] as 1 | 2 | 3));
  }
  // こおり
  const iceEls: HTMLElement[] = [];
  C.iceCell.forEach((cell) => {
    const el = addStatic(cell, 'obj ice', iceSvg());
    iceEls.push(el);
  });
  // 磁石のボタン
  const magEls: HTMLElement[] = new Array(C.magnets.length);
  C.magnets.forEach((m, mi) => {
    if (m.piece >= 0) return; // うごく磁石は 駒として作る
    const el = addStatic(m.cell, `obj mag${m.strong ? ' strong' : ''}`, magnetSvg(m.pole, m.strong), 'button');
    el.dataset.mi = String(mi);
    const r = Math.floor(m.cell / cols) + 1;
    const c = (m.cell % cols) + 1;
    el.setAttribute('aria-label', `${r} 行 ${c} 列の ${m.strong ? '強い' : poleName(m.pole)}磁石`);
    (el as HTMLButtonElement).type = 'button';
    magEls[mi] = el;
  });

  // 駒（鉄・うごく磁石）
  const pieceEls: HTMLElement[] = [];
  const magOfPiece = new Map<number, number>();
  C.magnets.forEach((m, mi) => {
    if (m.piece >= 0) magOfPiece.set(m.piece, mi);
  });
  for (let k = 0; k < P; k++) {
    const pc = C.pieces[k]!;
    const mi = magOfPiece.get(k);
    const el = document.createElement(pc.ball ? 'div' : 'button');
    el.className = `piece ${pc.ball ? 'ball p' + pc.pole : 'mag movable'}`;
    el.innerHTML = `<span class="pi">${pc.ball ? ballSvg(pc.pole) : magnetSvg(pc.pole as 1 | 2, false, true)}</span>`;
    if (!pc.ball) {
      (el as HTMLButtonElement).type = 'button';
      el.dataset.mi = String(mi);
      el.setAttribute('aria-label', `動く ${poleName(pc.pole)}磁石`);
      magEls[mi!] = el;
    }
    board.appendChild(el);
    pieceEls.push(el);
  }
  const ghosts = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  ghosts.setAttribute('class', 'ghosts');
  ghosts.setAttribute('aria-hidden', 'true');
  board.appendChild(ghosts);

  // ---- レイアウト（盤の大きさは JS が決める。操作では 1px も動かない）----
  const layout = (): void => {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    t = Math.max(MIN_T, Math.min(MAX_T, Math.floor(Math.min(w / cols, h / rows))));
    stage.style.width = `${cols * t}px`;
    stage.style.height = `${rows * t}px`;
    board.style.width = `${cols * t}px`;
    board.style.height = `${rows * t}px`;
    board.style.setProperty('--t', `${t}px`);
    for (const s of statics) {
      s.el.style.width = s.el.style.height = `${t}px`;
      s.el.style.transform = `translate(${(s.cell % cols) * t}px, ${Math.floor(s.cell / cols) * t}px)`;
    }
    for (const el of pieceEls) el.style.width = el.style.height = `${t}px`;
    ghosts.setAttribute('width', String(cols * t));
    ghosts.setAttribute('height', String(rows * t));
    ghosts.setAttribute('viewBox', `0 0 ${cols * t} ${rows * t}`);
    renderPose();
    drawGhosts();
  };

  // ---- 駒の見た目（位置はマス単位。バネで動く）----
  const px = new Float64Array(P);
  const py = new Float64Array(P);
  const vx = new Float64Array(P);
  const vy = new Float64Array(P);
  const tx = new Float64Array(P);
  const ty = new Float64Array(P);
  const gone: boolean[] = new Array(P).fill(false);
  const shown: boolean[] = new Array(P).fill(false); // おさらに入って 消えた状態を 見せているか
  const dropCell = new Int32Array(P).fill(-1);
  const moving = (k: number): boolean => Math.abs(px[k]! - tx[k]!) > 0.002 || Math.abs(py[k]! - ty[k]!) > 0.002 || Math.abs(vx[k]!) > 0.01 || Math.abs(vy[k]!) > 0.01;
  const renderPiece = (k: number): void => {
    pieceEls[k]!.style.transform = `translate(${(px[k]! * t).toFixed(2)}px, ${(py[k]! * t).toFixed(2)}px)`;
  };
  const renderPose = (): void => {
    for (let k = 0; k < P; k++) renderPiece(k);
  };
  const setShown = (k: number, hidden: boolean): void => {
    if (shown[k] === hidden) return;
    shown[k] = hidden;
    pieceEls[k]!.classList.toggle('dropped', hidden);
  };
  const cellOf = (k: number, s: Uint8Array): number => (s[k] === GONE ? dropCell[k]! : s[k]!);
  /** 状態 s へ 見た目を合わせる。snap = 動かさず その場で */
  const retarget = (s: Uint8Array, snap = false): void => {
    for (let k = 0; k < P; k++) {
      const cell = cellOf(k, s);
      if (cell < 0) {
        // おさらに入った場所が分からない（読みこみ直し）: 盤の外へ隠す
        gone[k] = true;
        setShown(k, true);
        continue;
      }
      gone[k] = s[k] === GONE;
      tx[k] = cell % cols;
      ty[k] = Math.floor(cell / cols);
      if (!gone[k]) setShown(k, false);
      if (snap || noMotion) {
        px[k] = tx[k]!;
        py[k] = ty[k]!;
        vx[k] = vy[k] = 0;
        if (gone[k]) setShown(k, true);
        renderPiece(k);
      }
    }
    for (let i = 0; i < C.nIce; i++) iceEls[i]!.classList.toggle('broken', s[P + i] === 0);
    if (!snap && !noMotion) kick();
  };
  const frame = (now: number): void => {
    raf = 0;
    if (disposed) return;
    const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000));
    last = now;
    const c = 2 * SPRING_Z * Math.sqrt(SPRING_K);
    let busy = false;
    const steps = 2;
    const h = dt / steps;
    for (let k = 0; k < P; k++) {
      if (!moving(k)) {
        if (px[k] !== tx[k] || py[k] !== ty[k]) {
          px[k] = tx[k]!;
          py[k] = ty[k]!;
          vx[k] = vy[k] = 0;
          renderPiece(k);
        }
        if (gone[k]) setShown(k, true);
        continue;
      }
      busy = true;
      for (let s = 0; s < steps; s++) {
        vx[k]! += (-SPRING_K * (px[k]! - tx[k]!) - c * vx[k]!) * h;
        vy[k]! += (-SPRING_K * (py[k]! - ty[k]!) - c * vy[k]!) * h;
        px[k]! += vx[k]! * h;
        py[k]! += vy[k]! * h;
      }
      renderPiece(k);
      if (gone[k] && Math.hypot(px[k]! - tx[k]!, py[k]! - ty[k]!) < 0.3) setShown(k, true);
    }
    if (busy) raf = requestAnimationFrame(frame);
  };
  let last = 0;
  const kick = (): void => {
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };

  // ---- 予告（えらんだ磁石を おしたら どうなるか）----
  const SVGNS = 'http://www.w3.org/2000/svg';
  const centre = (cell: number): [number, number] => [((cell % cols) + 0.5) * t, (Math.floor(cell / cols) + 0.5) * t];
  const tr: Trace = { moved: [], iceBroken: [], hit: 0 };
  const drawGhosts = (): void => {
    ghosts.replaceChildren();
    if (sel < 0) return;
    const s = cur();
    const ns = press(C, s, sel, tr);
    if (!ns) return;
    const mk = (tag: string, attrs: Record<string, string>): SVGElement => {
      const e = document.createElementNS(SVGNS, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      ghosts.appendChild(e);
      return e;
    };
    for (const m of tr.moved) {
      const [x0, y0] = centre(m.from);
      const [x1, y1] = centre(m.to);
      const len = Math.hypot(x1 - x0, y1 - y0);
      const col = m.attract ? '#7a5cd6' : '#e07a1f';
      const r = t * 0.32;
      if (len > 0.1) {
        const ux = (x1 - x0) / len;
        const uy = (y1 - y0) / len;
        const sx = x0 + ux * t * 0.34;
        const sy = y0 + uy * t * 0.34;
        const ex = x1 - ux * (r + 2);
        const ey = y1 - uy * (r + 2);
        if ((ex - sx) * ux + (ey - sy) * uy > 2) {
          // 引きよせ = 実線、はじく = あらい破線（色だけに頼らない）
          mk('line', { x1: String(sx), y1: String(sy), x2: String(ex), y2: String(ey), stroke: col, 'stroke-width': m.attract ? '4' : '3.5', 'stroke-dasharray': m.attract ? '' : '9 6', 'stroke-linecap': 'round', opacity: '.9' });
          const hx = ex;
          const hy = ey;
          const a = 6;
          mk('polygon', { points: `${hx + ux * 4},${hy + uy * 4} ${hx - ux * a - uy * a},${hy - uy * a + ux * a} ${hx - ux * a + uy * a},${hy - uy * a - ux * a}`, fill: col, opacity: '.85' });
        }
      }
      const pc = C.pieces[m.k]!;
      if (pc.pole === 2 || !pc.ball) mk('rect', { x: String(x1 - r), y: String(y1 - r), width: String(r * 2), height: String(r * 2), rx: '7', fill: 'rgba(255,255,255,.35)', stroke: col, 'stroke-width': '3', 'stroke-dasharray': m.dropped || m.attract ? '' : '5 4' });
      else mk('circle', { cx: String(x1), cy: String(y1), r: String(r), fill: 'rgba(255,255,255,.35)', stroke: col, 'stroke-width': '3', 'stroke-dasharray': m.dropped || m.attract ? '' : '5 4' });
      if (m.dropped) {
        const e = mk('text', { x: String(x1), y: String(y1 + t * 0.12), 'text-anchor': 'middle', 'font-size': String(t * 0.34), 'font-weight': '800', fill: col });
        e.textContent = '✓';
      }
    }
    for (const ii of tr.iceBroken) {
      const [x, y] = centre(C.iceCell[ii]!);
      mk('rect', { x: String(x - t * 0.46), y: String(y - t * 0.46), width: String(t * 0.92), height: String(t * 0.92), rx: '10', fill: 'none', stroke: '#e07a1f', 'stroke-width': '3', 'stroke-dasharray': '5 4' });
      const e = mk('text', { x: String(x), y: String(y + t * 0.14), 'text-anchor': 'middle', 'font-size': String(t * 0.4), 'font-weight': '800', fill: '#e07a1f' });
      e.textContent = '✕';
    }
  };
  const preview = (mi: number): { pulls: number; pushes: number; drops: number; ice: number } | null => {
    const ns = press(C, cur(), mi, tr);
    if (!ns) return null;
    return {
      pulls: tr.moved.filter((m) => m.attract).length,
      pushes: tr.moved.filter((m) => !m.attract).length,
      drops: tr.moved.filter((m) => m.dropped).length,
      ice: tr.iceBroken.length,
    };
  };

  // ---- 表示 ----
  const refresh = (): void => {
    q('.moves').textContent = String(moves.length);
    q('.left').textContent = String(ballsLeft(C, cur()));
    undoBtn.disabled = (moves.length === 0 && !stash) || cleared;
  };
  // 盤の下には、操作に応じた知らせ（選んだ磁石の予告・詰み）だけを出す。面の説明・手筋の一言は出さない（2026-12-08 ユーザー指定）
  const baseMsg = (): string => '';
  const setMsg = (text: string, note = false, ms = 0): void => {
    window.clearTimeout(noteTimer);
    msgEl.textContent = text;
    msgEl.classList.toggle('note', note);
    if (ms) noteTimer = window.setTimeout(() => setMsg(selMsg() || baseMsg()), ms);
  };
  const selMsg = (): string => {
    if (sel < 0) return '';
    const p = preview(sel);
    if (!p) return 'この磁石ではいまなにも動かないよ';
    const parts: string[] = [];
    if (p.pulls) parts.push(`引き寄せる ${p.pulls}こ`);
    if (p.pushes) parts.push(`弾く ${p.pushes}こ`);
    if (p.ice) parts.push('氷がわれる');
    if (p.drops) parts.push(`おさらへ ${p.drops}こ`);
    return `${parts.join('・')} ― もう一度タップできめる`;
  };
  const select = (mi: number): void => {
    if (sel >= 0) magEls[sel]?.classList.remove('sel');
    sel = mi;
    if (mi >= 0) magEls[mi]?.classList.add('sel');
    drawGhosts();
    setMsg(selMsg() || baseMsg());
  };
  const persist = (): void => {
    if (cleared) return;
    if (moves.length === 0) deps.store.dropSave(level.id);
    else deps.store.setProgress(level.id, { h: moves.slice() });
  };
  const clearHint = (): void => {
    window.clearTimeout(hintTimer);
    undoBtn.classList.remove('hint');
    if (hintMove >= 0) magEls[hintMove]?.classList.remove('hint');
    hintMove = -1;
  };
  let stuckShown = false;
  const checkDead = (announce: boolean): void => {
    if (cleared || !table.ready) return;
    const d = table.distOf(cur());
    const dead = d === -1;
    undoBtn.classList.toggle('hint', dead);
    if (dead) {
      if (!stuckShown || announce) {
        sfx.stuck();
        setMsg('もう全部は揃えられないよ。「一つ戻す」か「やり直し」をおそう', true);
      }
      stuckShown = true;
    } else {
      if (stuckShown) setMsg(selMsg() || baseMsg());
      stuckShown = false;
    }
  };
  void table.done.then(() => {
    if (!disposed) checkDead(false);
  });

  // ---- 手を打つ ----
  const win = (): void => {
    cleared = true;
    clearHint();
    select(-1);
    window.clearTimeout(noteTimer);
    setMsg('');
    deps.store.record(level.id, moves.length, level.par);
    refresh();
    board.classList.add('solved');
    root.classList.add('is-cleared');
    later(() => sfx.clear(), noMotion ? 0 : 450);
    if (!noMotion) {
      for (let i = 0; i < 16; i++) {
        const sp = document.createElement('i');
        sp.className = 'spark';
        sp.style.left = `${8 + Math.random() * 84}%`;
        sp.style.top = `${8 + Math.random() * 84}%`;
        sp.style.animationDelay = `${0.4 + Math.random() * 0.5}s`;
        sp.textContent = '✦';
        board.appendChild(sp);
      }
    }
    srEl.textContent = '全部はいった！';
    overlayTimer = window.setTimeout(() => {
      if (disposed) return;
      q('.message-sub').textContent = `ステージ ${stageNo(level.id)} 突破 · ${moves.length} 手（目安 ${level.par} 手）`;
      q('.game-message').hidden = false;
    }, noMotion ? 300 : 1300);
  };

  const commit = (mi: number): boolean => {
    if (cleared) return false;
    const before = cur();
    const ns = press(C, before, mi, tr);
    if (!ns) return false;
    clearHint();
    // おさらに入った駒の行き先（見た目用）・音
    const dropsAt: number[] = [];
    let pulled = false;
    let pushed = false;
    for (const m of tr.moved) {
      if (m.attract) pulled = true;
      else pushed = true;
      if (m.dropped) {
        dropCell[m.k] = m.to;
        dropsAt.push(Math.hypot(((m.to % cols) - (m.from % cols)), Math.floor(m.to / cols) - Math.floor(m.from / cols)));
      }
    }
    const hadIce = tr.iceBroken.length;
    snaps.push({ state: ns });
    moves.push(mi);
    stash = null;
    retarget(ns);
    // 動く磁石を おしたとき、その磁石の見た目も ぱっと光らせる
    const mel = magEls[mi];
    if (mel && !noMotion) {
      mel.classList.remove('pressed');
      void mel.offsetWidth;
      mel.classList.add('pressed');
    }
    if (pulled) sfx.pull();
    if (pushed) sfx.push();
    dropsAt.forEach((d, i) => later(() => sfx.drop(i + 1), noMotion ? 0 : 140 + d * 70));
    if (hadIce) later(() => sfx.ice(), noMotion ? 0 : 160);
    select(-1);
    refresh();
    persist();
    setMsg(baseMsg());
    if (isSolved(C, ns)) win();
    else checkDead(true);
    return true;
  };

  const undo = (): void => {
    if (cleared) return;
    clearHint();
    select(-1);
    if (moves.length === 0) {
      if (!stash) return;
      snaps = stash.snaps;
      moves = stash.moves;
      stash = null;
    } else {
      snaps.pop();
      moves.pop();
    }
    sfx.back();
    retarget(cur());
    refresh();
    persist();
    stuckShown = false;
    setMsg(baseMsg());
    checkDead(false);
  };
  const retry = (): void => {
    if (cleared) return;
    clearHint();
    select(-1);
    if (moves.length === 0) return;
    stash = { snaps, moves };
    snaps = [snaps[0]!];
    moves = [];
    sfx.back();
    retarget(cur());
    refresh();
    persist();
    stuckShown = false;
    setMsg(baseMsg());
    checkDead(false);
  };

  const hint = async (): Promise<void> => {
    if (cleared) return;
    clearHint();
    sfx.hint();
    if (!table.ready) {
      setMsg('考え中…');
      await table.done;
    }
    if (disposed || cleared) return;
    const d = table.distOf(cur());
    if (d === -1) {
      setMsg('もう揃えられないよ。「一つ戻す」か「やり直し」をおそう', true, 4200);
      undoBtn.classList.add('hint');
      return;
    }
    const mi = table.best(cur());
    if (mi < 0) return;
    hintMove = mi;
    magEls[mi]?.classList.add('hint');
    select(mi);
    setMsg(`この磁石を押すといいよ（もう一度タップできめる）`, true);
    window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(clearHint, 7000);
  };

  // ---- 入力 ----
  const onClick = (ev: Event): void => {
    const el = ev.target as HTMLElement;
    const b = el.closest<HTMLElement>('[data-mi]');
    if (b && !cleared) {
      const mi = Number(b.dataset.mi);
      if (sel === mi) {
        if (!commit(mi)) {
          sfx.miss();
          b.classList.remove('shake');
          void b.offsetWidth;
          b.classList.add('shake');
          setMsg('この磁石ではなにも動かないよ', true, 1800);
        }
      } else {
        sfx.select();
        select(mi);
      }
      return;
    }
    if (el.closest('.back-btn')) deps.go({ screen: 'select' });
    else if (el.closest('.help-btn')) openHelpSheet();
    else if (el.closest('.settings-btn')) openSettingsSheet();
    else if (el.closest('.undo-btn')) undo();
    else if (el.closest('.retry-btn')) retry();
    else if (el.closest('.hint-btn')) void hint();
    else if (el.closest('.next-btn') && next) deps.go({ screen: 'play', levelId: next });
    else if (el.closest('.home-btn2')) deps.go({ screen: 'home' });
    else if (sel >= 0 && !el.closest('.footer, .overlay, .header, .sheet')) select(-1);
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape' && sel >= 0) select(-1);
  };
  window.addEventListener('keydown', onKey);
  root.addEventListener('click', onClick);
  const ro = new ResizeObserver(() => layout());
  ro.observe(wrap);
  window.addEventListener('orientationchange', layout);

  // ---- 開始 ----
  // 途中のようすがあれば、押した磁石を順に かけて戻す
  const saved = deps.store.progress(level.id);
  if (saved) {
    let s = C.start;
    const done: number[] = [];
    const snapList: Snap[] = [{ state: s }];
    for (const mi of saved.h) {
      if (mi < 0 || mi >= C.magnets.length) break;
      const ns = press(C, s, mi, tr);
      if (!ns) break;
      for (const m of tr.moved) if (m.dropped) dropCell[m.k] = m.to;
      s = ns;
      done.push(mi);
      snapList.push({ state: s });
    }
    if (!isSolved(C, s) && done.length) {
      snaps = snapList;
      moves = done;
    }
  }
  // 見た目の位置をはじめの状態へ（途中から始めるときも 1 度で合わせる）
  for (let k = 0; k < P; k++) {
    const cell = cur()[k] === GONE ? dropCell[k]! : cur()[k]!;
    px[k] = tx[k] = cell < 0 ? 0 : cell % cols;
    py[k] = ty[k] = cell < 0 ? 0 : Math.floor(cell / cols);
  }
  layout();
  retarget(cur(), true);
  refresh();
  setMsg(baseMsg());

  return () => {
    disposed = true;
    window.clearTimeout(hintTimer);
    window.clearTimeout(noteTimer);
    window.clearTimeout(overlayTimer);
    for (const id of timers) window.clearTimeout(id);
    cancelAnimationFrame(raf);
    ro.disconnect();
    window.removeEventListener('orientationchange', layout);
    root.removeEventListener('click', onClick);
    window.removeEventListener('keydown', onKey);
    table.dispose();
  };
}
