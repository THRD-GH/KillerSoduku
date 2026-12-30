import { BELTS, LEVELS, LEVEL_NAMES } from '../core/generator.ts';
import type { Level, PuzzleId, Source } from '../core/types.ts';
import { SOURCES, displayPuzzleId, formatPuzzleId, sourceLabel } from '../core/types.ts';
import {
  allSaves,
  changeHistory,
  discardGame,
  levelStats,
  loadHistory,
  releasePuzzle,
  resetLevel,
  streak,
  totalStats,
} from '../game/storage.ts';
import { clear, el, formatDate, formatTime, many, timeAgo } from '../kit/dom.ts';
import { confirmDialog, toast } from '../kit/panels.ts';
import { binIcon, foldIcon, homeIcon } from './icons.ts';
import { bindTap } from '../kit/taps.ts';
import type { AppContext } from './app-context.ts';

/**
 * Personal history per level and pool. Pink rows are used up, green rows are
 * back in the pool. Tap a pink row to be asked about putting it back, or hold it
 * to do so at once. The row of an unfinished game opens it.
 */
export function buildStats(ctx: AppContext, initial: Level, pool: Source): HTMLElement {
  const screen = el('div', { class: 'screen' });
  let level = initial;
  let source = pool;

  /*
   * Where the way out leads. Opened from a puzzle, both routes hand that
   * puzzle back and say so — a screen you reach mid-solve should return you to
   * what you were solving, and a button called "Back to levels" would be
   * describing the wrong journey.
   */
  const returnTo = ctx.statsReturn;
  const backLabel = returnTo === null ? 'Back to levels' : `Back to ${displayPuzzleId(returnTo)}`;

  const back = el('button', { class: 'iconbtn', 'aria-label': backLabel });
  back.append(el('i'), el('i'), el('i'));
  back.addEventListener('click', () => ctx.leaveStats());

  // Back returns to where Stats was opened from — mid-solve, that is the
  // puzzle. Home is the other journey: the main screen, from anywhere.
  const home = el('button', {
    class: 'iconbtn corner-home push-end',
    'aria-label': 'Main menu',
    title: 'Main menu',
  });
  home.append(homeIcon());
  home.addEventListener('click', () => {
    ctx.statsReturn = null;
    ctx.leaveStats();
  });

  /*
   * Both halves of the screen are on show at once: the unfinished games and
   * the per-level history. They answer different questions — "what did I leave
   * lying around" and "how far through this pool am I" — and having to close
   * one to read the other made comparing them impossible. The unfinished list
   * still folds away, because it is the part that can run long, but folding it
   * no longer reveals anything: the level stats are always below it.
   */
  let showUnfinished = true;
  const unfinishedTab = el('button', { class: 'btn wide' });
  const unfinishedSummary = el('p', { class: 'summary' });
  const unfinishedRows = el('div', {});
  const levelTabs = el('div', { class: 'tabs' });
  const sourceTabs = el('div', { class: 'tabs' });
  const summary = el('p', { class: 'summary' });
  const rows = el('div', {});
  const totals = el('div', { class: 'totals' });

  /**
   * The running totals across everything played. The per-pool line below is
   * about one slice; this is the answer to "how am I doing", which is what
   * anyone opens a stats screen for.
   */
  const drawTotals = (): void => {
    clear(totals);
    const t = totalStats(ctx.history);
    if (t.played === 0) return;

    const tile = (value: string, label: string): HTMLElement =>
      el('div', { class: 'tile' }, el('b', {}, value), el('small', {}, label));

    totals.append(
      tile(String(t.finished), `solved of ${t.played}`),
      tile(t.averageMs === null ? '—' : formatTime(t.averageMs), 'average'),
      tile(
        t.best === null ? '—' : formatTime(t.best.ms),
        t.best === null ? 'best' : `best · ${t.best.id}`,
      ),
      tile(String(streak()), 'day streak'),
      tile(String(t.hints), t.hints === 1 ? 'hint' : 'hints'),
      tile(String(t.checks), t.checks === 1 ? 'check' : 'checks'),
    );

    // Where the solving has actually happened, at a glance.
    const spread = LEVELS.map((l) => `${LEVEL_NAMES[l]} ${t.byLevel[l]}`).join(' · ');
    totals.append(el('p', { class: 'spread' }, spread));
  };

  /** The same saved games as on the main page, in the same order. */
  const drawUnfinished = (): void => {
    const games = allSaves();
    unfinishedSummary.textContent =
      games.length === 0
        ? 'No unfinished games.'
        : `${many(games.length, 'unfinished game')}. Tap one to pick it up.`;

    clear(unfinishedRows);
    for (const { id, savedAt: touched, hints, checks } of games) {
      const row = el(
        'button',
        { class: 'statrow open', 'aria-label': `Resume ${displayPuzzleId(id)}` },
        el('span', {}, displayPuzzleId(id)),
        el('span', { class: 'when what' }, `${LEVEL_NAMES[id.level]} · ${sourceLabel(id.source)}`),
        el(
          'span',
          {
            // Bold: this is the column the list is scanned by.
            class: 'when since',
            // The exact date is a hover away, for when "3 weeks ago" is not enough.
            title: touched === undefined ? undefined : formatDate(touched),
          },
          touched === undefined ? '' : timeAgo(touched),
        ),
        el('span', { class: 'when' }, `${hints}h ${checks}c`),
      );
      row.addEventListener('click', () => ctx.playPuzzle(id));

      const drop = el(
        'button',
        {
          class: 'rowx',
          'aria-label': `Reset ${displayPuzzleId(id)}`,
          title: 'Reset this puzzle',
        },
        binIcon(),
      );
      drop.addEventListener('click', () =>
        confirmDialog(
          `Reset ${displayPuzzleId(id)}? ` +
            (ctx.history[formatPuzzleId(id)]?.finished
              ? 'Its progress goes. Your best time stays.'
              : 'Its progress goes, and it is back in the pool as unplayed.'),
          () => {
            forget(id);
            draw();
            toast(`${displayPuzzleId(id)} reset`);
          },
          'Reset',
        ),
      );

      unfinishedRows.append(el('div', { class: 'unfinished-row' }, row, drop));
    }
  };

  /** Throw an unfinished game away. */
  const forget = (id: PuzzleId): void => {
    ctx.history = changeHistory((history) => discardGame(history, id));
  };

  /** Make a puzzle that has been played one to play again. Its time stays. */
  const putBack = (id: PuzzleId): void => {
    ctx.history = changeHistory((history) => releasePuzzle(history, id));
    draw();
    toast(`${displayPuzzleId(id)} is back in the pool`);
  };

  const poolSize = (): number =>
    source === 'classic' ? (ctx.packCounts?.[level] ?? 0) : ctx.newPoolSize;

  const draw = (): void => {
    // Afresh: another open copy of the game may have added to it.
    ctx.history = loadHistory();
    drawTotals();

    const parked = new Set(allSaves().map((game) => formatPuzzleId(game.id)));
    const unfinishedCount = parked.size;
    unfinishedTab.replaceChildren(
      foldIcon(showUnfinished),
      ` Unfinished games (${unfinishedCount})`,
    );
    unfinishedTab.setAttribute('aria-expanded', String(showUnfinished));
    unfinishedTab.classList.toggle('primary', showUnfinished);
    unfinishedSummary.hidden = !showUnfinished;
    unfinishedRows.hidden = !showUnfinished;
    resetAll.hidden = !showUnfinished || unfinishedCount === 0;
    drawUnfinished();

    clear(levelTabs);
    for (const l of LEVELS) {
      // The colour word rather than the number: it is what the level is
      // called everywhere else now, and six of them still fit a phone.
      const b = el(
        'button',
        { class: `btn ${l === level ? 'on' : ''}`.trim(), title: BELTS[l].name },
        BELTS[l].short,
      );
      b.addEventListener('click', () => {
        level = l;
        draw();
      });
      levelTabs.append(b);
    }

    clear(sourceTabs);
    for (const s of SOURCES) {
      const b = el(
        'button',
        { class: `btn ${s === source ? 'on' : ''}`.trim() },
        sourceLabel(s),
      );
      b.addEventListener('click', () => {
        source = s;
        draw();
      });
      sourceTabs.append(b);
    }

    const size = poolSize();
    const stat = levelStats(ctx.history, level, source, size);
    summary.textContent =
      `${LEVEL_NAMES[level]} · ${sourceLabel(source)}: ` +
      `${stat.played} of ${size} played, ${stat.finished} finished` +
      (stat.averageMs === null ? '' : `, average ${formatTime(stat.averageMs)}`);

    clear(rows);
    let any = false;
    for (let n = 1; n <= size; n++) {
      const id = { level, number: n, source };
      const rec = ctx.history[formatPuzzleId(id)];
      if (!rec) continue;
      any = true;
      // Under way, whether for the first time or once more.
      const begun = parked.has(formatPuzzleId(id));

      const row = el(
        'button',
        { class: `statrow ${rec.released && !begun ? 'released' : 'locked'}`, type: 'button' },
        el(
          'span',
          {},
          displayPuzzleId(id),
          rec.bestAt !== undefined
            ? el('span', { class: 'when' }, ` · ${formatDate(rec.bestAt)}`)
            : el('span', { class: 'when' }, ' · unfinished'),
        ),
        el('span', {}, rec.bestMs === undefined ? '—' : formatTime(rec.bestMs)),
        el('span', { class: 'when' }, `${rec.hints ?? 0}h`),
        el('span', { class: 'when' }, `${rec.checks ?? 0}c`),
      );

      /*
       * A tap or Enter asks, a hold does it at once. The tap is the browser's
       * own click, which comes last of all: asked as the finger lifts, the
       * question would be on screen in time to have its button pressed. A game
       * that is under way is opened by either: put back, it would be dealt half done.
       */
      row.addEventListener('click', () => {
        if (begun) ctx.playPuzzle(id);
        else if (rec.released) toast(`${displayPuzzleId(id)} is already back in the pool`);
        else confirmDialog(`Put ${displayPuzzleId(id)} back in the pool?`, () => putBack(id), 'Put it back');
      });
      if (begun) bindTap(row, { onLong: () => ctx.playPuzzle(id), doubleTap: false });
      else if (!rec.released) bindTap(row, { onLong: () => putBack(id), doubleTap: false });
      rows.append(row);
    }

    if (!any) rows.append(el('p', { class: 'summary' }, 'Nothing played in this pool yet.'));
  };

  const reset = el('button', { class: 'btn wide' }, 'Reset this pool');
  reset.addEventListener('click', () =>
    confirmDialog(
      `Clear the results for ${LEVEL_NAMES[level]} · ${sourceLabel(source)}? ` +
        'The solved puzzles go back into the pool. Unfinished games stay.',
      () => {
        ctx.history = changeHistory((history) => resetLevel(history, level, source, poolSize()));
        draw();
        toast('Reset');
      },
      'Reset',
    ),
  );

  const resetAll = el('button', { class: 'btn wide' }, 'Reset all unfinished');
  resetAll.addEventListener('click', () => {
    const games = allSaves();
    if (games.length === 0) {
      toast('Nothing to reset');
      return;
    }
    confirmDialog(
      games.length === 1
        ? 'Reset the unfinished game? Its progress goes. A best time stays.'
        : `Reset all ${games.length} unfinished games? Their progress goes. Your best times stay.`,
      () => {
        for (const { id } of games) forget(id);
        draw();
        toast(`${many(games.length, 'game')} reset`);
      },
      'Reset all',
    );
  });

  const done = el('button', { class: 'btn wide' }, backLabel);
  done.addEventListener('click', () => ctx.leaveStats());

  unfinishedTab.addEventListener('click', () => {
    showUnfinished = !showUnfinished;
    draw();
  });

  draw();
  screen.append(
    el('div', { class: 'titlebar' }, back, el('span', { class: 'id' }, 'STATS'), home),
    totals,
    unfinishedTab,
    unfinishedSummary,
    unfinishedRows,
    resetAll,
    el('p', { class: 'section-label' }, 'By level and pool'),
    levelTabs,
    sourceTabs,
    summary,
    rows,
    el('div', { class: 'actions', style: 'margin-top: 10px' }, reset, done),
  );
  return screen;
}
