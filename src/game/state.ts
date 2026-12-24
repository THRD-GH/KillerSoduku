import { ALL_DIGITS, CELLS, PEERS, bit, maskToDigit, popcount } from '../core/grid.ts';
import { buildConstraints } from '../core/solver.ts';
import { nextStep } from '../core/techniques.ts';
import type { Step } from '../core/techniques.ts';
import { combosFor, findCombos } from '../core/combos.ts';
import type { Cage, Puzzle, PuzzleId } from '../core/types.ts';
import type { SavedGame, Settings } from './storage.ts';

interface CellDelta {
  index: number;
  value: number;
  pencil: number;
}

/** One user action, stored as the cells it replaced and what was in them. */
type Move = CellDelta[];

export class Game {
  readonly id: PuzzleId;
  readonly puzzle: Puzzle;
  /** Entry digit per cell, 0 when empty. */
  values: number[];
  /** Candidate bitmask per cell. */
  pencils: number[];
  selected = -1;
  elapsedMs = 0;
  hints = 0;
  checks = 0;
  completed = false;
  /** Cells flagged wrong by the last [Check]. Cleared as soon as they change. */
  errors = new Set<number>();
  private history: Move[] = [];
  /** Moves taken back, waiting to be reapplied. Emptied by any fresh move. */
  private future: Move[] = [];
  private cageIndex: Int16Array;

  constructor(id: PuzzleId, puzzle: Puzzle) {
    this.id = id;
    this.puzzle = puzzle;
    this.values = new Array<number>(CELLS).fill(0);
    this.pencils = new Array<number>(CELLS).fill(0);
    this.cageIndex = new Int16Array(CELLS).fill(-1);
    puzzle.cages.forEach((cage, i) => cage.cells.forEach((c) => (this.cageIndex[c] = i)));
  }

  /** Go on from a stored game: its board, clock, counts and undo. */
  load(saved: SavedGame): void {
    this.values = [...saved.values];
    this.pencils = [...saved.pencils];
    this.errors.clear();
    this.elapsedMs = saved.elapsedMs;
    this.hints = saved.hints;
    this.checks = saved.checks;
    this.importHistory({ past: saved.past, future: saved.future });
  }

  /**
   * Undo/redo flattened for storage: each move becomes a run of
   * index, value, pencil triples. Kept with the saved game so putting a
   * puzzle down and picking it up again does not cost you the history.
   */
  exportHistory(): { past: number[][]; future: number[][] } {
    const encode = (move: Move): number[] =>
      move.flatMap(({ index, value, pencil }) => [index, value, pencil]);
    return { past: this.history.map(encode), future: this.future.map(encode) };
  }

  importHistory(data: { past?: number[][]; future?: number[][] } | undefined): void {
    if (!data) return;
    const decode = (flat: number[]): Move => {
      const move: Move = [];
      for (let i = 0; i + 2 < flat.length; i += 3) {
        move.push({ index: flat[i], value: flat[i + 1], pencil: flat[i + 2] });
      }
      return move;
    };
    this.history = (data.past ?? []).map(decode);
    this.future = (data.future ?? []).map(decode);
  }

  cageAt(index: number): Cage {
    return this.puzzle.cages[this.cageIndex[index]];
  }

  cageIndexAt(index: number): number {
    return this.cageIndex[index];
  }

  get filledCount(): number {
    return this.values.reduce((n, v) => n + (v !== 0 ? 1 : 0), 0);
  }

  /** How many of `digit` are placed, so the numpad can grey out finished digits. */
  countOf(digit: number): number {
    return this.values.reduce((n, v) => n + (v === digit ? 1 : 0), 0);
  }

  private snapshot(indices: number[]): Move {
    return indices.map((index) => ({
      index,
      value: this.values[index],
      pencil: this.pencils[index],
    }));
  }

  /** Swap the recorded cells into the grid, returning what was there before. */
  private apply(move: Move): Move {
    const previous = this.snapshot(move.map((d) => d.index));
    for (const { index, value, pencil } of move) {
      this.values[index] = value;
      this.pencils[index] = pencil;
      this.errors.delete(index);
    }
    return previous;
  }

  private record(indices: number[]): void {
    this.history.push(this.snapshot(indices));
    // Branching off the undone line abandons it, as in any editor.
    this.future.length = 0;
    for (const i of indices) this.errors.delete(i);
  }

