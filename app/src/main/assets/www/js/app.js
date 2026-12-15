// © 2026 Nail Rashidov. Smart Schedule. Все права защищены.
// Связывает состояние, хранилище и представления. Вся логика событий здесь, разметка — в ui.js.
import { loadState, saveState, sanitize, exportJson, parseImport, downloadText, WIDGET_PRESETS } from './storage.js';
import * as S from './schedule.js';
import * as UI from './ui.js';
import { buildKwgtPayload } from './kwgt.js';

const $ = (sel) => document.querySelector(sel);
const state = loadState();
const view = { tab: 'home', weekStart: S.mondayOf(new Date()), selected: S.toISO(new Date()), query: '', category: 'all' };
let installPrompt = null;
let toastTimer;
let undoSnap = null;

const bridge = () => globalThis.AndroidBridge;

/** В Android-версии передаём расписание, настройки и резервную копию нативной части (виджет). */
function syncNative() {
  const b = bridge();
  if (!b) return;
  try {
    b.saveWidgetConfig(JSON.stringify(state.settings.widget));
    b.saveBackup(JSON.stringify({ events: state.events, settings: state.settings, presets: state.presets }));
    b.saveSchedule(JSON.stringify(state.events));
  } catch (err) { console.error('Синхронизация с Android', err); }
}

/** Если данные браузера пропали (например, после переустановки), берём копию из приложения. */
function restoreFromNative() {
  if (state.events.length || state.presets.length) return false;
  try {
    const raw = bridge()?.getBackup();
    if (!raw) return false;
    const data = sanitize(JSON.parse(raw));
    if (!data.events.length && !data.presets.length) return false;
    Object.assign(state, data);
    S.setCategories(state.settings.categories);
    saveState(state);
    return true;
  } catch (err) { console.error('Восстановление', err); return false; }
}

function toast(text, undo = false) {
  const el = $('#toast');
  el.innerHTML = `<span>${UI.esc(text)}</span>${undo ? '<button type="button" data-action="undo">Отменить</button>' : ''}`;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, undo ? 6500 : 3200);
}

function applyTheme() {
  const t = state.settings.theme;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  const a = state.settings.accent;
  if (a) { root.style.setProperty('--accent', a); root.style.setProperty('--on-accent', '#fff'); }
  else { root.style.removeProperty('--accent'); root.style.removeProperty('--on-accent'); }
  $('meta[name=theme-color]').content = dark ? '#0e1116' : '#eef1f6';
}

function applyLook() {
  const { density, radius, size } = state.settings.look;
  const root = document.documentElement;
  root.dataset.density = density; root.dataset.radius = radius;
  root.style.setProperty('--fs', String(size));
}

function tick() {
  const now = new Date();
  document.querySelectorAll('[data-live=clock]').forEach((el) => { el.textContent = `${S.pad(now.getHours())}:${S.pad(now.getMinutes())}${state.settings.look.seconds ? `:${S.pad(now.getSeconds())}` : ''}`; });
  document.querySelectorAll('[data-ts]').forEach((el) => { el.textContent = S.formatCountdown(Number(el.dataset.ts) - now); });
}

function render() {
  const now = new Date();
  $('#view').innerHTML = view.tab === 'home' ? UI.homeView(state.events, now, state.settings)
    : view.tab === 'week' ? UI.weekView(state.events, view, now) : UI.settingsView(state, Boolean(installPrompt));
  document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.tab === view.tab)));
  $('#addBtn').hidden = view.tab === 'settings';
  tick();
}

function setTab(tab) {
  view.tab = tab; render();
  const v = $('#view'); v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter');
}

function commit(message, undo = false) {
  if (!saveState(state)) toast('Память браузера недоступна: изменения не сохранятся.');
  else if (message) toast(message, undo);
  syncNative();
  render();
}

