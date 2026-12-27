// 3.10.0: shared skeleton timing gate.
// Shows skeleton only if load takes >200ms (no flash on fast responses),
// keeps it on screen >=400ms once shown (unless reduced motion), and flags
// a calm slow-connection note after 3,000ms.

function reduced(): boolean {
  try {
    return document.documentElement.dataset.reduceMotion === '1'
      || matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export interface SkeletonGate {
  start: () => void;
  finish: (done: () => void) => void;
  cancel: () => void;
  isShown: () => boolean;
}

export function createSkeletonGate(opts: {
  showDelayMs?: number;
  minDisplayMs?: number;
  slowNoteMs?: number;
  onShow: () => void;
  onSlow?: () => void;
  onHide?: () => void;
}): SkeletonGate {
  const showDelay = opts.showDelayMs ?? 200;
  const minDisplay = opts.minDisplayMs ?? 400;
  const slowMs = opts.slowNoteMs ?? 3000;
  let showTimer = 0;
  let slowTimer = 0;
  let hideTimer = 0;
  let shownAt = 0;
  let shown = false;

  const clearTimers = () => {
    clearTimeout(showTimer);
    clearTimeout(slowTimer);
    clearTimeout(hideTimer);
    showTimer = slowTimer = hideTimer = 0;
  };

  return {
    start() {
      clearTimers();
      shown = false;
      shownAt = 0;
      showTimer = window.setTimeout(() => {
        shown = true;
        shownAt = Date.now();
        opts.onShow();
      }, showDelay);
      if (opts.onSlow) {
        slowTimer = window.setTimeout(() => {
          opts.onSlow?.();
        }, slowMs);
      }
    },
    finish(done) {
      clearTimeout(showTimer);
      clearTimeout(slowTimer);
      showTimer = slowTimer = 0;
      if (!shown || reduced()) {
        shown = false;
        opts.onHide?.();
        done();
        return;
      }
      const wait = Math.max(0, minDisplay - (Date.now() - shownAt));
      if (wait === 0) {
        shown = false;
        opts.onHide?.();
        done();
        return;
      }
      hideTimer = window.setTimeout(() => {
        shown = false;
        opts.onHide?.();
        done();
      }, wait);
    },
    cancel() {
      clearTimers();
      shown = false;
    },
    isShown: () => shown,
  };
}