  /** Fold more cells into the move already in progress, so undo stays atomic. */
  private recordAlso(indices: number[]): void {
    const move = this.history[this.history.length - 1];
    if (!move) return;
    for (const index of indices) {
      if (move.some((d) => d.index === index)) continue;
      move.push({ index, value: this.values[index], pencil: this.pencils[index] });
      this.errors.delete(index);
    }
  }

  /**
   * Forcing an answer rules that digit out for every cell sharing its row,
   * column or box — and for the rest of its cage, which is the killer rule and
   * a separate matter: a cage runs across rows, columns and boxes, so a
   * cage-mate two boxes away is ruled out by the no-repeat-in-a-cage rule even
   * though it is not a peer in the ordinary sense. Strike the digit from all
   * of them. Folded into the current move: one undo puts the candidates back
   * along with the answer.
   *
   * Only the deliberate gestures do this — long-click and double-click. A
   * plain tap is far too easy to make by accident to be wiping candidates
   * across the grid.
   */
  private cleanPeers(index: number, digit: number, settings: Settings): number {
    if (!settings.autoRemoveCandidates) return 0;
    const b = bit(digit);
    const ruledOut = new Set<number>(PEERS[index]);
    for (const c of this.cageAt(index).cells) if (c !== index) ruledOut.add(c);

    const targets = [...ruledOut].filter(
      (p) => this.values[p] === 0 && (this.pencils[p] & b) !== 0,
    );
    if (targets.length === 0) return 0;
    this.recordAlso(targets);
    for (const p of targets) this.pencils[p] &= ~b;
    return targets.length;
  }

  canUndo(): boolean {
    return this.history.length > 0;
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }

  /**
   * Every mutation is recorded, so repeated undo winds the grid all the way
   * back to how it started. Restart is the one thing it does not reach behind.
   */
  undo(): boolean {
    const move = this.history.pop();
    if (!move) return false;
    this.future.push(this.apply(move));
    this.completed = false;
    return true;
  }

  redo(): boolean {
    const move = this.future.pop();
    if (!move) return false;
    // Straight onto the history, not through record(), which would discard
    // the rest of the redo stack.
    this.history.push(this.apply(move));
    this.completed = false;
    return true;
  }

  /**
   * A numpad tap. The cell holds a set of digits: one digit shows as an entry,
   * two or more show as candidates — which is why tapping a second digit turns
   * an entry into pencil marks, and tapping a candidate removes it.
   */
  tapDigit(index: number, digit: number, settings: Settings): void {
    if (index < 0 || this.completed) return;
    this.record([index]);
    const b = bit(digit);

    if (this.values[index] !== 0) {
      if (this.values[index] === digit && !settings.allowSingleCandidates) {
        this.values[index] = 0;
        return;
      }
      // Demote the entry into the candidate set, then toggle the new digit in.
      this.pencils[index] = bit(this.values[index]);
      this.values[index] = 0;
    }

    // Whether this tap took a digit out of the cell rather than putting one in.
    const removing = (this.pencils[index] & b) !== 0;
    this.pencils[index] ^= b;

    // Crossing off candidates until one survives has answered the cell, so it
    // resolves to an entry however the cell was being used. Adding a lone digit
    // is different — that is what "allow single candidates" governs.
    if (popcount(this.pencils[index]) === 1 && (removing || !settings.allowSingleCandidates)) {
      this.values[index] = maskToDigit(this.pencils[index]);
      this.pencils[index] = 0;
      // Deliberately no peer cleanup here: a tap is easy to make by accident,
      // and it should never strip candidates elsewhere in the grid.
    }
  }

  /** Long-click or double-click: this digit is the answer, candidates go away. */
  forceDigit(index: number, digit: number, settings: Settings): number {
    if (index < 0 || this.completed) return 0;
    this.record([index]);
    this.values[index] = digit;
    this.pencils[index] = 0;
    return this.cleanPeers(index, digit, settings);
  }

  clearCell(index: number): void {
    if (index < 0 || this.completed) return;
    if (this.values[index] === 0 && this.pencils[index] === 0) return;
    this.record([index]);
    this.values[index] = 0;
    this.pencils[index] = 0;
  }

  /** Flag entries that disagree with the solution. */
  private markWrong(): number {
    this.errors.clear();
    for (let i = 0; i < CELLS; i++) {
      if (this.values[i] !== 0 && this.values[i] !== this.puzzle.solution[i]) this.errors.add(i);
    }
    return this.errors.size;
  }

  /** [Check] — the deliberate version, which is counted against the puzzle. */
  check(): number {
    this.checks++;
    return this.markWrong();
  }

