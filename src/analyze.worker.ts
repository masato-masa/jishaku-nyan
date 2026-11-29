// 面の表（どの状態から あと何手でそろうか）を 別スレッドで作る（src/table.ts から使う）
import { compile, keyOf, type LevelDef } from './logic.ts';
import { explore } from './solver.ts';

const ctx = self as unknown as { onmessage: ((e: MessageEvent) => void) | null; postMessage: (m: unknown, t?: Transferable[]) => void };
ctx.onmessage = (e: MessageEvent<{ def: LevelDef }>) => {
  const C = compile(e.data.def);
  const G = explore(C);
  const keys = G.states.map(keyOf);
  ctx.postMessage({ keys, dist: G.dist }, [G.dist.buffer]);
};
