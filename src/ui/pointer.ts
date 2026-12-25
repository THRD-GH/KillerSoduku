export interface TapOptions {
  onTap?: (index: number) => void;
  /** Long-press. A double-tap is the same gesture unless `doubleTap` is off. */
  onLong?: (index: number) => void;
  /**
   * Whether a quick second tap stands in for a hold. On by default: on a digit
   * it is the quicker way to force an answer. Off for a tool, where a hold is
   * asked for precisely so that nothing quick sets it off.
   */
  doubleTap?: boolean;
  /** Fired on double-click when a tap has already been delivered for it. */
  onDouble?: (index: number) => void;
  longMs?: number;
  /**
   * Deliver a tap even when the finger slid between pressing and lifting.
   *
   * Right for the grid, where a hurried tap that drifts a few pixels into the
   * next cell is still plainly a tap and dropping it silently loses the move.
   * Wrong for buttons, where sliding off is how you take an action back.
   */
  forgiveDrift?: boolean;
  /**
   * Fire the tap the moment the finger lands, rather than when it lifts.
   *
   * For the grid, where the tap only moves the cursor: nothing is committed, so
   * there is nothing to want back, and waiting for the lift is where selections
   * get lost. A pointer can be cancelled between down and up — the browser
   * deciding a slight movement was a scroll is enough — and a cancelled pointer
   * sends no pointerup at all, so the tap simply never arrives and the next
   * digit lands in the previous cell. Pressing cannot be taken away.
   *
   * Wrong for the keypad, where a tap enters a digit and lifting elsewhere is
   * the way out of a mistake.
   */
  tapOnDown?: boolean;
}

const DEFAULT_LONG_MS = 450;

/** One finger on a control: where it went down, its hold, and whether another has joined it since. */
interface Press {
  index: number;
  timer: number | undefined;
  /** Down for as long as a hold takes, so lifting it is not a tap. */
  long: boolean;
  joined: boolean;
}

/**
 * Where the finger last landed, anywhere in the app.
 *
 * A panel that opens under the finger needs to know what the finger was doing a
 * moment ago, so it can tell the tail of that gesture from a fresh tap on
 * itself — see the guard in overlay.ts.
 */
let lastDown: { x: number; y: number; at: number } | null = null;
window.addEventListener(
  'pointerdown',
  (e) => {
    lastDown = { x: e.clientX, y: e.clientY, at: performance.now() };
  },
  { capture: true, passive: true },
);

export const lastPress = (): { x: number; y: number; at: number } | null => lastDown;

/** How stale the first of two taps may be and still count as a double-click. */
const DOUBLE_WINDOW_MS = 900;

/**
 * Two taps this close together are a double-click, whatever the browser thinks.
 *
 * `dblclick` alone is not dependable: it fires on the second, fourth, sixth
 * click of a run, so one stray tap somewhere else mid-flow puts the count out
 * of phase and the next deliberate double-click arrives as two singles — the
 * digit toggles a pencil mark instead of being written in.
 */
const DOUBLE_TAP_MS = 400;

/**
 * The browser sends its click straight after the finger lifts. One that comes
 * later than this, or with no finger before it, is a press of another kind.
 */
const CLICK_AFTER_POINTER_MS = 1000;

/** When a finger or a mouse last touched anything on the page. */
let lastPointer = -Infinity;
/** The control whose press has been dealt with, until the next press. */
let dealtWith: HTMLElement | null = null;

/** This press is dealt with: the click that follows it goes nowhere outside `node`. */
export const takePress = (node: HTMLElement): void => {
  dealtWith = node;
};

/**
 * The control each finger went down on. A press that began beside a panel ends
 * on whatever the panel was covering, and that control has not been pressed.
 */
const startedOn = new Map<number, HTMLElement>();

const early = { capture: true, passive: true };
window.addEventListener(
  'pointerdown',
  (e) => {
    lastPointer = performance.now();
    dealtWith = null;
    startedOn.delete(e.pointerId);
  },
  early,
);
window.addEventListener(
  'pointerup',
  () => {
    lastPointer = performance.now();
  },
  early,
);

// Forgotten once the control has had its turn, which is before the window has its own.
const forget = (e: PointerEvent): void => void startedOn.delete(e.pointerId);
window.addEventListener('pointerup', forget);
window.addEventListener('pointercancel', forget);

/** A second tap this soon after what is on the screen has changed, and this near to the first, belongs to the first. */
const SECOND_TAP_MS = 400;
const SECOND_TAP_PX = 48;

/** The press that changed it, for as long as its second half may still come. */
let spent: { x: number; y: number; until: number } | null = null;
/** Not on the page, so a press dealt with by it has no click anywhere. */
const nowhere = document.createElement('i');

/**
 * Call it when a new page stands or a panel's own button has closed it. A finger
 * that taps twice by habit did that with the first tap, and the second lands on
 * whatever is in that place now. After a key there is no second tap to wait for.
 */
export const expectSecondTap = (): void => {
  const now = performance.now();
  spent =
    lastDown !== null && now - lastPointer < CLICK_AFTER_POINTER_MS
      ? { x: lastDown.x, y: lastDown.y, until: now + SECOND_TAP_MS }
      : null;
};

// Registered after the listener above, which clears `dealtWith`. The time is
// when the finger went down: a slow phone delivers it only once the page stands.
window.addEventListener(
  'pointerdown',
  (e) => {
    if (spent === null || e.timeStamp > spent.until) return;
    if (Math.hypot(e.clientX - spent.x, e.clientY - spent.y) > SECOND_TAP_PX) return;
    e.stopImmediatePropagation();
    dealtWith = nowhere;
  },
  early,
);

