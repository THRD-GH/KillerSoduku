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
 * the end of a row, and `gone` is told how many are left when one has been
 * thrown away. `leave` closes what the list is in when a game is picked up.
 */
export function unfinishedList(
  ctx: AppContext,
  last: (saved: SavedGame) => Pick<UnfinishedGame, 'elapsedMs' | 'done'>,
  gone: (left: number) => void,
  leave: () => void = () => {},
): HTMLElement {
  return unfinishedGames(
    () =>
      allSaves().map((saved) => {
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
      }),
    gone,
  );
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
      unfinishedList(ctx, ({ elapsedMs }) => ({ elapsedMs }), gone, close),
      el('div', { class: 'panel-footer' }, done),
    );
  });
}
