import type { Level, Puzzle, PuzzleId, Source } from '../core/types.ts';
import { GENERATOR_VERSION } from '../core/generator.ts';
import { formatPuzzleId } from '../core/types.ts';

const KEY = {
  settings: 'ks:v1:settings',
  history: 'ks:v1:history',
  /** The days on which a puzzle was solved, for the streak. */
  days: 'ks:v1:days',
  save: 'ks:v1:save',
  cache: 'ks:v1:cache',
  /** Which generator made the New puzzles this device is holding. */
  generator: 'ks:v1:generator',
  /** The newest savedAt ever taken in from a moving-day link. */
  carried: 'ks:v1:carried',
  /** The side the keypad starts on beside the board, until Settings are saved. */
  firstSide: 'ks:v1:first-side',
} as const;

/** How many New puzzles each level offers. Generation is unlimited; this just
 *  bounds the picker list so "unplayed puzzles" stays a meaningful set.
 *  Classic levels use however many the imported pack holds. */
export const NEW_POOL_SIZE = 500;

/**
 * The pool sizes on offer. Generation is deterministic from the puzzle number,
 * so a bigger pool is more puzzles, not different ones — the bound only says
 * how far "unplayed" counts and how high the picker goes.
 */
export const NEW_POOL_SIZES = [500, 1000, 2500, 5000] as const;

export type Theme = 'night' | 'day' | 'contrast';

/** The two dark themes: the ones the button on the bar can bring back. */
export type DarkTheme = Exclude<Theme, 'day'>;

/** Which side of the controls the number keys sit on. */
export type KeypadSide = 'left' | 'right';

export interface Settings {
  /** When on, a tapped digit is always a candidate — entries need a long-click. */
  allowSingleCandidates: boolean;
  /** Pre-fill candidates for cages that have only one possible combination. */
  lazyMode: boolean;
  /** Which palette to draw. 'contrast' is the accessible high-contrast one. */
  theme: Theme;
  /**
   * The dark theme last in use, however it was chosen, so the button on the
   * bar gives a player on High contrast that one back rather than Night.
   */
  darkTheme: DarkTheme;
  /**
   * Which way round the numbers and the other buttons are under the board: the
   * side the numbers are on. The name is from when it said both things.
   */
  keypadSide: KeypadSide;
  /** Which side of the board the whole keypad stands on when it is beside it. */
  landscapeSide: KeypadSide;
  /** Tint the selected cell's row, column and box. */
  highlightPeers: boolean;
  /** Tint the selected cell's cage. */
  highlightCage: boolean;
  /** Tint other cells holding the same digit as the selected one. */
  highlightSameDigit: boolean;
  /** Forcing an answer strikes that digit from its row, column and box marks. */
  autoRemoveCandidates: boolean;
  /** Flag a wrong entry the moment it is made, without waiting for Check. */
  instantCheck: boolean;
  /** The calculator's [Auto] also drops digits the row, column or box rules out. */
  trimBlockedCandidates: boolean;
  /** Hold a wake lock while a puzzle is open, so the screen stops dimming. */
  keepAwake: boolean;
  /** Check is counted against the puzzle, so it is guarded like CLEAR. */
  checkNeedsLongClick: boolean;
  hintNeedsLongClick: boolean;
  undoNeedsLongClick: boolean;
  clearNeedsLongClick: boolean;
  showTimer: boolean;
  /** Put the time to beat in the bar beside the puzzle, while you play. */
  showTarget: boolean;
  /** How many numbered New grids each belt offers. */
  newPoolSize: number;
  /** What sits behind the board: 'none', a pattern's id, or 'custom' for a photo. */
  background: string;
  /** How far the page colour is laid over that image, 0 (none) to 1 (hidden). */
  backgroundDim: number;
}

export const DEFAULT_SETTINGS: Settings = {
  allowSingleCandidates: false,
  lazyMode: false,
  theme: 'day',
  darkTheme: 'night',
  keypadSide: 'left',
  landscapeSide: 'right',
  highlightPeers: true,
  highlightCage: true,
  highlightSameDigit: true,
  autoRemoveCandidates: true,
  instantCheck: false,
  trimBlockedCandidates: false,
  keepAwake: true,
  checkNeedsLongClick: true,
  hintNeedsLongClick: false,
  undoNeedsLongClick: false,
  clearNeedsLongClick: true,
  showTimer: true,
  showTarget: false,
  newPoolSize: NEW_POOL_SIZE,
  background: 'none',
  backgroundDim: 0.55,
};

