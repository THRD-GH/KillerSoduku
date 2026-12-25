import './kit/updates.css';
import './style.css';
import './styles/responsive.css';
import type { Level, PuzzleId, Source } from './core/types.ts';
import { formatPuzzleId } from './core/types.ts';
import { callOff, getPuzzle, prepare } from './game/generate.ts';
import { packCounts } from './game/packs.ts';
import { showTheme, start } from './kit/page.ts';
import { askToKeep, whenNotStored } from './kit/stored.ts';
import { registerServiceWorker } from './kit/updates.ts';
import { keepScreenAwake } from './kit/wakelock.ts';
import { Game } from './game/state.ts';
import {
  cachedIds,
  clearPuzzleLink,
  isLocked,
  linkedPuzzle,
  loadHistory,
  loadSaveFor,
  loadSettings,
  mergeBackup,
  retireGeneratedPuzzles,
  saveSettings,
  unplayedNumbers,
} from './game/storage.ts';
import type { History, SavedGame, Settings, Theme } from './game/storage.ts';
import { clear, el } from './kit/dom.ts';
import { buildMenu } from './ui/menu.ts';
import { openHelp } from './ui/help.ts';
import {
  closeTopOverlay,
  onOverlayClose,
  onOverlayOpen,
  openOverlay,
  overlaysOpen,
  toast,
} from './ui/overlay.ts';
import { PlayScreen } from './ui/play.ts';
import { openSettings } from './ui/settings.ts';
import { buildStats } from './ui/stats.ts';
import { paintThemeToggles } from './ui/theme-toggle.ts';
import type { AppContext } from './ui/app-context.ts';
import { openFirstGameTutorial } from './ui/tutorial.ts';
import { expectSecondTap } from './ui/pointer.ts';
import { applyBackground } from './ui/backgrounds.ts';
import { clearGamesLink, gamesInLink, leaveForNewHome, unpackGames } from './game/transfer.ts';

/** The browser chrome colour that matches each board, for the PWA title bar. */
const THEME_COLOUR: Record<Theme, string> = {
  night: '#111c2b',
  day: '#f4efe5',
  contrast: '#000000',
};

/*
 * Before anything reads the history: New puzzles made by an older generator are
 * cleared out, so nothing on screen refers to a grid that can no longer be
 * played. Classic history is untouched.
 */
const forgotten = retireGeneratedPuzzles();

class App implements AppContext {
  settings: Settings = loadSettings();
  history: History = loadHistory();
  packCounts: Record<number, number> | null = null;
  packsChecked = false;
  /** Off the settings, so the picker in Settings takes effect at once. */
  get newPoolSize(): number {
    return this.settings.newPoolSize;
  }

  private root: HTMLElement;
  private play: PlayScreen | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.applyTheme();
    this.applyKeypadSide();
    this.applyBackground();

