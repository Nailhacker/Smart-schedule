// Хранение (LocalStorage), экспорт и импорт. Ошибки не пробрасываются в UI необработанными.
import { normalizeEvent } from './schedule.js';

const KEY = 'smart-schedule:v1';
const THEMES = ['auto', 'light', 'dark'];

export function sanitize(data) {
  const events = (Array.isArray(data?.events) ? data.events : []).map(normalizeEvent).filter(Boolean);
  const theme = THEMES.includes(data?.settings?.theme) ? data.settings.theme : 'auto';
  return { events, settings: { theme } };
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
    localStorage.setItem(KEY, JSON.stringify({ version: 1, events: state.events, settings: state.settings }));
    return true;
  } catch (err) {
    console.error('Не удалось сохранить данные', err);
    return false;
  }
}

export const exportJson = (state) =>
  JSON.stringify({ app: 'smart-schedule', version: 1, exportedAt: new Date().toISOString(), events: state.events }, null, 2);

export function parseImport(text) {
  const data = JSON.parse(text);
  const list = Array.isArray(data) ? data : data?.events;
  if (!Array.isArray(list)) throw new Error('В файле нет списка событий.');
  const events = list.map(normalizeEvent).filter(Boolean);
  if (list.length && !events.length) throw new Error('Не удалось прочитать ни одного события.');
  return { events, skipped: list.length - events.length };
}

export function downloadText(filename, text) {
  if (globalThis.AndroidBridge) return Boolean(globalThis.AndroidBridge.saveFile(filename, text));
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
