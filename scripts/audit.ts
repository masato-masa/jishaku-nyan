// 全面の監査。  npm test   （--quick で でたらめ試行・再現の面数を減らす）
//
//  A 構造      40 面（8 ワールド × 5）・盤 4×4〜7×7・使える文字だけ・鉄と磁石がある・どの鉄にも受けとれるおさらがある
//  B 解の存在  記録した par ぴったりの手順で そろう（実装 1 の最短手順をなぞる）
//  C par       実装 1（src/logic.ts + src/solver.ts の逆向き幅優先）と、実装 2（この中の ref。盤を文字の 2 次元配列で持ち、
//              磁石を座標で押す別の書き方 + 別の幅優先）が、記録した par と一致する
//  D 規則      src/logic.ts の press と ref の press が、でたらめな状態で完全に一致する（全面・各 200 手）
//  E ヒント    到達できる全状態で「ヒントの 1 手で最少手数がちょうど 1 減る」。はじめの状態からヒントだけで辿ると par 手でそろう
//  E2 詰み     詰みと表が言う状態は 実装 2 でも解けない（面ごとに 6 つ）。詰みの状態から ヒントは出ない
//  F 単調      ワールド内で 盤のマス数・par・状態数が減らない（par は 1 面目より 5 面目が大きい）
//  G 新要素    各ワールドの 1 面目に そのワールドの新しい しかけがあり、最短手順の中で使われる
//  H 手筋      2〜5 面目は 段取りの手が要り、最短手順が 12 本以下。3〜5 面目は 詰みの罠がある。tags が実測と合う
//  I でたらめ  でたらめにおした成功率（par × 2 手以内）を 数え上げで出し、2〜5 面目の算術平均と幾何平均が どちらもワールド順に下がる。
//              実装 2 での試行（モンテカルロ）が 数え上げと合う
//  J 再現      面の seed から 同じ盤が 作り直せる
import { readFileSync } from 'node:fs';
import { GONE, ballsLeft, compile, isSolved, keyOf, press, type LevelDef } from '../src/logic.ts';
import { explore, randomRate, shortestPath } from '../src/solver.ts';
import { Table } from '../src/table.ts';
import { mulberry32 } from '../src/rng.ts';
import { analyze, candidate, isSkilled } from './gen-levels.ts';

const quick = process.argv.includes('--quick');
type LV = LevelDef & { tags: string[] };
const data = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8')) as { name: string; levels: LV[] }[];
let fails = 0;
const fail = (m: string): void => {
  fails++;
  console.log('  NG:', m);
};
const check = (c: boolean, m: string): void => {
  if (!c) fail(m);
};
const levels = data.flatMap((w) => w.levels);
check(data.length === 8 && data.every((w) => w.levels.length === 5), '8 ワールド × 5 面');
check(levels.length === 40, '全 40 面');

// ---------------------------------------------------------------- 実装 2: 盤を文字の 2 次元配列で持つ
type Board = string[][];
const refAccepts = (bowl: string, ball: string): boolean => bowl === 'g' || (bowl === 'x' && ball === 'p') || (bowl === 'y' && ball === 'q');
const refPoleOf = (ch: string): string => ('pn'.includes(ch) ? 'N' : 'qs'.includes(ch) ? 'S' : '-');

