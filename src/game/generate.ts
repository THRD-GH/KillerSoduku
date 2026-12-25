import { generatePuzzle } from '../core/generator.ts';
import { formatPuzzleId } from '../core/types.ts';
import type { Puzzle, PuzzleId } from '../core/types.ts';
import { makingWith } from '../kit/making.ts';
import { fixedPuzzle } from './packs.ts';
import { cachePuzzle, cachedPuzzle } from './storage.ts';

const making = makingWith({
  start: () => new Worker(new URL('../worker/generate.worker.ts', import.meta.url), { type: 'module' }),
  name: formatPuzzleId,
  find: cachedPuzzle,
  keep: cachePuzzle,
  make: (id: PuzzleId) => generatePuzzle(id.level, id.number),
});

export const { callOff } = making;

/** The puzzle, for a player who is waiting. Null if it was called off. */
export async function getPuzzle(id: PuzzleId): Promise<Puzzle | null> {
  if (id.source === 'new') return making.getPuzzle(id);

  // A Classic puzzle is looked up and not made, so what is being made goes on.
  const kept = cachedPuzzle(id);
  if (kept) return kept;
  const puzzle = await fixedPuzzle(id.level, id.number);
  cachePuzzle(id, puzzle);
  return puzzle;
}

/** Have a puzzle ready that the player is likely to open next. */
export function prepare(id: PuzzleId): void {
  if (id.source === 'new') void making.prepare(id);
}