export interface PuzzleRecord {
  finished: boolean;
  /** Playable again even though it has been started. */
  released: boolean;
  /** When it was first opened, so unfinished games can be listed newest first. */
  startedAt?: number;
  bestMs?: number;
  bestAt?: number;
  hints?: number;
  checks?: number;
}

export type History = Record<string, PuzzleRecord>;

export interface SavedGame {
  id: PuzzleId;
  puzzle: Puzzle;
  values: number[];
  pencils: number[];
  elapsedMs: number;
  hints: number;
  checks: number;
  /** Undo and redo stacks, so they survive putting the puzzle down. */
  past?: number[][];
  future?: number[][];
  /** When it was last written, so the newest can be resumed and the oldest dropped. */
  savedAt?: number;
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

/** False if it could not be kept. */
function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    // Private browsing or a full quota — the game still plays, it just forgets.
    return false;
  }
}

/**
 * The side of the board for someone who has never saved any settings. A new
 * player gets the right, as in the other games. Someone who already has games
 * here has had the keypad on the left all along, and keeps it there. Asked once
 * and written down, or a new player would turn into an old one with the first
 * game they put away.
 */
function firstSide(): KeypadSide {
  const known = read<KeypadSide | null>(KEY.firstSide, null);
  if (known !== null) return known;
  const played =
    Object.keys(read<History>(KEY.history, {})).length > 0 ||
    saveKeys().length > 0 ||
    localStorage.getItem(KEY.save) !== null;
  const side: KeypadSide = played ? 'left' : DEFAULT_SETTINGS.landscapeSide;
  write(KEY.firstSide, side);
  return side;
}

/**
 * Settings from a backup, whole. One made before the side of the board was a
 * setting of its own says nothing about it, and must go on saying nothing: then
 * loadSettings takes it from the keypad side, which is where it stood.
 */
function settingsFrom(sent: Partial<Settings>): Partial<Settings> {
  const { landscapeSide: _, ...rest } = DEFAULT_SETTINGS;
  return { ...rest, ...sent };
}

export const loadSettings = (): Settings => {
  const kept = read<
    (Partial<Settings> & { nightColors?: boolean; hand?: KeypadSide }) | null
  >(KEY.settings, null);
  const stored = kept ?? {};
  /*
   * Older versions stored a night on/off flag rather than a named theme, and
   * anyone who set it keeps what they chose. Only a device that has never
   * expressed a preference falls through to the default, which is why this
   * asks whether the flag was ever written rather than what it says.
   */
  const theme: Theme =
    stored.theme ??
    (stored.nightColors === undefined
      ? DEFAULT_SETTINGS.theme
      : stored.nightColors
        ? 'night'
        : 'day');
  // A dark theme in use is the one last used, whatever was stored: settings
  // saved before this one existed have only the theme to go by.
  const darkTheme: DarkTheme =
    theme !== 'day' ? theme : stored.darkTheme === 'contrast' ? 'contrast' : DEFAULT_SETTINGS.darkTheme;
  // 'hand' named the same choice — which side to put the keypad on.
  const keypadSide: KeypadSide = stored.keypadSide ?? stored.hand ?? DEFAULT_SETTINGS.keypadSide;
  // One setting used to say both, so nobody's keypad changes sides by itself.
  const landscapeSide: KeypadSide = stored.landscapeSide ?? (kept === null ? firstSide() : keypadSide);
  // A dim outside 0..1 is a hand-edited or corrupted store; clamp rather than
  // paint the page a colour nobody asked for.
  const backgroundDim =
    typeof stored.backgroundDim === 'number'
      ? Math.min(1, Math.max(0, stored.backgroundDim))
      : DEFAULT_SETTINGS.backgroundDim;
  const background =
    typeof stored.background === 'string' ? stored.background : DEFAULT_SETTINGS.background;
  // Only the sizes on offer: an edited store could otherwise make the menu
  // count to a million, or to zero.
  const newPoolSize = (NEW_POOL_SIZES as readonly number[]).includes(stored.newPoolSize as number)
    ? (stored.newPoolSize as number)
    : DEFAULT_SETTINGS.newPoolSize;
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    theme,
    darkTheme,
    keypadSide,
    landscapeSide,
    background,
    backgroundDim,
    newPoolSize,
  };
};
export const saveSettings = (s: Settings): void => {
  write(KEY.settings, s);
};

