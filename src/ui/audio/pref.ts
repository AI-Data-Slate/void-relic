/** Sound preference, stored on its own. The game save never carries it. */
export const SFX_KEY = 'void-relic:sfx:v1';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** localStorage, or null when the browser denies access (private mode, blocked cookies). */
export function defaultStore(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Default off: only an explicit stored "on" turns sound on. */
export function loadPref(store: Store | null): boolean {
  try {
    return store?.getItem(SFX_KEY) === 'on';
  } catch {
    return false;
  }
}

export function savePref(store: Store | null, on: boolean): void {
  try {
    store?.setItem(SFX_KEY, on ? 'on' : 'off');
  } catch {
    /* denied or full: the choice still holds for this page, it just is not remembered */
  }
}
