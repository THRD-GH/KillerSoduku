/**
 * Hint checks: node tools/hint-test.ts [puzzles a belt] [level]
 *
 * Classic puzzles solved with nothing but hints, a few of each belt. Every digit has to
 * be the right one, every reason has to hold on the board of that moment, and hints
 * alone have to get to the end. `say` as the last word prints one of each kind of hint.
 */
import { readFileSync } from 'node:fs';
import { geometryOf } from '../src/core/cage-rules.ts';
import { bit } from '../src/core/grid.ts';
import type { Level } from '../src/core/types.ts';
import { parsePackRecord } from '../src/game/packs.ts';
import { Game } from '../src/game/state.ts';
import type { HintOffer } from '../src/game/state.ts';
import { DEFAULT_SETTINGS } from '../src/game/storage.ts';
import { hintText } from '../src/ui/hint-text.ts';

const say = process.argv.includes('say');
const each = Number(process.argv[2]) || 3;
const levels = (Number(process.argv[3]) ? [Number(process.argv[3])] : [1, 2, 3, 4, 5, 6]) as Level[];

let failures = 0;
const fail = (what: string): void => {
  failures++;
  if (failures <= 10) console.log(`FAIL ${what}`);
};

/**
 * Whether the first step can be seen on this board, with nothing worked out before it.
 * The rules are asked again, with the entries and what they rule out and no more.
 */
function holds(game: Game, { first }: Extract<HintOffer, { first: object }>, geometry: ReturnType<typeof geometryOf>): boolean {
  const { values } = game;
  const can = (c: number, d: number): boolean => values[c] === 0 && geometry.peers[c].every((p) => values[p] !== d);
  const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const left = (c: number): number[] => digits.filter((d) => can(c, d));
  const places = (unit: number, d: number): number[] => geometry.units[unit].filter((c) => can(c, d));
  const within = (some: number[], all: number[]): boolean => some.every((c) => all.includes(c));
  if (first.technique === 'rule') {
    const { cells, keep } = first.rule;
    const kept = keep(cells.map((c) => (values[c] === 0 ? left(c) : [values[c]]).reduce((mask, d) => mask | bit(d), 0)));
    return kept !== null && first.out.every(([c, d]) => (kept[cells.indexOf(c)] & bit(d)) === 0);
  }
  const [unit] = first.units;
  const [digit] = first.digits;
  switch (first.technique) {
    case 'hidden single':
      return places(unit, digit).join() === first.cells.join();
    case 'naked single':
      return left(first.cells[0]).join() === String(digit);
    case 'locked candidates':
      return within(places(unit, digit), geometry.units[first.clears[0]]);
    case 'naked subset':
    case 'naked quad':
      return first.cells.every((c) => within(left(c), first.digits));
    case 'hidden subset':
    case 'hidden quad':
      return first.digits.every((d) => within(places(unit, d), first.cells));
    default:
      return first.units.every((u) => within(places(u, digit), first.clears.flatMap((v) => geometry.units[v])));
  }
}

const examples = new Map<string, string>();
const times: number[] = [];
let hints = 0;
let one = 0;
let silent = 0;

for (const level of levels) {
  const pack = JSON.parse(readFileSync(new URL(`../public/packs/level-${level}.json`, import.meta.url), 'utf8')) as string[];
  for (let number = 1; number <= each; number++) {
    const puzzle = parsePackRecord(pack[number - 1], level, number);
    const game = new Game({ level, number, source: 'classic' }, puzzle);
    const geometry = geometryOf(puzzle.cages);
    for (let turn = 1; turn <= 81; turn++) {
      const at = `K${level}-${number}, hint ${turn}`;
      const began = performance.now();
      const offer = game.hint();
      times.push(performance.now() - began);
      if (offer === null) {
        fail(`${at}: nothing to say`);
        break;
      }
      hints++;
      const { title, answer, why } = hintText(offer, puzzle.cages);
      if (puzzle.solution[offer.cell] !== offer.digit || game.values[offer.cell] !== 0) fail(`${at}: wrong. ${answer}`);
      if (/undefined|NaN|\bnull\b|  /.test(answer + why) || why.includes('rule of 45')) fail(`${at}: ${why}`);
      if (offer.first === null) silent++;
      else {
        if (offer.steps === 1) one++;
        if (!holds(game, offer, geometry)) fail(`${at}: not to be seen on the board. ${why}`);
        if (offer.steps === 1 && (offer.first.cells.join() !== String(offer.cell) || offer.first.digits.join() !== String(offer.digit))) {
          fail(`${at}: one step, and it is not about ${answer}`);
        }
      }
      const kind = `${title}${offer.first !== null && offer.steps > 1 ? ', several steps' : ''}`;
      if (!examples.has(kind)) examples.set(kind, `${at}: ${answer} ${why}`);
      game.forceDigit(offer.cell, offer.digit, DEFAULT_SETTINGS);
    }
    if (!game.isSolved()) fail(`K${level}-${number} is not solved`);
    if (game.hint() !== null) fail(`K${level}-${number} has a hint when it is full`);
  }
}

if (say) for (const [kind, words] of examples) console.log(`${kind}\n     ${words}`);
times.sort((a, b) => a - b);
const ms = (share: number): string => times[Math.min(times.length - 1, Math.floor(times.length * share))].toFixed(0);
console.log(`${hints} hints on ${each * levels.length} puzzles: ${one} with one step, ${silent} without a step to show; half within ${ms(0.5)} ms, 95% within ${ms(0.95)}, the slowest ${ms(1)}`);
console.log(failures === 0 ? 'hints: all fine' : `hints: ${failures} wrong`);
process.exit(failures === 0 ? 0 : 1);
