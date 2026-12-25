/**
 * The cage techniques of the solver as rules for the kit's hint engine, one for each
 * cage, or each group of cells with a known total. techniques.ts is shared with the
 * puzzle maker, so it stays as it is and is only asked about one group at a time.
 */
import { ALL_DIGITS, CELLS, PEERS, UNITS } from './grid.ts';
import { TECHNIQUES, buildConstraints } from './techniques.ts';
import type { Constraints, SignedGroup } from './techniques.ts';
import type { Cage } from './types.ts';
import type { HintGeometry, HintRule, HintTool } from '../kit/hint.ts';

export interface CageRule extends HintRule {
  /** Its name in TECHNIQUES. */
  name: string;
  /** What its sentence is about: the cages it reads, or the cells with a known total. */
  cages?: Cage[];
  total?: number;
  signed?: SignedGroup;
}

const NONE: Constraints = { cages: [], unitRemainder: [], regionRemainder: [], locked: [], signed: [], unitParts: [] };
const RUN = new Map(TECHNIQUES.map(({ name, run }) => [name, run]));
const scratch = new Uint16Array(CELLS);

function rule(name: string, cells: number[], only: Partial<Constraints>, about: Partial<CageRule>): CageRule {
  const run = RUN.get(name)!;
  const constraints = { ...NONE, ...only };
  return {
    ...about,
    name,
    cells,
    keep(masks) {
      scratch.fill(ALL_DIGITS);
      cells.forEach((c, i) => (scratch[c] = masks[i]));
      return run(scratch, constraints) === -1 ? null : cells.map((c) => scratch[c]);
    },
  };
}

const together = (cages: Cage[]): number[] => [...new Set(cages.flatMap(({ cells }) => cells))];

/**
 * Everything a hint may use, in the order a player would come to think of it. Building it
 * takes about 50 ms, so keep it for as long as the puzzle is open.
 */
export function cageRules(cages: Cage[]): (HintTool | CageRule[])[] {
  const all = buildConstraints(cages);
  const pairs = new Map<string, CageRule>();
  for (const parts of all.unitParts) {
    for (let a = 0; a < parts.length; a++) {
      for (let b = a + 1; b < parts.length; b++) {
        const both = [parts[a].cage, parts[b].cage];
        pairs.set(`${cages.indexOf(both[0])} ${cages.indexOf(both[1])} ${all.unitParts.indexOf(parts)}`, rule('cages sharing a unit', together(both), { unitParts: [[parts[a], parts[b]]] }, { cages: both }));
      }
    }
  }
  const few = (cells: number[]): boolean => cells.length <= 2;
  const regions = all.regionRemainder.map((group) => rule('innies/outies (shape)', group.cells, { regionRemainder: [group] }, { total: group.sum }));
  return [
    // Arc consistency leaves cages of more than seven cells alone. Combinations does not.
    cages.map((cage) => rule(cage.cells.length > 7 ? 'cage combinations' : 'cage arc consistency', cage.cells, { cages: [cage] }, { cages: [cage] })),
    'locked',
    all.unitRemainder.filter(({ cells }) => few(cells)).map((group) => rule('innies/outies (unit)', group.cells, { unitRemainder: [group] }, { total: group.sum })),
    [...pairs.values()],
    'naked 2',
    'hidden 2',
    all.locked.map((group) => rule('cage locking', [...group.cage.cells, ...group.outside], { locked: [group] }, { cages: [group.cage] })),
    all.unitRemainder.filter(({ cells }) => !few(cells)).map((group) => rule('innies/outies (unit)', group.cells, { unitRemainder: [group] }, { total: group.sum })),
    'naked 3',
    'hidden 3',
    all.unitParts.map((parts) => rule('cages sharing a unit', together(parts.map(({ cage }) => cage)), { unitParts: [parts] }, { cages: parts.map(({ cage }) => cage) })),
    regions.filter(({ cells }) => few(cells)),
    regions.filter(({ cells }) => !few(cells)),
    all.signed.map((group) => rule('cage across a unit edge', [...group.plus, ...group.minus], { signed: [group] }, { signed: group })),
    'fish 2',
    'naked 4',
    'hidden 4',
    'fish 3',
  ];
}

/** The board as the hint engine needs it. Cells in one cage have to differ as well. */
export function geometryOf(cages: Cage[]): HintGeometry {
  const mates = new Map(cages.flatMap(({ cells }) => cells.map((c): [number, number[]] => [c, cells])));
  return {
    units: UNITS,
    peers: PEERS.map((peers, c) => [...new Set([...peers, ...(mates.get(c) ?? []).filter((m) => m !== c)])]),
    overlaps: UNITS.flatMap((one, a) =>
      UNITS.flatMap((other, b) => {
        const shared = one.filter((c) => other.includes(c));
        return a !== b && shared.length > 1 ? [{ a, b, shared }] : [];
      }),
    ),
    lines: [[0, 1, 2, 3, 4, 5, 6, 7, 8], [9, 10, 11, 12, 13, 14, 15, 16, 17]],
    order: [18, 19, 20, 21, 22, 23, 24, 25, 26, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17],
  };
}
