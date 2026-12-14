// Связывает состояние, хранилище и представления. Вся логика событий здесь, разметка — в ui.js.
import { loadState, saveState, exportJson, parseImport, downloadText } from './storage.js';
import * as S from './schedule.js';
import * as UI from './ui.js';
import { buildKwgtPayload } from './kwgt.js';

const $ = (sel) => document.querySelector(sel);
const state = loadState();
const view = { tab: 'home', weekStart: S.mondayOf(new Date()), selected: S.toISO(new Date()), query: '', category: 'all' };
let installPrompt = null;
let toastTimer;

function toast(text) {
  const el = $('#toast'); el.textContent = text; el.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

function applyTheme() {
  const t = state.settings.theme;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('meta[name=theme-color]').content = dark ? '#1c1e22' : '#edf0f5';
}

function tick() {
  const now = new Date();
  document.querySelectorAll('[data-live=clock]').forEach((el) => { el.textContent = `${S.pad(now.getHours())}:${S.pad(now.getMinutes())}:${S.pad(now.getSeconds())}`; });
  document.querySelectorAll('[data-ts]').forEach((el) => { el.textContent = S.formatCountdown(Number(el.dataset.ts) - now); });
}

function render() {
  const now = new Date();
  $('#view').innerHTML = view.tab === 'home' ? UI.homeView(state.events, now)
    : view.tab === 'week' ? UI.weekView(state.events, view, now) : UI.settingsView(state, Boolean(installPrompt));
  document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.tab === view.tab)));
  $('#addBtn').hidden = view.tab === 'settings';
  tick();
}

function setTab(tab) {
  view.tab = tab; render();
  const v = $('#view'); v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter');
}

// В Android-версии передаём расписание нативному виджету.
function syncNative() {
  try { globalThis.AndroidBridge?.saveSchedule(JSON.stringify(state.events)); } catch (err) { console.error('Синхронизация с виджетом', err); }
}

function commit(message) {
  syncNative();
  if (!saveState(state)) toast('Память браузера недоступна: изменения не сохранятся.');
  else if (message) toast(message);
  render();
}

function confirmAction({ title, text, ok }) {
  return new Promise((resolve) => {
    const d = $('#confirm');
    $('#cTitle').textContent = title; $('#cText').textContent = text; $('#cOk').textContent = ok;
    d.returnValue = '';
    d.addEventListener('close', () => resolve(d.returnValue === 'ok'), { once: true });
    d.showModal();
  });
}

function openEditor(ev) {
  const f = $('#editForm'); f.reset(); $('#formError').hidden = true;
  const e = ev ?? { id: '', title: '', date: view.tab === 'week' ? view.selected : S.toISO(new Date()), start: '09:00', end: '10:30', category: 'lesson', repeat: 'weekly', room: '', teacher: '', notes: '' };
  for (const k of ['id', 'title', 'date', 'start', 'end', 'category', 'repeat', 'room', 'teacher', 'notes']) f.elements[k].value = e[k];
  $('#editorTitle').textContent = ev ? 'Изменить событие' : 'Новое событие';
  $('#delBtn').hidden = !ev;
  $('#editor').showModal();
}

function saveEvent(e) {
  e.preventDefault();
  const ev = S.normalizeEvent(Object.fromEntries(new FormData($('#editForm'))));
  if (!ev) {
    const err = $('#formError'); err.hidden = false;
    err.textContent = 'Проверьте название, дату и время: конец должен быть позже начала.';
    return;
  }
  const i = state.events.findIndex((x) => x.id === ev.id);
  if (i >= 0) state.events[i] = ev; else state.events.push(ev);
  $('#editor').close(); commit('Сохранено');
}

async function deleteEvent() {
  const id = $('#editForm').elements.id.value;
  const ev = state.events.find((x) => x.id === id);
  if (!ev || !(await confirmAction({ title: 'Удалить событие?', text: `«${ev.title}»${ev.repeat !== 'none' ? ' будет удалено из всех повторов.' : '.'}`, ok: 'Удалить' }))) return;
  state.events = state.events.filter((x) => x.id !== id);
  $('#editor').close(); commit('Удалено');
}

