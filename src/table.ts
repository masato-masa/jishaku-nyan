// 遊んでいる面の「あと何手でそろうか」の表。ヒントと 詰みの検出に使う。
// 探索は Web Worker で行い（画面を止めない）、Worker が使えない環境では その場で解く。
import { compile, keyOf, press, type Compiled, type LevelDef } from './logic.ts';
import { explore } from './solver.ts';

export class Table {
  private dist = new Map<string, number>();
  private C: Compiled;
  private worker: Worker | null = null;
  ready = false;
  readonly done: Promise<void>;

  constructor(def: LevelDef) {
    this.C = compile(def);
    this.done = new Promise((resolve) => {
      const fallback = (): void => {
        const G = explore(this.C);
        G.states.forEach((s, i) => this.dist.set(keyOf(s), G.dist[i]!));
        this.ready = true;
        resolve();
      };
      try {
        this.worker = new Worker(new URL('./analyze.worker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = (e: MessageEvent<{ keys: string[]; dist: Int16Array }>) => {
          e.data.keys.forEach((k, i) => this.dist.set(k, e.data.dist[i]!));
          this.ready = true;
          this.worker?.terminate();
          this.worker = null;
          resolve();
        };
        this.worker.onerror = () => {
          this.worker?.terminate();
          this.worker = null;
          fallback();
        };
        this.worker.postMessage({ def });
      } catch {
        fallback();
      }
    });
  }

  /** あと何手か。0 = そろった、-1 = もう そろえられない、undefined = まだ分からない */
  distOf(s: Uint8Array): number | undefined {
    return this.dist.get(keyOf(s));
  }

  /** 最短の次の 1 手（磁石の番号）。そろっている・詰みなら -1 */
  best(s: Uint8Array): number {
    const d = this.distOf(s);
    if (d === undefined || d <= 0) return -1;
    for (let m = 0; m < this.C.magnets.length; m++) {
      const t = press(this.C, s, m);
      if (t && this.distOf(t) === d - 1) return m;
    }
    return -1;
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}