    this.guardBackButton();
    /*
     * The page can go without warning — a phone reclaiming a backgrounded app,
     * or the reload offered when a new version lands — and the last move must
     * not be sitting in a save timer when it does.
     */
    window.addEventListener('pagehide', () => this.play?.flushSave());
    document.addEventListener('keydown', (e) => this.play?.handleKey(e));
    /*
     * The game can be open twice, as the installed app and in a forgotten tab.
     * The copy that is shown again first takes in what was played in the other,
     * and two windows side by side tell each other as it is stored.
     */
    const catchUp = (): void => {
      this.play?.catchUp();
      this.catchUpMenu();
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.play?.pause();
      else catchUp();
    });
    window.addEventListener('pageshow', catchUp);
    window.addEventListener('storage', catchUp);

    // A shared link names a puzzle outright; honour it instead of the menu.
    const linked = linkedPuzzle();
    clearPuzzleLink();

    // Packs are optional; the menu renders either way and redraws once known.
    void packCounts().then((counts) => {
      this.packCounts = counts;
      this.packsChecked = true;
      // Only drawn again where it stands: a puzzle being loaded over it goes on.
      if (this.onMenu) this.mount(buildMenu(this));
    });

    if (linked === null) this.goMenu();
    else {
      this.goMenu();
      this.playPuzzle(linked);
    }

    // Said once, and only when there was something to say.
    if (forgotten > 0) {
      toast(
        `New puzzles have been regenerated. ${forgotten} played ` +
          `${forgotten === 1 ? 'grid is' : 'grids are'} no longer in the pool.`,
      );
    }
  }

  /**
   * Installed as a PWA there is no browser chrome, so the phone's back gesture
   * is the only back there is — and by default it leaves the app entirely,
   * mid-puzzle. One history entry is kept while anything other than the bare
   * menu is on screen, and going back spends it: the top panel closes, or the
   * menu comes back. Only from the bare menu does back leave.
   *
   * "While", not "since": the entry is let go the moment it stops being wanted,
   * however that happened. A panel closed by its own Back button used to leave
   * the entry standing, and the press that should have left the app was spent
   * redrawing the menu over itself — no visible answer to the press, so it read
   * as the app refusing to close until you pressed again.
   */
  private guarded = false;

  /**
   * A back() this app asked for itself, to spend the entry it was holding. The
   * popstate it causes is not somebody pressing back, and must not be read as
   * one.
   */
  private spending = false;

  /** The bare menu wants no entry; every other screen does. */
  private onMenu = false;

  /**
   * The puzzle Stats was opened from. Stats used to be a one-way trip: it
   * sat in the in-game menu looking like Settings and Help, which hand the
   * grid straight back, and instead put you out on the levels with the
   * puzzle to find again under the unfinished list.
   */
  statsReturn: PuzzleId | null = null;

  private guardBackButton(): void {
    onOverlayOpen(() => this.armBack());
    onOverlayClose(() => this.syncGuard());
    window.addEventListener('popstate', () => {
      // Our own doing, and already acted on before it was asked for.
      if (this.spending) {
        this.spending = false;
        return;
      }
      if (closeTopOverlay()) {
        // The panel took the press. Whether another entry is wanted for what is
        // underneath depends on what that is, and the close hook has just asked.
        this.guarded = false;
        return;
      }
      if (!this.guarded) return;
      // The press spent the entry; what it lands on wants none, so nothing to
      // settle. Back out of Stats goes wherever its own Back goes.
      this.guarded = false;
      if (this.statsReturn !== null) this.leaveStats();
      else this.goMenu();
    });
  }

  private armBack(): void {
    if (this.guarded) return;
    // Whatever became of the last back() we asked for, this is a fresh entry
    // and the next popstate belongs to whoever presses back — a browser that
    // quietly refused that back cannot leave the flag standing and swallow it.
    this.spending = false;
    history.pushState({ ks: 'back' }, '');
    this.guarded = true;
  }

  private guardWanted(): boolean {
    return !this.onMenu || overlaysOpen() > 0;
  }

  /**
   * Match the entry we hold to the screen, once the dust has settled.
   *
   * Deferred by a microtask because closing a panel is so often the first half
   * of going somewhere: the picker closes and then opens a puzzle, the win
   * panel closes and then deals the next one. Judged at the moment of the close
   * every one of those would spend the entry and immediately push another —
   * and since back() only takes effect on the next turn of the loop, the pop
   * would land on the entry we had just pushed and quietly take it away.
   */
  private syncQueued = false;
  private syncGuard(): void {
    if (this.syncQueued) return;
    this.syncQueued = true;
    queueMicrotask(() => {
      this.syncQueued = false;
      if (this.guardWanted()) this.armBack();
      else if (this.guarded) {
        this.guarded = false;
        this.spending = true;
        history.back();
      }
    });
  }

  /**
   * The one way the theme changes, from the button on the bar or the Theme row
   * in Settings, so the dark theme to go back to is remembered either way and
   * the button behind the panel is repainted too.
   */
  setTheme(theme: Theme): void {
    this.settings.theme = theme;
    if (theme !== 'day') this.settings.darkTheme = theme;
    saveSettings(this.settings);
    this.applyTheme();
    paintThemeToggles(this.settings);
  }

  private applyTheme(): void {
    showTheme(this.settings.theme, THEME_COLOUR[this.settings.theme]);
  }

  /** Only worth holding while a puzzle is open and running. */
  applyWakeLock(): void {
    keepScreenAwake(this.settings.keepAwake && this.play !== null && this.play.isRunning);
  }

  /** The styles read both off the root, so no screen has to be rebuilt. */
  applyKeypadSide(): void {
    document.documentElement.dataset.keypad = this.settings.keypadSide;
    document.documentElement.dataset.beside = this.settings.landscapeSide;
  }

  applyBackground(): void {
    applyBackground(this.settings);
  }

  /** Storage was replaced underneath us (an import); start again from it. */
  reload(): void {
    this.takeDown();
    this.finished = null;
    this.settings = loadSettings();
    this.history = loadHistory();
    this.applyTheme();
    this.applyKeypadSide();
    this.applyBackground();
    this.goMenu();
  }

  refreshBoard(): void {
    this.play?.render();
  }

  /** Settings changed something the menu displays; redraw it if it is up. */
  refreshMenu(): void {
    if (this.play === null) this.goMenu();
  }

  /**
   * The board last finished, kept until another puzzle is on the screen, so that
   * a look at Stats or a stray press on Main menu does not cost it. Only ever in
   * memory: a finished game is not stored.
   */
  private finished: Game | null = null;

  get finishedBoard(): PuzzleId | null {
    return this.finished?.id ?? null;
  }

  /**
   * Back to it, on a new screen, so that whatever was changed in the meantime
   * shows. The game is over already, so nothing is counted or stored again.
   */
  openFinishedBoard(): void {
    if (this.finished === null) return;
    this.ticket += 1;
    this.startGame(this.finished);
  }

  /** The puzzle on screen goes, and only a finished one is kept. */
  private takeDown(): void {
    if (this.play === null) return;
    this.finished = this.play.finishedGame;
    this.play.destroy();
    this.play = null;
  }

  /**
   * A main page left open shows what is stored now, or it would go on offering
   * to resume a puzzle that was solved in another copy. It is only drawn again if
   * something on it changed, and never under an open panel, which the one for a
   * puzzle being made is as well. A scrolled page stays where it was.
   */
  private catchUpMenu(): void {
    if (!this.onMenu || overlaysOpen() > 0) return;
    const page = buildMenu(this);
    if (page.outerHTML === this.root.firstElementChild?.outerHTML) return;
    const { scrollX, scrollY } = window;
    this.mount(page);
    window.scrollTo(scrollX, scrollY);
  }

  private mount(node: HTMLElement): void {
    this.takeDown();
    clear(this.root);
    this.root.append(node);
  }

  /*
   * The menu is mounted here and now, whoever asked for it, and the entry is
   * settled afterwards. Waiting for a popstate to do the mounting made the
   * button only as reliable as the back() underneath it — and a browser that
   * declines to go back, as an installed PWA sitting on its first entry does,
   * leaves the button looking dead with nothing to show for the press.
   */
  goMenu(): void {
    // First the puzzle goes: that writes its last entry and keeps a finished
    // board, and the page is built from both.
    this.takeDown();
    this.ticket += 1;
    const cameHere = !this.onMenu;
    this.onMenu = true;
    this.statsReturn = null;
    this.mount(buildMenu(this));
    this.syncGuard();
    // Not when it is only drawn again, under a setting that was changed: two
    // quick taps there are two.
    if (cameHere) expectSecondTap();
  }

  goStats(level: Level, source: Source = 'classic'): void {
    // As in goMenu: the lists on the page are read from the saves.
    this.play?.flushSave();
    // Read before mounting, which is what takes the play screen down. Set
    // before building, which is what reads it to label its way out.
    const from = this.play?.puzzleId ?? null;
    this.ticket += 1;
    this.onMenu = false;
    this.armBack();
    this.statsReturn = from;
    this.mount(buildStats(this, level, source));
    expectSecondTap();
  }

  /**
   * Opened from a puzzle, Stats hands that puzzle back — rebuilt from its save,
   * which the screen wrote on its way out, so the board is where you left it
   * and the clock picks up where it stopped. A finished one has no save and is
   * still here. Opened from the menu, back is the menu.
   */
  leaveStats(): void {
    const id = this.statsReturn;
    this.statsReturn = null;
    if (id === null) {
      this.goMenu();
      return;
    }
    // Whatever puzzle Stats was opened from, a board kept since is that one.
    if (this.finished !== null) this.openFinishedBoard();
    else this.playPuzzle(id);
  }

  openHelp(): void {
    openHelp();
  }

  openSettings(): void {
    openSettings(this);
  }

  private poolSize(level: Level, source: Source): number {
    return source === 'classic' ? (this.packCounts?.[level] ?? 0) : this.newPoolSize;
  }

  /** The number to be dealt next from each level and pool, once one is picked. */
  private upNext = new Map<string, number>();

  /**
   * Pick the next puzzle, and keep to it: the one made in advance while a
   * puzzle is being played has to be the one that is dealt, or the wait it was
   * meant to save comes anyway. It is picked again once it has been played, or
   * has fallen outside a pool made smaller. `not` is the puzzle on screen.
   */
  private nextNumber(level: Level, source: Source, not?: number): number | null {
    const key = `${level} ${source}`;
    const size = this.poolSize(level, source);
    // Afresh: a puzzle played in another open copy is not dealt here as well.
    this.history = loadHistory();
    const held = this.upNext.get(key);
    if (
      held !== undefined &&
      held !== not &&
      held <= size &&
      !isLocked(this.history, { level, number: held, source })
    ) {
      return held;
    }

    const pool = unplayedNumbers(this.history, level, source, size);
    const others = pool.filter((n) => n !== not);
    let choice = others.length > 0 ? others : pool;
    // The first pick since the page was opened: one that was made last time and
    // never played is ready already. Only the first, or New would go back and
    // forth between two puzzles that the player keeps passing over.
    if (source === 'new' && held === undefined) {
      const made = cachedIds();
      const ready = choice.filter((n) => {
        const id = formatPuzzleId({ level, number: n, source });
        return made.has(id) && this.history[id] === undefined;
      });
      if (ready.length > 0) choice = ready;
    }
    if (choice.length === 0) return null;
    const number = choice[Math.floor(Math.random() * choice.length)];
    this.upNext.set(key, number);
    return number;
  }

  playRandom(level: Level, source: Source): void {
    const here = this.play?.puzzleId;
    const not = here?.level === level && here.source === source ? here.number : undefined;
    const number = this.nextNumber(level, source, not);
    if (number === null) {
      toast('Every puzzle in this pool has been played. Put some back in Stats.');
      return;
    }
    this.playPuzzle({ level, number, source });
  }

  /**
   * Whose turn it is. A puzzle takes its number when it is asked for, and opens
   * only if the number is still the same when it is ready: Cancel, Back and
   * everything else that leads away move it on.
   */
  private ticket = 0;

  playPuzzle(id: PuzzleId): void {
    const mine = ++this.ticket;
    // Every puzzle keeps its own save, so opening one you have played before
    // carries on from where you left it. Restart is there for starting over.
    const saved = loadSaveFor(id);
    if (saved) {
      this.resume(saved);
      return;
    }

    // The puzzle left on screen stops its clock, and goes on if this is called off.
    this.play?.stop();
    const close = openOverlay(
      (dismiss) => {
        const cancel = el('button', { class: 'btn' }, 'Cancel');
        cancel.addEventListener('click', dismiss);
        return el(
          'div',
          { class: 'panel won' },
          el('div', { class: 'spinner' }),
          el('h2', {}, `Loading puzzle ${formatPuzzleId(id)}`),
          el(
            'p',
            { class: 'summary' },
            id.source === 'classic' ? 'One moment.' : 'Making the puzzle. This can take a while on the higher belts.',
          ),
          el('div', { class: 'panel-footer' }, cancel),
        );
      },
      {
        dismissable: false,
        onClosed: () => {
          if (mine !== this.ticket) return;
          this.ticket += 1;
          callOff();
          this.play?.carryOn();
        },
      },
    );

    void getPuzzle(id)
      .then((puzzle) => {
        if (puzzle === null || mine !== this.ticket) return;
        this.ticket += 1;
        close();
        this.startGame(new Game(id, puzzle));
      })
      .catch((err: unknown) => {
        if (mine !== this.ticket) return;
        close();
        toast(err instanceof Error ? err.message : 'Could not load that puzzle');
      });
  }

  private resume(saved: SavedGame): void {
    const game = new Game(saved.id, saved.puzzle);
    game.load(saved);
    this.startGame(game, saved);
  }

  /** `saved` is the stored game it was picked up from, if it was. */
  private startGame(game: Game, saved?: SavedGame): void {
    this.onMenu = false;
    this.statsReturn = null;
    this.armBack();
    this.takeDown();
    clear(this.root);
    const screen = new PlayScreen(this, game, saved);
    this.play = screen;
    this.finished = screen.finishedGame;
    this.root.append(screen.root);
    expectSecondTap();
    if (this.finished !== null) return;

    // Make the next one while this one is being played.
    const { level, number, source } = game.id;
    const next = this.nextNumber(level, source, number);
    if (next !== null && next !== number) prepare({ level, number: next, source });

    openFirstGameTutorial();
  }
}

