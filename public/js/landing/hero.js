// @ts-check
/**
 * Scroll-linked hero collapse effect coalesced via requestAnimationFrame.
 */

const COLLAPSE_SCROLL_THRESHOLD = 48;

/**
 * Binds scroll listener updating hero collapse class via rAF.
 * @param {HTMLElement} heroFrame
 * @param {Window} win
 * @param {AbortSignal} signal
 * @returns {void}
 */
export function initHeroCollapse(heroFrame, win, signal) {
  let scheduled = false;

  const apply = () => {
    scheduled = false;
    const scrolled = (win.scrollY || 0) > COLLAPSE_SCROLL_THRESHOLD;
    heroFrame.classList.toggle('is-collapsed', scrolled);
  };

  const onScroll = () => {
    if (scheduled) {
      return;
    }
    scheduled = true;
    win.requestAnimationFrame(apply);
  };

  win.addEventListener('scroll', onScroll, { passive: true, signal });
  apply();
}
