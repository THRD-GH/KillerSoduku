/**
 * Storage checks: node tools/state-test.ts
 *
 * What the game deals, counts, throws away and takes back in, on a store in memory.
 * None of it can be seen in a picture, and all of it has gone wrong before.
 */
import { readFileSync } from 'node:fs';
import type { PuzzleId } from '../src/core/types.ts';

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, String(value)),
  removeItem: (key: string) => void store.delete(key),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
};

const s = await import('../src/game/storage.ts');
const { parsePackRecord } = await import('../src/game/packs.ts');
const { Game } = await import('../src/game/state.ts');

let failures = 0;
const is = (what: string, got: unknown, want: unknown): void => {
  if (JSON.stringify(got) === JSON.stringify(want)) return;
  failures++;
  console.log(`FAIL ${what}: ${JSON.stringify(got)}, should be ${JSON.stringify(want)}`);
};

const puzzle = parsePackRecord(
  (JSON.parse(readFileSync(new URL('../public/packs/level-1.json', import.meta.url), 'utf8')) as string[])[0],
  1,
  1,
);
const id = (number: number): PuzzleId => ({ level: 1, number, source: 'classic' });
const board = (): number[] => new Array<number>(81).fill(0);
const game = (number: number, over = {}) => ({
  id: id(number), puzzle, values: board(), pencils: board(), elapsedMs: 5000, hints: 0, checks: 0, savedAt: 1000, ...over,
});
const at = (day: number, hour = 12): number => new Date(2026, 11, day, hour).getTime();
const solve = (number: number, ms: number, hints: number, checks: number, now: number): void => {
  s.rememberDay(now);
  s.changeHistory((history) => s.markFinished(history, id(number), ms, hints, checks, now));
};
const record = (number: number) => s.loadHistory()[`1-${number}`];
const pool = (): number[] => s.unplayedNumbers(s.loadHistory(), 1, 'classic', 4);

// What is dealt: nothing with a stored game, whatever the history says of it.
is('a new player has them all', pool(), [1, 2, 3, 4]);
s.saveGame(game(2));
is('a stored game is not dealt', pool(), [1, 3, 4]);
s.changeHistory((history) => s.releasePuzzle(s.markStarted(history, id(2)), id(2)));
is('nor if it was put back', pool(), [1, 3, 4]);
s.changeHistory((history) => s.discardGame(history, id(2)));
is('thrown away it is unplayed again', [pool(), record(2)], [[1, 2, 3, 4], undefined]);

// Throwing a second go away.
solve(1, 60_000, 2, 1, at(20));
s.changeHistory((history) => s.markStarted(s.releasePuzzle(history, id(1)), id(1)));
s.saveGame(game(1));
s.changeHistory((history) => s.discardGame(history, id(1)));
is('a second go thrown away leaves the time', [record(1).bestMs, record(1).finished, s.loadSaveFor(id(1))], [60_000, true, null]);
is('and the puzzle is not dealt', pool(), [2, 3, 4]);

// Every round counts, and the row shows the best.
solve(1, 50_000, 0, 0, at(21));
solve(1, 90_000, 3, 1, at(22));
const totals = (): number[] => [s.totalStats(s.loadHistory()).hints, s.totalStats(s.loadHistory()).checks];
is('the totals are of every round', totals(), [5, 2]);
is('the row is of the best', [record(1).bestMs, record(1).hints, record(1).checks], [50_000, 0, 0]);
is('the streak has every day', [s.streak(at(22)), s.streak(at(23)), s.streak(at(24))], [3, 3, 0]);
store.set('ks:v1:history', JSON.stringify({ '1-3': { finished: true, released: false, bestMs: 9000, bestAt: at(20), hints: 4, checks: 2 } }));
is('an older record counts what it has', totals(), [4, 2]);
solve(3, 9500, 1, 0, at(23));
is('and goes on from there', totals(), [5, 2]);

// Another copy of the game brings its own.
s.mergeBackup({ app: 'killer-sudoku', history: { '1-3': { finished: true, released: false, bestMs: 8000, bestAt: at(19), hints: 0, checks: 9 } }, saves: [] });
is('games from a link: the larger count, the better time', [totals(), record(3).bestMs], [[5, 9], 8000]);

// A backup with one damaged game.
s.saveGame(game(4));
const backup = JSON.parse(JSON.stringify(s.exportBackup()));
for (const bad of [null, {}, { id: id(5) }, game(5, { values: [1] }), game(5, { puzzle: { cages: [] } })]) backup.saves.push(bad);
backup.history['1-9'] = null;
const { history, saves, damaged } = s.importBackup(backup);
is('the damaged ones are left out and counted', [history, saves, damaged], [1, 1, 5]);
is('the rest is back', [s.allSaves().length, record(3).bestMs, s.streak(at(23))], [1, 8000, 5]);
const before = [...store.entries()].sort().join();
for (const wrong of [null, 7, { app: 'kakuro' }, { app: 'killer-sudoku' }]) {
  let said = '';
  try {
    s.importBackup(wrong);
  } catch (error) {
    said = (error as Error).message;
  }
  is('a file of another kind is turned away', said, 'That is not a Killer Sudoku backup.');
}
is('and changes nothing', [...store.entries()].sort().join(), before);

// Insights own up where the techniques do not finish.
is('K1-1 is finished by the techniques', new Game(id(1), puzzle).solveTrace().open, 0);
const hard = (JSON.parse(readFileSync(new URL('../public/packs/level-6.json', import.meta.url), 'utf8')) as string[])[13];
is('K6-14 is not', new Game({ ...id(14), level: 6 }, parsePackRecord(hard, 6, 14)).solveTrace().open > 0, true);

console.log(failures === 0 ? 'state: all fine' : `state: ${failures} wrong`);
process.exit(failures === 0 ? 0 : 1);
