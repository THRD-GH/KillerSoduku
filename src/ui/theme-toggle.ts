import { nextTheme } from '../game/storage.ts';
import type { Settings, Theme } from '../game/storage.ts';
import type { AppContext } from './app-context.ts';
import { clear, el } from '../kit/dom.ts';
import { moonIcon, sunIcon } from './icons.ts';

/**
 * One tap between day and dark, on the main page's bar. As in Kakuro, the icon
 * is the theme you will get, not the one you are in: a moon in daylight, a sun
 * in the dark.
 */

const LABEL: Record<Theme, string> = {
  day: 'Switch to day',
  night: 'Switch to night',
  contrast: 'Switch to high contrast',
};

function paint(button: HTMLElement, settings: Settings): void {
  const next = nextTheme(settings);
  clear(button);
  button.append(next === 'day' ? sunIcon() : moonIcon());
  button.setAttribute('aria-label', LABEL[next]);
  button.setAttribute('title', LABEL[next]);
}

export function themeToggle(ctx: AppContext): HTMLElement {
  const button = el('button', { class: 'icon-button theme-toggle', type: 'button' });
  paint(button, ctx.settings);
  button.addEventListener('click', () => ctx.setTheme(nextTheme(ctx.settings)));
  return button;
}

/** Settings opens over the bar, so a theme chosen there has to reach the button too. */
export function paintThemeToggles(settings: Settings): void {
  for (const button of document.querySelectorAll<HTMLElement>('.theme-toggle')) paint(button, settings);
}
