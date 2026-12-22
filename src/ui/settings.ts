import { NEW_POOL_SIZES, exportBackup, importBackup, saveSettings } from '../game/storage.ts';
import type { KeypadSide, Settings, Theme } from '../game/storage.ts';
import { clear, el } from '../kit/dom.ts';
import { confirmDialog, openOverlay, toast } from './overlay.ts';
import { BACKGROUNDS, customPhoto, forgetPhoto, keepPhoto } from './backgrounds.ts';
import { previewFireworks } from './celebration.ts';
import type { AppContext } from './app-context.ts';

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

const THEMES: { value: Theme; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'night', label: 'Night' },
  { value: 'contrast', label: 'High contrast' },
];

const POOL_SIZES: { value: string; label: string }[] = NEW_POOL_SIZES.map((n) => ({
  value: String(n),
  label: n.toLocaleString('en-GB'),
}));

const KEYPAD_SIDES: { value: KeypadSide; label: string }[] = [
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
];

/**
 * A row of buttons that are each on or off. They are repainted where they
 * stand, never rebuilt, so a keyboard keeps its place in the row.
 */
function buttonRow(options: { label: string; on: () => boolean; press: () => void }[]): HTMLElement {
  const tabs = el('div', { class: 'tabs', role: 'group' });
  const paint: (() => void)[] = [];
  for (const { label, on, press } of options) {
    const button = el('button', { class: 'btn', type: 'button' }, label);
    paint.push(() => {
      button.classList.toggle('on', on());
      button.setAttribute('aria-pressed', String(on()));
    });
    button.addEventListener('click', () => {
      press();
      for (const each of paint) each();
    });
    tabs.append(button);
  }
  for (const each of paint) each();
  return tabs;
}

/** Exactly one on: the settings that are a choice rather than a switch. */
const picker = <T extends string>(
  options: { value: T; label: string }[],
  current: () => T,
  choose: (value: T) => void,
): HTMLElement =>
  buttonRow(options.map(({ value, label }) => ({ label, on: () => current() === value, press: () => choose(value) })));

/**
 * The background picker: a grid of thumbnails — none, the six drawn patterns,
 * and the player's own photo — with a dim slider under it. Each thumbnail is
 * the image itself at small size, so the choice is made by looking rather than
 * by reading a name.
 */
function backgroundPicker(ctx: AppContext): HTMLElement {
  const grid = el('div', { class: 'bg-grid', role: 'group', 'aria-label': 'Background' });
  const file = el('input', { type: 'file', accept: 'image/*' });
  file.hidden = true;

  const choose = (id: string): void => {
    ctx.settings.background = id;
    saveSettings(ctx.settings);
    ctx.applyBackground();
    draw();
  };

  const thumb = (id: string, label: string, image: string | null): HTMLButtonElement => {
    const on = ctx.settings.background === id;
    const button = el(
      'button',
      { class: `bg-thumb ${on ? 'on' : ''}`.trim(), 'aria-pressed': String(on) },
      el('span', {}, label),
    );
    if (image !== null) button.style.backgroundImage = `url("${image}")`;
    return button;
  };

  const draw = (): void => {
    clear(grid);
    const none = thumb('none', 'None', null);
    none.addEventListener('click', () => choose('none'));
    grid.append(none);
    for (const choice of BACKGROUNDS) {
      const button = thumb(choice.id, choice.name, choice.image);
      button.addEventListener('click', () => choose(choice.id));
      grid.append(button);
    }
    const photo = customPhoto();
    const own = thumb('custom', photo === null ? 'Upload…' : 'Your photo', photo);
    own.addEventListener('click', () => (photo === null ? file.click() : choose('custom')));
    grid.append(own);
  };

  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    file.value = '';
    if (!chosen) return;
    keepPhoto(chosen)
      .then((kept) => {
        if (!kept) {
          toast('Could not keep that photo — storage is full or private');
          return;
        }
        choose('custom');
        toast('Your photo is the background');
      })
      .catch(() => toast('Could not read that image'));
  });

  const upload = el('button', { class: 'btn' }, 'Upload a photo');
  upload.addEventListener('click', () => file.click());
  const remove = el('button', { class: 'btn' }, 'Remove photo');
  remove.addEventListener('click', () => {
    forgetPhoto();
    if (ctx.settings.background === 'custom') choose('none');
    else draw();
  });

  const dim = el('input', {
    type: 'range',
    min: 0,
    max: 100,
    value: Math.round(ctx.settings.backgroundDim * 100),
    'aria-label': 'Background dim',
  });
  const readout = el('output', {}, `${Math.round(ctx.settings.backgroundDim * 100)}%`);
  dim.addEventListener('input', () => {
    ctx.settings.backgroundDim = Number(dim.value) / 100;
    readout.textContent = `${dim.value}%`;
    saveSettings(ctx.settings);
    ctx.applyBackground();
  });

  draw();
  return el(
    'div',
    {},
    grid,
    el('label', { class: 'bg-dim' }, 'Dim', dim, readout),
    el('div', { class: 'tabs', style: 'margin-top: 8px' }, upload, remove, file),
  );
}

