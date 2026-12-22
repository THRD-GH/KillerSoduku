/**
 * Service worker registration. Only in a built site: in dev there is no sw.js,
 * and a stale worker caching dev assets is a good way to lose an afternoon.
 */
export function registerServiceWorker(onUpdateReady?: () => void): void {
  if (!('serviceWorker' in navigator)) return;
  if (import.meta.env.DEV) return;

  /*
   * Startup awaits things now — the redirect check at the old address, the
   * unpacking of carried games at the new one — so by the time this is
   * called, the window's load event has usually been and gone, and a
   * listener for it would simply never run. That cost moved players their
   * offline copy. Registration is deferred to load only when load is still
   * to come.
   */
  const whenLoaded = (go: () => void): void => {
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', go, { once: true });
  };

  whenLoaded(() => {
    const base = import.meta.env.BASE_URL;
    const wasControlled = navigator.serviceWorker.controller !== null;
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing || !wasControlled) return;
      refreshing = true;
      onUpdateReady?.();
    });

    void navigator.serviceWorker
      .register(`${base}sw.js`, { scope: base })
      .then((registration) => {
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) void registration.update();
        });
      })
      .catch(() => {
        // An unregistrable worker costs offline play, nothing else.
      });
  });
}

/** Colour the browser and OS chrome to match the current theme. */
export function setThemeColour(colour: string): void {
  let tag = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!tag) {
    tag = document.createElement('meta');
    tag.name = 'theme-color';
    document.head.append(tag);
  }
  tag.content = colour;
}
