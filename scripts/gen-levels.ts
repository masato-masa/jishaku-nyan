// 面の生成。  npm run levels   （--pool N で 山のぼりの本数、--steps N で 1 本あたりの手数）
//
//  1. climb(world, seed): 種から 盤を 1 つ作り、駒を 1 つずつ動かしながら「良くなるほど採る」山のぼりをする（決定的）。
//     途中の盤（解けるもの）がぜんぶ 候補になる。面の seed は  種 × 10000 + 手数  で、candidate() が同じ盤に戻す。
//  2. analyze(): 探索（src/solver.ts）で par・状態数・でたらめ成功率・詰みの罠・段取りの手・最短手順の本数を測る。
//  3. 選ぶ: ワールドごとに 5 面。盤・par・状態数が 減らない並びで、ワールド順に でたらめ成功率が下がるように、
//     目標の par と 成功率に近い候補を DP で選ぶ（条件で縛らず、目標との差を重みにする）。
//     2〜5 面目は「手筋」（段取りの手がいる・詰みの罠がある・最短手順が少ない）を持つ候補だけから選ぶ。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DC, DR, WORLD_CONF, ballsLeft, compile, factsOf, press, type LevelDef } from '../src/logic.ts';
import { countShortest, explore, randomRate, shortestPath } from '../src/solver.ts';
import { hash2, mulberry32 } from '../src/rng.ts';

interface Conf {
  sizes: [number, number][];
  walls: [number, number];
  mags: [number, number]; // かためた磁石（N S）
  poles: boolean; // 鉄・磁石に N/S を つかう
  balls: [number, number];
  bowls: [number, number];
  colored: boolean;
  ice: [number, number];
  mov: [number, number];
  strong: [number, number];
}
export const CONFS: Conf[] = [
  { sizes: [[4, 4], [4, 5], [5, 5], [5, 5]], walls: [1, 4], mags: [1, 3], poles: false, balls: [1, 3], bowls: [1, 2], colored: false, ice: [0, 0], mov: [0, 0], strong: [0, 0] },
  { sizes: [[5, 5]], walls: [2, 5], mags: [2, 4], poles: true, balls: [2, 3], bowls: [1, 2], colored: false, ice: [0, 0], mov: [0, 0], strong: [0, 0] },
  { sizes: [[5, 5], [5, 6], [6, 6]], walls: [2, 6], mags: [2, 4], poles: true, balls: [2, 4], bowls: [1, 2], colored: false, ice: [1, 3], mov: [0, 0], strong: [0, 0] },
  { sizes: [[5, 6], [6, 6], [6, 7]], walls: [2, 6], mags: [2, 4], poles: true, balls: [2, 4], bowls: [2, 3], colored: true, ice: [0, 2], mov: [0, 0], strong: [0, 0] },
  { sizes: [[5, 6], [6, 6]], walls: [2, 6], mags: [1, 3], poles: true, balls: [2, 3], bowls: [1, 3], colored: true, ice: [0, 1], mov: [1, 2], strong: [0, 0] },
  { sizes: [[6, 6]], walls: [3, 6], mags: [1, 3], poles: true, balls: [2, 4], bowls: [1, 3], colored: true, ice: [0, 1], mov: [0, 1], strong: [1, 1] },
  { sizes: [[6, 6], [6, 7]], walls: [3, 7], mags: [2, 3], poles: true, balls: [3, 4], bowls: [2, 3], colored: true, ice: [1, 2], mov: [1, 1], strong: [0, 1] },
  { sizes: [[7, 7]], walls: [4, 8], mags: [2, 4], poles: true, balls: [3, 5], bowls: [2, 3], colored: true, ice: [1, 3], mov: [0, 2], strong: [0, 1] },
];

