import { BELTS, LEVELS } from '../core/generator.ts';
import type { Level, Source } from '../core/types.ts';
import { SOURCES, displayPuzzleId, formatPuzzleId, sourceLabel } from '../core/types.ts';
import { allSaves, levelStats, loadHistory, savedIds, unplayedNumbers } from '../game/storage.ts';
import { buildStamp, clear, el, formatTime } from '../kit/dom.ts';
import { openOverlay, toast } from '../kit/panels.ts';
import { bindTap } from '../kit/taps.ts';
import { belt } from './belt.ts';
import { helpIcon, settingsIcon, statsIcon } from './icons.ts';
import { themeToggle } from './theme-toggle.ts';
import type { AppContext } from './app-context.ts';
import { openLevelInfo } from './level-info.ts';
import { openUnfinishedPicker } from './unfinished-picker.ts';

/**
 * Choose Level. Each level offers curated Classic grids and freshly
 * generated ones, as separate pools with separate history. A tap starts a
 * random unplayed puzzle from that pool; a hold picks a number.
 */
export function buildMenu(ctx: AppContext): HTMLElement {
  // Afresh, here and in the picker: another open copy may have added to it.
  ctx.history = loadHistory();

  // 'menu' marks the one screen that spreads into two columns in landscape.
  const screen = el('div', { class: 'screen menu' });

  // The same four, in the same order, as on Kakuro's main page.
  const action = (label: string, icon: SVGSVGElement, run: () => void): HTMLElement => {
    const button = el('button', { class: 'icon-button', type: 'button', 'aria-label': label, title: label });
    button.append(icon);
    button.addEventListener('click', run);
    return button;
  };

  screen.append(
    el(
      'div',
      { class: 'titlebar' },
      el('span', { class: 'id' }, 'KILLER SUDOKU'),
      el(
        'div',
        { class: 'titlebar-actions' },
        themeToggle(ctx),
        action('Stats', statsIcon(), () => ctx.goStats(1)),
        action('How to play', helpIcon(), () => ctx.openHelp()),
        action('Settings', settingsIcon(), () => ctx.openSettings()),
      ),
    ),
    // The kicker names the family this belongs to, as the other DanDoku games
    // do. No subtitle under the title: every level says what it asks along its
    // own row.
    el(
      'div',
      { class: 'hero' },
      el('p', { class: 'kicker' }, 'DanDoku · Killer'),
      el('h1', {}, 'Pick your belt.'),
    ),
  );

  const resumeBtn = el('button', { class: 'btn primary wide' });
  const finishedBtn = el('button', { class: 'btn wide' }, 'Finished board');
  const resumeActions = el('div', { class: 'actions' }, resumeBtn, finishedBtn);
  const parked = allSaves();
  const finished = ctx.finishedBoard;
  resumeBtn.hidden = parked.length === 0;
  finishedBtn.hidden = finished === null;
  resumeActions.hidden = resumeBtn.hidden && finishedBtn.hidden;
  screen.classList.toggle('two-buttons', !resumeBtn.hidden && !finishedBtn.hidden);
  resumeBtn.textContent =
    parked.length === 1 ? `Resume ${displayPuzzleId(parked[0].id)}` : `${parked.length} unfinished games`;
  resumeBtn.addEventListener('click', () => {
    const saves = allSaves();
    if (saves.length === 1) ctx.playPuzzle(saves[0].id);
    else if (saves.length > 1) openUnfinishedPicker(ctx);
  });
  if (finished !== null) finishedBtn.setAttribute('aria-label', `Finished board ${displayPuzzleId(finished)}`);
  finishedBtn.addEventListener('click', () => ctx.openFinishedBoard());

  const list = el('div', { class: 'levels' });
  for (const level of LEVELS) list.append(buildLevelPanel(ctx, level));
  screen.append(list);

  /*
   * Under the levels rather than over them. Picking up an unfinished game is
   * the shorter errand, but the screen is called Choose Level and it was
   * putting a button between that instruction and the levels themselves — and
   * the button comes and goes with whether anything is unfinished, so the whole
   * list moved down the screen depending on it.
   */
  screen.append(resumeActions);

  // Said only once the look for the packs has come back empty: until then the
  // counts are missing on every start, and the line would flash up each time.
  if (ctx.packsChecked && !ctx.packCounts) {
    screen.append(
      el('p', { class: 'hint-line' }, 'No Classic puzzle collection is installed, so New puzzles are available.'),
    );
  }
  screen.append(el('p', { class: 'build-stamp' }, buildStamp()));
  return screen;
}

function poolSize(ctx: AppContext, level: Level, source: Source): number {
  return source === 'classic' ? (ctx.packCounts?.[level] ?? 0) : ctx.newPoolSize;
}

const poolLabel = (source: Source): string => sourceLabel(source);

