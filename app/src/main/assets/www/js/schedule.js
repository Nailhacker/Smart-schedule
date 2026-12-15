// © 2026 Nail Rashidov. Smart Schedule. Все права защищены.
// Чистая логика расписания: даты, повторы, текущее/следующее занятие. Без DOM.
export const DEFAULT_CATEGORIES = [
  { id: 'work', name: 'Работа', color: '#2f7ae5' }, { id: 'meet', name: 'Встреча', color: '#8f62d6' },
  { id: 'task', name: 'Задача', color: '#1fa593' }, { id: 'study', name: 'Учёба', color: '#d98a1f' },
  { id: 'personal', name: 'Личное', color: '#e0524a' }, { id: 'rest', name: 'Отдых', color: '#5aa84a' },
];
export const categories = { list: DEFAULT_CATEGORIES.map((c) => ({ ...c })) };
export const setCategories = (list) => { categories.list = list.length ? list : DEFAULT_CATEGORIES.map((c) => ({ ...c })); };
export const catOf = (id) => categories.list.find((c) => c.id === id) ?? { id, name: 'Без категории', color: '#8a8f98' };
const LEGACY = { lesson: 'study', lab: 'task', exam: 'personal' };
export const REPEATS = { none: 'Не повторять', weekly: 'Каждую неделю', biweekly: 'Раз в две недели' };
export const WEEKDAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
export const SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

const WEEK_MS = 7 * 864e5;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const pad = (n) => String(n).padStart(2, '0');
export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d, n) => { const x = startOfDay(d); x.setDate(x.getDate() + n); return x; };
export const weekdayIndex = (d) => (d.getDay() + 6) % 7;
export const mondayOf = (d) => addDays(d, -weekdayIndex(d));
export const at = (date, time) => { const m = toMin(time); const d = startOfDay(date); d.setHours(Math.floor(m / 60), m % 60, 0, 0); return d; };
export const minutesOf = (d) => d.getHours() * 60 + d.getMinutes();
export const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Приводит сырой объект к корректному событию или возвращает null. */
export function normalizeEvent(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = String(raw.title ?? '').trim().slice(0, 80);
  if (!title || !TIME_RE.test(raw.start) || !TIME_RE.test(raw.end) || !DATE_RE.test(raw.date)) return null;
  if (toMin(raw.end) <= toMin(raw.start)) return null;
  const text = (v, n) => String(v ?? '').trim().slice(0, n);
  return {
    id: String(raw.id || newId()), title, date: raw.date, start: raw.start, end: raw.end,
    category: String(LEGACY[raw.category] ?? raw.category ?? '').slice(0, 24) || categories.list[0].id,
    repeat: Object.hasOwn(REPEATS, raw.repeat) ? raw.repeat : 'none',
    room: text(raw.room, 30), teacher: text(raw.teacher, 60), notes: text(raw.notes, 300),
  };
}

export function occursOn(ev, date) {
  const first = fromISO(ev.date);
  if (ev.repeat === 'none') return ev.date === toISO(date);
  if (startOfDay(date) < first || first.getDay() !== date.getDay()) return false;
  if (ev.repeat === 'weekly') return true;
  return Math.round((mondayOf(date) - mondayOf(first)) / WEEK_MS) % 2 === 0;
}

export const eventsOn = (events, date) =>
  events.filter((e) => occursOn(e, date)).sort((a, b) => toMin(a.start) - toMin(b.start) || toMin(a.end) - toMin(b.end));

export const statusOf = (e, nowMin) => (toMin(e.end) <= nowMin ? 'done' : toMin(e.start) <= nowMin ? 'now' : 'soon');

export const currentEvent = (events, now = new Date()) =>
  eventsOn(events, now).find((e) => statusOf(e, minutesOf(now)) === 'now') ?? null;

/** Ближайшие начинающиеся события (до 60 дней вперёд). */
export function upcoming(events, now = new Date(), limit = 1) {
  const out = [];
  for (let i = 0; i <= 60 && out.length < limit; i++) {
    const date = addDays(now, i);
    for (const event of eventsOn(events, date)) {
      const startAt = at(date, event.start);
      if (startAt > now && out.length < limit) out.push({ event, date, startAt });
    }
  }
  return out;
}

export function dayProgress(events, now = new Date()) {
  const list = eventsOn(events, now);
  if (!list.length) return null;
  const nowMin = minutesOf(now);
  const first = Math.min(...list.map((e) => toMin(e.start)));
  const last = Math.max(...list.map((e) => toMin(e.end)));
  const pct = Math.round(Math.min(1, Math.max(0, (nowMin - first) / (last - first))) * 100);
  return { pct, total: list.length, left: list.filter((e) => statusOf(e, nowMin) !== 'done').length };
}

export function formatCountdown(ms) {
  const m = Math.max(0, Math.ceil(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), min = m % 60;
  return [d && `${d} д`, h && `${h} ч`, (min || !(d || h)) && `${min} мин`].filter(Boolean).join(' ');
}

export const addToTime = (t, minutes) => { const v = Math.min(1439, toMin(t) + minutes); return `${pad(Math.floor(v / 60))}:${pad(v % 60)}`; };

/** Быстрое заполнение: одно событие для выбранных дней недели (0 = понедельник). Null, если данные неверны. */
export function buildQuickFill(base, dayIdx, weekStart) {
  const out = dayIdx.map((i) => normalizeEvent({ ...base, id: '', date: toISO(addDays(weekStart, i)) }));
  return out.length && out.every(Boolean) ? out : null;
}

/** Копирует события одного дня на другие дни той же недели. */
export function copyDay(events, source, targetIdx, weekStart) {
  const list = eventsOn(events, source);
  const own = weekdayIndex(source);
  return targetIdx.filter((i) => i !== own).flatMap((i) => list.map((e) => ({ ...e, id: newId(), date: toISO(addDays(weekStart, i)) })));
}