/** 盤 b の (r0, c0) にある磁石を おす。変化がなければ null。bowl は ゆかの おさらの地図（'.' 'g' 'x' 'y'） */
function refPress(b: Board, bowl: Board, r0: number, c0: number): Board | null {
  const R = b.length;
  const W = b[0]!.length;
  const m = b[r0]![c0]!;
  const strong = m === 'K';
  const mpole = m === 'N' || m === 'n' ? 'N' : m === 'S' || m === 's' ? 'S' : '-';
  const nb = b.map((row) => row.slice());
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
    const hits: [number, number][] = [];
    for (let r = r0 + dr, c = c0 + dc; r >= 0 && r < R && c >= 0 && c < W; r += dr, c += dc) {
      const ch = b[r]![c]!;
      if (ch === '.') continue;
      if ('opqns'.includes(ch)) {
        hits.push([r, c]);
        if (!strong) break;
        continue;
      }
      break; // かべ・氷・かためた磁石
    }
    for (const [hr, hc] of hits) {
      let r = hr;
      let c = hc;
      const ch = nb[r]![c]!;
      const attract = strong || ch === 'o' || refPoleOf(ch) !== mpole;
      for (;;) {
        const nr = attract ? r - dr : r + dr;
        const nc = attract ? c - dc : c + dc;
        if (nr < 0 || nr >= R || nc < 0 || nc >= W) break;
        if (attract && nr === r0 && nc === c0) break;
        const t = nb[nr]![nc]!;
        if (t === '.') {
          nb[r]![c] = '.';
          nb[nr]![nc] = ch;
          r = nr;
          c = nc;
          if ('opq'.includes(ch) && refAccepts(bowl[r]![c]!, ch)) {
            nb[r]![c] = '.';
            break;
          }
        } else {
          if (t === 'i' && !attract) nb[nr]![nc] = '.';
          break;
        }
      }
    }
  }
  return nb.some((row, r) => row.some((ch, c) => ch !== b[r]![c])) ? nb : null;
}
const refKey = (b: Board): string => b.map((r) => r.join('')).join('/');
const refSolved = (b: Board): boolean => !b.some((row) => row.some((ch) => 'opq'.includes(ch)));
function refBoard(def: LevelDef): { b: Board; bowl: Board } {
  const b: Board = def.grid.map((row) => row.split('').map((ch) => ('gxy'.includes(ch) ? '.' : ch)));
  const bowl: Board = def.grid.map((row) => row.split('').map((ch) => ('gxy'.includes(ch) ? ch : '.')));
  return { b, bowl };
}
const refMagnets = (b: Board): [number, number][] => {
  const out: [number, number][] = [];
  b.forEach((row, r) => row.forEach((ch, c) => 'NSKns'.includes(ch) && out.push([r, c])));
  return out;
};
/** 幅優先で最少手数を求める。見つからなければ -1。limit を超える状態数で打ち切り */
function refDistance(b0: Board, bowl: Board, limit = 400000): number {
  if (refSolved(b0)) return 0;
  let frontier: Board[] = [b0];
  const seen = new Set<string>([refKey(b0)]);
  for (let d = 1; frontier.length; d++) {
    const nxt: Board[] = [];
    for (const b of frontier)
      for (const [r, c] of refMagnets(b)) {
        const nb = refPress(b, bowl, r, c);
        if (!nb) continue;
        if (refSolved(nb)) return d;
        const k = refKey(nb);
        if (seen.has(k)) continue;
        seen.add(k);
        if (seen.size > limit) return -2;
        nxt.push(nb);
      }
    frontier = nxt;
  }
  return -1;
}
/** 実装 1 の状態 → 実装 2 の盤 */
function toRef(def: LevelDef, s: Uint8Array): Board {
  const C = compile(def);
  const { b } = refBoard(def);
  // 駒を いったん 消して置き直す
  b.forEach((row) => row.forEach((ch, c) => 'opqns'.includes(ch) && (row[c] = '.')));
  b.forEach((row) => row.forEach((ch, c) => ch === 'i' && (row[c] = '.')));
  for (let k = 0; k < C.P; k++) {
    if (s[k] === GONE) continue;
    const pc = C.pieces[k]!;
    b[Math.floor(s[k]! / C.cols)]![s[k]! % C.cols] = pc.ball ? (pc.pole === 0 ? 'o' : pc.pole === 1 ? 'p' : 'q') : pc.pole === 1 ? 'n' : 's';
  }
  C.iceCell.forEach((cell, i) => {
    if (s[C.P + i]) b[Math.floor(cell / C.cols)]![cell % C.cols] = 'i';
  });
  return b;
}