/** 目標: 1 面目は 小さく 2〜5 面目は par が 少しずつ上がる。 */
export const PAR_T = [
  [1, 3, 4, 5, 6],
  [2, 3, 5, 6, 7],
  [2, 4, 5, 7, 8],
  [3, 4, 6, 8, 9],
  [3, 5, 7, 8, 10],
  [3, 5, 7, 9, 10],
  [4, 6, 8, 10, 11],
  [5, 7, 9, 11, 12],
];
/** 2〜5 面目の log10(でたらめ成功率) の目標。ワールド順に下げる */
/** 2〜5 面目の 到達できる状態数の目標（山のぼりの先でなく 選ぶときの重み）。1 面目は 小さいまま */
export const STATE_T = [
  [2, 15, 25, 40, 60],
  [4, 25, 40, 70, 100],
  [4, 35, 60, 100, 150],
  [8, 50, 90, 150, 220],
  [10, 70, 120, 200, 300],
  [14, 90, 150, 250, 380],
  [20, 110, 200, 320, 500],
  [30, 300, 500, 700, 1000],
];
export const RATE_T = [-1.0, -1.5, -1.95, -2.4, -2.85, -3.25, -3.65, -4.4];

/** 盤の中身を 1 マス 1 文字で持つ（山のぼりで 1 つずつ動かすため） */
interface Lay {
  rows: number;
  cols: number;
  g: string[];
  poles: boolean;
}
const toDef = (l: Lay, seed: number): LevelDef => {
  const grid: string[] = [];
  for (let r = 0; r < l.rows; r++) grid.push(l.g.slice(r * l.cols, (r + 1) * l.cols).join(''));
  return { id: '', rows: l.rows, cols: l.cols, grid, par: 0, seed };
};
const MOVABLE_CH = 'opqNSnsKgxyi#';
const isMag = (c: string): boolean => 'NSKns'.includes(c);

function initLayout(w: number, rng: () => number): Lay {
  const cf = CONFS[w]!;
  const ri = (a: number, b: number): number => a + Math.floor(rng() * (b - a + 1));
  const [rows, cols] = cf.sizes[Math.floor(rng() * cf.sizes.length)]!;
  const n = rows * cols;
  const g: string[] = new Array(n).fill('.');
  const putRandom = (ch: string): number => {
    const e = g.map((c, i) => (c === '.' ? i : -1)).filter((i) => i >= 0);
    const c = e[Math.floor(rng() * e.length)]!;
    g[c] = ch;
    return c;
  };
  const pole = (): 'N' | 'S' => (cf.poles && rng() < 0.5 ? 'S' : 'N');
  for (let k = 0, m = ri(...cf.walls); k < m; k++) putRandom('#');
  for (let k = 0, m = ri(...cf.ice); k < m; k++) putRandom('i');
  for (let k = 0, m = ri(...cf.mags); k < m; k++) putRandom(pole());
  for (let k = 0, m = ri(...cf.strong); k < m; k++) putRandom('K');
  for (let k = 0, m = ri(...cf.mov); k < m; k++) putRandom(pole() === 'N' ? 'n' : 's');
  const nBalls = ri(...cf.balls);
  const ballPoles: number[] = [];
  for (let k = 0; k < nBalls; k++) {
    const r = rng();
    ballPoles.push(!cf.poles ? 0 : r < 0.34 ? 1 : r < 0.68 ? 2 : 0);
  }
  // おさら（鉄ぜんぶを受けとれるように）
  const need = new Set(ballPoles);
  const nBowls = ri(...cf.bowls);
  const bowls: string[] = [];
  if (!cf.colored) for (let k = 0; k < nBowls; k++) bowls.push('g');
  else {
    if (need.has(0)) bowls.push('g');
    if (need.has(1)) bowls.push(rng() < 0.7 ? 'x' : 'g');
    if (need.has(2)) bowls.push(rng() < 0.7 ? 'y' : 'g');
    while (bowls.length < nBowls) bowls.push(rng() < 0.45 ? 'g' : rng() < 0.5 ? 'x' : 'y');
    if (!bowls.some((b) => b !== 'g')) bowls[0] = need.has(2) && !need.has(1) ? 'y' : 'x';
    if (need.has(0) && !bowls.includes('g')) bowls[bowls.length - 1] = 'g';
  }
  for (const b of bowls) putRandom(b);
  // 鉄は 磁石と同じ行・列に置く（そうしないと 磁石が何もしない面ばかりになる）
  for (const p of ballPoles) {
    const ch = p === 0 ? 'o' : p === 1 ? 'p' : 'q';
    const lines = lineCells(g, rows, cols, -1, rng);
    if (lines.length && rng() < 0.85) g[lines[Math.floor(rng() * lines.length)]!] = ch;
    else putRandom(ch);
  }
  return { rows, cols, g, poles: cf.poles };
}

