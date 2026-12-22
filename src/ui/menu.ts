import { BELTS, LEVELS } from '../core/generator.ts';
import type { Level, Source } from '../core/types.ts';
import { SOURCES, displayPuzzleId, sourceLabel } from '../core/types.ts';
import { allSaves, levelStats, unplayedNumbers } from '../game/storage.ts';
import { buildStamp, clear, el, formatTime } from '../kit/dom.ts';
import { openOverlay, toast } from './overlay.ts';
import { bindTap } from './pointer.ts';
import { belt } from './belt.ts';
import { settingsIcon } from './icons.ts';
import type { AppContext } from './app-context.ts';
import { openActionMenu } from './action-menu.ts';
import { openLevelInfo } from './level-info.ts';
import { openUnfinishedPicker } from './unfinished-picker.ts';
import { openTutorial } from './tutorial.ts';

/**
 * Choose Level. Each level offers curated Classic grids and freshly
 * generated ones, as separate pools with separate history. A tap starts a
 * random unplayed puzzle from that pool; a long-click picks a number.
 */
export function buildMenu(ctx: AppContext): HTMLElement {
  // 'menu' marks the one screen that spreads into two columns in landscape.
  const screen = el('div', { class: 'screen menu' });

  const settingsBtn = el('button', {
    class: 'iconbtn corner-settings',
    'aria-label': 'Settings',
    title: 'Settings',
  });
  settingsBtn.append(settingsIcon());
  settingsBtn.addEventListener('click', () => ctx.openSettings());

  const menuBtn = el('button', { class: 'iconbtn', 'aria-label': 'Menu' });
  menuBtn.append(el('i'), el('i'), el('i'));
  menuBtn.addEventListener('click', () => openMainMenu(ctx));

  screen.append(
    el(
      'div',
      { class: 'titlebar' },
      menuBtn,
      el('span', { class: 'id' }, 'KILLER SUDOKU'),
      // Settings one tap away at the far end of the bar, as Kakuro keeps it.
      // The rest of what the burger holds stays behind the burger.
      settingsBtn,
    ),
    // The kicker names the family this belongs to, as the other DanDoku games
    // do. No subtitle under the title: every level says what it asks along its
    // own row, and the line at the foot still explains the two pools.
    el(
      'div',
      { class: 'hero' },
      el('p', { class: 'kicker' }, 'DanDoku · Killer'),
      el('h1', {}, 'Pick your belt.'),
    ),
  );

  const resumeBtn = el('button', { class: 'btn primary wide' });
  const resumeActions = el('div', { class: 'actions' }, resumeBtn);
  const refreshResume = (): void => {
    const saves = allSaves();
    resumeActions.hidden = saves.length === 0;
    resumeBtn.textContent =
      saves.length === 1
        ? `Resume ${displayPuzzleId(saves[0].id)}`
        : `${saves.length} unfinished games`;
  };
  resumeBtn.addEventListener('click', () => {
    const saves = allSaves();
    if (saves.length === 1) ctx.playPuzzle(saves[0].id);
    else if (saves.length > 1) openUnfinishedPicker(ctx, refreshResume);
  });
  refreshResume();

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

  screen.append(
    el(
      'p',
      { class: 'hint-line' },
      ctx.packCounts
        ? 'Train the forms, then play freely — hand-picked Classics, endless New. The dojo never closes.'
        : 'No Classic puzzle collection is installed, so New puzzles are available.',
    ),
    el('p', { class: 'build-stamp' }, buildStamp()),
  );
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
        size === 0
          ? 'not installed'
          : `${left} left${stat.averageMs === null ? '' : ` · ${formatTime(stat.averageMs)}`}`,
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
          el('p', { class: 'summary' }, 'Nothing left here. Release some in Stats, or try another range.'),
        );
      }

      summary.textContent =
        available.size === 0
          ? 'Every puzzle here has been played. Release some in Stats.'
          : `${available.size} of ${size} available` +
            (ranges.length > 1 ? ` · showing ${range.from}–${range.to}` : '');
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
      if (!available.has(n)) {
        toast(`${displayPuzzleId({ level, number: n, source })} has been played — release it in Stats`);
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

export function openMainMenu(ctx: AppContext): void {
  /*
   * Stats leads: it is the only way to reach that screen, and it is what
   * somebody opening this menu between puzzles has come for. The walkthrough
   * drops down the list — it is a first-run item, and the first game opens it
   * unasked, so its place here is for the rare second look.
   */
  // No Settings here: the cog at the end of the title bar is its one home,
  // and a second door to the same room reads as two different rooms.
  openActionMenu('Menu', [
    { label: 'Stats', run: () => ctx.goStats(1) },
    { label: 'Help', run: () => ctx.openHelp() },
    { label: 'How to play walkthrough', run: () => openTutorial() },
    { label: 'About', run: () => toast('Killer Sudoku — a personal build') },
  ]);
}
