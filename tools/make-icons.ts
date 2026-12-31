/**
 * Draws the app icons and writes them as PNGs. Run it by hand when the drawing
 * changes:
 *
 *   npm run icons
 */
import { FIGURES, writeAppIcons } from './kit/app-icons.ts';
import type { Canvas, Colour } from './kit/app-icons.ts';

/* The board's own palette: cream stock, ink rules, one ochre wash. */
const STOCK: Colour = [250, 246, 236, 255];
const INK: Colour = [22, 18, 12, 255];
const RULE: Colour = [168, 158, 141, 255];
const CAGE: Colour = [110, 102, 90, 255];
const WASH: Colour = [190, 150, 60, 90];

/**
 * A cage outline with the top-left corner cut out for its total — the detail
 * that says killer sudoku rather than sudoku, and the same one the board draws.
 */
function notchedCage(c: Canvas, x: number, y: number, w: number, h: number, notch: number, t: number): void {
  c.line(x + notch, y, x + w, y, t, CAGE);
  c.line(x + w, y, x + w, y + h, t, CAGE);
  c.line(x + w, y + h, x, y + h, t, CAGE);
  c.line(x, y + h, x, y + notch * 0.7, t, CAGE);
}

/**
 * The icon: a corner of the board. Cream stock, a hairline between the cells
 * and heavy ink at the frame, a cage over the top two with the notch cut for
 * its total, and one answer written in on the cursor's wash.
 *
 * Two cells across rather than three. At 48px — the size in a task bar, and
 * the one that decides whether an icon works — a 3x3 put five things on screen
 * and none of them could be read.
 */
function corner(c: Canvas, side: number, margin: number): void {
  const grid = side - margin * 2;
  const cell = grid / 2;
  const hair = side * 0.012;

  c.rect(margin, margin + cell, cell, cell, WASH);
  c.rect(margin + cell - hair / 2, margin, hair, grid, RULE);
  c.rect(margin, margin + cell - hair / 2, grid, hair, RULE);
  c.frame(margin, margin, grid, side * 0.03, INK);

  const inset = cell * 0.14;
  notchedCage(c, margin + inset, margin + inset, grid - inset * 2, cell - inset * 2, cell * 0.5, side * 0.018);

  // The total: 15.
  const x = margin + inset + cell * 0.02;
  const y = margin + inset - cell * 0.02;
  const h = cell * 0.3;
  const w = h * 0.5;
  c.strokes(FIGURES[1], x, y, w, h, side * 0.02, INK);
  c.strokes(FIGURES[5], x + w * 1.3, y, w, h, side * 0.02, INK);

  const tall = cell * 0.56;
  const wide = tall * 0.62;
  c.strokes(FIGURES[7], margin + (cell - wide) / 2, margin + cell + (cell - tall) / 2, wide, tall, side * 0.042, INK);
}

writeAppIcons({ background: STOCK, draw: corner });
