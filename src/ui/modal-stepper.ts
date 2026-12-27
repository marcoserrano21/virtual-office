// 3.10.0: mobile-only modal stepper. Preserves desktop one-view layout via
// `.modal-step { display: contents; }` at >= 720px. On mobile (< 720px), shows
// one step at a time with ZERO internal scrollbar, one "Step N of M" label,
// one flat progress bar, and "← Back" + "Next" (submit only on final step).
// Errors pin right above `.goal-actions` with aria-live="assertive".

export interface ModalStepDef {
  label: string;
  elements: (HTMLElement | null | undefined)[];
}

export interface ModalStepValidation {
  ok: boolean;
  msg?: string;
  focusEl?: HTMLElement | null;
}

export interface ModalStepperHandle {
  reset: () => void;
  goTo: (idx: number) => void;
  jumpToField: (el: HTMLElement | null | undefined) => void;
  current: () => number;
}

export function attachModalStepper(opts: {
  dialog: HTMLDialogElement;
  form: HTMLFormElement;
  steps: ModalStepDef[];
  errEl: HTMLElement;
  validateStep?: (stepIdx: number) => ModalStepValidation;
}): ModalStepperHandle {
  const { dialog, form, steps, errEl, validateStep } = opts;
  const total = steps.length;
  dialog.classList.add('is-stepped');

  // Ensure error slot and actions live inside a single pinned footer wrapper.
  const actions = form.querySelector<HTMLElement>('.goal-actions');
  errEl.setAttribute('role', 'alert');
  errEl.setAttribute('aria-live', 'assertive');
  const foot = document.createElement('div');
  foot.className = 'modal-step-foot';
  foot.append(errEl);
  if (actions) foot.append(actions);
  form.append(foot);

  // Wrap each step's elements in a .modal-step div placed where its first element lives.
  const stepEls: HTMLElement[] = [];
  for (let i = 0; i < total; i++) {
    const valid = steps[i].elements.filter((el): el is HTMLElement => !!el);
    const wrap = document.createElement('div');
    wrap.className = 'modal-step';
    wrap.dataset.modalStep = String(i);
    if (valid.length) {
      valid[0].before(wrap);
      for (const el of valid) wrap.append(el);
    }
    stepEls.push(wrap);
  }

  // Subtle single pager header: "Step N of M" once, one progress bar.
  const head = document.createElement('div');
  head.className = 'modal-stepper-head';
  head.setAttribute('aria-live', 'polite');
  const countSpan = document.createElement('span');
  countSpan.className = 'modal-step-count';
  const nameSpan = document.createElement('span');
  nameSpan.className = 'modal-step-name';
  const bar = document.createElement('div');
  bar.className = 'modal-step-bar';
  bar.setAttribute('aria-hidden', 'true');
  const fill = document.createElement('span');
  fill.className = 'modal-step-fill';
  bar.append(fill);
  head.append(countSpan, nameSpan, bar);
  const title = form.querySelector('h2');
  if (title) title.after(head);
  else form.prepend(head);

  // Back (with arrow) + Next controls inside .goal-actions (mobile only via CSS).
  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'btn modal-step-back';
  backBtn.textContent = '← Back';

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'btn btn-primary modal-step-next';
  nextBtn.textContent = 'Next';

  if (actions) {
    actions.prepend(backBtn);
    const submitBtn = actions.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (submitBtn) submitBtn.before(nextBtn);
    else actions.append(nextBtn);
  }

  let idx = 0;

  const paint = () => {
    stepEls.forEach((el, i) => {
      el.hidden = i !== idx;
      el.dataset.active = i === idx ? '1' : '0';
    });
    countSpan.textContent = `Step ${idx + 1} of ${total}`;
    nameSpan.textContent = steps[idx]?.label ?? '';
    fill.style.width = `${Math.round(((idx + 1) / total) * 100)}%`;
    backBtn.hidden = idx === 0;
    const isLast = idx >= total - 1;
    nextBtn.hidden = isLast;
    form.dataset.step = String(idx);
    form.dataset.stepLast = isLast ? '1' : '0';
  };

  const goTo = (target: number) => {
    idx = Math.max(0, Math.min(total - 1, target));
    paint();
  };

  backBtn.addEventListener('click', () => {
    errEl.textContent = '';
    goTo(idx - 1);
    const first = stepEls[idx]?.querySelector<HTMLElement>('input:not([hidden]):not([type="hidden"]), select:not([hidden]), textarea:not([hidden])');
    first?.focus({ preventScroll: true });
  });

  nextBtn.addEventListener('click', () => {
    if (validateStep) {
      const res = validateStep(idx);
      if (!res.ok) {
        errEl.textContent = res.msg ?? 'Check the required fields.';
        res.focusEl?.setAttribute('aria-invalid', 'true');
        res.focusEl?.focus({ preventScroll: true });
        return;
      }
    }
    errEl.textContent = '';
    goTo(idx + 1);
    const first = stepEls[idx]?.querySelector<HTMLElement>('input:not([hidden]):not([type="hidden"]), select:not([hidden]), textarea:not([hidden])');
    first?.focus({ preventScroll: true });
  });

  const jumpToField = (el: HTMLElement | null | undefined) => {
    if (!el) return;
    const stepIdx = stepEls.findIndex((wrap) => wrap.contains(el));
    if (stepIdx >= 0 && stepIdx !== idx) goTo(stepIdx);
    el.focus({ preventScroll: true });
  };

  const reset = () => {
    form.querySelectorAll('[aria-invalid="true"]').forEach((n) => n.removeAttribute('aria-invalid'));
    errEl.textContent = '';
    goTo(0);
  };

  paint();
  return { reset, goTo, jumpToField, current: () => idx };
}