/** What the button on the bar does next: day from either dark theme, and back to the dark one last in use. */
export const nextTheme = (settings: Pick<Settings, 'theme' | 'darkTheme'>): Theme =>
  settings.theme === 'day' ? settings.darkTheme : 'day';

/**
 * The generated pool was once called 'random' and keyed "3-R10"; it is now
 * 'new' and "3-N10". Records written before the rename are rewritten on load
 * so history, best times and unfinished games all carry over.
 */
function migrate<T extends { id?: PuzzleId }>(value: T): T {
  const source = value.id?.source as string | undefined;
  if (source === 'random') value.id = { ...value.id!, source: 'new' };
  else if (source === 'fixed') value.id = { ...value.id!, source: 'classic' };
  return value;
}

/** Under a second is no solve: the clock was standing still. */
const noTime = (ms: number | undefined): boolean => ms !== undefined && ms < 1000;

/**
 * Restart after a win used to leave the clock at 00:00, and the next solve set
 * a best time of nothing that no later one could beat. The puzzle stays solved;
 * the time goes, and the next solve sets it.
 */
function dropNoTime(record: PuzzleRecord): PuzzleRecord {
  if (!noTime(record?.bestMs)) return record;
  const { bestMs: _, ...rest } = record;
  return rest;
}

export const loadHistory = (): History => {
  const stored = read<History>(KEY.history, {});
  const out: History = {};
  let renamed = false;
  for (const [key, record] of Object.entries(stored)) {
    const old = /^[1-6]-R\d+$/.test(key);
    renamed ||= old;
    out[old ? key.replace('-R', '-N') : key] = dropNoTime(record);
  }
  // Persist at once, so storage never sits in the half-renamed state.
  if (renamed) write(KEY.history, out);
  return out;
};

/**
 * The one way the list of puzzles is changed: read it, change it, write it, and
 * go on with what comes back. A copy held in memory must never be written, or
 * whatever another open copy of the game has recorded since would be lost.
 */
export function changeHistory(change: (history: History) => History): History {
  const history = change(loadHistory());
  write(KEY.history, history);
  return history;
}

/**
 * Games are saved one key per puzzle, so every unfinished game keeps its own
 * grid and undo history. A single slot meant only the last puzzle opened was
 * really resumable, which made the unfinished list a list of intentions.
 */
const savePrefix = 'ks:v1:save:';
const saveKeyFor = (id: PuzzleId): string => savePrefix + formatPuzzleId(id);

/** Parked games kept before the oldest is dropped. About 1.5 kB each. */
export const MAX_SAVES = 30;

function saveKeys(): string[] {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key !== null && key.startsWith(savePrefix)) keys.push(key);
  }
  return keys;
}

/** Move a pre-existing single-slot save into its own key. */
function migrateSaveSlot(): void {
  const legacy = read<SavedGame | null>(KEY.save, null);
  if (legacy === null) return;
  const game = migrate(legacy);
  write(saveKeyFor(game.id), { ...game, savedAt: game.savedAt ?? Date.now() });
  localStorage.removeItem(KEY.save);
}

export function loadSaveFor(id: PuzzleId): SavedGame | null {
  migrateSaveSlot();
  const saved = read<SavedGame | null>(saveKeyFor(id), null);
  return saved === null ? null : migrate(saved);
}

/** The most recently played game, for the menu's Resume button. */
export function latestSave(): SavedGame | null {
  migrateSaveSlot();
  let best: SavedGame | null = null;
  for (const key of saveKeys()) {
    const saved = read<SavedGame | null>(key, null);
    if (saved === null) continue;
    if (best === null || (saved.savedAt ?? 0) > (best.savedAt ?? 0)) best = migrate(saved);
  }
  return best;
}