  /**
   * The same flagging, done automatically after each move when the player has
   * asked for it. Not counted: it is a way of playing, not a hint taken.
   */
  flagMistakes(): number {
    return this.markWrong();
  }

  /**
   * Undo back to the last position where nothing on the board was wrong.
   *
   * Check tells you *that* you have gone wrong; from a grid built on a bad
   * digit, undoing by hand means guessing how far back the damage goes. Every
   * move is on the undo stack, so winding back until the board agrees with the
   * solution again finds the exact point. Returns the moves taken back.
   */
  rewindToLastCorrect(): number {
    let steps = 0;
    while (this.wrongCount() > 0 && this.undo()) steps++;
    // Wound back past the mistake, so the flags no longer describe anything.
    if (steps > 0) this.errors.clear();
    return steps;
  }

  /** Entries that disagree with the solution, without flagging them. */
  wrongCount(): number {
    let wrong = 0;
    for (let i = 0; i < CELLS; i++) {
      if (this.values[i] !== 0 && this.values[i] !== this.puzzle.solution[i]) wrong++;
    }
    return wrong;
  }

  /** Every cell filled and correct. */
  isSolved(): boolean {
    for (let i = 0; i < CELLS; i++) if (this.values[i] !== this.puzzle.solution[i]) return false;
    return true;
  }

  /**
   * The puzzle as it was when first opened: empty board, nothing to undo or
   * redo, clock and counts at zero, not finished. Undo cannot reach behind it,
   * because the board alone came back that way, with its clock and hints gone.
   */
  restart(): void {
    this.values.fill(0);
    this.pencils.fill(0);
    this.errors.clear();
    this.history.length = 0;
    this.future.length = 0;
    this.completed = false;
    this.elapsedMs = 0;
    this.hints = 0;
    this.checks = 0;
  }

  /**
   * Lazy Mode: cages with exactly one possible combination get their digits
   * written in as candidates. Counts as a single move so undo takes it all back.
   */
  fillSingleCombinationCages(): number {
    const touched: number[] = [];
    const pending: { index: number; mask: number }[] = [];

    for (const cage of this.puzzle.cages) {
      const combos = combosFor(cage.cells.length, cage.sum);
      if (combos.length !== 1) continue;
      for (const index of cage.cells) {
        if (this.values[index] !== 0 || this.pencils[index] === combos[0]) continue;
        touched.push(index);
        pending.push({ index, mask: combos[0] });
      }
    }

    if (touched.length === 0) return 0;
    this.record(touched);
    for (const { index, mask } of pending) this.pencils[index] = mask;
    return touched.length;
  }

  /**
   * Sum calculator [Auto]: pencil a combination into the cage's empty cells.
   *
   * Digits already answered in the cage are always dropped — they are spoken
   * for, and writing them back as candidates in the remaining cells is just
   * wrong. What the cage itself says is the whole of it by default: work the
   * row and column out yourself, which is the puzzle.
   *
   * `trimBlocked` hands that step to the app instead, so each cell also drops
   * whatever its own row, column or box already rules out.
   */
  fillCombination(cageIndex: number, mask: number, settings: Settings): number {
    const cage = this.puzzle.cages[cageIndex];
    const targets = cage.cells.filter((c) => this.values[c] === 0);
    if (targets.length === 0) return 0;

    let placed = 0;
    for (const c of cage.cells) if (this.values[c] !== 0) placed |= bit(this.values[c]);
    const available = mask & ~placed;

    this.record(targets);
    for (const c of targets) {
      let blocked = 0;
      if (settings.trimBlockedCandidates) {
        for (const p of PEERS[c]) if (this.values[p] !== 0) blocked |= bit(this.values[p]);
      }
      this.pencils[c] = available & ~blocked;
    }
    return targets.length;
  }

  /**
   * What a solver would do next from the answers currently on the board, so a
   * hint can explain itself instead of just filling a digit in silently.
   *
   * Worked from the entries alone, deliberately: the player's own pencil marks
   * may be wrong or incomplete, and a hint built on those could mislead.
   */
  nextLogicalStep(): Step | null {
    const single = this.lastDigitLeft();
    if (single) return single;

    const start = new Uint16Array(CELLS).fill(0b111111111);
    for (let i = 0; i < CELLS; i++) if (this.values[i] !== 0) start[i] = bit(this.values[i]);
    const cons = buildConstraints(this.puzzle.cages);

    /*
     * Run forward until a step actually answers a cell. The early steps are
     * usually broad eliminations — "the cage total rules these digits out" —
     * touching dozens of cells at once, which is true but useless as a hint.
     * What a player wants is a cell they can fill and the reason for it, so
     * the elimination that gets there is only offered if nothing does.
     */
    let fallback: Step | null = null;
    for (let guard = 0; guard < 80; guard++) {
      const step = nextStep(start, cons);
      if (step === null) break;
      if (step.solved) return step;
      fallback ??= step;
    }
    return fallback;
  }