/** 磁石から見える 空のマス（おさらの上は 見とおせる）。which = -1 ですべての磁石 */
function lineCells(g: string[], rows: number, cols: number, which: number, rng: () => number): number[] {
  const mags = g.map((c, i) => (isMag(c) ? i : -1)).filter((i) => i >= 0);
  const use = which >= 0 ? [mags[which % Math.max(1, mags.length)]!] : mags;
  const out: number[] = [];
  for (const m of use) {
    if (m === undefined) continue;
    for (let d = 0; d < 4; d++) {
      let r = ((m / cols) | 0) + DR[d]!;
      let c = (m % cols) + DC[d]!;
      while (r >= 0 && r < rows && c >= 0 && c < cols) {
        const i = r * cols + c;
        if (g[i] === '.') out.push(i);
        else if (!'gxy'.includes(g[i]!)) break;
        r += DR[d]!;
        c += DC[d]!;
      }
    }
  }
  void rng;
  return out;
}

function mutate(l: Lay, rng: () => number): Lay {
  const g = l.g.slice();
  const idx = g.map((c, i) => (MOVABLE_CH.includes(c) ? i : -1)).filter((i) => i >= 0);
  const i = idx[Math.floor(rng() * idx.length)]!;
  const empty = g.map((c, k) => (c === '.' ? k : -1)).filter((k) => k >= 0);
  const r = rng();
  if (r < 0.12 && l.poles && 'pqNSns'.includes(g[i]!)) {
    g[i] = ({ p: 'q', q: 'p', N: 'S', S: 'N', n: 's', s: 'n' } as Record<string, string>)[g[i]!]!;
  } else if (r < 0.18 && l.poles && 'pq'.includes(g[i]!)) {
    g[i] = 'o';
  } else if (empty.length) {
    const ch = g[i]!;
    let to = empty[Math.floor(rng() * empty.length)]!;
    if ('opq'.includes(ch) && rng() < 0.6) {
      const free = lineCells(g, l.rows, l.cols, Math.floor(rng() * 8), rng);
      if (free.length) to = free[Math.floor(rng() * free.length)]!;
    }
    g[to] = ch;
    g[i] = '.';
  }
  return { ...l, g };
}

interface Quick {
  solvable: boolean;
  par: number;
  states: number;
  left: number; // 到達できる状態のうち のこりの鉄が いちばん少ない数
  traps: number;
  setupHint: boolean;
}
const CLIMB_CAP = 15000;
function quick(def: LevelDef, cap: number): Quick | null {
  const C = compile(def);
  if (C.nBalls === 0 || C.magnets.length === 0) return null;
  const G = explore(C, cap);
  if (G.capped) return null;
  let left = C.nBalls;
  for (const s of G.states) left = Math.min(left, ballsLeft(C, s));
  const par = G.dist[0]!;
  let traps = 0;
  for (let m = 0; m < G.M; m++) {
    const j = G.next[m]!;
    if (j >= 0 && G.dist[j] === -1) traps++;
  }
  return { solvable: par > 0, par, states: G.states.length, left, traps, setupHint: par > C.nBalls };
}
const score = (q: Quick, parGoal: number, nBalls: number): number =>
  q.solvable
    ? 1000 + Math.min(q.par, parGoal) * 10 + (q.traps > 0 ? 6 : 0) + (q.setupHint ? 6 : 0) + Math.min(Math.log2(q.states), 12)
    : (nBalls - q.left) * 12 + Math.log2(q.states);

