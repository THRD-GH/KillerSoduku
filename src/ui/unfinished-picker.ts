import { LEVEL_NAMES } from '../core/generator.ts';
import { displayPuzzleId, formatPuzzleId, sourceLabel } from '../core/types.ts';
import { allSaves, changeHistory, discardGame } from '../game/storage.ts';
import type { SavedGame } from '../game/storage.ts';
import type { AppContext } from './app-context.ts';
import { el } from '../kit/dom.ts';
import { openOverlay } from '../kit/panels.ts';
import { unfinishedGames } from '../kit/unfinished.ts';
import type { UnfinishedGame } from '../kit/unfinished.ts';

/**
 * The unfinished games, for the panel and for Stats. `last` is what stands at
 * the end of a row, and `leave` closes what they are listed in when one is
 * picked up.
 */
export function unfinished(
  ctx: AppContext,
  last: (saved: SavedGame) => Pick<UnfinishedGame, 'elapsedMs' | 'done'>,
  leave: () => void = () => {},
): UnfinishedGame[] {
  return allSaves().map((saved) => {
    const { id, savedAt } = saved;
    const name = displayPuzzleId(id);
    return {
      name,
      what: `${LEVEL_NAMES[id.level]} · ${sourceLabel(id.source)}`,
      savedAt,
      ...last(saved),
      question:
        `Throw away ${name}? ` +
        (ctx.history[formatPuzzleId(id)]?.finished
          ? 'Its progress goes. Your best time stays.'
          : 'Its progress goes, and it is back in the pool as unplayed.'),
      resume: () => {
        leave();
        ctx.playPuzzle(id);
      },
      discard: () => {
        ctx.history = changeHistory((history) => discardGame(history, id));
      },
    };
  });
}

/** Pick up or discard any parked game without going through Stats. */
export function openUnfinishedPicker(ctx: AppContext): void {
  openOverlay((close) => {
    const gone = (left: number): void => {
      // The page behind counts both the games and what is left to play.
      ctx.refreshMenu();
      if (left === 0) close();
    };
    const done = el('button', { class: 'btn wide' }, 'Close');
    done.addEventListener('click', close);
    return el(
      'div',
      { class: 'panel' },
      el('h2', {}, 'Unfinished games'),
      unfinishedGames(() => unfinished(ctx, ({ elapsedMs }) => ({ elapsedMs }), close), gone),
      el('div', { class: 'panel-footer' }, done),
    );
  });
}
