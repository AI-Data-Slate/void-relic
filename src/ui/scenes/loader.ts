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
  'ending-vault',
  'ending-core',
  'ending-defeat',
] as const;

export type SceneId = (typeof SCENE_IDS)[number];

export interface MountSceneOptions {
  /** Called once the requested scene image has decoded (true) or failed to load (false). */
  onSettled?: (loaded: boolean) => void;
}

interface BlobCacheEntry {
  url: string;
  textPromise: Promise<string>;
}

const textCache = new Map<SceneId, Promise<string>>();
const blobCache = new Map<SceneId, BlobCacheEntry>();
const blobPromiseCache = new Map<SceneId, Promise<string>>();

function isSvgMime(contentType: string | null): boolean {
  if (!contentType) return false;
  return /^image\/svg\+xml(?:\s*;|$)/i.test(contentType.trim());
}

function isSvgMarkup(text: string): boolean {
  if (!/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(text) || !/<\/svg>\s*$/i.test(text)) {
    return false;
  }
  if (typeof DOMParser === 'function') {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    if (doc.getElementsByTagName('parsererror').length > 0) return false;
    if (doc.documentElement.localName.toLowerCase() !== 'svg') return false;
  }
  return true;
}

function revokeUrl(url: string): void {
  if (typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
}

function evictTextPromise(id: SceneId, textPromise: Promise<string>): void {
  if (textCache.get(id) === textPromise) {
    textCache.delete(id);
  }
}

function evictBlobUrl(id: SceneId, url: string): void {
  const entry = blobCache.get(id);
  if (entry?.url === url) {
    blobCache.delete(id);
    evictTextPromise(id, entry.textPromise);
    revokeUrl(url);
  }
}

function decodeSceneImage(img: HTMLImageElement): Promise<boolean> {
  if (typeof img.decode === 'function') {
    return img.decode().then(
      () => img.naturalWidth > 0,
      () => false,
    );
  }
  return new Promise<boolean>((resolve) => {
    img.addEventListener('load', () => resolve(img.naturalWidth > 0), { once: true });
    img.addEventListener('error', () => resolve(false), { once: true });
  });
}

/** Fetch and cache a scene SVG under `import.meta.env.BASE_URL` only when needed. */
export function loadScene(id: SceneId): Promise<string> {
  const hit = textCache.get(id);
  if (hit) return hit;
  const url = `${import.meta.env.BASE_URL}scenes/${encodeURIComponent(id)}.svg`;
  const req = fetch(url, { redirect: 'error' })
    .then(async (res) => {
      if (!res.ok || res.redirected || !isSvgMime(res.headers.get('content-type'))) {
        evictTextPromise(id, req);
        return '';
      }
      const text = await res.text();
      // Reject SPA index.html fallbacks, empty responses, or malformed/truncated markup.
      if (!isSvgMarkup(text)) {
        evictTextPromise(id, req);
        return '';
      }
      return text;
    })
    .catch(() => {
      evictTextPromise(id, req);
      return '';
    });
  textCache.set(id, req);
  return req;
}

/** True once the scene SVG has finished loading, decoded, and is cached as an image blob URL. */
export function hasScene(id: SceneId): boolean {
  return blobCache.has(id);
}

function loadSceneBlobUrl(id: SceneId): Promise<string> {
  const ready = blobCache.get(id);
  if (ready) return Promise.resolve(ready.url);
  const existing = blobPromiseCache.get(id);
  if (existing) return existing;
  const textPromise = loadScene(id);
  const pending = textPromise
    .then(async (svg) => {
      if (!svg) {
        evictTextPromise(id, textPromise);
        return '';
      }
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
        const probe = document.createElement('img');
        probe.src = url;
        const ok = await decodeSceneImage(probe);
        if (!ok) {
          evictTextPromise(id, textPromise);
          revokeUrl(url);
          return '';
        }
      }
      blobCache.set(id, { url, textPromise });
      return url;
    })
    .catch(() => {
      evictTextPromise(id, textPromise);
      return '';
    })
    .finally(() => {
      if (blobPromiseCache.get(id) === pending) {
        blobPromiseCache.delete(id);
      }
    });
  blobPromiseCache.set(id, pending);
  return pending;
}

/** Fetch, decode, and cache a scene image blob URL without modifying any DOM slot. */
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
    void decodeSceneImage(img).then((ok) => {
      if (!ok) {
        // Evict even if the slot changed so a broken asset never poisons subsequent loads.
        evictBlobUrl(id, url);
      }
      if (!isCurrent()) return;
      if (ok) slot.replaceChildren(img);
      opts?.onSettled?.(ok);
    });
  });
}