/** One level as three columns: the difficulty, then each of its two pools. */
function buildLevelPanel(ctx: AppContext, level: Level): HTMLElement {
  const row = el(
    'div',
    { class: 'level' },
    el(
      'button',
      {
        class: 'level-head',
        'aria-label': `Explain the ${BELTS[level].name}, ${BELTS[level].rank}`,
        title: `What the ${BELTS[level].name} involves`,
      },
      // Belt and its name on the first line with the badge at the end of it,
      // the rank and what the belt stands for on the second. The third line,
      // under the width of the panel, is what the puzzles will ask of you.
      el(
        'span',
        { class: 'belt-line' },
        belt(level, 40),
        el('span', { class: 'name' }, BELTS[level].name),
        el('span', { class: 'level-info-badge', 'aria-hidden': 'true' }, '?'),
      ),
      el('span', { class: 'rank' }, `${BELTS[level].rank} · ${BELTS[level].descriptor}`),
      el('span', { class: 'level-asks' }, BELTS[level].asks),
    ),
  );

  const levelHead = row.querySelector<HTMLButtonElement>('.level-head');
  levelHead?.addEventListener('click', () => openLevelInfo(level));

  for (const source of SOURCES) {
    const size = poolSize(ctx, level, source);
    const left = size === 0 ? 0 : unplayedNumbers(ctx.history, level, source, size).length;

    const stat = levelStats(ctx.history, level, source, size);
    const button = el(
      'button',
      { class: `source ${source}`, disabled: size === 0 },
      el('span', { class: 'source-name' }, poolLabel(source)),
      el(
        'span',
        { class: 'source-meta' },
        el('span', {}, size === 0 ? 'not installed' : `${left} left`),
        // Its own piece, so that it can give way whole where there is no room.
        size === 0 || stat.averageMs === null ? null : el('span', {}, ` · ${formatTime(stat.averageMs)}`),
      ),
    );
    if (size > 0) {
      bindTap(button, {
        onTap: () => ctx.playRandom(level, source),
        onLong: () => openPicker(ctx, level, source),
      });
    }

    // Picking a specific puzzle used to need a long-press, which nobody finds
    // on a phone. It gets its own button.
    const pick = el('button', {
      class: 'pick',
      disabled: size === 0,
      title: `Choose ${poolLabel(source).toLowerCase()} puzzle number`,
      'aria-label': `Choose ${poolLabel(source).toLowerCase()} puzzle number for level ${level}`,
    });
    pick.textContent = '#';
    if (size > 0) pick.addEventListener('click', () => openPicker(ctx, level, source));

    // Each pool is its own grid column, so it goes straight onto the row.
    row.append(el('div', { class: 'source-row' }, button, pick));
  }



  return row;
}

/** Puzzle numbers per range tab. A Classic pool runs to thousands. */
const RANGE_SIZE = 200;

/**
 * The list of puzzle numbers not yet played in this level and pool.
 *
 * Classic pools hold thousands, so the numbers are broken into ranges and only
 * one range is drawn at a time — a flat list is a wall of buttons nobody reads.
 * A box for typing a number outright covers the case where you know the one
 * you want.
 */
export function openPicker(ctx: AppContext, level: Level, source: Source): void {
  const size = poolSize(ctx, level, source);
  ctx.history = loadHistory();
  const available = new Set(unplayedNumbers(ctx.history, level, source, size));

  openOverlay((close) => {
    const play = (n: number): void => {
      close();
      ctx.playPuzzle({ level, number: n, source });
    };

    const ranges: { from: number; to: number; free: number }[] = [];
    for (let from = 1; from <= size; from += RANGE_SIZE) {
      const to = Math.min(from + RANGE_SIZE - 1, size);
      let free = 0;
      for (let n = from; n <= to; n++) if (available.has(n)) free++;
      ranges.push({ from, to, free });
    }
    // Open on the first range that still has something to play.
    let current = Math.max(0, ranges.findIndex((r) => r.free > 0));

    const tabs = el('div', { class: 'picker-ranges' });
    const grid = el('div', { class: 'picker' });
    const summary = el('p', { class: 'summary' });

    const draw = (): void => {
      clear(tabs);
      if (ranges.length > 1) {
        for (const [i, range] of ranges.entries()) {
          const tab = el(
            'button',
            { class: `btn ${i === current ? 'on' : ''}`.trim(), disabled: range.free === 0 },
            `${range.from}–${range.to}`,
          );
          tab.addEventListener('click', () => {
            current = i;
            draw();
          });
          tabs.append(tab);
        }
      }

      const range = ranges[current];
      clear(grid);
      let shown = 0;
      for (let n = range.from; n <= range.to; n++) {
        if (!available.has(n)) continue;
        shown++;
        const b = el('button', { class: 'btn' }, displayPuzzleId({ level, number: n, source }));
        b.addEventListener('click', () => play(n));
        grid.append(b);
      }
      if (shown === 0) {
        grid.append(
          el('p', { class: 'summary' }, 'Nothing left here. Put some back in Stats, or try another range.'),
        );
      }

      summary.textContent =
        available.size === 0
          ? 'Every puzzle here has been played. Put some back in Stats.'
          : `${available.size} of ${size} available` +
            (ranges.length > 1 ? ` · showing ${range.from} to ${range.to}` : '');
    };

    // Straight to a number, for when you already know which one you want.
    const jump = el('input', {
      type: 'number',
      min: 1,
      max: size,
      inputmode: 'numeric',
      placeholder: 'no.',
      'aria-label': 'Go to puzzle number',
    });
    const go = el('button', { class: 'btn' }, 'Go');
    const goTo = (): void => {
      const n = Number(jump.value);
      if (!Number.isInteger(n) || n < 1 || n > size) {
        toast(`Pick a number between 1 and ${size}`);
        return;
      }
      // One that is under way is picked up where it was left.
      if (!available.has(n) && !savedIds().has(formatPuzzleId({ level, number: n, source }))) {
        toast(`${displayPuzzleId({ level, number: n, source })} has been played. Put it back in Stats.`);
        return;
      }
      play(n);
    };
    go.addEventListener('click', goTo);
    jump.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') goTo();
    });

    const cancel = el('button', { class: 'btn wide' }, 'Cancel');
    cancel.addEventListener('click', close);

    draw();
    return el(
      'div',
      { class: 'panel' },
      el('h2', {}, `${BELTS[level].name} · ${poolLabel(source)}`),
      el('div', { class: 'picker-jump' }, el('label', {}, 'Go to'), jump, go),
      tabs,
      summary,
      grid,
      el('div', { class: 'panel-footer' }, cancel),
    );
  });
}
