/** How long a part of the page takes to open or fold. */
const SLIDE_MS = 420;

const still = (): boolean => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** The app's own curve (`--ease-out`), read from the element: the token lives in `.ly-theme`, not on :root. */
const easing = (el: Element): string => getComputedStyle(el).getPropertyValue('--ease-out').trim() || 'ease-out';

/**
 * Opens or folds elements by their height, all at once. `rest` is the height they keep when
 * folded (the units keep their first rows); without it they close to nothing and fade.
 * A fold holds its last frame: call `release` once the state change has rendered.
 */
export function slide(els: readonly HTMLElement[], dir: 'open' | 'close', rest = 0): { done: Promise<void>; release: () => void } {
  const duration = still() ? 0 : SLIDE_MS;
  const anims = els.map((el) => {
    const cs = getComputedStyle(el);
    const full: Keyframe = { height: `${el.offsetHeight}px`, paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, opacity: 1 };
    const folded: Keyframe = rest
      ? { height: `${rest}px`, paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, opacity: 1 }
      : { height: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0 };
    // the folded frame is held until the state change removes the element, so nothing flashes back
    return el.animate(dir === 'open' ? [folded, full] : [full, folded], { duration, easing: easing(el), fill: dir === 'close' ? 'forwards' : 'none' });
  });
  return {
    done: Promise.all(anims.map((a) => a.finished)).then(() => undefined),
    release: () => anims.forEach((a) => a.cancel()),
  };
}

/** Scrolls by however far `anchor` has moved from `top` on screen, putting it back. */
export function keepAt(anchor: HTMLElement, top: number): void {
  const shift = anchor.getBoundingClientRect().top - top;
  if (shift) window.scrollBy({ top: shift, behavior: 'instant' });
}

/**
 * While `motion` runs, keep `anchor` at `top` frame by frame, so a fold above it never pulls it
 * from under the pointer: the content above slides down into view instead.
 */
export function holdInPlace(anchor: HTMLElement, top: number, motion: Promise<void>): Promise<void> {
  let running = true;
  const follow = (): void => {
    keepAt(anchor, top);
    if (running) requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);
  return motion.finally(() => {
    running = false;
    keepAt(anchor, top);
  });
}