/**
 * Keep a game. `savedAt` is when it was written, or null if it could not be.
 * Once there are more than we keep the oldest go, and the ids of those that
 * went come back too, so that the player can be told.
 */
export function saveGame(game: SavedGame): { savedAt: number | null; gone: PuzzleId[] } {
  const now = Date.now();
  const savedAt = write(saveKeyFor(game.id), { ...game, savedAt: now }) ? now : null;

  const keys = saveKeys();
  if (keys.length <= MAX_SAVES) return { savedAt, gone: [] };
  const byAge = keys
    .map((key) => ({ key, at: read<SavedGame | null>(key, null)?.savedAt ?? 0 }))
    .sort((a, b) => a.at - b.at);
  const gone: PuzzleId[] = [];
  for (const { key } of byAge.slice(0, keys.length - MAX_SAVES)) {
    localStorage.removeItem(key);
    const id = parsePuzzleId(key.slice(savePrefix.length));
    if (id) gone.push(id);
  }
  return { savedAt, gone };
}

/** Whether two games stand at the same position: the same entries and marks. */
export function samePosition(
  a: Pick<SavedGame, 'values' | 'pencils'>,
  b: Pick<SavedGame, 'values' | 'pencils'>,
): boolean {
  const same = (x: number[], y: number[]): boolean => x.every((v, i) => v === y[i]);
  return same(a.values, b.values) && same(a.pencils, b.pencils);
}

/**
 * The clock of a stored game, brought up to where it stands. Nothing but the
 * clock is written, and only over the position it belongs to: a second tab that
 * was left open must not put its older entries, or its time, over newer ones.
 * A puzzle with nothing stored stays that way, whether it was never started,
 * has been solved, or was removed somewhere else. Returns when it was written,
 * or null if it was not.
 */
export function saveClock(
  game: Pick<SavedGame, 'id' | 'values' | 'pencils' | 'elapsedMs'>,
): number | null {
  const saved = loadSaveFor(game.id);
  if (saved === null || saved.elapsedMs >= game.elapsedMs || !samePosition(saved, game)) return null;
  const savedAt = Date.now();
  return write(saveKeyFor(game.id), { ...saved, elapsedMs: game.elapsedMs, savedAt }) ? savedAt : null;
}

export const clearSaveFor = (id: PuzzleId): void => localStorage.removeItem(saveKeyFor(id));

/**
 * Every unfinished game, newest first. The main page, Stats and the export all
 * read this and nothing else, so they cannot disagree.
 */
export function allSaves(): SavedGame[] {
  migrateSaveSlot();
  return saveKeys()
    .map((key) => read<SavedGame | null>(key, null))
    .filter((g): g is SavedGame => g !== null)
    .map(migrate)
    .sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
}

/** True if the puzzle has been started and not released for replay. */
export function isLocked(history: History, id: PuzzleId): boolean {
  const rec = history[formatPuzzleId(id)];
  return rec !== undefined && !rec.released;
}

export function unplayedNumbers(
  history: History,
  level: Level,
  source: Source,
  poolSize: number,
): number[] {
  const out: number[] = [];
  for (let n = 1; n <= poolSize; n++) {
    if (!isLocked(history, { level, number: n, source })) out.push(n);
  }
  return out;
}

export interface LevelStats {
  played: number;
  finished: number;
  averageMs: number | null;
}

export function levelStats(
  history: History,
  level: Level,
  source: Source,
  poolSize: number,
): LevelStats {
  let played = 0;
  let finished = 0;
  let timed = 0;
  let total = 0;
  for (let n = 1; n <= poolSize; n++) {
    const rec = history[formatPuzzleId({ level, number: n, source })];
    if (!rec) continue;
    played++;
    if (!rec.finished) continue;
    finished++;
    if (rec.bestMs === undefined) continue;
    timed++;
    total += rec.bestMs;
  }
  return { played, finished, averageMs: timed > 0 ? Math.round(total / timed) : null };
}

export interface TotalStats {
  played: number;
  finished: number;
  averageMs: number | null;
  best: { id: string; ms: number } | null;
  hints: number;
  checks: number;
  /** Days in a row, up to today, with at least one puzzle finished. */
  streak: number;
  /** Puzzles finished per level, indexed 1-6. */
  byLevel: number[];
}

