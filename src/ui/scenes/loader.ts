/** Lazy SVG scene loader for non-combat place screens. */

export const SCENE_IDS = [
  'scumMasterStash',
  'scumMasterDice',
  'brokenMedbay',
  'whisperingVent',
  'sealedBerth',
  'maintenanceCradle',
  'scumMasterCore',
  'crackedReliquary',
  'choirBell',
  'dreadMirror',
  'shop-idle',
  'shop-deal',
  'shrine',
  'reward',
  'interlude',
] as const;

export type SceneId = (typeof SCENE_IDS)[number];

export interface MountSceneOptions {
  /** Called once the requested scene image has decoded (true) or failed to load (false). */
  onSettled?: (loaded: boolean) => void;
}

const textCache = new Map<SceneId, Promise<string>>();
const blobUrlCache = new Map<SceneId, string>();
const blobPromiseCache = new Map<SceneId, Promise<string>>();

function isSvgMime(contentType: string | null): boolean {
  if (!contentType) return false;
  return /^image\/svg\+xml(?:\s*;|$)/i.test(contentType.trim());
}

function isSvgMarkup(text: string): boolean {
  return /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(text) && /<\/svg>\s*$/i.test(text);
}

/** Fetch and cache a scene SVG under `import.meta.env.BASE_URL` only when needed. */
export function loadScene(id: SceneId): Promise<string> {
  let hit = textCache.get(id);
  if (!hit) {
    const url = `${import.meta.env.BASE_URL}scenes/${encodeURIComponent(id)}.svg`;
    hit = fetch(url, { redirect: 'error' })
      .then(async (res) => {
        if (!res.ok || res.redirected || !isSvgMime(res.headers.get('content-type'))) {
          textCache.delete(id);
          return '';
        }
        const text = await res.text();
        // Reject SPA index.html fallbacks, empty responses, or truncated markup.
        if (!isSvgMarkup(text)) {
          textCache.delete(id);
          return '';
        }
        return text;
      })
      .catch(() => {
        textCache.delete(id);
        return '';
      });
    textCache.set(id, hit);
  }
  return hit;
}

/** True once the scene SVG has finished loading and is cached as an image blob URL. */
export function hasScene(id: SceneId): boolean {
  return blobUrlCache.has(id);
}

function loadSceneBlobUrl(id: SceneId): Promise<string> {
  const ready = blobUrlCache.get(id);
  if (ready) return Promise.resolve(ready);
  let pending = blobPromiseCache.get(id);
  if (!pending) {
    pending = loadScene(id).then((svg) => {
      if (!svg) {
        blobPromiseCache.delete(id);
        return '';
      }
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      blobUrlCache.set(id, url);
      blobPromiseCache.delete(id);
      return url;
    });
    blobPromiseCache.set(id, pending);
  }
  return pending;
}

/** Fetch and prepare a scene image blob URL without modifying any DOM slot. */
export function preloadScene(id: SceneId): Promise<boolean> {
  return loadSceneBlobUrl(id).then((url) => url.length > 0);
}

/**
 * Mount a lazy-loaded scene SVG as an isolated `<img>` into `slot`.
 * Rendering through a blob-backed `<img>` avoids executing active SVG markup in the host DOM.
 * Uses `slot.dataset.scene === id` and a request counter to ignore stale responses.
 */
export function mountScene(
  slot: HTMLElement,
  id: SceneId,
  alt: string,
  opts?: MountSceneOptions,
): void {
  slot.dataset.scene = id;
  slot.setAttribute('role', 'img');
  slot.setAttribute('aria-label', alt);
  const req = String((Number(slot.dataset.sceneReq ?? '0') || 0) + 1);
  slot.dataset.sceneReq = req;
  const isCurrent = (): boolean => slot.dataset.scene === id && slot.dataset.sceneReq === req;

  void loadSceneBlobUrl(id).then((url) => {
    if (!isCurrent()) return;
    if (!url) {
      opts?.onSettled?.(false);
      return;
    }
    const img = document.createElement('img');
    img.className = 'scene-img';
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.draggable = false;
    img.src = url;
    const finish = (ok: boolean): void => {
      if (!isCurrent()) return;
      if (ok) slot.replaceChildren(img);
      opts?.onSettled?.(ok);
    };
    if (typeof img.decode === 'function') {
      img.decode().then(
        () => finish(true),
        () => finish(false),
      );
    } else {
      img.addEventListener('load', () => finish(true), { once: true });
      img.addEventListener('error', () => finish(false), { once: true });
    }
  });
}