/** 種 seed から山のぼり。steps 手目までの盤を返す。onAccept で 途中の盤を 1 つずつ渡す（面の候補になる） */
export function climb(w: number, seed: number, steps: number, onAccept?: (def: LevelDef, step: number) => void): void {
  const rng = mulberry32(hash2(w + 1, seed));
  let cur = initLayout(w, rng);
  const parGoal = PAR_T[w]![4]! + 2;
  const nb = (l: Lay): number => l.g.filter((c) => 'opq'.includes(c)).length;
  const q0 = quick(toDef(cur, 0), CLIMB_CAP);
  let sc = q0 ? score(q0, parGoal, nb(cur)) : -1e9;
  for (let step = 1; step <= steps; step++) {
    const nx = mutate(cur, rng);
    const d = toDef(nx, 0);
    const nq = quick(d, CLIMB_CAP);
    const nsc = nq ? score(nq, parGoal, nb(nx)) : -1e9;
    const accept = rng() < 0.04 ? nsc > -1e8 : nsc >= sc;
    if (accept && nq) {
      const changed = nx.g.join('') !== cur.g.join('');
      cur = nx;
      sc = nsc;
      if (changed && nq.solvable) onAccept?.({ ...d, seed: seed * 10000 + step }, step);
    }
  }
}
/** 保存した seed（種 × 10000 + 手数）から盤を作り直す */
export function candidate(w: number, code: number): LevelDef | null {
  const seed = Math.floor(code / 10000);
  const step = code % 10000;
  let found: LevelDef | null = null;
  climb(w, seed, step, (d, s) => {
    if (s === step) found = d;
  });
  return found;
}

export interface Info {
  par: number;
  states: number;
  dead: number;
  rate: number;
  paths: number;
  setup: number; // 最短手順のうち 鉄を 1 つも落とさない手（段取り）
  traps: number; // はじめの手のうち 詰みへ行くもの
  firsts: number; // 最短の はじめの手の数
  used: { push: boolean; ice: boolean; color: boolean; mov: boolean; strong: boolean };
  moves: number; // 磁石の数
  path: number[];
}

export function analyze(def: LevelDef, cap = 30000): Info | null {
  const C = compile(def);
  const G = explore(C, cap);
  if (G.capped) return null;
  const par = G.dist[0]!;
  if (par <= 0) return null;
  const path = shortestPath(G);
  let s = C.start;
  let setup = 0;
  const used = { push: false, ice: false, color: false, mov: false, strong: false };
  for (const m of path) {
    const f = factsOf(C, s, m);
    if (f.drops === 0) setup++;
    if (f.pushes > 0) used.push = true;
    if (f.ice > 0) used.ice = true;
    if (f.colorDrop > 0) used.color = true;
    if (f.magMoved > 0) used.mov = true;
    if (f.strongMulti) used.strong = true;
    s = press(C, s, m)!;
  }
  let traps = 0;
  let firsts = 0;
  for (let m = 0; m < G.M; m++) {
    const j = G.next[m]!;
    if (j < 0) continue;
    if (G.dist[j] === -1) traps++;
    if (G.dist[j] === par - 1) firsts++;
  }
  let dead = 0;
  for (let i = 0; i < G.dist.length; i++) if (G.dist[i]! < 0) dead++;
  return { par, states: G.states.length, dead, rate: randomRate(G, par * 2), paths: countShortest(G), setup, traps, firsts, used, moves: G.M, path };
}

export const NAMES = WORLD_CONF.map((c) => c.name);

// ------------------------------------------------------------------ 選ぶ
interface Cand {
  w: number;
  seed: number;
  def: LevelDef;
  info: Info;
}
const area = (c: Cand): number => c.def.rows * c.def.cols;

