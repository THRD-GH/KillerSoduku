# Killer Sudoku

A web killer sudoku with a compact touch-first control scheme, six belts
from white to black and numbered-puzzle history.

Vite + TypeScript, no runtime dependencies. `npm run dev`, `npm run build`,
`npm test`.

## Installing

It is a PWA: installable from the browser, and it runs offline. The service
worker precaches the app shell (about 210 kB) and caches each level's Classic puzzle
pack the first time you open that level, so the 1.2 MB of packs is not part of
the install. New puzzles are generated locally and work offline from the start.

`npm run build` regenerates `dist/sw.js` from the actual build output, so the
precache list always matches the hashed filenames. `npm run icons` redraws the
app icons.

What the DanDoku games share comes from
[dandoku-kit](https://github.com/THRD-GH/dandoku-kit): the files under
`tools/kit/` and `src/kit/` are that kit's, pinned by `kit.lock.json`, and are
changed in the kit and taken with `node tools/kit/kit.ts take <version>`, never
edited here.
The build stops if one differs from its release.

## Rules

Normal sudoku, plus: the digits in a dashed cage add up to the small number in
its corner, and no digit repeats inside a cage. There are no given digits — the
cages are the whole puzzle.

## Controls

The cell holds a *set* of digits: one digit displays as an answer, two or more
display as pencil marks. That single idea explains the whole keypad.

| Gesture | Effect |
| --- | --- |
| Tap cell | Select it |
| Tap keypad digit | Toggle that digit in the cell |
| Hold or double-tap keypad digit | Make it the answer, and take that digit out of the candidates in its row, column, box and cage |
| Hold CLEAR | Empty the cell |
| Hold a cell | Pause, as the Pause button does. Hold the pause screen, or press Escape, to continue |

Keyboard: arrows move, `1` to `9` toggle, `Shift` and a digit makes it the
answer, `Backspace` clears, `Z` undo, `Shift+Z` or `Y` redo, `H` hint, `C` check,
`S` calculator, `Esc` pause. Where Settings asks for a hold on Hint or Check,
it is `Shift` with the letter.

**Buttons** — Check (flag wrong entries), Hint, Sum (combination calculator),
Restart, New and the undo/redo arrows. Undo winds back as far as the empty grid; redo goes
forward until a new move abandons it. The tally totals cage sums for
innie/outie arithmetic: tap to count the selected cage, tap a counted cage
again to take it back off, hold to clear the lot; each cage counts once, and
counted cages are tinted on the grid. The white box
is the clock; tap to hide it, it keeps running.

Hint takes the shortest way to a cell the board settles, names its digit and
explains the first step, which can always be seen on the board as it is. It only
fills the digit in if you ask it to. The engine is the kit's (`src/kit/hint.ts`),
and the cages are its rules (`src/core/cage-rules.ts`). Where the techniques
settle nothing, it says so and gives the digit. With a wrong entry on the board
it says that instead. Check
offers to rewind: winding the board back to the last position where nothing was
wrong, so a run built on a bad digit does not have to be unpicked by hand. Redo
puts it back. The in-game menu also has Fill all candidates, Rewind and Share
this puzzle (a link that opens the same grid anywhere).

Insights, on the panel of a solved puzzle, lists every technique the grid needs
and how often, the hardest first, so the belt can be checked against what the
grid really asked of you. Stats opens on
running totals: solved, average, best, day streak, hints and checks, and where
the solving has happened across the six belts.

The bar on the main page holds night mode, stats, help and settings. Night mode
swaps Day with whichever dark theme was last in use.

**Settings** — *Game*: how many New puzzles each belt offers, Allow single
candidates, Tidy candidates, flagging mistakes as you go, trimming what the
calculator writes in, Lazy mode (pencil in cages with only one possible
combination), and which of Clear, Check, Hint and Undo need a hold. *Display*:
Theme (Day, Night, High contrast), Background, Keypad side in landscape, Keypad
orientation, highlighting, the timer and target time, and Keep the screen awake.
Export data writes history, settings and every parked game to a file; Import data
puts them back — a backup worth taking, because a browser can clear its storage
without warning. Check for updates asks the site at once, and restarts the game if
there is a new version.

Every puzzle keeps its own save, undo history included, so leaving one part-way
and coming back to it later loses nothing. Keypad orientation puts the digits on
the left (the default) or on the right under a right thumb, with the action
buttons across from them. On a phone held sideways, and in a laptop window lower
than 790 px, the controls stand beside the board, numbers on top, and Keypad side
in landscape says on which side: the right, unless you played before there were
two settings and had it on the left. The grid is marked up for screen readers:
each cell reads out its position, its cage and what is in it.

The high-contrast theme is drawn from a colour-blind-safe palette — no meaning
rests on telling red from green — and backs up each colour with a shape: wrong
answers are struck through, solved-but-unwritten cells are ringed, and cages
counted into the tally carry a corner dot.

## Puzzles

Every level offers two pools, with separate history and separate numbering:

- **Classic** — 5,200 hand-picked grids, grouped into six difficulty levels
  `3-10`. Requires importing the packs (below).
- **New** — generated on demand and seeded from `(level, number)`, numbered
  `3-N10`. Same seed, same grid, on every device, forever — but the supply is
  unlimited and nothing has to ship with the app. 500 per belt, or up to 5,000
  if Settings says so.

Played puzzles drop out of their pool until put back from Stats. Stats shows
the running totals, the unfinished games and the per-level history all at once;
tap an unfinished row to pick that game up. Installed as a PWA, the phone's
back gesture closes the open panel, then returns to the menu, and only leaves
the app from the menu itself. The board you finished last stays within reach
until you start another puzzle: Stats leads back to it, and the main page has a
Finished board button for it.

### The Classic packs

`public/packs/` is committed, so the site works as-is with no import step, and
Vite copies it into `dist/` on build.

The repository includes the curated Classic collection so the deployed game works
without an import step. It remains optional: removing `public/packs/` disables
Classic gracefully and leaves the locally generated New pool fully playable.

To rebuild the JSON packs from archived `.nks` source files:

```bash
node tools/import-packs.ts <dir-with-nks-files>
```

Which level a puzzle belongs to is *not* the filename. The packs are sharded
across six files whose difficulty is flat — mean solver score 2.40, 2.70, 2.42,
3.05, 2.80, 2.45, in no order at all. The level is the rating digit in the first
field, which does climb: 1.85, 1.45, 2.05, 2.80, 4.00, 4.06. `analyse-packs.ts`
runs both groupings so that conclusion can be re-checked rather than trusted.

### What the Classic packs told us

The hand-picked Classic collection contains 5,200 puzzles, enough to measure its design
rather than guess. Three findings shaped this generator:

- **No single-cell cages, anywhere.** A one-cell cage is just a given digit.
  Sizes start at 2 in all six packs.
- **Cages run to nine cells**, with a long tail: 2:51%, 3:27%, 4:12%, 5:6%,
  6:2%, 7:1%, 8:0.3%, 9:0.1%. Nine-cell cages are rare but real, and worth
  supporting: one sums to 45 and holds every digit, so it constrains almost
  nothing except that its own cells differ — which makes it a genuinely hard
  feature to play against. Cage arc consistency stops enumerating past seven
  cells, so a plain no-repeat-within-a-cage rule is what keeps those correct.
- **Mean cage size is ~2.85 at every level.** Their ladder is *not* built from
  bigger cages. Grouped by the packs' own internal rating the mean drifts only
  2.54 → 3.30, so cage size is texture with a slight lean, not difficulty.

Cage layout matters more than cage size: a badly laid-out grid of large cages
can be trivial, and a tight grid of small ones can be stubborn.

### How generation works

Random cage layouts almost never produce a unique solution — at larger cage
sizes only about 3% do, and rejecting the rest is slow. So the generator works
the other way round:

1. Fill a random solved grid.
2. Tile it with dominoes and triominoes. Cages that small make the puzzle
   heavily over-constrained, so most tilings are already uniquely solvable and
   the rest are discarded cheaply. A cell with no free partner is folded into a
   neighbouring cage rather than left as a single — that is what the Classic
   packs do, and what stops stray givens appearing at high levels.
3. Merge adjacent cages one at a time, keeping only merges that leave the puzzle
   uniquely solvable. Merging only ever loosens a puzzle, so this walks a ladder
   from "trivially over-constrained" up to "as loose as it can get".
4. Classify rungs near the level's intended texture and take one whose
   difficulty matches.

Pure dominoes would merge 2+2 into 4 and never produce a three-cell cage, so
some of the base is seeded as triominoes — more of it at the higher levels.

Merging is then steered towards the Classic cage-size distribution: each
candidate merge is ranked by how short the resulting size currently is of its
target share. The shortfall has to be measured *relative to each size's own
target*. Ranking by absolute share instead — the obvious way — always favours
the common sizes, and since large cages are the stepping stones to larger ones,
measured runs lost every 9-cell cage and most 6s and 7s. The cost of the
relative measure is a lighter share of 4-cell cages (~7% against their 12%),
which is the better trade for grids that span the full range.

Generation runs in a worker behind a spinner and results are cached. The lower
belts take a second or two, the higher ones up to half a minute, so the next
puzzle is made while this one is being played.

### Difficulty

A puzzle is only as hard as the hardest step it forces. The solver always
reaches for the cheapest technique that still makes progress, and a puzzle is
rated by how far up the stack it had to go:

| Difficulty | Techniques |
| --- | --- |
| 1 | naked singles, hidden singles, no repeat within a cage |
| 2 | cage combinations |
| 3 | locked candidates (pointing/claiming), cage arc consistency, cages sharing a unit |
| 4 | naked subsets, hidden subsets |
| 5 | cage locking, innies/outies of a unit |
| 6 | innies/outies across several units, a cage across a unit's edge |
| 7 | X-wing |

New puzzles are graded on how much work they are together with the hardest step
they force (`BELT_GRADING` in `src/core/generator.ts`): White aims to stay
within difficulty 3, Yellow and Green ask for more work, and Blue, Brown and Black
aim for steps of difficulty 6. Classic puzzles keep the level they came with. The
techniques finish nearly all of them; on a few of the harder ones they stop before
the end.

An earlier version rated puzzles purely on 45-rule usage. That was wrong — it
fixated on one technique, and with no given digits nearly every killer grid
needs the 45-rule at least once, so it could not separate an easy puzzle from a
hard one. Sampling with the full stack gives a real spread.

Caveat worth stating: the rating measures difficulty *relative to this solver's
technique set*. A solver that knows swordfish or cage-splitting would rate some
of these lower. It is a consistent ladder, not an absolute one.

## Tools

```bash
node tools/hint-test.ts [n]      # solve n puzzles per belt with hints alone
node tools/state-test.ts         # what is stored, dealt, thrown away and restored
node tools/calibrate.ts [n]      # generate n puzzles per level and verify them
node tools/calibrate.ts spread   # what techniques the merge ladder demands
node tools/import-packs.ts <dir> # build public/packs/ from the .nks files
node tools/verify-packs.ts [n]   # prove the imported packs parse and solve
node tools/analyse-packs.ts <dir> # which pack grouping is really the level
```

`calibrate.ts` checks every generated puzzle has exactly one solution, that the
solution is the grid the cages were cut from, that the cages partition all 81
cells and total 405, that no cage repeats a digit, that no cage is a single
cell, and that the size cap holds. It also prints the cage-size distribution
next to the hand-picked Classic collection for comparison.
