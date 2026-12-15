// © 2026 Nail Rashidov. Smart Schedule. Все права защищены.
// Хранение (LocalStorage), экспорт и импорт. Ошибки не пробрасываются в UI необработанными.
import { normalizeEvent, DEFAULT_CATEGORIES } from './schedule.js';

const KEY = 'smart-schedule:v1';
const THEMES = ['auto', 'light', 'dark'];
const HEX = /^#[0-9a-fA-F]{6}$/;
const hex = (v, d) => (HEX.test(v) ? v : d);

export const WIDGET_PRESETS = {
  dark: { bg: '#1c1e22', text: '#ffffff', accent: '#60cdff', opacity: 92 },
  light: { bg: '#ffffff', text: '#1a1d24', accent: '#2f6fe0', opacity: 95 },
  accent: { bg: '#2f6fe0', text: '#ffffff', accent: '#cfe3ff', opacity: 95 },
  glass: { bg: '#20242b', text: '#ffffff', accent: '#7fd1ff', opacity: 55 },
  sunset: { bg: '#3a1f4f', text: '#ffffff', accent: '#ff9e7a', opacity: 92 },
};
export const DEFAULT_WIDGET = { ...WIDGET_PRESETS.dark, scale: 1, date: true, place: true, left: true, timer: true };

export function sanitizeCategories(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).flatMap((c) => {
    const id = String(c?.id ?? '').slice(0, 24), name = String(c?.name ?? '').trim().slice(0, 24);
    if (!id || !name || seen.has(id)) return [];
    seen.add(id);
    return [{ id, name, color: hex(c.color, '#8a8f98') }];
  });
}

export function sanitizeWidget(w) {
  const d = DEFAULT_WIDGET;
  return {
    bg: hex(w?.bg, d.bg), text: hex(w?.text, d.text), accent: hex(w?.accent, d.accent),
    opacity: Math.min(100, Math.max(20, Number(w?.opacity) || d.opacity)),
    scale: [0.85, 1, 1.2].includes(Number(w?.scale)) ? Number(w.scale) : 1,
    date: w?.date !== false, place: w?.place !== false, left: w?.left !== false, timer: w?.timer !== false,
  };
}

export function sanitizePresets(list) {
  return (Array.isArray(list) ? list : []).flatMap((p) => {
    const name = String(p?.name ?? '').trim().slice(0, 40);
    if (!name) return [];
    const cats = sanitizeCategories(p.categories);
    return [{ id: String(p.id || name).slice(0, 40), name, savedAt: String(p.savedAt || new Date().toISOString()),
      events: (Array.isArray(p.events) ? p.events : []).map(normalizeEvent).filter(Boolean), categories: cats }];
  });
}

export function sanitizeLook(l) {
  return {
    density: ['normal', 'compact'].includes(l?.density) ? l.density : 'normal',
    radius: ['soft', 'mid', 'sharp'].includes(l?.radius) ? l.radius : 'soft',
    size: [0.9, 1, 1.1].includes(Number(l?.size)) ? Number(l.size) : 1,
    seconds: l?.seconds !== false,
  };
}

export function sanitize(data) {
  const s = data?.settings ?? {};
  const categories = sanitizeCategories(s.categories);
  return {
    events: (Array.isArray(data?.events) ? data.events : []).map(normalizeEvent).filter(Boolean),
    presets: sanitizePresets(data?.presets),
    settings: {
      theme: THEMES.includes(s.theme) ? s.theme : 'auto',
      accent: HEX.test(s.accent) ? s.accent : '',
      name: String(s.name ?? '').trim().slice(0, 30),
      look: sanitizeLook(s.look),
      categories: categories.length ? categories : DEFAULT_CATEGORIES.map((c) => ({ ...c })),
      widget: sanitizeWidget(s.widget),
    },
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    return sanitize(raw ? JSON.parse(raw) : null);
  } catch (err) {
    console.error('Не удалось прочитать данные', err);
    return { ...sanitize(null), loadError: true };
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: 2, events: state.events, settings: state.settings, presets: state.presets }));
    return true;
  } catch (err) {
    console.error('Не удалось сохранить данные', err);
    return false;
  }
}

export const exportJson = (state) =>
  JSON.stringify({ app: 'smart-schedule', version: 2, exportedAt: new Date().toISOString(), categories: state.settings.categories, presets: state.presets, events: state.events }, null, 2);

export function parseImport(text) {
  const data = JSON.parse(text);
  const list = Array.isArray(data) ? data : data?.events;
  if (!Array.isArray(list)) throw new Error('В файле нет списка событий.');
  const events = list.map(normalizeEvent).filter(Boolean);
  if (list.length && !events.length) throw new Error('Не удалось прочитать ни одного события.');
  const cats = sanitizeCategories(data?.categories);
  const presets = sanitizePresets(data?.presets);
  return { events, skipped: list.length - events.length, categories: cats.length ? cats : null, presets };
}

export function downloadText(filename, text) {
  if (globalThis.AndroidBridge) return Boolean(globalThis.AndroidBridge.saveFile(filename, text));
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
