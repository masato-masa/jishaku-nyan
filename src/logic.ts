// じしゃくにゃん: 盤の規則。画面・探索・生成・監査がすべてここを使う。
//
// 盤の文字（面の定義 grid）
//   .  ゆか        #  いわ（こわれない かべ）      g  あな（鉄が 落ちる）
//   N S  かためた磁石（N 極・S 極）
//   n s  うごく磁石（N 極・S 極。ほかの磁石に引かれ・はじかれる）
//   p  N の鉄球    q  S の鉄箱
//   （2026-12-23 ユーザー指定で 極なしの鉄 o・こおり i・つよい磁石 K・しるしつきの おさら x y は なくした）
//
// 磁石を 1 回おすと（= 1 手）、その磁石から上下左右にのびる 4 本の直線について、
//   見える「動く駒」（鉄・うごく磁石）が ぜんぶ はんのうする。いわ・かためた磁石が あれば そこで見えなくなる（駒の向こうは見える）。
//   はんのう: ちがう極は ひきよせられ（磁石のとなりか 手前の駒のとなりまで すべる）、
//             おなじ極は はじかれる（いわ・駒・磁石・盤のふちに ぶつかるまで すべる）。
//   1 本の線の中では、はじかれる駒を 遠いほうから、そのあと ひきよせられる駒を 近いほうから 動かす（列が まとまって動く）。
//   鉄が あなの上を通る（止まる）と おちて 消える。
//   ぜんぶの鉄が あなに 入ったらクリア。

export interface LevelDef {
  id: string; // "1-1" 〜 "8-5"
  rows: number;
  cols: number;
  grid: string[];
  par: number;
  /** 面を作った種（gen-levels の candidate(world, seed) で同じ盤に戻る） */
  seed: number;
  /** 手筋の印（learn 1 面目 / setup 段取り / trap 詰みの罠 / narrow 最短手順が少ない） */
  tags?: string[];
}

export const GONE = 255;
export const DR = [-1, 1, 0, 0];
export const DC = [0, 0, -1, 1];

export interface PieceDef {
  ball: boolean; // true = 鉄（おさらに入る） / false = うごく磁石
  pole: 0 | 1 | 2; // 0 極なし 1 N 2 S
}
export interface MagnetDef {
  /** かためた磁石のマス（うごく磁石は -1） */
  cell: number;
  /** うごく磁石の駒番号（かためた磁石は -1） */
  piece: number;
  pole: 1 | 2;
  strong: boolean;
}

export interface Compiled {
  rows: number;
  cols: number;
  n: number;
  /** 動く駒の数（鉄 → うごく磁石の順） */
  P: number;
  nBalls: number;
  nIce: number;
  wall: Uint8Array;
  /** 0 なし 1 どれでも 2 N 3 S */
  bowl: Uint8Array;
  iceCell: number[];
  iceAt: Int8Array;
  fixedCells: number[];
  pieces: PieceDef[];
  magnets: MagnetDef[];
  /** はじめの状態: [駒の位置 × P, こおりの有無 × nIce] */
  start: Uint8Array;
}

export function compile(def: LevelDef): Compiled {
  const { rows, cols, grid } = def;
  const n = rows * cols;
  const wall = new Uint8Array(n);
  const bowl = new Uint8Array(n);
  const iceAt = new Int8Array(n).fill(-1);
  const iceCell: number[] = [];
  const fixedCells: number[] = [];
  const balls: { cell: number; pole: 0 | 1 | 2 }[] = [];
  const mags: { cell: number; pole: 1 | 2 }[] = [];
  const magnets: MagnetDef[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const ch = grid[r]![c]!;
      const i = r * cols + c;
      switch (ch) {
        case '#':
          wall[i] = 1;
          break;
        case 'g':
          bowl[i] = 1;
          break;
        case 'N':
        case 'S':
          fixedCells.push(i);
          magnets.push({ cell: i, piece: -1, pole: ch === 'S' ? 2 : 1, strong: false });
          break;
        case 'n':
        case 's':
          mags.push({ cell: i, pole: ch === 's' ? 2 : 1 });
          break;
        case 'p':
          balls.push({ cell: i, pole: 1 });
          break;
        case 'q':
          balls.push({ cell: i, pole: 2 });
          break;
        default:
          break;
      }
    }
  const pieces: PieceDef[] = [];
  const start: number[] = [];
  for (const b of balls) {
    pieces.push({ ball: true, pole: b.pole });
    start.push(b.cell);
  }
  for (const m of mags) {
    magnets.push({ cell: -1, piece: pieces.length, pole: m.pole, strong: false });
    pieces.push({ ball: false, pole: m.pole });
    start.push(m.cell);
  }
  // 磁石の番号は「盤の上から下・左から右」の順にそろえる（置き場所が変わっても番号が安定するように、はじめの位置で並べる）
  const startCell = (m: MagnetDef): number => (m.piece >= 0 ? start[m.piece]! : m.cell);
  magnets.sort((a, b) => startCell(a) - startCell(b));
  for (let k = 0; k < iceCell.length; k++) start.push(1);
  return {
    rows,
    cols,
    n,
    P: pieces.length,
    nBalls: balls.length,
    nIce: iceCell.length,
    wall,
    bowl,
    iceCell,
    iceAt,
    fixedCells,
    pieces,
    magnets,
    start: Uint8Array.from(start),
  };
}