/** The day a timestamp falls on, in the reader's own time zone. */
const dayNumber = (ms: number): number => {
  const d = new Date(ms);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
};

/** Only day numbers: a backup is a file anyone can edit. */
const daysFrom = (sent: unknown): number[] =>
  Array.isArray(sent) ? sent.filter((day): day is number => Number.isInteger(day)) : [];

/** The days a history can still tell of: the one on which each best time was set. */
const daysIn = (history: History): number[] =>
  Object.values(history).flatMap((rec) =>
    rec?.finished && rec.bestAt !== undefined ? [dayNumber(rec.bestAt)] : [],
  );

const keepDays = (days: number[]): number[] => {
  const kept = [...new Set(days)].sort((a, b) => a - b);
  write(KEY.days, kept);
  return kept;
};

/**
 * Every day on which a puzzle was solved. A list of its own, because the history
 * has one date for each puzzle, that of its best time: a better time moved the
 * date and left a hole in the streak, and a slower one was not a day at all.
 * Whatever dates the history has are taken in: all of them the first time, and
 * later one that an older version of the game, still open somewhere, has set.
 */
export function loadDays(): number[] {
  const stored = daysFrom(read<unknown>(KEY.days, null));
  const missing = daysIn(loadHistory()).filter((day) => !stored.includes(day));
  return missing.length === 0 ? stored : keepDays([...stored, ...missing]);
}

/** Call it before the finish goes into the history, which may move an earlier date. */
export function rememberDay(now: number): void {
  const days = loadDays();
  const today = dayNumber(now);
  if (!days.includes(today)) keepDays([...days, today]);
}

/**
 * Everything played, across every level and both pools. The per-pool figures
 * are already on the screen; this answers "how am I doing overall".
 */
export function totalStats(history: History, solvedOn: number[], now = Date.now()): TotalStats {
  const out: TotalStats = {
    played: 0,
    finished: 0,
    averageMs: null,
    best: null,
    hints: 0,
    checks: 0,
    streak: 0,
    byLevel: new Array<number>(7).fill(0),
  };

  let timed = 0;
  let total = 0;
  const days = new Set(solvedOn);

  for (const [key, rec] of Object.entries(history)) {
    out.played++;
    out.hints += rec.hints ?? 0;
    out.checks += rec.checks ?? 0;
    if (!rec.finished) continue;
    out.finished++;
    const level = Number(key[0]);
    if (level >= 1 && level <= 6) out.byLevel[level]++;
    if (rec.bestMs === undefined) continue;
    timed++;
    total += rec.bestMs;
    if (out.best === null || rec.bestMs < out.best.ms) out.best = { id: key, ms: rec.bestMs };
  }

  out.averageMs = timed > 0 ? Math.round(total / timed) : null;

  // Counted back from today, or from yesterday when today has not been played
  // yet — an evening habit should not read as broken all morning.
  const today = dayNumber(now);
  let day = days.has(today) ? today : today - 1;
  while (days.has(day)) {
    out.streak++;
    day--;
  }
  return out;
}

/** Mark a puzzle as started, so it drops out of the unplayed list. */
export function markStarted(history: History, id: PuzzleId, now = Date.now()): History {
  const key = formatPuzzleId(id);
  if (!history[key]) history[key] = { finished: false, released: false, startedAt: now };
  else history[key] = { ...history[key], released: false, startedAt: history[key].startedAt ?? now };
  return history;
}

export interface Backup {
  app: 'killer-sudoku';
  version: 1;
  exportedAt: string;
  settings: Settings;
  history: History;
  /** Not in a backup made before the days were kept. */
  days?: number[];
  saves: SavedGame[];
}

/** Everything worth keeping, in one object. */
export function exportBackup(): Backup {
  return {
    app: 'killer-sudoku',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: loadSettings(),
    history: loadHistory(),
    days: loadDays(),
    saves: allSaves(),
  };
}

/**
 * The checks a backup must pass, in one place, so that one arriving by either
 * road — the file in Settings, the fragment of a moving-day link — has to be
 * the same thing to be let in. The null check is spelled out because
 * `typeof null` is 'object': a history of null would pass the shape test, be
 * written, and then throw on every startup that reads it.
 */
