import type { Level, PuzzleId, Source } from '../core/types.ts';
import type { History, Settings } from '../game/storage.ts';
import type { Theme } from '../kit/theme.ts';

/** What the screens are allowed to ask of the app shell. */
export interface AppContext {
  settings: Settings;
  history: History;
  /** Puzzles per level in the imported packs, or null when none are installed. */
  packCounts: Record<number, number> | null;
  /** Whether the look for them has finished; until then, null means not known yet. */
  readonly packsChecked: boolean;
  /** How many numbered New grids each belt offers — follows the setting. */
  readonly newPoolSize: number;
  /** Rebuild the menu if it is on screen, after something it shows changes. */
  refreshMenu(): void;
  /** Change the theme and save it, wherever it was chosen. */
  setTheme(theme: Theme): void;
  /** Re-apply which way round the keypad is, and its side of the board. */
  applyKeypadSide(): void;
  /** Put the chosen background behind the page, after the setting changes. */
  applyBackground(): void;
  /** Take or drop the screen wake lock, after the setting changes. */
  applyWakeLock(): void;
  /** Re-read storage and return to the menu, after an import replaces it. */
  reload(): void;
  /** Repaint the board in place, e.g. after a highlighting setting changes. */
  refreshBoard(): void;
  goMenu(): void;
  goStats(level: Level, source?: Source): void;
  /** The puzzle Stats was opened from, if it was opened from one. */
  statsReturn: PuzzleId | null;
  /** Leave Stats: back to that puzzle if there is one, otherwise the menu. */
  leaveStats(): void;
  /** The board last finished, while it is kept. */
  readonly finishedBoard: PuzzleId | null;
  /** Put that board back on the screen. */
  openFinishedBoard(): void;
  openHelp(): void;
  openSettings(): void;
  playPuzzle(id: PuzzleId): void;
  playRandom(level: Level, source: Source): void;
}