/** A labelled row whose control sits underneath rather than beside it. */
function stacked(title: string, detail: string | null, control: HTMLElement): HTMLElement {
  if (control.getAttribute('role') === 'group') control.setAttribute('aria-label', title);
  return el(
    'div',
    { class: 'setting stacked' },
    el('span', { class: 'label' }, title, detail === null ? null : el('small', {}, detail)),
    control,
  );
}

export function openSettings(ctx: AppContext): void {
  openOverlay((close) => {
    /*
     * Two sections, because one list had outgrown a phone: Game for how the
     * puzzle behaves, Display for how it looks and what the device does. The
     * rows are built once and re-homed on switch, so a half-flipped toggle
     * keeps its state when you change tabs.
     */
    const themeRow = stacked(
      'Theme',
      null,
      picker(
        THEMES,
        () => ctx.settings.theme,
        (theme) => ctx.setTheme(theme),
      ),
    );
    const backgroundRow = stacked(
      'Background',
      'Behind every screen. Your own photo stays on this device.',
      backgroundPicker(ctx),
    );
    const poolRow = stacked(
      'New puzzles per belt',
      'More adds new puzzles and keeps the ones you have.',
      picker(
        POOL_SIZES,
        () => String(ctx.settings.newPoolSize),
        (size) => {
          ctx.settings.newPoolSize = Number(size);
          saveSettings(ctx.settings);
          // The menu behind this panel is showing "N left" counts.
          ctx.refreshMenu();
        },
      ),
    );
    const keypadRow = stacked(
      'Keypad side',
      null,
      picker(
        KEYPAD_SIDES,
        () => ctx.settings.keypadSide,
        (side) => {
          ctx.settings.keypadSide = side;
          saveSettings(ctx.settings);
          ctx.applyKeypadSide();
        },
      ),
    );

    const flip = (key: BooleanSetting): void => {
      ctx.settings[key] = !ctx.settings[key];
      saveSettings(ctx.settings);
      if (key === 'keepAwake') ctx.applyWakeLock();
      // The board reads settings live, so it just needs a repaint.
      ctx.refreshBoard();
    };

    /** Any number on at once, in one row in place of a row each. */
    const several = (options: { key: BooleanSetting; label: string }[]): HTMLElement =>
      buttonRow(options.map(({ key, label }) => ({ label, on: () => ctx.settings[key], press: () => flip(key) })));

    /** The whole row is the switch, as in Kakuro, so a keyboard and a screen reader can work it. */
    const toggleRow = ({ key, title, detail }: Toggle): HTMLElement => {
      const knob = el('span', { class: 'switch', 'aria-hidden': 'true' });
      const row = el(
        'button',
        { class: 'setting', type: 'button', role: 'switch' },
        el('span', { class: 'label' }, title, detail === undefined ? null : el('small', {}, detail)),
        knob,
      );
      const paint = (): void => {
        knob.classList.toggle('on', ctx.settings[key]);
        row.setAttribute('aria-checked', String(ctx.settings[key]));
      };
      row.addEventListener('click', () => {
        flip(key);
        paint();
      });
      paint();
      return row;
    };

    /*
     * Everything lives in localStorage, which a browser can clear without
     * warning. A file you keep is the only real protection for a long history.
     * It lives in the Game section, with the history it protects — under both
     * tabs it read as part of whichever one was open, and Display is about
     * how things look, not what is kept.
     */
    const save = el('button', { class: 'btn' }, 'Export data');
    save.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(exportBackup(), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = el('a', { href: url, download: `killer-sudoku-backup.json` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Backup downloaded');
    });

    const file = el('input', { type: 'file', accept: 'application/json,.json' });
    file.hidden = true;
    file.addEventListener('change', () => {
      const chosen = file.files?.[0];
      file.value = '';
      if (!chosen) return;
      void chosen
        .text()
        .then((text) => {
          const counts = importBackup(JSON.parse(text) as unknown);
          close();
          ctx.reload();
          toast(`Restored ${counts.history} puzzles and ${counts.saves} games`);
        })
        .catch((err: unknown) => {
          toast(err instanceof Error ? err.message : 'Could not read that file');
        });
    });

    const load = el('button', { class: 'btn' }, 'Import data');
    load.addEventListener('click', () =>
      confirmDialog(
        'Replace your history and saved games with a backup file?',
        () => file.click(),
        'Choose file',
      ),
    );

    const dataRow = stacked(
      'Your data',
      'History, settings and unfinished games as a file you keep.',
      el('div', { class: 'tabs' }, save, load, file),
    );

    /*
     * The fireworks can be played from here, to see them without solving a
     * puzzle. A button cannot hold another one, so in this row only the knob is
     * the switch, and its label works it as well.
     */
    const preview = el('button', { class: 'btn', type: 'button' }, 'Show me');
    preview.addEventListener('click', () => previewFireworks());
    const fireworksSwitch = el('button', { class: 'switch', id: 'fireworks-switch', type: 'button', role: 'switch' });
    const paintFireworks = (): void => {
      fireworksSwitch.classList.toggle('on', ctx.settings.fireworks);
      fireworksSwitch.setAttribute('aria-checked', String(ctx.settings.fireworks));
    };
    fireworksSwitch.addEventListener('click', () => {
      flip('fireworks');
      paintFireworks();
    });
    paintFireworks();
    const fireworksRow = el(
      'div',
      { class: 'setting with-button' },
      el('label', { class: 'label', for: 'fireworks-switch' }, 'Fireworks when solved'),
      preview,
      fireworksSwitch,
    );

    const gameRows: HTMLElement[] = [
      poolRow,
      ...RULE_TOGGLES.map(toggleRow),
      stacked('Needs a hold', 'So a stray tap does nothing.', several(HOLDS)),
      dataRow,
    ];
    const highlights = several(HIGHLIGHTS);
    highlights.classList.add('fitted');
    const displayRows: HTMLElement[] = [
      themeRow,
      backgroundRow,
      keypadRow,
      stacked('Highlight', null, highlights),
      ...SCREEN_TOGGLES.map(toggleRow),
      fireworksRow,
    ];

    let section: 'game' | 'display' = 'game';
    const body = el('div', {});
    const drawBody = (): void => {
      clear(body);
      body.append(...(section === 'game' ? gameRows : displayRows));
    };
    const sectionTabs = picker(
      [
        { value: 'game', label: 'Game' },
        { value: 'display', label: 'Display' },
      ],
      () => section,
      (value) => {
        section = value;
        drawBody();
      },
    );
    drawBody();

    const done = el('button', { class: 'btn primary' }, 'Done');
    done.addEventListener('click', close);

    return el(
      'div',
      { class: 'panel' },
      el('h2', {}, 'Settings'),
      el('div', { class: 'section-tabs' }, sectionTabs),
      body,
      el('div', { class: 'panel-footer' }, done),
    );
  });
}
