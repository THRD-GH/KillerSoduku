import { BELTS, LEVELS } from '../core/generator.ts';
import type { Level, PuzzleId, Source } from '../core/types.ts';
import { SOURCES, displayPuzzleId, formatPuzzleId, sourceLabel } from '../core/types.ts';
import { allSaves, levelStats, loadHistory, savedIds, unplayedNumbers } from '../game/storage.ts';
import { buildStamp, el, formatTime } from '../kit/dom.ts';
import { helpIcon, settingsIcon, statsIcon } from '../kit/icons.ts';
import { numberPicker } from '../kit/number-picker.ts';
import { openOverlay } from '../kit/panels.ts';
import { bindTap } from '../kit/taps.ts';
import { themeToggle } from '../kit/theme.ts';
import { resumeWords } from '../kit/unfinished.ts';
import { belt } from './belt.ts';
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
        themeToggle(() => ctx.settings, (theme) => ctx.setTheme(theme)),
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
  resumeBtn.textContent = resumeWords(parked.map(({ id }) => displayPuzzleId(id)));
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
      el('span', { class: 'source-name' }, sourceLabel(source)),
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
      title: `Choose ${sourceLabel(source).toLowerCase()} puzzle number`,
      'aria-label': `Choose ${sourceLabel(source).toLowerCase()} puzzle number for level ${level}`,
    });
    pick.textContent = '#';
    if (size > 0) pick.addEventListener('click', () => openPicker(ctx, level, source));

    // Each pool is its own grid column, so it goes straight onto the row.
    row.append(el('div', { class: 'source-row' }, button, pick));
  }

  return row;
}

/**
 * The puzzle numbers not yet played in this level and pool. A Classic pool runs
 * to thousands, so they come two hundred at a time.
 */
export function openPicker(ctx: AppContext, level: Level, source: Source): void {
  const size = poolSize(ctx, level, source);
  const idOf = (number: number): PuzzleId => ({ level, number, source });
  ctx.history = loadHistory();

  openOverlay((close) => {
    const numbers = numberPicker({
      size,
      perTab: 200,
      free: unplayedNumbers(ctx.history, level, source, size),
      underWay: (n) => savedIds().has(formatPuzzleId(idOf(n))),
      name: (n) => displayPuzzleId(idOf(n)),
      play: (n) => {
        close();
        ctx.playPuzzle(idOf(n));
      },
    });
    const cancel = el('button', { class: 'btn wide' }, 'Cancel');
    cancel.addEventListener('click', close);
    return el(
      'div',
      { class: 'panel' },
      el('h2', {}, `${BELTS[level].name} · ${sourceLabel(source)}`),
      numbers,
      el('div', { class: 'panel-footer' }, cancel),
    );
  });
}
