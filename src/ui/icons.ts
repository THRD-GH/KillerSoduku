/** The drawings only this game has. The rest are in the kit, and so is the pen. */
import { icon, line } from '../kit/icons.ts';
import type { Shape } from '../kit/icons.ts';

/** Undo: a hooked arrow pointing back on itself. Redo is the same arrow the other way about. */
export const undoArrow = (mirrored = false): SVGSVGElement =>
  mirrored
    ? icon(19, line('M11.333 6H6a3.333 3.333 0 0 0 0 6.667h3.333', 1.533), line('M8.667 3.333 11.333 6 8.667 8.667', 1.533))
    : icon(19, line('M4.667 6H10a3.333 3.333 0 0 1 0 6.667H6.667', 1.533), line('M7.333 3.333 4.667 6 7.333 8.667', 1.533));

/**
 * The verdict on a finished puzzle. One drawing, turned over for the other
 * answer — a thumb that is the same shape either way up reads as one judgement
 * with two outcomes, rather than as two unrelated marks.
 */
export function thumbIcon(up: boolean, size = 15): SVGSVGElement {
  const cuff = 'M2.4 7.2h1.4a.8.8 0 0 1 .8.8v5a.8.8 0 0 1-.8.8H2.4a.8.8 0 0 1-.8-.8V8a.8.8 0 0 1 .8-.8z';
  const hand = 'M5.6 13.8h5.2c.9 0 1.6-.6 1.8-1.4l1-3.9c.2-.9-.4-1.7-1.4-1.7H9.4l.5-2.9c.2-1-.5-1.9-1.5-1.9L5.6 7.2z';
  const shapes = [cuff, hand].map((d): Shape => {
    const [tag, attributes] = line(d, 1.3);
    return [tag, up ? attributes : { ...attributes, transform: 'rotate(180 8 8)' }];
  });
  return icon(size, ...shapes);
}

/** Home: the main screen, from anywhere that is not it. */
export const homeIcon = (size = 19): SVGSVGElement =>
  icon(size, line('M2.4 8 8 2.9 13.6 8', 1.4), line('M4.1 7.4v5.7h7.8V7.4', 1.4), line('M8 13.1V9.8', 1.4));