export const keyOf = (s: Uint8Array): string => {
  let k = '';
  for (let i = 0; i < s.length; i++) k += String.fromCharCode(s[i]!);
  return k;
};
export const stateOfKey = (k: string): Uint8Array => {
  const s = new Uint8Array(k.length);
  for (let i = 0; i < k.length; i++) s[i] = k.charCodeAt(i);
  return s;
};

export function isSolved(C: Compiled, s: Uint8Array): boolean {
  for (let k = 0; k < C.nBalls; k++) if (s[k] !== GONE) return false;
  return true;
}
export const ballsLeft = (C: Compiled, s: Uint8Array): number => {
  let m = 0;
  for (let k = 0; k < C.nBalls; k++) if (s[k] !== GONE) m++;
  return m;
};

/** 極の組み合わせ: true = 引く（引きよせられる）、false = はじく */
export function attracts(mag: MagnetDef, piece: PieceDef): boolean {
  return piece.pole !== mag.pole;
}

/** 1 つの駒の動き（見せるため。ghost / アニメーション用） */
export interface Moved {
  k: number;
  from: number;
  /** 止まった（おさらに入った）マス */
  to: number;
  dropped: boolean;
  attract: boolean;
}
export interface Trace {
  moved: Moved[];
  /** われた こおりの番号 */
  iceBroken: number[];
  /** この手で見えた（はんのうした）駒の数 */
  hit: number;
}

/** おさらは この鉄を受けとるか */
const accepts = (bowl: number, _pole: number): boolean => bowl > 0;

/**
 * 磁石 mi をおす。状態が変わらなければ null。
 * 規則は このファイル冒頭の説明のとおり。監査では別の書き方（scripts/audit.ts の ref）と突き合わせる。
 */
export function press(C: Compiled, st: Uint8Array, mi: number, trace?: Trace): Uint8Array | null {
  const { rows, cols, n, P } = C;
  const mg = C.magnets[mi]!;
  const occ = new Int8Array(n); // 0 空 / -1 かたい / -2 こおり / k+1 駒 k
  for (let i = 0; i < n; i++) if (C.wall[i]) occ[i] = -1;
  for (const f of C.fixedCells) occ[f] = -1;
  for (let k = 0; k < C.nIce; k++) if (st[P + k]) occ[C.iceCell[k]!] = -2;
  for (let k = 0; k < P; k++) if (st[k] !== GONE) occ[st[k]!] = k + 1;
  const out = st.slice();
  const mcell = mg.piece >= 0 ? st[mg.piece]! : mg.cell;
  const mr = (mcell / cols) | 0;
  const mc = mcell % cols;
  if (trace) {
    trace.moved.length = 0;
    trace.iceBroken.length = 0;
    trace.hit = 0;
  }
  for (let d = 0; d < 4; d++) {
    const dr = DR[d]!;
    const dc = DC[d]!;
    const seen: number[] = [];
    let r = mr + dr;
    let c = mc + dc;
    while (r >= 0 && r < rows && c >= 0 && c < cols) {
      const o = occ[r * cols + c]!;
      if (o < 0) break;
      if (o > 0) seen.push(o - 1);
      r += dr;
      c += dc;
    }
    // はじかれる駒を 遠いほうから、そのあと ひきよせられる駒を 近いほうから
    const order = [...seen.filter((k) => !attracts(mg, C.pieces[k]!)).reverse(), ...seen.filter((k) => attracts(mg, C.pieces[k]!))];
    for (const k of order) {
      const pc = C.pieces[k]!;
      const att = attracts(mg, pc);
      const from = out[k]!;
      let cr = (from / cols) | 0;
      let cc = from % cols;
      let cur = from;
      let dropped = false;
      for (;;) {
        const nr = att ? cr - dr : cr + dr;
        const nc = att ? cc - dc : cc + dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) break;
        const ni = nr * cols + nc;
        if (att && ni === mcell) break;
        const o = occ[ni]!;
        if (o === 0) {
          occ[cur] = 0;
          cur = ni;
          cr = nr;
          cc = nc;
          if (pc.ball && accepts(C.bowl[ni]!, pc.pole)) {
            dropped = true;
            break;
          }
          occ[cur] = k + 1;
        } else {
          if (o === -2 && !att) {
            const ii = C.iceAt[ni]!;
            out[P + ii] = 0;
            occ[ni] = 0;
            trace?.iceBroken.push(ii);
          }
          break;
        }
      }
      if (trace) trace.hit++;
      if (dropped) {
        out[k] = GONE;
        trace?.moved.push({ k, from, to: cur, dropped: true, attract: att });
      } else if (cur !== from) {
        out[k] = cur;
        trace?.moved.push({ k, from, to: cur, dropped: false, attract: att });
      }
    }
  }
  for (let i = 0; i < out.length; i++) if (out[i] !== st[i]) return out;
  return null;
}