  /**
   * An empty cell whose row, column, box and cage already hold the other eight
   * digits. The solver treats those as bookkeeping and fills them in without a
   * word, which is right for grading and wrong for a hint: near the end of a
   * puzzle they are all that is left, and it had nothing to say.
   */
  private lastDigitLeft(): Step | null {
    for (let cell = 0; cell < CELLS; cell++) {
      if (this.values[cell] !== 0) continue;
      let left = ALL_DIGITS;
      for (const p of PEERS[cell]) if (this.values[p] !== 0) left &= ~bit(this.values[p]);
      for (const c of this.cageAt(cell).cells) if (this.values[c] !== 0) left &= ~bit(this.values[c]);
      if (popcount(left) !== 1) continue;
      return {
        technique: 'naked single',
        difficulty: 1,
        cells: [cell],
        solved: { cell, digit: maskToDigit(left) },
      };
    }
    return null;
  }

  /**
   * Every technique a solver needs to get from the bare cages to the answer,
   * counted. There are no givens in a killer sudoku, so this describes the
   * puzzle itself rather than the route the player happened to take — which is
   * what makes it worth showing once the puzzle is done.
   *
   * Ordered hardest first. Empty if the stack cannot finish it unaided.
   */
  solveTrace(): { technique: string; difficulty: number; count: number }[] {
    const candidates = new Uint16Array(CELLS).fill(0b111111111);
    const cons = buildConstraints(this.puzzle.cages);
    const seen = new Map<string, { technique: string; difficulty: number; count: number }>();

    // Generous, but bounded: a hard grid runs to a few hundred steps.
    for (let guard = 0; guard < 2000; guard++) {
      const step = nextStep(candidates, cons);
      if (step === null) break;
      const tally = seen.get(step.technique);
      if (tally) tally.count++;
      else seen.set(step.technique, { technique: step.technique, difficulty: step.difficulty, count: 1 });
    }

    return [...seen.values()].sort((a, b) => b.difficulty - a.difficulty || b.count - a.count);
  }

  /**
   * Pencil in the basic candidates for every empty cell: the digits not
   * already placed in its row, column, box or cage, and still part of some
   * way of making the cage's sum. One move, so a single undo takes the lot
   * back.
   *
   * One pass, worked from placed digits only — never from other cells'
   * marks, and never from the solver. The solver version left exactly one
   * mark per cell on an untouched grid, and it was the answer: Fill solved
   * five of six live puzzles outright. A pencil is not an oracle. Hints and
   * the solve trace keep the full solver, where explaining is the point.
   *
   * Returns -1 if some empty cell has no digit left — an entry is wrong,
   * and filling from an impossible position would write nonsense.
   */
  fillAllCandidates(): number {
    /*
     * What each cage still allows, the same for all its empty cells: the
     * digits in some combination of the right count and remaining sum that
     * avoids the digits the cage already holds. Every cell is in exactly
     * one cage, so this covers the board.
     */
    const candidates = new Uint16Array(CELLS);
    for (const cage of this.puzzle.cages) {
      let placedMask = 0;
      let placedSum = 0;
      let empty = 0;
      for (const c of cage.cells) {
        if (this.values[c] === 0) empty += 1;
        else {
          placedMask |= bit(this.values[c]);
          placedSum += this.values[c];
        }
      }
      if (empty === 0) continue;
      let allowed = 0;
      for (const m of findCombos(empty, cage.sum - placedSum, 0, placedMask)) allowed |= m;
      for (const c of cage.cells) if (this.values[c] === 0) candidates[c] = allowed;
    }

    for (let i = 0; i < CELLS; i++) {
      if (this.values[i] !== 0) continue;
      let mask = candidates[i];
      for (const p of PEERS[i]) if (this.values[p] !== 0) mask &= ~bit(this.values[p]);
      if (mask === 0) return -1;
      candidates[i] = mask;
    }

    const targets: number[] = [];
    for (let i = 0; i < CELLS; i++) {
      if (this.values[i] === 0 && this.pencils[i] !== candidates[i]) targets.push(i);
    }
    if (targets.length === 0) return 0;

    this.record(targets);
    for (const i of targets) this.pencils[i] = candidates[i];
    return targets.length;
  }
}
