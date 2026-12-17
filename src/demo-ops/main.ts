// 3.2: public sample ops tour. Fictional data only, baked in at build time.
// This page never calls the API and holds no auth data.
import './demo-ops.css';
import { renderTemplate } from '../ops';

const body = document.getElementById('demo-body') as HTMLTextAreaElement | null;
const select = document.getElementById('demo-template') as HTMLSelectElement | null;
const fill = () => {
  if (body && select) body.value = renderTemplate(select.value, { name: 'Alex', project: 'the Harbor Dental booking flow (fictional)' });
};
select?.addEventListener('change', fill);
fill();

const note = document.getElementById('demo-note');
let timer = 0;
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-demo-note]');
  if (!b || !note) return;
  note.textContent = b.dataset.demoNote ?? '';
  note.hidden = false;
  clearTimeout(timer);
  timer = window.setTimeout(() => { note.hidden = true; }, 6000);
});