function newElementUsed(w: number, c: Cand): boolean {
  const u = c.info.used;
  const d = c.def.grid.join('');
  switch (w) {
    case 0:
      return true;
    case 1:
      return u.push;
    case 2:
      return u.ice && d.includes('i');
    case 3:
      return u.color;
    case 4:
      return u.mov;
    case 5:
      return u.strong;
    default:
      return Object.values(u).filter(Boolean).length >= 3;
  }
}

export const isSkilled = (info: Info, slot: number): boolean => info.setup >= 1 && info.paths <= 12 && (slot < 3 || info.traps >= 1) && info.firsts <= 3;

/** 盤の文字が いくつ ちがうか（ほとんど同じ盤を 続けて選ばないため） */
const hamming = (a: LevelDef, b: LevelDef): number => {
  if (a.rows !== b.rows || a.cols !== b.cols) return 99;
  const x = a.grid.join('');
  const y = b.grid.join('');
  let d = 0;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) d++;
  return d;
};

function pickWorld(w: number, pool: Cand[]): Cand[] | null {
  const lead = pool.filter((c) => newElementUsed(w, c) && c.info.par <= PAR_T[w]![0]! + 2 && c.info.par >= Math.max(1, PAR_T[w]![0]! - 1));
  // どの面も、そのワールドの しかけが 最短手順の中で はたらく
  const slots: Cand[][] = [lead, ...[2, 3, 4, 5].map((s) => pool.filter((c) => newElementUsed(w, c) && isSkilled(c.info, s)))];
  const cost = (slot: number, c: Cand): number => {
    const dp = Math.abs(c.info.par - PAR_T[w]![slot]!);
    const ds = Math.abs(Math.log10(c.info.states) - Math.log10(STATE_T[w]![slot]!));
    if (slot === 0) return dp * 2 + (area(c) > 25 ? 1 : 0) + ds * 0.5;
    const dr = Math.abs(Math.log10(Math.max(c.info.rate, 1e-12)) - (RATE_T[w]! + (slot - 3) * 0.15));
    const over = Math.log10(Math.max(c.info.rate, 1e-12)) - (RATE_T[w]! + 0.5); // 前のワールドより成功率が高くならないように、目標より高いほど強く罰する
    return dp * 1.2 + dr * 2 + ds * 5 + Math.max(0, over) * 6;
  };
  type Cell = { cost: number; prev: number };
  const table: Cell[][] = [];
  for (let s = 0; s < 5; s++) {
    const row: Cell[] = [];
    for (let i = 0; i < slots[s]!.length; i++) {
      const c = slots[s]![i]!;
      let best: Cell = { cost: s === 0 ? cost(0, c) : Infinity, prev: -1 };
      if (s > 0) {
        for (let j = 0; j < slots[s - 1]!.length; j++) {
          const p = slots[s - 1]![j]!;
          if (table[s - 1]![j]!.cost === Infinity) continue;
          if (area(p) > area(c) || p.info.par > c.info.par || p.info.states > c.info.states) continue;
          if (p.def.grid.join('/') === c.def.grid.join('/')) continue;
          const v = table[s - 1]![j]!.cost + cost(s, c) + (p.info.par === c.info.par ? 0.8 : 0) + (hamming(p.def, c.def) <= 3 ? 3 : 0);
          if (v < best.cost) best = { cost: v, prev: j };
        }
      }
      row.push(best);
    }
    table.push(row);
  }
  let bi = -1;
  let bc = Infinity;
  table[4]!.forEach((c, i) => {
    if (c.cost < bc) {
      bc = c.cost;
      bi = i;
    }
  });
  if (bi < 0) return null;
  const out: Cand[] = [];
  for (let s = 4, i = bi; s >= 0; s--) {
    out.unshift(slots[s]![i]!);
    i = table[s]![i]!.prev;
  }
  return out;
}