async function importFile(file) {
  try {
    const { events, skipped } = parseImport(await file.text());
    const ok = await confirmAction({ title: 'Заменить расписание?', text: `Сейчас событий: ${state.events.length}. В файле: ${events.length}${skipped ? ` (пропущено повреждённых: ${skipped})` : ''}. Текущее расписание будет заменено.`, ok: 'Заменить' });
    if (ok) { state.events = events; commit('Расписание импортировано'); }
  } catch (err) { toast(`Импорт не удался: ${err.message}`); }
}

async function clearAll() {
  const ok = await confirmAction({ title: 'Очистить всё расписание?', text: `Будет удалено событий: ${state.events.length}. Сначала сделайте экспорт, если хотите сохранить копию.`, ok: 'Очистить' });
  if (ok) { state.events = []; commit('Расписание очищено'); }
}

const actions = {
  add: () => openEditor(),
  edit: (el) => openEditor(state.events.find((x) => x.id === el.dataset.id)),
  tab: (el) => setTab(el.dataset.tab),
  'goto-week': () => setTab('week'),
  tomorrow: () => { const t = S.addDays(new Date(), 1); view.selected = S.toISO(t); view.weekStart = S.mondayOf(t); setTab('week'); },
  day: (el) => { view.selected = el.dataset.date; render(); },
  prev: () => shiftWeek(-7), next: () => shiftWeek(7),
  today: () => { view.weekStart = S.mondayOf(new Date()); view.selected = S.toISO(new Date()); render(); },
  cat: (el) => { view.category = el.dataset.cat; render(); },
  theme: (el) => { state.settings.theme = el.dataset.theme; applyTheme(); commit(); },
  export: () => toast(downloadText(`smart-schedule-${S.toISO(new Date())}.json`, exportJson(state)) ? 'Файл сохранён в «Загрузки»' : 'Не удалось сохранить файл'),
  kwgt: () => toast(downloadText('smart-schedule-kwgt.json', JSON.stringify(buildKwgtPayload(state.events), null, 2)) ? 'Файл для KWGT сохранён в «Загрузки»' : 'Не удалось сохранить файл'),
  widget: () => toast(globalThis.AndroidBridge?.pinWidget() ? 'Подтвердите добавление виджета на экран' : 'Добавьте виджет вручную: долгое нажатие на рабочем столе → Виджеты → Расписание'),
  import: () => $('#file').click(),
  clear: clearAll,
  install: async () => { if (!installPrompt) return; installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; render(); },
};

function shiftWeek(days) {
  view.weekStart = S.addDays(view.weekStart, days);
  view.selected = S.toISO(S.addDays(S.fromISO(view.selected), days)); render();
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (el) actions[el.dataset.action]?.(el);
  if (e.target instanceof HTMLDialogElement) e.target.close();
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'q') { view.query = e.target.value; $('#list').innerHTML = UI.listHtml(state.events, view, new Date()); }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'file' && e.target.files[0]) { importFile(e.target.files[0]); e.target.value = ''; }
});

$('#editForm').addEventListener('submit', saveEvent);
$('#delBtn').addEventListener('click', deleteEvent);
$('#cancelBtn').addEventListener('click', () => $('#editor').close());
$('#editForm').elements.category.innerHTML = Object.entries(S.CATEGORIES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
$('#editForm').elements.repeat.innerHTML = Object.entries(S.REPEATS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');

addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; if (view.tab === 'settings') render(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

let lastMinute = -1;
setInterval(() => {
  const m = new Date().getMinutes();
  if (m !== lastMinute) {
    lastMinute = m;
    if (!document.querySelector('dialog[open]')) {
      if (view.tab === 'home') render();
      else if (view.tab === 'week') $('#list').innerHTML = UI.listHtml(state.events, view, new Date());
    }
  }
  tick();
}, 1000);

applyTheme(); render(); syncNative();
if (state.loadError) toast('Сохранённые данные повреждены, начато с пустого расписания.');
if ('serviceWorker' in navigator && !globalThis.AndroidBridge) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((err) => console.error('SW', err)));