/** Изменение событий с возможностью отмены. */
function mutate(change, message) {
  undoSnap = JSON.stringify(state.events);
  change();
  commit(message, true);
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

const catOptions = (extra) => [...S.categories.list, ...(extra && !S.categories.list.some((c) => c.id === extra) ? [S.catOf(extra)] : [])]
  .map((c) => `<option value="${UI.esc(c.id)}">${UI.esc(c.name)}</option>`).join('');
const setDays = (sel, idx) => document.querySelectorAll(`${sel} [data-i]`).forEach((b) => b.setAttribute('aria-pressed', String(idx.includes(Number(b.dataset.i)))));
const pickedDays = (sel) => [...document.querySelectorAll(`${sel} [aria-pressed=true]:not(:disabled)`)].map((b) => Number(b.dataset.i));
const showError = (id, text) => { const el = $(id); el.textContent = text; el.hidden = false; };

// ---------- редактор события ----------
function openEditor(ev, opts = {}) {
  const f = $('#editForm'); f.reset(); $('#formError').hidden = true;
  const e = ev ?? { id: '', title: '', date: view.tab === 'week' ? view.selected : S.toISO(new Date()), start: '09:00', end: '10:30', category: S.categories.list[0].id, repeat: 'weekly', room: '', teacher: '', notes: '' };
  f.elements.category.innerHTML = catOptions(e.category);
  for (const k of ['id', 'title', 'date', 'start', 'end', 'category', 'repeat', 'room', 'teacher', 'notes']) f.elements[k].value = e[k];
  const editing = Boolean(ev) && !opts.copy;
  $('#editorTitle').textContent = opts.copy ? 'Копия события' : editing ? 'Изменить событие' : 'Новое событие';
  $('#delBtn').hidden = !editing; $('#dupBtn').hidden = !editing;
  if (!$('#editor').open) $('#editor').showModal();
}

function saveEvent(e) {
  e.preventDefault();
  const ev = S.normalizeEvent(Object.fromEntries(new FormData($('#editForm'))));
  if (!ev) return showError('#formError', 'Проверьте название, дату и время: конец должен быть позже начала.');
  $('#editor').close();
  mutate(() => { const i = state.events.findIndex((x) => x.id === ev.id); if (i >= 0) state.events[i] = ev; else state.events.push(ev); }, 'Сохранено');
}

async function deleteEvent() {
  const id = $('#editForm').elements.id.value;
  const ev = state.events.find((x) => x.id === id);
  if (!ev || !(await confirmAction({ title: 'Удалить событие?', text: `«${ev.title}»${ev.repeat !== 'none' ? ' будет удалено из всех повторов.' : '.'}`, ok: 'Удалить' }))) return;
  $('#editor').close();
  mutate(() => { state.events = state.events.filter((x) => x.id !== id); }, 'Удалено');
}

// ---------- быстрое заполнение и копирование дня ----------
function openQuick() {
  const f = $('#quickForm'); f.reset(); $('#qError').hidden = true;
  f.elements.category.innerHTML = catOptions();
  f.elements.start.value = '09:00'; f.elements.end.value = '18:00'; f.elements.repeat.value = 'weekly';
  setDays('#qDays', [0, 1, 2, 3, 4]);
  $('#quick').showModal();
}

function submitQuick(e) {
  e.preventDefault();
  const days = pickedDays('#qDays');
  if (!days.length) return showError('#qError', 'Выберите хотя бы один день.');
  const base = view.tab === 'week' ? S.fromISO(view.selected) : new Date();
  const events = S.buildQuickFill(Object.fromEntries(new FormData($('#quickForm'))), days, S.mondayOf(base));
  if (!events) return showError('#qError', 'Проверьте название и время: конец должен быть позже начала.');
  $('#quick').close();
  mutate(() => state.events.push(...events), `Добавлено событий: ${events.length}`);
}

function openCopy() {
  const src = S.fromISO(view.selected);
  if (!S.eventsOn(state.events, src).length) return toast('В этот день нет событий для копирования');
  $('#copyTitle').textContent = `Копировать ${new Intl.DateTimeFormat('ru', { weekday: 'long', day: 'numeric', month: 'long' }).format(src)}`;
  $('#cDays').innerHTML = S.SHORT.map((n, i) => `<button type="button" class="chip" data-action="toggle" data-i="${i}" aria-pressed="false" ${i === S.weekdayIndex(src) ? 'disabled' : ''}>${n}</button>`).join('');
  $('#cError').hidden = true; $('#copyDlg').showModal();
}

function submitCopy(e) {
  e.preventDefault();
  const days = pickedDays('#cDays');
  if (!days.length) return showError('#cError', 'Выберите дни, куда копировать.');
  const copies = S.copyDay(state.events, S.fromISO(view.selected), days, view.weekStart);
  $('#copyDlg').close();
  mutate(() => state.events.push(...copies), `Скопировано событий: ${copies.length}`);
}

// ---------- наборы расписания ----------
function submitPreset(e) {
  e.preventDefault();
  const name = $('#presetForm').elements.name.value.trim().slice(0, 40);
  if (!name) return showError('#pError', 'Введите название набора.');
  const preset = { id: S.newId(), name, savedAt: new Date().toISOString(), events: structuredClone(state.events), categories: structuredClone(state.settings.categories) };
  const i = state.presets.findIndex((p) => p.name === name);
  if (i >= 0) state.presets[i] = { ...preset, id: state.presets[i].id }; else state.presets.push(preset);
  $('#presetDlg').close(); commit(`Набор «${name}» сохранён`);
}

async function loadPreset(el) {
  const p = state.presets.find((x) => x.id === el.dataset.id);
  if (!p || !(await confirmAction({ title: `Загрузить «${p.name}»?`, text: `Текущее расписание (${state.events.length} событий) будет заменено. Это можно отменить сразу после загрузки.`, ok: 'Загрузить' }))) return;
  mutate(() => {
    state.events = p.events.map((x) => ({ ...x }));
    if (p.categories.length) { state.settings.categories = structuredClone(p.categories); S.setCategories(state.settings.categories); }
  }, `Загружен набор «${p.name}»`);
}

async function deletePreset(el) {
  const p = state.presets.find((x) => x.id === el.dataset.id);
  if (!p || !(await confirmAction({ title: 'Удалить набор?', text: `«${p.name}» будет удалён безвозвратно.`, ok: 'Удалить' }))) return;
  state.presets = state.presets.filter((x) => x.id !== p.id); commit('Набор удалён');
}

// ---------- категории, импорт, очистка ----------
async function deleteCategory(el) {
  const list = state.settings.categories;
  const cat = list.find((c) => c.id === el.dataset.id);
  if (!cat) return;
  if (list.length <= 1) return toast('Нужна хотя бы одна категория');
  const used = state.events.filter((x) => x.category === cat.id).length;
  if (!(await confirmAction({ title: 'Удалить категорию?', text: `«${cat.name}»${used ? `: событий ${used} перейдут в первую категорию списка` : ''}.`, ok: 'Удалить' }))) return;
  state.settings.categories = list.filter((c) => c.id !== cat.id);
  S.setCategories(state.settings.categories);
  const fallback = state.settings.categories[0].id;
  state.events.forEach((x) => { if (x.category === cat.id) x.category = fallback; });
  commit('Категория удалена');
}

async function importFile(file) {
  try {
    const { events, skipped, categories, presets } = parseImport(await file.text());
    const ok = await confirmAction({ title: 'Заменить расписание?', text: `Сейчас событий: ${state.events.length}. В файле: ${events.length}${skipped ? ` (пропущено повреждённых: ${skipped})` : ''}. Текущее расписание будет заменено, это можно отменить.`, ok: 'Заменить' });
    if (!ok) return;
    mutate(() => {
      if (categories) { state.settings.categories = categories; S.setCategories(categories); }
      state.events = events;
      presets.forEach((p) => { if (!state.presets.some((x) => x.id === p.id)) state.presets.push(p); });
    }, 'Расписание импортировано');
  } catch (err) { toast(`Импорт не удался: ${err.message}`); }
}

async function clearAll() {
  const ok = await confirmAction({ title: 'Очистить всё расписание?', text: `Будет удалено событий: ${state.events.length}. Наборы останутся. Это можно отменить сразу после очистки.`, ok: 'Очистить' });
  if (ok) mutate(() => { state.events = []; }, 'Расписание очищено');
}

function shiftWeek(days) {
  view.weekStart = S.addDays(view.weekStart, days);
  view.selected = S.toISO(S.addDays(S.fromISO(view.selected), days)); render();
}

const persist = () => { saveState(state); syncNative(); };
const saved = (ok) => toast(ok ? 'Файл сохранён в «Загрузки»' : 'Не удалось сохранить файл');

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
  quick: openQuick, copyday: openCopy,
  toggle: (el) => el.setAttribute('aria-pressed', String(el.getAttribute('aria-pressed') !== 'true')),
  qset: (el) => setDays('#qDays', { work: [0, 1, 2, 3, 4], all: [0, 1, 2, 3, 4, 5, 6], off: [5, 6], none: [] }[el.dataset.v]),
  theme: (el) => { state.settings.theme = el.dataset.theme; applyTheme(); commit(); },
  look: (el) => { const k = el.dataset.k; state.settings.look[k] = k === 'size' ? Number(el.dataset.v) : el.dataset.v; applyLook(); commit(); },
  accent: (el) => { state.settings.accent = el.dataset.color; applyTheme(); commit(); },
  'cat-add': () => { state.settings.categories.push({ id: `c${Date.now().toString(36)}`, name: 'Новая', color: '#8a8f98' }); S.setCategories(state.settings.categories); commit(); },
  'cat-del': deleteCategory,
  'preset-save': () => { $('#presetForm').reset(); $('#pError').hidden = true; $('#presetForm').elements.name.value = `Расписание от ${new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long' }).format(new Date())}`; $('#presetDlg').showModal(); },
  'preset-load': loadPreset, 'preset-del': deletePreset,
  wpreset: (el) => { Object.assign(state.settings.widget, WIDGET_PRESETS[el.dataset.p]); commit(); },
  wscale: (el) => { state.settings.widget.scale = Number(el.dataset.v); commit(); },
  widget: () => toast(bridge()?.pinWidget() ? 'Подтвердите добавление виджета на экран' : 'Добавьте виджет вручную: долгое нажатие на рабочем столе → Виджеты → Расписание'),
  export: () => saved(downloadText(`smart-schedule-${S.toISO(new Date())}.json`, exportJson(state))),
  kwgt: () => saved(downloadText('smart-schedule-kwgt.json', JSON.stringify(buildKwgtPayload(state.events), null, 2))),
  import: () => $('#file').click(),
  clear: clearAll,
  undo: () => { if (!undoSnap) return; state.events = JSON.parse(undoSnap).map(S.normalizeEvent).filter(Boolean); undoSnap = null; commit('Отменено'); },
  install: async () => { if (!installPrompt) return; installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; render(); },
};

