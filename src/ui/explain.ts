/** R4C2 — the usual way of naming a cell out loud. */
export const cellName = (index: number): string =>
  `R${Math.floor(index / 9) + 1}C${(index % 9) + 1}`;

const TITLES: Record<string, string> = {
  'naked single': 'Naked single',
  'hidden single': 'Hidden single',
  'cage combinations': 'Cage combinations',
  'locked candidates': 'Locked candidates',
  'cage arc consistency': 'Cage arc consistency',
  'naked subset': 'Naked pair, triple or quad',
  'hidden subset': 'Hidden pair, triple or quad',
  'cages sharing a unit': 'Cages sharing a unit',
  'cage locking': 'Cage locks a digit',
  'innies/outies (unit)': 'Innies and outies',
  'innies/outies (shape)': 'Innies and outies across several units',
  'cage across a unit edge': 'Cage across a unit edge',
  'x-wing': 'X-wing',
  'naked quad': 'Naked quad',
  'hidden quad': 'Hidden quad',
  swordfish: 'Swordfish',
};

export const describeTechnique = (technique: string): string => TITLES[technique] ?? technique;
