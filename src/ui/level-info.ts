import { BELTS } from '../core/generator.ts';
import type { Level } from '../core/types.ts';
import { el } from '../kit/dom.ts';
import { openOverlay } from '../kit/panels.ts';
import { belt } from './belt.ts';

/*
 * What the generator aims for on each belt, so it has to follow BELT_GRADING in
 * core/generator.ts: White, Yellow and Green are the same techniques at three
 * lengths, and the 45 rule comes in at Blue.
 */
const LEVEL_GUIDE: Record<Level, { lead: string; techniques: string[] }> = {
  1: {
    lead: 'Singles, cage totals and locked candidates.',
    techniques: ['Singles in rows, columns and boxes', 'Cage totals and possible combinations', 'Locked candidates and cage consistency'],
  },
  2: {
    lead: 'The techniques of the White belt, with about half as much work again.',
    techniques: ['Cage totals and combinations throughout', 'Locked candidates and cage consistency'],
  },
  3: {
    lead: 'The same techniques, and longer puzzles again.',
    techniques: ['Cages in one unit ruling each other out', 'Cage combinations and locked candidates throughout'],
  },
  4: {
    lead: 'The 45 rule comes in: every row, column and box totals 45.',
    techniques: ['Innies and outies of one row, column or box', 'Innies and outies across several of them'],
  },
  5: {
    lead: 'The 45 rule again, with more work around it.',
    techniques: ['Innies and outies across several rows, columns or boxes', 'Cages that lock a digit in place'],
  },
  6: {
    lead: 'The longest puzzles here, usually with the 45 rule more than once.',
    techniques: ['All techniques from the belts below', 'In a few Classic puzzles, more than the named techniques'],
  },
};

export function openLevelInfo(level: Level): void {
  const guide = LEVEL_GUIDE[level];
  openOverlay((close) => {
    const list = el('ul', { class: 'level-techniques' });
    for (const technique of guide.techniques) list.append(el('li', {}, technique));
    const done = el('button', { class: 'btn primary wide' }, 'Got it');
    done.addEventListener('click', close);
    return el(
      'div',
      { class: 'panel level-info-panel' },
      el('div', { class: 'level-info-belt' }, belt(level, 96)),
      el('h2', {}, `${BELTS[level].name} · ${BELTS[level].rank}`),
      el('p', { class: 'level-info-descriptor' }, BELTS[level].descriptor),
      el('p', { class: 'level-info-lead' }, guide.lead),
      list,
      el('p', { class: 'summary' }, 'This is what New puzzles are made to. Classic puzzles keep the level they came with, and vary more.'),
      el('div', { class: 'panel-footer' }, done),
    );
  });
}