function asBackup(raw: unknown): Partial<Backup> {
  const data = raw as Partial<Backup> | null;
  if (
    !data ||
    data.app !== 'killer-sudoku' ||
    typeof data.history !== 'object' ||
    data.history === null
  ) {
    throw new Error('That is not a Killer Sudoku backup');
  }
  const saves = Array.isArray(data.saves) ? data.saves : [];
  for (const game of saves) {
    if (!game?.id || !Array.isArray(game.values) || game.values.length !== 81) {
      throw new Error('That backup is damaged');
    }
  }
  return data;
}

/**
 * Restore a backup, replacing what is here — the file in Settings, chosen
 * deliberately by someone who means to go back to the state in it. Validated
 * before anything is written, so a wrong file cannot leave storage
 * half-overwritten. Games arriving in a link go through `mergeBackup` instead.
 */
export function importBackup(raw: unknown): { history: number; saves: number } {
  const data = asBackup(raw);
  const saves = (Array.isArray(data.saves) ? data.saves : []) as SavedGame[];

  for (const key of saveKeys()) localStorage.removeItem(key);
  write(KEY.history, data.history);
  // Without a list in the file, the next look takes the dates from its history.
  if (Array.isArray(data.days)) keepDays(daysFrom(data.days));
  else localStorage.removeItem(KEY.days);
  if (data.settings) write(KEY.settings, settingsFrom(data.settings));
  for (const game of saves) write(saveKeyFor(game.id), game);

  return { history: Object.keys(data.history as History).length, saves: saves.length };
}

/** Of two records for one puzzle, the one that is further on. */
function further(mine: PuzzleRecord, theirs: PuzzleRecord): PuzzleRecord {
  if (mine.finished !== theirs.finished) return mine.finished ? mine : theirs;
  if (mine.bestMs === undefined) return theirs.bestMs === undefined ? mine : theirs;
  if (theirs.bestMs === undefined) return mine;
  return theirs.bestMs < mine.bestMs ? theirs : mine;
}

/**
 * Take a backup in beside what is already here, keeping whichever is further
 * on, puzzle by puzzle.
 *
 * `importBackup` replaces, which is what restoring from a file means: the
 * player chose that file and that moment. A backup that arrives in a link is
 * a different matter, because it can arrive again long afterwards, carrying
 * games from an address that stopped being the newest one the first time it
 * came. So nothing here is dropped and nothing is overwritten blind. A
 * finished puzzle outranks an unfinished one, the better time wins between
 * two finished ones, and a parked game is replaced only by a copy saved later
 * than it. Settings are taken only by a device that has never saved any of
 * its own, so that a second arrival cannot undo what was changed here after
 * the first.
 */
