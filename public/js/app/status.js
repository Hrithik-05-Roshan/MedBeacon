// @ts-check
/**
 * Accessible live-region toast notifications, error banners, and field-level error wiring.
 */

const TOAST_AUTO_HIDE_MS = 6000;

/**
 * Creates toast and error banner manager bound to shell elements.
 * @param {Window} win
 * @param {import('./elements.js').ShellElements} els
 * @param {AbortSignal} signal
 */
export function createStatusNotifier(win, els, signal) {
  let toastTimer = 0;

  els.errorDismissBtn.addEventListener(
    'click',
    () => {
      els.error.hidden = true;
      els.errorText.textContent = '';
    },
    { signal },
  );

  signal.addEventListener('abort', () => {
    win.clearTimeout(toastTimer);
  });

  return {
    /** @param {string} message */
    announce(message) {
      win.clearTimeout(toastTimer);
      els.status.textContent = message;
      els.status.hidden = false;
      toastTimer = win.setTimeout(() => {
        els.status.hidden = true;
      }, TOAST_AUTO_HIDE_MS);
    },
    /** @param {string} message @param {string} [requestId] */
    showError(message, requestId) {
      const ref = requestId && requestId !== 'unknown' ? ` (Ref: ${requestId})` : '';
      els.errorText.textContent = `${message}${ref}`;
      els.error.hidden = false;
    },
    clearError() {
      els.error.hidden = true;
      els.errorText.textContent = '';
    },
  };
}

/**
 * Associates an inline field error message with an input/select element via aria-describedby.
 * @param {HTMLElement} control
 * @param {HTMLElement} errorEl
 * @param {string} message
 * @returns {void}
 */
export function setFieldError(control, errorEl, message) {
  control.setAttribute('aria-invalid', 'true');
  if (errorEl.id) {
    control.setAttribute('aria-describedby', errorEl.id);
  }
  errorEl.textContent = message;
  errorEl.hidden = false;
}

/**
 * Clears inline field validation state cleanly.
 * @param {HTMLElement} control
 * @param {HTMLElement} errorEl
 * @returns {void}
 */
export function clearFieldError(control, errorEl) {
  control.removeAttribute('aria-invalid');
  control.removeAttribute('aria-describedby');
  errorEl.textContent = '';
  errorEl.hidden = true;
}
