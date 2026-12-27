import { el } from '../kit/dom.ts';
import { openOverlay } from '../kit/panels.ts';

export interface MenuAction {
  label: string;
  run: () => void;
}

/** A panel that is a list of buttons: the menu inside a puzzle. */
export function openActionMenu(title: string, actions: MenuAction[]): void {
  openOverlay((close) => {
    const list = el('div', { class: 'menu-list' });
    for (const action of actions) {
      const button = el('button', { class: 'btn' }, action.label);
      button.addEventListener('click', () => {
        close();
        action.run();
      });
      list.append(button);
    }
    return el('div', { class: 'panel' }, el('h2', {}, title), list);
  });
}