export function mergeBackup(raw: unknown): { history: number; saves: number; settings: boolean } {
  const data = asBackup(raw);
  const theirHistory = data.history as History;
  const theirSaves = (Array.isArray(data.saves) ? data.saves : []) as SavedGame[];

  // Both lists, before a better time from there takes the place of one here.
  const here = loadDays();
  const days = [...here, ...(Array.isArray(data.days) ? daysFrom(data.days) : daysIn(theirHistory))];
  if (days.some((day) => !here.includes(day))) keepDays(days);

  const history = loadHistory();
  let improved = 0;
  for (const [id, sent] of Object.entries(theirHistory)) {
    // A hand-made link can put anything under a key; only records merge.
    if (!sent || typeof sent !== 'object') continue;
    const theirs = dropNoTime(sent);
    const mine = history[id];
    if (mine === undefined) {
      history[id] = theirs;
      improved += 1;
      continue;
    }
    const winner = further(mine, theirs);
    // A release is a decision taken at an address, and the one being arrived
    // at keeps its own: the old copy says released on every visit, and a
    // puzzle replayed here must not keep going back into the pool.
    history[id] = { ...winner, released: mine.released };
    if (winner === theirs) improved += 1;
  }
  if (improved > 0) write(KEY.history, history);

  /*
   * A parked game that has already been taken in once must not come back.
   * Finishing a game here clears its save, and so does discarding one, so by
   * the next visit to the old address there is nothing of ours left for its
   * stale copy to lose to, and it would be written again: a puzzle finished
   * here would reappear under Resume, every single time a copy still
   * installed at the old address was opened. So the newest `savedAt` ever
   * seen in a link is remembered, and anything no newer than that has had
   * its turn. A game genuinely played on at the old address is saved later
   * than the mark, so it still arrives.
   */
  const mark = read<number>(KEY.carried, 0);
  let brought = 0;
  for (const game of theirSaves) {
    const at = game.savedAt ?? 0;
    if (mark > 0 && at <= mark) continue;
    const mine = loadSaveFor(game.id);
    if (mine !== null && (mine.savedAt ?? 0) >= at) continue;
    // For anyone who moved before the mark was kept: a puzzle finished here
    // does not come back half-done unless it was played on since.
    const record = history[formatPuzzleId(game.id)];
    if (mine === null && record?.finished && at <= (record.bestAt ?? 0)) continue;
    write(saveKeyFor(game.id), game);
    brought += 1;
  }
  // Everything in this link has now had its turn, taken or not: one that lost
  // to a newer copy here must not win later by that copy being cleared.
  const seen = theirSaves.reduce((top, game) => Math.max(top, game.savedAt ?? 0), mark);
  if (seen > mark) write(KEY.carried, seen);

  // The newest are kept, from whichever address they came.
  const keys = saveKeys();
  if (keys.length > MAX_SAVES) {
    const byAge = keys
      .map((key) => ({ key, at: read<SavedGame | null>(key, null)?.savedAt ?? 0 }))
      .sort((a, b) => a.at - b.at);
    for (const stale of byAge.slice(0, keys.length - MAX_SAVES)) localStorage.removeItem(stale.key);
  }

  const fresh = localStorage.getItem(KEY.settings) === null;
  if (fresh && data.settings) write(KEY.settings, settingsFrom(data.settings));

  return { history: improved, saves: brought, settings: fresh && Boolean(data.settings) };
}

/**
 * A link to one puzzle. Puzzles are fully determined by level and number, so
 * the id is the whole payload — no grid needs encoding.
 */
export function puzzleLink(id: PuzzleId): string {
  const url = new URL(window.location.href);
  url.search = `?p=${formatPuzzleId(id)}`;
  url.hash = '';
  return url.toString();
}

/** The puzzle named in ?p=, if the address bar carries one. */
export function linkedPuzzle(): PuzzleId | null {
  const asked = new URLSearchParams(window.location.search).get('p');
  // With or without the K that the number has on screen.
  return asked === null ? null : parsePuzzleId(asked.trim().toUpperCase().replace(/^K/, ''));
}

/** Drop ?p= once it has been acted on, so a refresh does not reopen it. */
export function clearPuzzleLink(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('p')) return;
  url.search = '';
  window.history.replaceState(null, '', url.toString());
}

/** The inverse of formatPuzzleId: "3-10" or "3-N10". */
export function parsePuzzleId(key: string): PuzzleId | null {
  const match = /^([1-6])-(N?)(\d+)$/.exec(key);
  if (!match) return null;
  return {
    level: Number(match[1]) as Level,
    source: match[2] === 'N' ? 'new' : 'classic',
    number: Number(match[3]),
  };
}

/** Record a finish, keeping the best time and the stats that went with it. */
export function markFinished(
  history: History,
  id: PuzzleId,
  ms: number,
  hints: number,
  checks: number,
  now: number,
): History {
  const key = formatPuzzleId(id);
  const rec = history[key] ?? { finished: false, released: false };
  if (noTime(ms)) {
    history[key] = { ...rec, finished: true, released: false, bestAt: rec.bestAt ?? now };
  } else if (rec.bestMs === undefined || ms < rec.bestMs) {
    history[key] = { ...rec, finished: true, released: false, bestMs: ms, bestAt: now, hints, checks };
  } else {
    history[key] = { ...rec, finished: true, released: false };
  }
  return history;
}

/**
 * Throw an unfinished game away. The puzzle goes back into its pool: unplayed,
 * or with the time it was solved in before if this was another go at it.
 */
