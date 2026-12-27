import { el } from '../kit/dom.ts';
import { openOverlay } from '../kit/panels.ts';
import { openTutorial } from './tutorial.ts';

const SECTIONS: [string, string[]][] = [
  [
    'Rules',
    [
      'Normal sudoku rules: 1 to 9 once per row, column and box.',
      'The digits in a dashed cage must add up to the small number in its corner.',
      'A digit never repeats inside a cage.',
    ],
  ],
  [
    'Entering digits',
    [
      'Tap a cell to select it.',
      'Tap the keypad to put a digit in that cell. Two or more digits in a cell are candidates (pencil marks).',
      'Tap a candidate again to take it out.',
      'Hold a digit, or double-tap it, to make it the answer. Any candidates in the cell are cleared.',
      'An answer entered this way also takes that digit out of the candidates in its row, column, box and cage. A plain tap never does. One undo takes back the answer and puts those candidates back. Turn it off with “Tidy candidates” in Settings.',
      'Hold CLEAR to empty a cell.',
      'The selected cell’s cage total and candidates are echoed in the title bar.',
    ],
  ],
  [
    'Buttons',
    [
      'Check: marks the entries that disagree with the solution. Checks are counted, so it needs a hold unless you change that in Settings.',
      'Hint: names a cell you can fill and shows the first step towards it. It is counted only if you let it fill the digit in.',
      'Sum: opens the combination calculator.',
      'Restart: clears the grid and starts the same puzzle again.',
      'New: leaves for a fresh puzzle at the same level.',
      'Undo and redo: the two arrow buttons. Undo goes back move by move, as far as the empty grid. Redo goes forward again until you make a new move.',
      'Pause: stops the clock. You can also hold any cell.',
      'The tally adds up cage totals for innie/outie arithmetic: tap it to count the selected cage, tap again on a cage already counted to take it back off, and hold to clear the lot. Each cage counts once, and counted cages are tinted on the grid so a gap in a run is easy to spot.',
      'The white box is the clock. Tap it to hide or show the time; it keeps running.',
    ],
  ],
  [
    'Keyboard',
    [
      'Arrow keys move, and 1 to 9 enter a digit. Shift and a digit makes it the answer.',
      'Backspace or Delete clears, Z undoes, Shift+Z or Y redoes, S opens the calculator, Escape pauses.',
      'H gives a hint and C checks. When Settings asks for a hold on one of them, press Shift with the letter.',
    ],
  ],
  [
    'Pausing',
    [
      'Press Pause, or hold any cell. To continue, hold the pause screen or press Escape.',
      'The game also pauses when you switch away from the tab.',
    ],
  ],
  [
    'Sum calculator',
    [
      'Sum and cell count are filled in from the selected cage; both can be overridden.',
      'Tap a digit once to rule it out (red), again to require it (green), again for neutral.',
      'Tap a combination to strike it off when you can rule it out yourself. Tap it again to bring it back.',
      'In each combination, digits already in the cage have a solid line under them. Digits that none of its empty cells can take are red, with a dotted line.',
      'When only one combination is left that you have not struck off, Auto writes it into the cage as candidates. It is off while the sum or the number of cells is not that cage’s own.',
      'Reset clears the digit filters and every strike.',
    ],
  ],
  [
    'Levels and puzzle numbers',
    [
      'Six belts, white through black. Each has two pools: Classic plays hand-picked grids, while New makes each grid from its level and number.',
      'Tap a pool to play a random puzzle from it, hold to choose a number.',
      'Classic puzzles are numbered 3-10; New ones 3-N10. Either way the number always gives the same puzzle on every device.',
      'The two pools keep separate history. Only unplayed puzzles are offered. To play one again, tap its pink row in Stats and put it back in the pool.',
      '“Finished board” on the main page shows the puzzle you solved last once more. It is there until you start another one or close the game.',
    ],
  ],
  [
    'Stats',
    [
      'Per level and pool: puzzles played, puzzles finished, and the average of your best times.',
      'Each row shows your best time, the date you set it, and the hints and checks it took.',
      'Pink rows are used up. Green rows are back in the pool. Tap a pink row to put it back, or hold it to do so at once. The row of an unfinished game opens that game instead.',
      '“Unfinished games” lists the games you have started and not finished, across all levels and both pools, with the one you touched most recently at the top. Each row says how long ago you put it down. Tap one to pick it up, exactly where you left it. The latest 30 are kept.',
    ],
  ],
];

export function openHelp(): void {
  openOverlay((close) => {
    const walkthrough = el('button', { class: 'btn help-walkthrough', type: 'button' }, 'Show me the walkthrough');
    walkthrough.addEventListener('click', () => {
      close();
      openTutorial();
    });
    const panel = el('div', { class: 'panel' }, el('h2', {}, 'How to play'), walkthrough);
    for (const [title, lines] of SECTIONS) {
      panel.append(el('h3', {}, title));
      const ul = el('ul', { style: 'margin: 0; padding-left: 18px' });
      for (const line of lines) ul.append(el('li', {}, line));
      panel.append(ul);
    }
    const done = el('button', { class: 'btn primary' }, 'Close');
    done.addEventListener('click', close);
    panel.append(el('div', { class: 'panel-footer' }, done));
    return panel;
  });
}
