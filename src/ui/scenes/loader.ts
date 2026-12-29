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

const cache = new Map<SceneId, Promise<string>>();

/** Fetch and cache a scene SVG under `import.meta.env.BASE_URL` only when needed. */
export function loadScene(id: SceneId): Promise<string> {
  let hit = cache.get(id);
  if (!hit) {
    const url = `${import.meta.env.BASE_URL}scenes/${encodeURIComponent(id)}.svg`;
    hit = fetch(url)
      .then(async (res) => {
        const text = res.ok ? await res.text() : '';
        // Reject SPA index.html fallbacks or empty responses so only real SVG markup mounts.
        if (!/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(text)) {
          cache.delete(id);
          return '';
        }
        return text;
      })
      .catch(() => {
        cache.delete(id);
        return '';
      });
    cache.set(id, hit);
  }
  return hit;
}

/**
 * Mount a lazy-loaded scene SVG into `slot`. Uses `slot.dataset.scene === id` to ignore
 * stale responses when a slot swaps scenes before an earlier fetch resolves.
 */
export function mountScene(slot: HTMLElement, id: SceneId, alt: string): void {
  slot.dataset.scene = id;
  slot.setAttribute('role', 'img');
  slot.setAttribute('aria-label', alt);
  void loadScene(id).then((svg) => {
    if (slot.dataset.scene !== id) return;
    // Safe: `svg` is a same-origin shipped static asset from public/scenes/, verified script-free
    // and external-ref-free by tests/scenes.test.ts, matching swapPuppet in combat/stage.ts.
    slot.innerHTML = svg;
    const root = slot.querySelector('svg');
    if (root) {
      root.setAttribute('aria-hidden', 'true');
      root.setAttribute('focusable', 'false');
    }
  });
}
