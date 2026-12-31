import { findCombos, maxSum, minSum } from '../core/combos.ts';
import { bit, maskToDigits } from '../core/grid.ts';
import { el } from '../kit/dom.ts';
import { transparencyIcon } from '../kit/icons.ts';
import { openOverlay } from '../kit/panels.ts';
import { bindTap } from '../kit/taps.ts';
import { many } from '../kit/words.ts';

type DigitState = 'neutral' | 'include' | 'exclude';

export interface SumCalcOptions {
  /** Prefilled from the selected cage; the player may override both. */
  size: number;
  sum: number;
  /** Digits already entered in that cage, so they can be picked out on sight. */
  placed?: number;
  /**
   * Digits no empty cell of the cage can take, because each is already used in
   * that cell's row, column or box. Judged across the whole cage, so a digit
   * merely blocked at the cursor is not counted.
   */
  blocked?: number;
  /** Called by [Auto] when exactly one combination remains. */
  onAuto?: (mask: number) => void;
}

/**
 * The combination finder. Digits cycle neutral → include (green) → exclude
 * (red), [Go] lists what fits, and [Auto] writes the single remaining
 * combination into the cage as candidates.
 */
export function openSumCalculator(opts: SumCalcOptions): void {
  // Translucent: the calculator is read against the grid, so the grid has to
  // stay visible behind it.
  openOverlay((close) => {
    const placed = opts.placed ?? 0;

    /**
     * Digits already written into the cage start out required. Any combination
     * without them cannot be this cage's, so listing them is just noise — and
     * showing the keys as green says why the list is filtered, and leaves them
     * tappable if the sum or cell count is being overridden to ask something else.
     */
    const state: DigitState[] = Array.from({ length: 10 }, (_, d) =>
      d >= 1 && placed & bit(d) ? 'include' : 'neutral',
    );
    const classFor = (d: number): string =>
      `btn ${state[d] === 'include' ? 'inc' : state[d] === 'exclude' ? 'exc' : ''}`.trim();
    // A digit in the cage is the stronger fact, so it wins where both apply.
    const blocked = (opts.blocked ?? 0) & ~placed;

    /*
     * `enterkeyhint` labels the phone keypad's action key "Done" rather than
     * "Go", which is what it does here — there is nowhere to go, the list
     * behind the keyboard has already updated on every keystroke.
     */
    const sumInput = el('input', {
      type: 'number',
      min: 1,
      max: 45,
      value: String(opts.sum),
      inputmode: 'numeric',
      enterkeyhint: 'done',
    });
    const sizeInput = el('input', {
      type: 'number',
      min: 1,
      max: 9,
      value: String(opts.size),
      inputmode: 'numeric',
      enterkeyhint: 'done',
    });

    /*
     * Both are wrapped in a form, and the form does nothing but close the
     * keyboard. A phone's keypad only offers to dismiss itself if the field it
     * is attached to has somewhere to submit to; with the fields loose in a
     * div, pressing Done did nothing at all and the keyboard stayed up over
     * the game until it was tapped away.
     */
    const fields = el(
      'form',
      { class: 'calc-fields' },
      el('label', {}, 'Sum', sumInput),
      el('label', {}, 'Cells', sizeInput),
    );
    fields.addEventListener('submit', (e) => {
      e.preventDefault();
      sumInput.blur();
      sizeInput.blur();
    });
    // Not every keypad submits; some just send the key.
    for (const input of [sumInput, sizeInput]) {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          input.blur();
        }
      });
    }

    const results = el('div', { class: 'results' });
    const digitRow = el('div', { class: 'calc-keys' });
    const autoBtn = el('button', { class: 'btn' }, 'Auto');
    autoBtn.disabled = true;
    let lastMatches: number[] = [];
    /**
     * Combinations the player has ruled out by hand. Some eliminations come
     * from reasoning about the grid that no digit filter can express, so a row
     * can simply be struck off. Keyed by digit mask, so a strike survives
     * re-filtering and reappears if that same combination comes back.
     */
    const struck = new Set<number>();
    let remaining: number[] = [];
    /** Whether the sum and cell count asked about are still those of the cage. */
    let thisCage = false;

    const digitButtons: HTMLButtonElement[] = [];
    for (let d = 1; d <= 9; d++) {
      const b = el('button', { class: classFor(d), 'data-digit': d }, String(d));
      digitButtons.push(b);
      digitRow.append(b);
    }

    /*
     * Everything pressed in here is quick, as the keypad on the play page is: a
     * finger that slides a little as it lifts makes no click, and the press was lost.
     */
    bindTap(
      digitRow,
      {
        onTap: (d) => {
          // Ruling a digit out is the common move, so it comes first:
          // neutral -> exclude -> include -> neutral.
          state[d] =
            state[d] === 'neutral' ? 'exclude' : state[d] === 'exclude' ? 'include' : 'neutral';
          digitButtons[d - 1].className = classFor(d);
          run();
        },
        quick: true,
      },
      (node) => Number(node.closest<HTMLElement>('[data-digit]')?.dataset.digit ?? -1),
    );

    /** What is left once the struck rows are out, and whether [Auto] can write it. */
    const weigh = (): void => {
      remaining = lastMatches.filter((m) => !struck.has(m));
      // Only an answer about this cage goes into it. Another sum or cell count, or
      // a combination without a digit the cage already has, is a different question.
      autoBtn.disabled = !(
        opts.onAuto !== undefined &&
        thisCage &&
        remaining.length === 1 &&
        (remaining[0] & placed) === placed
      );
    };

    /** Strike a combination off, or take the strike back. Only its own row changes, so the keyboard stays on it. */
    const toggle = (mask: number): void => {
      const row = results.querySelector(`[data-mask="${mask}"]`);
      if (row === null) return;
      if (struck.has(mask)) struck.delete(mask);
      else struck.add(mask);
      row.classList.toggle('struck', struck.has(mask));
      weigh();
    };
    // On the list and by combination, because the rows are drawn anew whenever a digit changes.
    bindTap(results, { onTap: toggle, quick: true }, (node) =>
      Number(node.closest<HTMLElement>('[data-mask]')?.dataset.mask ?? -1),
    );

    const run = (): void => {
      const size = Math.max(1, Math.min(9, Number(sizeInput.value) || 0));
      const sum = Math.max(1, Math.min(45, Number(sumInput.value) || 0));
      let include = 0;
      let exclude = 0;
      for (let d = 1; d <= 9; d++) {
        if (state[d] === 'include') include |= bit(d);
        if (state[d] === 'exclude') exclude |= bit(d);
      }

      results.replaceChildren();
      if (sum < minSum(size) || sum > maxSum(size)) {
        results.append(
          el(
            'div',
            { class: 'none' },
            `${many(size, 'digit')} cannot total ${sum} ` +
              `(range ${minSum(size)} to ${maxSum(size)}).`,
          ),
        );
        lastMatches = [];
      } else {
        lastMatches = findCombos(size, sum, include, exclude);
        if (lastMatches.length === 0) {
          results.append(el('div', { class: 'none' }, 'No combination fits those constraints.'));
        } else {
          for (const mask of lastMatches) {
            const row = el('div', {
              class: struck.has(mask) ? 'combo struck' : 'combo',
              'data-mask': mask,
              role: 'button',
              tabindex: 0,
              title: 'Tap to rule this combination out',
            });
            for (const d of maskToDigits(mask)) {
              const inCage = (placed & bit(d)) !== 0;
              const inPeers = (blocked & bit(d)) !== 0;
              row.append(
                el(
                  'span',
                  {
                    class: `d${inCage ? ' placed' : inPeers ? ' blocked' : ''}`,
                    title: inCage
                      ? 'already in this cage'
                      : inPeers
                        ? 'cannot go in any empty cell of this cage'
                        : undefined,
                  },
                  String(d),
                ),
              );
            }
            row.addEventListener('keydown', (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggle(mask);
              }
            });
            results.append(row);
          }
        }
      }

      thisCage = size === opts.size && sum === opts.sum;
      weigh();
      holdHeight();
    };

    /*
     * The list of combinations is the only thing in the panel that changes
     * size, and filtering it down used to shrink the whole panel — which moved
     * the buttons underneath while you were still aiming at them. The box is
     * held at the tallest it has needed so far, so ruling digits out empties
     * space rather than collapsing it. It still grows if a new sum or cell
     * count needs more room, and the cap in the stylesheet still applies.
     */
    let floor = 0;
    const holdHeight = (): void => {
      // A detached box measures zero, and the panel is built before it is
      // attached — measuring then would pin it shut. The first real
      // measurement is taken once it is on screen.
      if (!results.isConnected) return;
      results.style.height = 'auto';
      // scrollHeight covers the padding but not the border, and the box sizes
      // border-box, so the two edges have to be added back.
      floor = Math.max(floor, results.scrollHeight + 2);
      results.style.height = `${floor}px`;
      // `quick` lets nothing scroll from the list. One that is longer than its box has to.
      results.style.touchAction = results.scrollHeight > results.clientHeight ? 'pan-y' : 'none';
    };

    sumInput.addEventListener('input', run);
    sizeInput.addEventListener('input', run);

    /*
     * Slides the panel between almost-clear and solid. The value rides on the
     * overlay as a custom property, so every surface inside it follows.
     *
     * Always opens solid. Seeing through the panel is something you want for a
     * moment, to check the grid behind it — carrying that setting over to the
     * next time you open the calculator only means opening it half-readable.
     */
    const glass = el('input', {
      type: 'range',
      min: '0.35',
      max: '1',
      step: '0.01',
      value: '1',
      'aria-label': 'Sum calculator transparency',
    });
    glass.addEventListener('input', () => {
      glass.closest<HTMLElement>('.overlay')?.style.setProperty('--glass', glass.value);
    });

    const back = el('button', { class: 'btn' }, 'Back');
    bindTap(back, { onTap: close, quick: true });
    bindTap(autoBtn, {
      onTap: () => {
        // A finger can be heard on a disabled button too, where a click was not.
        if (autoBtn.disabled) return;
        opts.onAuto?.(remaining[0]);
        close();
      },
      quick: true,
    });

    const reset = el('button', { class: 'btn' }, 'Reset');
    // Back to the opening state, which keeps the cage's own digits required —
    // those are facts about the board, not a filter the player chose.
    bindTap(reset, {
      onTap: () => {
        for (let d = 1; d <= 9; d++) {
          state[d] = placed & bit(d) ? 'include' : 'neutral';
          digitButtons[d - 1].className = classFor(d);
        }
        struck.clear();
        run();
      },
      quick: true,
    });

    const panel = el(
      'div',
      { class: 'panel calc' },
      el('h2', {}, 'Sum calculator'),
      // Keypad and the two fields on the left, the combinations they filter on
      // the right, given the full height. The controls explain themselves
      // through colour; Help carries the detail.
      el(
        'div',
        { class: 'calc-body' },
        el(
          'div',
          { class: 'calc-left' },
          digitRow,
          fields,
        ),
        results,
      ),
      el(
        'div',
        { class: 'panel-footer' },
        el(
          'label',
          { class: 'glass-slider', title: 'How much of the grid shows through' },
          transparencyIcon(),
          glass,
        ),
        el('div', { class: 'footer-buttons three' }, back, reset, autoBtn),
      ),
    );

    run();
    // Now that it is on screen it can be measured, and held at that height.
    queueMicrotask(holdHeight);
    return panel;
  }, { overlayClass: 'see-through bottom-sheet' });
}