document.addEventListener('click', (e) => {
  const dur = e.target.closest('[data-dur]');
  if (dur) { const f = dur.closest('form'); f.elements.end.value = S.addToTime(f.elements.start.value || '09:00', Number(dur.dataset.dur)); return; }
  const el = e.target.closest('[data-action]');
  if (el) actions[el.dataset.action]?.(el);
  if (e.target instanceof HTMLDialogElement) e.target.close();
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'q') { view.query = t.value; $('#list').innerHTML = UI.listHtml(state.events, view, new Date()); return; }
  if (t.dataset.catName !== undefined || t.dataset.catColor !== undefined) {
    const cat = state.settings.categories.find((c) => c.id === (t.dataset.catName ?? t.dataset.catColor));
    if (!cat) return;
    if (t.dataset.catName !== undefined) { const v = t.value.trim().slice(0, 24); if (v) cat.name = v; } else cat.color = t.value;
    persist(); return;
  }
  if (t.dataset.set === 'name') { state.settings.name = t.value.trim().slice(0, 30); persist(); return; }
  if (t.dataset.look) { state.settings.look[t.dataset.look] = t.checked; persist(); return; }
  if (t.dataset.w) {
    state.settings.widget[t.dataset.w] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? Number(t.value) : t.value;
    persist();
  }
});