// ---------------------------------------------------------------- A 構造
console.log('A 構造');
for (const l of levels) {
  check(l.grid.length === l.rows && l.grid.every((r) => r.length === l.cols), `${l.id}: 盤の形`);
  check(l.rows >= 4 && l.rows <= 7 && l.cols >= 4 && l.cols <= 7, `${l.id}: 盤は 4〜7`);
  check(l.grid.every((r) => /^[.#iNSKnsopqgxy]+$/.test(r)), `${l.id}: 使える文字`);
  const C = compile(l);
  check(C.nBalls >= 1 && C.magnets.length >= 1, `${l.id}: 鉄と磁石がある`);
  const bowls = new Set(l.grid.join('').split('').filter((c) => 'gxy'.includes(c)));
  for (const p of C.pieces.filter((x) => x.ball)) {
    const ok = bowls.has('g') || (p.pole === 1 && bowls.has('x')) || (p.pole === 2 && bowls.has('y'));
    check(ok, `${l.id}: 受けとれるおさらがある`);
  }
  check(l.id === `${data.findIndex((w) => w.levels.includes(l)) + 1}-${data[data.findIndex((w) => w.levels.includes(l))]!.levels.indexOf(l) + 1}`, `${l.id}: 番号`);
}

// ---------------------------------------------------------------- B 解の存在・C par・D 規則
console.log('B 解の存在 / C par（2 実装）/ D 規則');
let dTotal = 0;
const graphs = new Map<string, ReturnType<typeof explore>>();
for (const l of levels) {
  const C = compile(l);
  const G = explore(C);
  graphs.set(l.id, G);
  check(!G.capped, `${l.id}: 状態数が多すぎる`);
  check(G.dist[0]! === l.par, `${l.id}: 実装 1 の par ${G.dist[0]} ≠ 記録 ${l.par}`);
  const path = shortestPath(G);
  let s = C.start;
  for (const m of path) s = press(C, s, m)!;
  check(path.length === l.par && isSolved(C, s), `${l.id}: 最短手順で そろう`);
  const { b, bowl } = refBoard(l);
  const rd = refDistance(b, bowl);
  check(rd === l.par, `${l.id}: 実装 2 の par ${rd} ≠ 記録 ${l.par}`);
  // D: でたらめな状態で press が一致
  const rng = mulberry32(l.seed + 7);
  let st = C.start;
  let mism = 0;
  let moved = 0;
  for (let i = 0; i < 200; i++) {
    const mi = Math.floor(rng() * C.magnets.length);
    const mg = C.magnets[mi]!;
    const cell = mg.piece >= 0 ? st[mg.piece]! : mg.cell;
    const a = press(C, st, mi);
    const rb = refPress(toRef(l, st), bowl, Math.floor(cell / C.cols), cell % C.cols);
    const aRef = a ? refKey(toRef(l, a)) : null;
    const bRef = rb ? refKey(rb) : null;
    if (aRef !== bRef) mism++;
    if (a) moved++;
    if (a) st = a;
    if (isSolved(C, st) || rng() < 0.05) st = C.start;
  }
  check(mism === 0, `${l.id}: press の不一致 ${mism} 件`);
  check(moved >= 10, `${l.id}: 動いた手が少なすぎる ${moved}`);
  dTotal += moved;
}

console.log('  D: 実装 1 と 2 を 突き合わせた「動いた手」', dTotal, '手（不一致 0）');
// ---------------------------------------------------------------- E ヒント・E2 詰み
console.log('E ヒント / E2 詰み');
for (const l of levels) {
  const C = compile(l);
  const G = graphs.get(l.id)!;
  let bad = 0;
  let live = 0;
  let dead = 0;
  for (let i = 0; i < G.states.length; i++) {
    const d = G.dist[i]!;
    if (d < 0) {
      dead++;
      continue;
    }
    if (d === 0) continue;
    live++;
    let ok = false;
    for (let m = 0; m < G.M; m++) {
      const j = G.next[i * G.M + m]!;
      if (j >= 0 && G.dist[j] === d - 1) ok = true;
    }
    if (!ok) bad++;
  }
  check(bad === 0, `${l.id}: ヒントの出ない状態 ${bad}`);
  // 実際の Table（アプリが使うもの）で はじめから辿る
  const T = new Table(l);
  check(T.ready, `${l.id}: 表は その場で作れる`);
  let s = C.start;
  let steps = 0;
  while (!isSolved(C, s) && steps < 60) {
    const d0 = T.distOf(s)!;
    const m = T.best(s);
    if (m < 0) break;
    s = press(C, s, m)!;
    steps++;
    check(T.distOf(s) === d0 - 1, `${l.id}: ヒントで ${d0} → ${T.distOf(s)}`);
  }
  check(isSolved(C, s) && steps === l.par, `${l.id}: ヒントだけで ${steps} 手（par ${l.par}）`);
  // 詰みの状態
  const deadIdx: number[] = [];
  for (let i = 0; i < G.states.length; i++) if (G.dist[i]! < 0) deadIdx.push(i);
  const rng = mulberry32(l.seed + 11);
  for (let k = 0; k < Math.min(6, deadIdx.length); k++) {
    const i = deadIdx[Math.floor(rng() * deadIdx.length)]!;
    check(T.best(G.states[i]!) === -1, `${l.id}: 詰みにヒントが出る`);
    const rb = toRef(l, G.states[i]!);
    check(refDistance(rb, refBoard(l).bowl) === -1, `${l.id}: 詰みと言った状態が 実装 2 で解ける`);
  }
  if (dead + live !== G.states.length - (G.dist.filter((d) => d === 0).length)) fail(`${l.id}: 状態の数え間違い`);
}

// ---------------------------------------------------------------- F 単調・G 新要素・H 手筋
console.log('F 単調 / G 新要素 / H 手筋');
const infos = new Map<string, NonNullable<ReturnType<typeof analyze>>>();
for (const l of levels) {
  const info = analyze(l)!;
  infos.set(l.id, info);
}
data.forEach((w, wi) => {
  for (let i = 1; i < 5; i++) {
    const a = w.levels[i - 1]!;
    const b = w.levels[i]!;
    check(a.rows * a.cols <= b.rows * b.cols, `${b.id}: 盤が小さくなった`);
    check(a.par <= b.par, `${b.id}: par が減った`);
    check(infos.get(a.id)!.states <= infos.get(b.id)!.states, `${b.id}: 状態数が減った`);
  }
  check(w.levels[0]!.par < w.levels[4]!.par, `W${wi + 1}: par が 1 面目 < 5 面目`);
  const f = w.levels[0]!;
  for (const l of w.levels) {
    const u = infos.get(l.id)!.used;
    const d = l.grid.join('');
    const used = [!!d, u.push, u.ice && d.includes('i'), u.color && /[xy]/.test(d), u.mov && /[ns]/.test(d), u.strong && d.includes('K')];
    if (wi >= 1 && wi <= 5) check(!!used[wi], `${l.id}: ワールドの しかけが 最短手順で はたらく`);
    if (wi >= 6) check(Object.values(u).filter(Boolean).length >= 3, `${l.id}: 3 種類以上の しかけを使う`);
  }
  for (let i = 1; i < 5; i++) {
    const l = w.levels[i]!;
    const info = infos.get(l.id)!;
    check(isSkilled(info, i + 1), `${l.id}: 手筋（段取り${info.setup}・罠${info.traps}・本数${info.paths}）`);
    check(l.tags.includes('setup') === info.setup >= 1 && l.tags.includes('trap') === info.traps >= 1, `${l.id}: tags が実測と合わない`);
  }
  check(w.levels[0]!.tags.includes('learn'), `${f.id}: learn`);
});

// ---------------------------------------------------------------- I でたらめ
console.log('I でたらめ成功率（par × 2 手以内）');
const wRates: { a: number; g: number }[] = [];
data.forEach((w, wi) => {
  const rs = w.levels.map((l) => randomRate(graphs.get(l.id)!, l.par * 2));
  const r4 = rs.slice(1);
  const a = r4.reduce((x, y) => x + y, 0) / 4;
  const g = Math.exp(r4.reduce((x, y) => x + Math.log(Math.max(y, 1e-15)), 0) / 4);
  wRates.push({ a, g });
  console.log(`  W${wi + 1} ${w.name.padEnd(8, '　')} ${rs.map((r) => r.toExponential(1)).join('  ')}   算術 ${a.toExponential(2)}  幾何 ${g.toExponential(2)}`);
  if (wi > 0) {
    check(a < wRates[wi - 1]!.a, `W${wi + 1}: 算術平均が 下がっていない`);
    check(g < wRates[wi - 1]!.g, `W${wi + 1}: 幾何平均が 下がっていない`);
  }
});
// 実装 2 での試行
{
  const trials = quick ? 4000 : 20000;
  for (const id of ['1-3', '3-4', '5-3', '8-2']) {
    const l = levels.find((x) => x.id === id)!;
    const { b: b0, bowl } = refBoard(l);
    const rng = mulberry32(12345);
    let ok = 0;
    for (let t = 0; t < trials; t++) {
      let b = b0;
      for (let k = 0; k < l.par * 2; k++) {
        const ms = refMagnets(b);
        // 磁石の数は 面ごとに 一定（実装 1 の magnets と同じ数）
        const [r, c] = ms[Math.floor(rng() * ms.length)]!;
        const nb = refPress(b, bowl, r, c);
        if (nb) b = nb;
        if (refSolved(b)) {
          ok++;
          break;
        }
      }
    }
    const exact = randomRate(graphs.get(id)!, l.par * 2);
    const p = ok / trials;
    const sd = Math.sqrt((exact * (1 - exact)) / trials);
    console.log(`  試行 ${id}: ${p.toExponential(2)}  数え上げ ${exact.toExponential(2)}`);
    check(Math.abs(p - exact) <= Math.max(5 * sd, 3 / trials), `${id}: 試行と数え上げが ずれている`);
  }
}

// ---------------------------------------------------------------- J 再現
console.log('J 再現');
const jl = quick ? levels.filter((_, i) => i % 4 === 0) : levels;
for (const l of jl) {
  const w = Number(l.id.split('-')[0]) - 1;
  const c = candidate(w, l.seed);
  check(!!c && c.grid.join('/') === l.grid.join('/'), `${l.id}: seed ${l.seed} から同じ盤が作れない`);
}

void keyOf;
void ballsLeft;
console.log(fails === 0 ? '\nすべて合格' : `\n${fails} 件 NG`);
process.exit(fails === 0 ? 0 : 1);
