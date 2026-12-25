/**
 * What a hint says. Every sentence names the place it is read in, "in row 4" or "the
 * cage of 14 at R3C5", because a reason the player cannot go and look at is none.
 */
import type { CageRule } from '../core/cage-rules.ts';
import { UNITS } from '../core/grid.ts';
import type { Cage } from '../core/types.ts';
import type { HintOffer } from '../game/state.ts';
import type { HintStep } from '../kit/hint.ts';
import { cellName, describeTechnique } from './explain.ts';

type Step = HintStep<CageRule>;
type RuleStep = Extract<Step, { technique: 'rule' }>;

const list = (parts: (string | number)[], last: 'and' | 'or' = 'and'): string =>
  parts.length < 2 ? String(parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} ${last} ${parts[parts.length - 1]}`;

const one = (digit: number): string => (digit === 8 ? 'an 8' : `a ${digit}`);
const cellsOf = (cells: number[]): string => list(cells.map(cellName));
const cageOf = (cage: Cage): string => `the cage of ${cage.sum} at ${cellName(cage.cells[0])}`;
const same = (a: number[], b: number[]): boolean => a.length === b.length && a.every((c) => b.includes(c));
const start = (words: string): string => words[0].toUpperCase() + words.slice(1);

/** "row 4", or "rows 1, 2 and 5". Units of one kind only. */
const unitsOf = (units: number[]): string => {
  const kind = ['row', 'column', 'box'][Math.floor(units[0] / 9)];
  const many = units.length < 2 ? '' : kind === 'box' ? 'es' : 's';
  return `${kind}${many} ${list(units.map((u) => (u % 9) + 1))}`;
};

/** Every set of one to eight rows, of columns and of boxes, the smallest first. */
const REGIONS: number[][] = [0, 9, 18]
  .flatMap((first) =>
    Array.from({ length: 510 }, (_, i) =>
      [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((u) => (i + 1) & (1 << u)).map((u) => first + u),
    ),
  )
  .sort((a, b) => a.length - b.length);

/** The cages of a region: those wholly inside, and those that reach over its edge. */
function split(region: number[], cages: Cage[]): { cells: Set<number>; within: Cage[]; across: Cage[] } {
  const cells = new Set(region.flatMap((u) => UNITS[u]));
  const touching = cages.filter((cage) => cage.cells.some((c) => cells.has(c)));
  const within = touching.filter((cage) => cage.cells.every((c) => cells.has(c)));
  return { cells, within, across: touching.filter((cage) => !within.includes(cage)) };
}

const totals = (region: number[]): string =>
  `${start(unitsOf(region))} ${region.length === 1 ? 'adds' : 'add'} up to ${45 * region.length}`;
const make = (cells: number[], sum: number): string =>
  cells.length === 1 ? `${cellName(cells[0])} is ${sum}` : `${cellsOf(cells)} together make ${sum}`;

/** Where a known total comes from: the smallest region that gives it. */
function whyTotal(cells: number[], sum: number, cages: Cage[]): string {
  for (const region of REGIONS) {
    const { cells: inside, within, across } = split(region, cages);
    const reaching = across.flatMap((cage) => cage.cells);
    if (same(reaching.filter((c) => inside.has(c)), cells)) {
      return `${totals(region)}. Take away the cages wholly inside, and ${make(cells, sum)}.`;
    }
    if (same(reaching.filter((c) => !inside.has(c)), cells)) {
      const all = [...within, ...across].reduce((total, cage) => total + cage.sum, 0);
      return `${totals(region)}, and all the cages that touch ${region.length === 1 ? 'it' : 'them'} to ${all}. The difference is what lies outside, so ${make(cells, sum)}.`;
    }
  }
  return `By the rule of 45, ${make(cells, sum)}.`;
}

/** Where the difference between two groups of cells comes from. */
function whyDifference({ plus, minus, total }: NonNullable<CageRule['signed']>, cages: Cage[]): string {
  const more = total === 0 ? 'as much as' : `${Math.abs(total)} ${total > 0 ? 'more' : 'less'} than`;
  const verdict = `${cellsOf(plus)} ${plus.length > 1 ? 'together make' : 'is'} ${more} ${cellsOf(minus)}`;
  for (const region of REGIONS) {
    const { cells: inside, across } = split(region, cages);
    for (const cage of across) {
      if (!same(cage.cells.filter((c) => !inside.has(c)), minus)) continue;
      const others = across.flatMap(({ cells }) => cells).filter((c) => inside.has(c) && !cage.cells.includes(c));
      if (!same(others, plus)) continue;
      return `${totals(region)}. Take away the cages wholly inside and ${cageOf(cage)}, which reaches over the edge, and ${verdict}.`;
    }
  }
  return `By the rule of 45, ${verdict}.`;
}

/** What the step does to its cells, in as few words as they allow. */
function outcome({ cells, digits, out }: RuleStep): string {
  if (cells.length === 1 && digits.length === 1) return `${cellName(cells[0])} can only be ${digits[0]}`;
  const lost = new Map<string, number[]>();
  for (const cell of cells) {
    const gone = list(out.filter(([c]) => c === cell).map(([, digit]) => digit), 'or');
    lost.set(gone, [...(lost.get(gone) ?? []), cell]);
  }
  if (lost.size > 3) return `fewer digits are left for ${cellsOf(cells)}`;
  return list([...lost].map(([gone, where]) => `${cellsOf(where)} cannot be ${gone}`));
}

function byRule(step: RuleStep, cages: Cage[]): string {
  const { rule } = step;
  const so = outcome(step);
  const own = rule.cages ?? [];
  switch (rule.name) {
    case 'cages sharing a unit': {
      const shared = UNITS.flatMap((cells, u) =>
        own.every((cage) => cage.cells.some((c) => cells.includes(c))) ? [unitsOf([u])] : [],
      );
      return `${start(list(own.map(cageOf)))} meet in ${list(shared)}, where no digit comes twice. However they are filled, ${so}.`;
    }
    case 'cage locking':
      if (step.cells.every((c) => !own[0].cells.includes(c))) {
        const held = [...new Set(step.out.map(([, digit]) => digit))].sort();
        return `However ${cageOf(own[0])} is filled, it has ${list(held.map(one))} in it. So ${so}.`;
      }
      return `However ${cageOf(own[0])} is filled, ${so}.`;
    case 'cage combinations':
    case 'cage arc consistency':
      return `However ${cageOf(own[0])} is filled, ${so}.`;
    case 'cage across a unit edge':
      return `${whyDifference(rule.signed!, cages)} So ${so}.`;
    default: {
      const why = whyTotal(rule.cells, rule.total!, cages);
      return rule.cells.length === 1 ? why : `${why} So ${so}.`;
    }
  }
}

/** What the player can go and see for themselves. */
function reason(step: Step, cages: Cage[]): string {
  if (step.technique === 'rule') return byRule(step, cages);
  const { units, clears, cells, digits } = step;
  const inside = units.length > 0 ? unitsOf(units) : '';
  const out = clears.length > 0 ? unitsOf(clears) : '';
  switch (step.technique) {
    case 'hidden single':
      return `In ${inside} only ${cellName(cells[0])} can still take ${one(digits[0])}.`;
    case 'naked single':
      return `The other eight digits are already in the row, column, box or cage of ${cellName(cells[0])}.`;
    case 'locked candidates':
      return `In ${inside} the ${digits[0]} can only go in the cells shared with ${out}. So no other cell of ${out} can take it.`;
    case 'naked subset':
    case 'naked quad':
      return `In ${inside}, ${cellsOf(cells)} can only be ${list(digits, 'or')} between them. So no other cell of ${inside} can take those digits.`;
    case 'hidden subset':
    case 'hidden quad':
      return `In ${inside} the digits ${list(digits)} can only go in ${cellsOf(cells)}. So nothing else fits there.`;
    default:
      return `In ${inside} the ${digits[0]} can only go in ${out}. So no other cell of ${out} can take it.`;
  }
}

function titleOf(step: Step): string {
  // To a player it is one thing: what fits in this cage.
  if (step.technique === 'rule') {
    return describeTechnique(step.rule.name === 'cage arc consistency' ? 'cage combinations' : step.rule.name);
  }
  const size = step.digits.length === 2 ? 'pair' : 'triple';
  if (step.technique === 'naked subset') return `Naked ${size}`;
  if (step.technique === 'hidden subset') return `Hidden ${size}`;
  return describeTechnique(step.technique);
}

/** The digit a hint gives, and the way to see it. */
export function hintText(offer: HintOffer, cages: Cage[]): { title: string; answer: string; why: string } {
  const answer = `${cellName(offer.cell)} is ${offer.digit}.`;
  if (offer.first === null) {
    return { title: 'No step to show', answer, why: 'None of the techniques a hint can explain settles a cell here.' };
  }
  const { steps, first } = offer;
  const why = reason(first, cages);
  return {
    title: titleOf(first),
    answer: steps > 1 ? `${answer} It takes ${steps} steps to get there.` : answer,
    why: steps > 1 ? `First: ${why}` : why,
  };
}