if (process.argv[1]?.endsWith('gen-levels.ts')) {
  const arg = (k: string, d: number): number => {
    const i = process.argv.indexOf(k);
    return i >= 0 ? Number(process.argv[i + 1]) : d;
  };
  const pool = arg('--pool', 60);
  const steps = arg('--steps', 300);
  const only = arg('--world', 0);
  const means: [number, number][] = [];
  const out: { name: string; levels: (LevelDef & { tags: string[] })[] }[] = [];
  for (let w = 0; w < 8; w++) {
    if (only && w + 1 !== only) continue;
    const t0 = Date.now();
    let cands: Cand[] = [];
    const seen = new Set<string>();
    const cacheFile = new URL('../.tmp/pool-w' + (w + 1) + '-' + pool + 'x' + steps + '.json', import.meta.url);
    if (existsSync(cacheFile)) cands = JSON.parse(readFileSync(cacheFile, 'utf8'));
    else for (let seed = 1; seed <= pool; seed++) {
      climb(w, seed, steps, (def) => {
        const key = def.grid.join('/');
        if (seen.has(key)) return;
        seen.add(key);
        const info = analyze(def);
        if (info) cands.push({ w, seed: def.seed, def, info });
      });
    }
    if (!existsSync(cacheFile)) {
      mkdirSync(new URL('../.tmp/', import.meta.url), { recursive: true });
      writeFileSync(cacheFile, JSON.stringify(cands));
    }
    // 似た候補は 1 つに（DP の大きさを 抑える）
    const bucket = new Map<string, Cand>();
    for (const c of cands) {
      const k = [area(c), c.info.par, c.info.states, Math.round(Math.log10(Math.max(c.info.rate, 1e-12)) * 4), c.info.traps > 0, c.info.setup, c.info.paths <= 12].join();
      if (!bucket.has(k)) bucket.set(k, c);
    }
    const pick = pickWorld(w, [...bucket.values()]);
    console.log(`W${w + 1} ${NAMES[w]}: 候補 ${cands.length}（${((Date.now() - t0) / 1000).toFixed(1)}s）`);
    if (only && !pick) {
      const pars = new Map<number, number>();
      for (const c of cands) pars.set(c.info.par, (pars.get(c.info.par) ?? 0) + 1);
      console.log('  par 分布', [...pars.entries()].sort((a, b) => a[0] - b[0]).map(([p, n]) => `${p}:${n}`).join(' '));
      console.log('  skilled', cands.filter((c) => isSkilled(c.info, 3)).length, 'lead', cands.filter((c) => newElementUsed(w, c)).length);
    }
    if (!pick) {
      console.log('  選べなかった');
      if (only) continue;
      process.exit(1);
    }
    const levels = pick.map((c, i) => {
      const tags: string[] = [];
      if (i === 0) tags.push('learn');
      else {
        if (c.info.setup >= 1) tags.push('setup');
        if (c.info.traps >= 1) tags.push('trap');
        if (c.info.paths <= 3) tags.push('narrow');
      }
      const d = { ...c.def, id: `${w + 1}-${i + 1}`, par: c.info.par, tags };
      console.log(`  ${d.id} ${d.rows}x${d.cols} par=${d.par} 状態=${c.info.states} 詰み=${c.info.dead} 罠=${c.info.traps} 段取り=${c.info.setup} 本数=${c.info.paths} 率=${c.info.rate.toExponential(1)} seed=${c.seed}`);
      return d;
    });
    out.push({ name: NAMES[w]!, levels });
    const rs = pick.slice(1).map((c) => c.info.rate);
    means.push([rs.reduce((a, b) => a + b, 0) / 4, Math.exp(rs.reduce((a, b) => a + Math.log(Math.max(b, 1e-15)), 0) / 4)]);
  }
  console.log('2〜5 面目の でたらめ成功率（算術 / 幾何）');
  means.forEach((m, i) => console.log('  W' + (i + 1), m[0].toExponential(2), m[1].toExponential(2), i > 0 && (m[0] >= means[i - 1]![0] || m[1] >= means[i - 1]![1]) ? ' ← 下がっていない' : ''));
  if (!only) {
    writeFileSync(new URL('../src/levels.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
    console.log('src/levels.json を書きました');
  }
}
