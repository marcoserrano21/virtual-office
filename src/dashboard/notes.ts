// 2.0: notes and a checklist on the Shelf tab, saved in this browser only (localStorage).
// Never sent to the office, never synced, and the bots can't see it. The panel says so.
import { esc } from './view';

const KEY = 'dash-notes-v1';
interface Notes { text: string; items: { id: string; text: string; done: boolean }[]; savedAt: number | null }

export function readNotes(): Notes {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (v && typeof v.text === 'string' && Array.isArray(v.items)) return { text: v.text.slice(0, 20000), items: v.items.filter((i: unknown) => i && typeof (i as { text: unknown }).text === 'string').slice(0, 200), savedAt: typeof v.savedAt === 'number' ? v.savedAt : null };
  } catch { /* none or private mode */ }
  return { text: '', items: [], savedAt: null };
}
function save(n: Notes, status: HTMLElement | null): boolean {
  n.savedAt = Date.now();
  try {
    localStorage.setItem(KEY, JSON.stringify(n));
    if (status) status.textContent = `Saved on this device at ${new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(n.savedAt)} ET.`;
    return true;
  } catch {
    if (status) status.textContent = 'Could not save. This browser is blocking local storage.';
    return false;
  }
}

export function initNotes(root: HTMLElement) {
  const ta = root.querySelector<HTMLTextAreaElement>('#notes-text');
  const list = root.querySelector<HTMLUListElement>('#check-list');
  const form = root.querySelector<HTMLFormElement>('#check-add');
  const input = root.querySelector<HTMLInputElement>('#check-new');
  const status = root.querySelector<HTMLElement>('#notes-status');
  if (!ta || !list || !form || !input) return;
  const n = readNotes();
  ta.value = n.text;
  const draw = () => {
    list.innerHTML = n.items.length
      ? n.items.map((i) => `<li class="check-item"><label><input type="checkbox" data-check="${esc(i.id)}"${i.done ? ' checked' : ''} /><span>${esc(i.text)}</span></label><button type="button" class="btn icon" data-remove="${esc(i.id)}" aria-label="Remove ${esc(i.text)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></li>`).join('')
      : '<li class="note">No items yet.</li>';
  };
  draw();
  let timer = 0;
  ta.addEventListener('input', () => { clearTimeout(timer); timer = window.setTimeout(() => { n.text = ta.value; save(n, status); }, 400); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim().slice(0, 200);
    if (!text) { input.focus(); return; }
    n.items.push({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, text, done: false });
    save(n, status);
    input.value = '';
    draw();
    input.focus();
  });
  list.addEventListener('change', (e) => {
    const id = (e.target as HTMLInputElement).dataset.check;
    const it = n.items.find((i) => i.id === id);
    if (it) { it.done = (e.target as HTMLInputElement).checked; save(n, status); }
  });
  list.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-remove]');
    if (!b) return;
    const idx = n.items.findIndex((i) => i.id === b.dataset.remove);
    if (idx < 0) return;
    n.items.splice(idx, 1);
    save(n, status);
    draw();
    (list.querySelectorAll<HTMLElement>('[data-remove]')[Math.min(idx, n.items.length - 1)] ?? input).focus();
  });
}