/** A finger's or a mouse's click. A key and a screen reader send 0 for `detail`. */
const fromPointer = (e: MouseEvent): boolean =>
  e.detail !== 0 && performance.now() - lastPointer < CLICK_AFTER_POINTER_MS;

/*
 * bindTap acts as the finger lifts, and the browser's click comes after that, to
 * whatever is under the finger by then. If the tap has opened a puzzle or a
 * panel, that is a button nobody has pressed, so the click stops here.
 */
window.addEventListener(
  'click',
  (e) => {
    if (dealtWith === null || !fromPointer(e) || dealtWith.contains(e.target as Node)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  },
  true,
);

/**
 * Binds the tap / long-press / double-click gesture trio used by the game.
 *
 * A tap fires immediately — waiting to see whether a double-click follows would
 * make every digit entry feel laggy. So on a double-click the caller gets
 * `onDouble` *after* having already had `onTap`, and is expected to undo the
 * tap before applying the stronger action.
 *
 * Every finger is followed by itself, since two thumbs overlap: the second is
 * down before the first has lifted, and both have typed something. A finger
 * that another one joins no longer holds, though. A thumb that only rests on a
 * key writes nothing, neither when its time is up nor when it lifts.
 */
export function bindTap(target: HTMLElement, opts: TapOptions, indexOf?: (e: Event) => number): void {
  const longMs = opts.longMs ?? DEFAULT_LONG_MS;
  const presses = new Map<number, Press>();
  /**
   * The last two taps. A double-click only counts when both of them hit the
   * same target: browsers fire dblclick for two quick clicks on *different*
   * elements too, and treating that as a force would swallow one of two digits
   * typed in a hurry.
   */
  const recentTaps: { index: number; at: number }[] = [];

  /** The second tap of a pair, once the caller has had both. */
  const double = (i: number): void => {
    if (opts.doubleTap === false) return;
    (opts.onDouble ?? opts.onLong)?.(i);
  };

  const index = (e: Event): number => (indexOf ? indexOf(e) : 0);

  const endHold = (press: Press | undefined): void => {
    if (press?.timer === undefined) return;
    clearTimeout(press.timer);
    press.timer = undefined;
  };

  target.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    startedOn.set(e.pointerId, target);
    endHold(presses.get(e.pointerId));
    const press: Press = { index: index(e), timer: undefined, long: false, joined: false };
    presses.set(e.pointerId, press);
    if (press.index < 0) return;
    for (const other of presses.values()) if (other !== press) other.joined = true;
    press.timer = window.setTimeout(() => {
      press.timer = undefined;
      press.long = true;
      if (press.joined) return;
      // The hold is the whole gesture: no tap before it makes a pair with one after.
      recentTaps.length = 0;
      opts.onLong?.(press.index);
    }, longMs);
    if (opts.tapOnDown) opts.onTap?.(press.index);
  });

  target.addEventListener('pointerup', (e) => {
    if (startedOn.get(e.pointerId) !== target) return;
    dealtWith = target;
    const press = presses.get(e.pointerId);
    if (press === undefined) return;
    presses.delete(e.pointerId);
    endHold(press);
    if (press.long) {
      // Swallow the click that follows a long-press.
      e.preventDefault();
      return;
    }

    const lifted = index(e);
    // Where the finger came up, or where it went down if it came up somewhere
    // that means nothing — off the grid, or on the gap between two keys.
    const i = lifted >= 0 ? lifted : press.index;
    if (i < 0) return;
    if (i !== press.index && !opts.forgiveDrift) return;

    // Already delivered on the way down. Landing somewhere else on the way up
    // still counts, so the cursor follows a finger that slid, unless another
    // has been put down since: the one pressed last is the one that is meant.
    if (opts.tapOnDown) {
      if (i !== press.index && !press.joined) opts.onTap?.(i);
      return;
    }

    const previous = recentTaps[recentTaps.length - 1];
    const isDouble =
      previous !== undefined &&
      previous.index === i &&
      performance.now() - previous.at < DOUBLE_TAP_MS;

    recentTaps.push({ index: i, at: performance.now() });
    if (recentTaps.length > 2) recentTaps.shift();
    opts.onTap?.(i);

    // The caller has now had both taps, and rolls the pair back before applying
    // the stronger action — see doubleDigit.
    if (isDouble) {
      recentTaps.length = 0;
      double(i);
    }
  });

  target.addEventListener('pointercancel', (e) => {
    endHold(presses.get(e.pointerId));
    presses.delete(e.pointerId);
  });
  target.addEventListener('pointerleave', (e) => endHold(presses.get(e.pointerId)));

  /*
   * Kept as a second route in, for a double-click slower than DOUBLE_TAP_MS
   * that the browser still counts as one. Firing above clears the tap record,
   * so the two paths can never both act on the same pair.
   */
  target.addEventListener('dblclick', (e) => {
    const i = index(e);
    if (i < 0) return;
    e.preventDefault();

    const sameTargetTwice =
      recentTaps.length === 2 &&
      recentTaps[0].index === i &&
      recentTaps[1].index === i &&
      performance.now() - recentTaps[0].at < DOUBLE_WINDOW_MS;
    if (!sameTargetTwice) return;

    recentTaps.length = 0;
    double(i);
  });

  /*
   * A press with no finger or mouse behind it: Enter or Space on a focused
   * button, or a screen reader's press. The browser sends a click for those and
   * no pointer events, so nothing above hears them. The click that follows a
   * finger or a mouse has been dealt with already and is left alone.
   */
  target.addEventListener('click', (e) => {
    if (fromPointer(e)) return;
    const i = index(e);
    if (i >= 0) opts.onTap?.(i);
  });

  // A long-press on touch would otherwise raise the text-selection menu.
  target.addEventListener('contextmenu', (e) => e.preventDefault());
}