export function discardGame(history: History, id: PuzzleId): History {
  clearSaveFor(id);
  if (history[formatPuzzleId(id)]?.finished) return releasePuzzle(history, id);
  delete history[formatPuzzleId(id)];
  return history;
}

export function releasePuzzle(history: History, id: PuzzleId): History {
  const key = formatPuzzleId(id);
  if (history[key]) history[key] = { ...history[key], released: true };
  return history;
}

/**
 * Clear a pool's results. Its unfinished games stay, and stay out of the pool:
 * dealt at random, one of them would open half done.
 */
export function resetLevel(
  history: History,
  level: Level,
  source: Source,
  poolSize: number,
): History {
  const unfinished = new Set(allSaves().map((game) => formatPuzzleId(game.id)));
  for (let n = 1; n <= poolSize; n++) {
    const key = formatPuzzleId({ level, number: n, source });
    const record = history[key];
    if (!record) continue;
    if (unfinished.has(key)) {
      history[key] = { finished: false, released: false, startedAt: record.startedAt };
    } else delete history[key];
  }
  return history;
}

/** Generated puzzles are deterministic but slow to rebuild, so keep recent ones. */
const CACHE_LIMIT = 40;
type Cache = Record<string, Puzzle>;

/**
 * Generated puzzles are kept so replaying a number is instant — but the number
 * only means a particular grid for as long as the recipe stays put. The cache
 * is stamped with the generator's version and thrown away whole when that
 * moves, rather than quietly handing back a puzzle built by rules the game no
 * longer follows.
 *
 * Classic puzzles are unaffected: they come from the packs, not from here.
 */
interface VersionedCache {
  version: number;
  puzzles: Cache;
}

function liveCache(): VersionedCache {
  const held = read<VersionedCache>(KEY.cache, { version: 0, puzzles: {} });
  if (held.version !== GENERATOR_VERSION || typeof held.puzzles !== 'object') {
    return { version: GENERATOR_VERSION, puzzles: {} };
  }
  return held;
}

export function cachedPuzzle(id: PuzzleId): Puzzle | null {
  return liveCache().puzzles[formatPuzzleId(id)] ?? null;
}

/** The ids of every puzzle kept, read once: asking one at a time parses them all each time. */
export const cachedIds = (): Set<string> => new Set(Object.keys(liveCache().puzzles));

export function cachePuzzle(id: PuzzleId, puzzle: Puzzle): void {
  const cache = liveCache();
  const keys = Object.keys(cache.puzzles);
  if (keys.length >= CACHE_LIMIT) delete cache.puzzles[keys[0]];
  cache.puzzles[formatPuzzleId(id)] = puzzle;
  write(KEY.cache, cache);
}

/**
 * Clear out everything belonging to New puzzles made by an older generator.
 *
 * A New puzzle number is only a particular grid for as long as the recipe
 * stays put. Once it moves, the cached grids are wrong, the saves resurrect
 * puzzles that no longer exist, and a best time in the history is a time set
 * against a grid nobody can play again. All three go, and the device is
 * stamped with the version that replaced them.
 *
 * Classic puzzles are never touched: they come from the packs, and their
 * history is the record of a collection that has not changed.
 *
 * Returns how many played New puzzles were forgotten, so the app can say so.
 */
export function retireGeneratedPuzzles(): number {
  if (read<number>(KEY.generator, 0) === GENERATOR_VERSION) return 0;

  write(KEY.cache, { version: GENERATOR_VERSION, puzzles: {} });

  // The results go, the days on which they were solved do not.
  loadDays();
  const history = read<History>(KEY.history, {});
  let forgotten = 0;
  for (const id of Object.keys(history)) {
    if (!/^\d+-N/.test(id)) continue;
    delete history[id];
    forgotten++;
  }
  write(KEY.history, history);

  try {
    const stale = Object.keys(localStorage).filter((key) =>
      new RegExp(`^${KEY.save}:\\d+-N`).test(key),
    );
    for (const key of stale) localStorage.removeItem(key);
  } catch {
    // A device that will not let us list its storage keeps its old saves; they
    // carry their own grids and still play, which is the harmless outcome.
  }

  write(KEY.generator, GENERATOR_VERSION);
  return forgotten;
}