document.addEventListener('change', (e) => {
  if (e.target.id === 'file' && e.target.files[0]) { importFile(e.target.files[0]); e.target.value = ''; }
  if (e.target.dataset.set === 'name') render();
});

$('#editForm').addEventListener('submit', saveEvent);
$('#quickForm').addEventListener('submit', submitQuick);
$('#copyForm').addEventListener('submit', submitCopy);
$('#presetForm').addEventListener('submit', submitPreset);
$('#delBtn').addEventListener('click', deleteEvent);
$('#dupBtn').addEventListener('click', () => openEditor({ ...Object.fromEntries(new FormData($('#editForm'))), id: '' }, { copy: true }));
for (const [btn, dlg] of [['#cancelBtn', '#editor'], ['#qCancel', '#quick'], ['#cCancel', '#copyDlg'], ['#pCancel', '#presetDlg']]) $(btn).addEventListener('click', () => $(dlg).close());
const repeatOptions = Object.entries(S.REPEATS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
$('#editForm').elements.repeat.innerHTML = repeatOptions;
$('#quickForm').elements.repeat.innerHTML = repeatOptions;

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

S.setCategories(state.settings.categories);
const restored = restoreFromNative();
applyTheme(); applyLook(); render(); syncNative();
if (restored) toast('Расписание восстановлено из резервной копии');
else if (state.loadError) toast('Сохранённые данные повреждены, начато с пустого расписания.');
if ('serviceWorker' in navigator && !bridge()) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((err) => console.error('SW', err)));