const broughtLine = (counts: { history: number; saves: number }): string =>
  `Brought over ${counts.history} puzzle${counts.history === 1 ? '' : 's'}` +
  ` and ${counts.saves} unfinished game${counts.saves === 1 ? '' : 's'}`;

/*
 * Starting up is now three thoughts, in order.
 *
 * Leaving: the old GitHub Pages address hands its visitors to dandoku.com,
 * games packed into the fragment, whenever the new home answers. Offline, or
 * with the new home not serving, the game runs here exactly as before — an
 * installed app does not go dark because a redirect could not be reached.
 *
 * Arriving: a link can carry a device's games. They are merged in before the
 * app reads storage — finished beats unfinished, the better time is kept, a
 * parked game is displaced only by a copy saved later — so a shared `?p=`
 * puzzle in the same link opens with the carried history already in place,
 * and nothing this device has done since can be lost to an old snapshot.
 * That is also why there is no question to answer: a merge takes nothing
 * away. The redirect carries the same games on every visit, and a delivery
 * that changes nothing says nothing.
 *
 * Then the app itself.
 */
async function open(): Promise<void> {
  // True means the page is already being replaced with dandoku.com/killer/,
  // games packed into the link, and nothing further should start here.
  if (await leaveForNewHome()) return;

  const host = document.querySelector<HTMLElement>('#app');
  if (!host) return;

  whenNotStored((words) => toast(words, 5000));
  askToKeep();

  const carried = gamesInLink();
  if (carried !== null) {
    clearGamesLink();
    try {
      const brought = mergeBackup(await unpackGames(carried));
      if (brought.history > 0 || brought.saves > 0) toast(broughtLine(brought));
    } catch (error) {
      toast(error instanceof Error ? error.message : 'That link does not carry Killer Sudoku games.');
    }
  }

  start(() => new App(host));

  registerServiceWorker({ later: 'btn', reload: 'btn primary' });
}

void open();
