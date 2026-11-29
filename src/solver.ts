// 探索（実装 1）。はじめの状態から行ける状態を ぜんぶ数え、ゴールからの手数（dist）を逆向きの幅優先で求める。
// ヒント・詰みの検出・par はすべてこの表から出す（遊んでいる状態は かならず この表にある）。
import { isSolved, keyOf, press, type Compiled } from './logic.ts';

export interface Graph {
  /** 状態（0 = はじめの状態） */
  states: Uint8Array[];
  /** 状態 i から磁石 m を押した先（-1 = 変化なし） */
  next: Int32Array;
  M: number;
  /** ゴールまでの最少手数。-1 = もう そろえられない（詰み） */
  dist: Int16Array;
  /** 状態の数が cap を超えて途中でやめた */
  capped: boolean;
}

export function explore(C: Compiled, cap = 400_000): Graph {
  const M = C.magnets.length;
  const states: Uint8Array[] = [C.start];
  const index = new Map<string, number>([[keyOf(C.start), 0]]);
  let next = new Int32Array(1024 * M).fill(-1);
  let capped = false;
  for (let i = 0; i < states.length; i++) {
    if (next.length < (i + 1) * M) {
      const bigger = new Int32Array(next.length * 2).fill(-1);
      bigger.set(next);
      next = bigger;
    }
    const s = states[i]!;
    if (isSolved(C, s)) continue; // そろったら そこで終わり
    for (let m = 0; m < M; m++) {
      const t = press(C, s, m);
      if (!t) continue;
      const k = keyOf(t);
      let j = index.get(k);
      if (j === undefined) {
        if (states.length >= cap) {
          capped = true;
          continue;
        }
        j = states.length;
        index.set(k, j);
        states.push(t);
      }
      next[i * M + m] = j;
    }
  }
  const N = states.length;
  next = next.slice(0, N * M);
  // 逆向きの辺
  const radjHead = new Int32Array(N).fill(-1);
  const radjNext: number[] = [];
  const radjFrom: number[] = [];
  for (let i = 0; i < N; i++)
    for (let m = 0; m < M; m++) {
      const j = next[i * M + m]!;
      if (j < 0) continue;
      radjFrom.push(i);
      radjNext.push(radjHead[j]!);
      radjHead[j] = radjFrom.length - 1;
    }
  const dist = new Int16Array(N).fill(-1);
  const queue: number[] = [];
  for (let i = 0; i < N; i++)
    if (isSolved(C, states[i]!)) {
      dist[i] = 0;
      queue.push(i);
    }
  for (let h = 0; h < queue.length; h++) {
    const j = queue[h]!;
    for (let e = radjHead[j]!; e >= 0; e = radjNext[e]!) {
      const i = radjFrom[e]!;
      if (dist[i]! < 0) {
        dist[i] = dist[j]! + 1;
        queue.push(i);
      }
    }
  }
  return { states, next, M, dist, capped };
}

/** 表から ヒント（最短の次の 1 手）を引く。無ければ -1（そろった・詰み） */
export function bestMove(G: Graph, i: number): number {
  const d = G.dist[i]!;
  if (d <= 0) return -1;
  for (let m = 0; m < G.M; m++) {
    const j = G.next[i * G.M + m]!;
    if (j >= 0 && G.dist[j] === d - 1) return m;
  }
  return -1;
}

/** 最短手順の数（par の手順の本数） */
export function countShortest(G: Graph): number {
  const N = G.states.length;
  const d0 = G.dist[0]!;
  if (d0 < 0) return 0;
  // dist の大きい順（ゴールから遠い順）ではなく、ゴールに近い順に数える
  const order = Array.from({ length: N }, (_, i) => i).filter((i) => G.dist[i]! >= 0).sort((a, b) => G.dist[a]! - G.dist[b]!);
  const cnt = new Float64Array(N);
  for (const i of order) {
    if (G.dist[i] === 0) {
      cnt[i] = 1;
      continue;
    }
    let c = 0;
    for (let m = 0; m < G.M; m++) {
      const j = G.next[i * G.M + m]!;
      if (j >= 0 && G.dist[j] === G.dist[i]! - 1) c += cnt[j]!;
    }
    cnt[i] = c;
  }
  return cnt[0]!;
}

/** ひとつの最短手順（磁石の番号の列） */
export function shortestPath(G: Graph): number[] {
  const out: number[] = [];
  let i = 0;
  while (G.dist[i]! > 0) {
    const m = bestMove(G, i);
    if (m < 0) break;
    out.push(m);
    i = G.next[i * G.M + m]!;
  }
  return out;
}

/** でたらめに磁石をおす（1 手ごとに全部の磁石から 一様にえらぶ。変化のない手も 1 手ぶん使う）。budget 手以内に そろう確率を 数え上げで出す */
export function randomRate(G: Graph, budget: number): number {
  const N = G.states.length;
  const M = G.M;
  let cur = new Float64Array(N);
  cur[0] = 1;
  let done = 0;
  for (let t = 0; t < budget; t++) {
    const nxt = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const p = cur[i]!;
      if (p === 0) continue;
      const share = p / M;
      let stay = 0;
      for (let m = 0; m < M; m++) {
        const j = G.next[i * M + m]!;
        if (j < 0) stay += share;
        else if (G.dist[j] === 0) done += share;
        else nxt[j]! += share;
      }
      nxt[i]! += stay;
    }
    cur = nxt;
  }
  return done;
}