/** この手が 何を起こしたか（面の選別・「新要素を使う」の確認用） */
export interface Facts {
  drops: number;
  pulls: number;
  pushes: number;
  ice: number;
  magMoved: number;
  colorDrop: number;
  strongMulti: boolean;
}
export function factsOf(C: Compiled, st: Uint8Array, mi: number): Facts {
  const tr: Trace = { moved: [], iceBroken: [], hit: 0 };
  const ns = press(C, st, mi, tr);
  const f: Facts = { drops: 0, pulls: 0, pushes: 0, ice: tr.iceBroken.length, magMoved: 0, colorDrop: 0, strongMulti: false };
  if (!ns) return f;
  for (const m of tr.moved) {
    if (m.attract) f.pulls++;
    else f.pushes++;
    if (!C.pieces[m.k]!.ball) f.magMoved++;
    if (m.dropped) {
      f.drops++;
      if (C.bowl[m.to]! >= 2) f.colorDrop++;
    }
  }
  // 1 本の線で 2 つ以上 動いた（列が まとまって動いた）
  const lineOf = new Map<number, number>();
  const mc = C.magnets[mi]!.piece >= 0 ? st[C.magnets[mi]!.piece]! : C.magnets[mi]!.cell;
  for (const m of tr.moved) {
    const dr = Math.sign(Math.floor(m.from / C.cols) - Math.floor(mc / C.cols));
    const dc = Math.sign((m.from % C.cols) - (mc % C.cols));
    const key = dr * 3 + dc;
    lineOf.set(key, (lineOf.get(key) ?? 0) + 1);
  }
  for (const v of lineOf.values()) if (v >= 2) f.strongMulti = true;
  return f;
}

export const starsOf = (moves: number, par: number): 1 | 2 | 3 => (moves <= par ? 3 : moves <= Math.ceil(par * 1.5) + 1 ? 2 : 1);

export interface WorldConf {
  name: string;
  teach: string;
}
export const WORLD_CONF: WorldConf[] = [
  { name: 'ひきよせ', teach: '磁石をタップして選び、もう一度タップ。N と S はひき合う。鉄を全部あなへ' },
  { name: '弾く', teach: '同じ極ははじき合う。はじかれた鉄は、ぶつかるまですべる' },
  { name: 'ならんで動く', teach: '線の上の鉄は、手前も奥も全部いっしょに動く' },
  { name: 'うごく磁石', teach: '台つきの磁石は他の磁石にひかれ、はじかれて動く。押しても動く' },
  { name: 'まぜまぜ', teach: 'ここまでのしかけが全部混ざる。順番をよく考えよう' },
  { name: 'ひろい盤', teach: '盤が広くなる。どの磁石から押すかが大事' },
  { name: 'てごわい', teach: '一つ順番を間違えると、もう戻せないこともある' },
  { name: 'しあげ', teach: '最後の 7×7。全部の鉄をあなへ' },
];
