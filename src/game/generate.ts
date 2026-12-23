import { generatePuzzle } from '../core/generator.ts';
import { formatPuzzleId } from '../core/types.ts';
import type { Puzzle, PuzzleId } from '../core/types.ts';
import { fixedPuzzle } from './packs.ts';
import { cachePuzzle, cachedPuzzle } from './storage.ts';

/**
 * Generation is a few hundred milliseconds at the easy levels and can run to
 * several seconds at level 6, so it happens on a worker and the UI shows a
 * spinner. Results are cached, which makes replaying a puzzle number instant.
 */
let worker: Worker | null = null;
let nextToken = 1;
const pending = new Map<number, { resolve: (p: Puzzle) => void; reject: (e: Error) => void }>();

function ensureWorker(): Worker | null {
  if (worker) return worker;
  if (typeof Worker === 'undefined') return null;
  try {
    worker = new Worker(new URL('../worker/generate.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (e: MessageEvent) => {
      const { token, puzzle, error } = e.data as {
        token: number;
        puzzle?: Puzzle;
        error?: string;
      };
      const entry = pending.get(token);
      if (!entry) return;
      pending.delete(token);
      if (puzzle) entry.resolve(puzzle);
      else entry.reject(new Error(error ?? 'generation failed'));
    };
    worker.onerror = () => {
      // Fall back to the main thread for the rest of the session.
      for (const [, entry] of pending) entry.reject(new Error('worker failed'));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  } catch {
    worker = null;
  }
  return worker;
}

/** Another puzzle was wanted before this one was finished. */
class Superseded extends Error {}

/** Puzzles being made on the worker, by id, so that none is made twice. */
const inFlight = new Map<string, Promise<Puzzle>>();

/**
 * Make a puzzle on the worker, or join the making of it. The worker does one
 * thing at a time and a Black belt can take half a minute, so whatever else it
 * was busy with is dropped rather than waited for.
 */
function make(w: Worker, id: PuzzleId): Promise<Puzzle> {
  const key = formatPuzzleId(id);
  const running = inFlight.get(key);
  if (running) return running;

  if (inFlight.size > 0) {
    for (const [, entry] of pending) entry.reject(new Superseded());
    pending.clear();
    inFlight.clear();
    w.terminate();
    worker = null;
    const fresh = ensureWorker();
    if (!fresh) return Promise.reject(new Error('no worker'));
    w = fresh;
  }

  const token = nextToken++;
  const making = new Promise<Puzzle>((resolve, reject) => {
    pending.set(token, { resolve, reject });
    w.postMessage({ token, level: id.level, number: id.number });
  })
    .then((puzzle) => {
      cachePuzzle(id, puzzle);
      return puzzle;
    })
    .finally(() => {
      if (inFlight.get(key) === making) inFlight.delete(key);
    });
  inFlight.set(key, making);
  return making;
}

export async function getPuzzle(id: PuzzleId): Promise<Puzzle> {
  const cached = cachedPuzzle(id);
  if (cached) return cached;

  // Fixed puzzles are a lookup, not a search — no worker needed.
  if (id.source === 'classic') {
    const puzzle = await fixedPuzzle(id.level, id.number);
    cachePuzzle(id, puzzle);
    return puzzle;
  }

  const w = ensureWorker();
  if (w) {
    try {
      return await make(w, id);
    } catch (err) {
      // Nobody is waiting for it any more, so it is not worth stopping the page for.
      if (err instanceof Superseded) throw err;
    }
  }
  const puzzle = generatePuzzle(id.level, id.number);
  cachePuzzle(id, puzzle);
  return puzzle;
}

/** Warm the cache for a puzzle the player is likely to open next. */
export function prefetch(id: PuzzleId): void {
  if (cachedPuzzle(id) || id.source === 'classic') return;
  const w = ensureWorker();
  if (w) make(w, id).catch(() => undefined);
}
