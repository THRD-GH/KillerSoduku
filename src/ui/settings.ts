import { NEW_POOL_SIZES, exportBackup, importBackup, saveSettings } from '../game/storage.ts';
import type { KeypadSide, Settings } from '../game/storage.ts';
import { el } from '../kit/dom.ts';
import { openOverlay } from '../kit/panels.ts';
import { backgroundRow, buttons, choice, dataRow, sections, settingRow, switchRow, updateRow } from '../kit/settings.ts';
import { THEMES } from '../kit/theme.ts';
import type { AppContext } from './app-context.ts';
import * as backgrounds from './backgrounds.ts';

/** Only the on/off settings belong on this screen. */
type BooleanSetting = {
  [K in keyof Settings]: Settings[K] extends boolean ? K : never;
}[keyof Settings];

interface Toggle {
  key: BooleanSetting;
  title: string;
  /** One short sentence, or nothing where the name says it. */
  detail?: string;
}

const RULE_TOGGLES: Toggle[] = [
  {
    key: 'allowSingleCandidates',
    title: 'Allow single candidates',
    detail: 'A single digit you tap in stays a pencil mark.',
  },
  {
    key: 'autoRemoveCandidates',
    title: 'Tidy candidates',
    detail: 'Holding a digit in as the answer removes it from the cells it rules out.',
  },
  {
    key: 'instantCheck',
    title: 'Flag mistakes as you go',
    detail: 'Marks a wrong entry at once, without pressing Check.',
  },
  {
    key: 'trimBlockedCandidates',
    title: 'Trim what Sum writes in',
    detail: 'Leaves out digits already in the cell’s row, column or box.',
  },
  {
    key: 'lazyMode',
    title: 'Lazy mode',
    detail: 'Pencils in cages with only one combination when a puzzle starts.',
  },
];

const SCREEN_TOGGLES: Toggle[] = [
  { key: 'showTimer', title: 'Show the timer', detail: 'The clock keeps running either way.' },
  { key: 'showTarget', title: 'Show a target time', detail: 'Your average for that belt, while you play.' },
  { key: 'keepAwake', title: 'Keep the screen awake', detail: 'While a puzzle is open.' },
];

const HOLDS: { key: BooleanSetting; label: string }[] = [
  { key: 'clearNeedsLongClick', label: 'Clear' },
  { key: 'checkNeedsLongClick', label: 'Check' },
  { key: 'hintNeedsLongClick', label: 'Hint' },
  { key: 'undoNeedsLongClick', label: 'Undo' },
];

const HIGHLIGHTS: { key: BooleanSetting; label: string }[] = [
  { key: 'highlightPeers', label: 'Row, column and box' },
  { key: 'highlightCage', label: 'Cage' },
  { key: 'highlightSameDigit', label: 'Same digit' },
];

const POOL_SIZES: { value: number; label: string }[] = NEW_POOL_SIZES.map((value) => ({
  value,
  label: value.toLocaleString('en-GB'),
}));

/** The side of the board, for the whole keypad. */
const BOARD_SIDES: { value: KeypadSide; label: string }[] = [
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
];

/** The side of the keypad, for the numbers. */
const NUMBER_SIDES: { value: KeypadSide; label: string }[] = [
  { value: 'left', label: 'Numbers left' },
  { value: 'right', label: 'Numbers right' },
];

export function openSettings(ctx: AppContext): void {
  openOverlay((close) => {
    const flip = (key: BooleanSetting): void => {
      ctx.settings[key] = !ctx.settings[key];
      saveSettings(ctx.settings);
      if (key === 'keepAwake') ctx.applyWakeLock();
      // The board reads settings live, so it just needs a repaint.
      ctx.refreshBoard();
    };
    const toggle = ({ key, title, detail }: Toggle): HTMLElement =>
      switchRow(title, detail ?? null, () => ctx.settings[key], () => flip(key));
    /** Any number on at once, in one row in place of a row each. */
    const several = (options: { key: BooleanSetting; label: string }[]): HTMLElement =>
      buttons(options.map(({ key, label }) => ({ label, on: () => ctx.settings[key], press: () => flip(key) })));

    const poolSize = choice(POOL_SIZES, () => ctx.settings.newPoolSize, (size) => {
      ctx.settings.newPoolSize = size;
      saveSettings(ctx.settings);
      // The menu behind this panel is showing "N left" counts.
      ctx.refreshMenu();
    });
    const side = (sides: { value: KeypadSide; label: string }[], key: 'landscapeSide' | 'keypadSide'): HTMLElement =>
      choice(sides, () => ctx.settings[key], (value) => {
        ctx.settings[key] = value;
        saveSettings(ctx.settings);
        ctx.applyKeypadSide();
      });
    const highlights = several(HIGHLIGHTS);
    highlights.classList.add('fitted');

    /*
     * Two sections, because one list had outgrown a phone: Game for how the
     * puzzle behaves and what is kept of it, Display for how it looks and what
     * the device does.
     */
    const rows = sections({
      Game: [
        settingRow('New puzzles per belt', 'More adds new puzzles and keeps the ones you have.', poolSize),
        ...RULE_TOGGLES.map(toggle),
        settingRow('Needs a hold', 'So a stray tap does nothing.', several(HOLDS)),
        dataRow({
          app: 'killer-sudoku',
          name: 'Killer Sudoku',
          make: exportBackup,
          restore: importBackup,
          restored: () => {
            close();
            ctx.reload();
          },
        }),
        updateRow(),
      ],
      Display: [
        settingRow('Theme', null, choice(THEMES, () => ctx.settings.theme, (theme) => ctx.setTheme(theme))),
        backgroundRow(ctx.settings, backgrounds, () => {
          saveSettings(ctx.settings);
          ctx.applyBackground();
        }),
        settingRow('Keypad side in landscape', 'When the keypad is beside the board.', side(BOARD_SIDES, 'landscapeSide')),
        settingRow('Keypad orientation', 'When the keypad is under the board.', side(NUMBER_SIDES, 'keypadSide')),
        settingRow('Highlight', null, highlights),
        ...SCREEN_TOGGLES.map(toggle),
      ],
    });

    const done = el('button', { class: 'btn primary' }, 'Done');
    done.addEventListener('click', close);
    return el('div', { class: 'panel' }, el('h2', {}, 'Settings'), rows, el('div', { class: 'panel-footer' }, done));
  });
}
