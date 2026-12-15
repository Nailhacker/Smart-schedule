// © 2026 Nail Rashidov. Smart Schedule. Все права защищены.
// Представления: функции возвращают HTML-строки. Любой пользовательский текст экранируется.
import * as S from './schedule.js';

export const APP = { name: 'Smart Schedule', author: 'Nail Rashidov', year: 2026, version: '1.0' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (d, o) => new Intl.DateTimeFormat('ru', o).format(d);
const empty = (title, text) => `<div class="empty"><b>${title}</b><span>${text}</span></div>`;
const place = (e) => (e.room ? `, ${esc(e.room)}` : '');

export function eventCard(e, status = '', extra = '') {
  const cat = S.catOf(e.category);
  return `<button type="button" class="card ${status}" style="--c:${cat.color}" data-action="edit" data-id="${esc(e.id)}">
    <span class="times"><b>${e.start}</b><span>${e.end}</span></span>
    <span class="body"><span class="title">${esc(e.title)}</span>
    <span class="meta"><span class="cat"><i class="dot"></i>${esc(cat.name)}</span>${e.room ? `<span>${esc(e.room)}</span>` : ''}${e.teacher ? `<span>${esc(e.teacher)}</span>` : ''}</span>
    ${extra ? `<span class="note">${extra}</span>` : ''}${e.notes ? `<span class="note">${esc(e.notes)}</span>` : ''}</span>
    ${status === 'now' ? '<span class="badge">Идёт</span>' : ''}</button>`;
}

export function homeView(events, now, settings) {
  const nowMin = S.minutesOf(now);
  const cur = S.currentEvent(events, now);
  const next = S.upcoming(events, now, 1)[0];
  const list = S.eventsOn(events, now);
  const prog = S.dayProgress(events, now);
  const h = now.getHours();
  const greet = h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';

  const curBlock = cur ? `<section class="hero live" style="--c:${S.catOf(cur.category).color}">
    <span class="pill">${esc(S.catOf(cur.category).name)}</span><span class="label">Сейчас</span><h2>${esc(cur.title)}</h2>
    <p>${cur.start}–${cur.end}${place(cur)}</p>
    <p>Закончится через <b data-ts="${S.at(now, cur.end).getTime()}"></b></p>
    <div class="bar"><i style="width:${Math.round(((nowMin - S.toMin(cur.start)) / (S.toMin(cur.end) - S.toMin(cur.start))) * 100)}%"></i></div></section>` : '';

  const nextBlock = next ? `<section class="hero" style="--c:${S.catOf(next.event.category).color}">
    <span class="label">Дальше</span><h2>${esc(next.event.title)}</h2>
    <p>${S.toISO(next.date) === S.toISO(now) ? 'Сегодня' : fmt(next.date, { weekday: 'long', day: 'numeric', month: 'long' })}, ${next.event.start}–${next.event.end}${place(next.event)}</p>
    <p>Начнётся через <b data-ts="${next.startAt.getTime()}"></b></p></section>`
    : `<section class="hero">${empty('Ближайших событий нет', 'Добавьте событие кнопкой «+» или «Быстро».')}</section>`;

  const dayBlock = prog ? `<section class="panel"><div class="row"><span>Прогресс дня</span><b>${prog.pct}%</b></div>
    <div class="bar"><i style="width:${prog.pct}%"></i></div>
    <p class="muted">Осталось событий: <b>${prog.left}</b> из ${prog.total}</p></section>`
    : `<section class="panel"><p class="muted">Сегодня событий нет.</p></section>`;

  return `<header class="top"><div><p class="date">${fmt(now, { weekday: 'long', day: 'numeric', month: 'long' })}</p><p class="greet">${greet}${settings.name ? `, ${esc(settings.name)}` : ''}</p></div>
    <time class="clock" data-live="clock"></time></header>
    ${curBlock}${nextBlock}${dayBlock}
    <div class="quick"><button type="button" data-action="add">Добавить</button><button type="button" data-action="quick">Быстро</button>
    <button type="button" data-action="tomorrow">Завтра</button><button type="button" data-action="goto-week">Неделя</button></div>
    <h3>Сегодня</h3>${list.length ? list.map((e) => eventCard(e, S.statusOf(e, nowMin))).join('') : empty('Свободный день', 'Событий на сегодня нет.')}
    <p class="credit">${APP.name}, автор ${APP.author}</p>`;
}

export function listHtml(events, view, now) {
  const q = view.query.trim().toLowerCase();
  const byCat = (e) => view.category === 'all' || e.category === view.category;
  if (q) {
    const hits = events.filter(byCat)
      .filter((e) => [e.title, e.room, e.teacher, e.notes].join(' ').toLowerCase().includes(q))
      .sort((a, b) => S.weekdayIndex(S.fromISO(a.date)) - S.weekdayIndex(S.fromISO(b.date)) || S.toMin(a.start) - S.toMin(b.start));
    const label = (e) => e.repeat === 'none' ? fmt(S.fromISO(e.date), { day: 'numeric', month: 'long' })
      : `${S.WEEKDAYS[S.weekdayIndex(S.fromISO(e.date))]}, ${S.REPEATS[e.repeat].toLowerCase()}`;
    return `<h3>Найдено: ${hits.length}</h3>${hits.length ? hits.map((e) => eventCard(e, '', label(e))).join('') : empty('Ничего не найдено', 'Измените запрос или категорию.')}`;
  }
  const date = S.fromISO(view.selected);
  const isToday = view.selected === S.toISO(now);
  const day = S.eventsOn(events, date).filter(byCat);
  return `<h3>${fmt(date, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>` +
    (day.length ? day.map((e) => eventCard(e, isToday ? S.statusOf(e, S.minutesOf(now)) : '')).join('')
      : empty('В этот день свободно', 'Нажмите «+» или «Быстрое заполнение».'));
}

export function weekView(events, view, now) {
  const days = [...Array(7)].map((_, i) => S.addDays(view.weekStart, i));
  const todayISO = S.toISO(now);
  const chips = days.map((d, i) => { const iso = S.toISO(d);
    return `<button type="button" class="day" data-action="day" data-date="${iso}" aria-pressed="${iso === view.selected}" ${iso === todayISO ? 'data-today' : ''}>
      <small>${S.SHORT[i]}</small><b>${d.getDate()}</b><i class="${S.eventsOn(events, d).length ? 'has' : ''}"></i></button>`; }).join('');
  const cats = [{ id: 'all', name: 'Все' }, ...S.categories.list].map((c) =>
    `<button type="button" class="chip" data-action="cat" data-cat="${esc(c.id)}" aria-pressed="${view.category === c.id}">${esc(c.name)}</button>`).join('');
  const r = { day: 'numeric', month: 'short' };
  return `<header class="top"><div><p class="date">${fmt(days[0], r)} – ${fmt(days[6], r)}</p><p class="greet">Неделя</p></div>
    <div class="weeknav"><button type="button" data-action="prev" aria-label="Предыдущая неделя">‹</button><button type="button" data-action="today">Сегодня</button>
    <button type="button" data-action="next" aria-label="Следующая неделя">›</button></div></header>
    <div class="days">${chips}</div>
    <div class="tools"><button type="button" data-action="quick">Быстрое заполнение</button><button type="button" data-action="copyday">Копировать день</button></div>
    <input id="q" type="search" placeholder="Поиск: название, место, контакт" value="${esc(view.query)}" autocomplete="off">
    <div class="chips">${cats}</div><div id="list">${listHtml(events, view, now)}</div>`;
}

function presetsSection(state) {
  const rows = state.presets.map((p) => `<div class="preset"><div><b>${esc(p.name)}</b><span class="muted">${p.events.length} событий, ${fmt(new Date(p.savedAt), { day: 'numeric', month: 'short' })}</span></div>
    <button type="button" data-action="preset-load" data-id="${esc(p.id)}">Загрузить</button><button type="button" data-action="preset-del" data-id="${esc(p.id)}" aria-label="Удалить набор">×</button></div>`).join('');
  return `<section class="panel"><h3>Наборы расписания</h3>
    <p class="muted">Сохраните расписание под именем и возвращайте его одним нажатием: после обновления, смены графика или переезда на другой телефон.</p>
    ${rows || empty('Наборов пока нет', 'Сохраните текущее расписание.')}
    <div class="stack"><button type="button" data-action="preset-save">Сохранить текущее как набор</button></div></section>`;
}

const seg = (k, opts, cur) => `<div class="seg">${opts.map(([v, n]) =>
  `<button type="button" data-action="look" data-k="${k}" data-v="${v}" aria-pressed="${String(cur) === String(v)}">${n}</button>`).join('')}</div>`;

function lookSection(l) {
  return `<section class="panel"><h3>Оформление</h3>
    <h4>Плотность</h4>${seg('density', [['normal', 'Обычная'], ['compact', 'Компактная']], l.density)}
    <h4>Скругления</h4>${seg('radius', [['soft', 'Мягкие'], ['mid', 'Средние'], ['sharp', 'Строгие']], l.radius)}
    <h4>Размер текста</h4>${seg('size', [[0.9, 'Мелкий'], [1, 'Обычный'], [1.1, 'Крупный']], l.size)}
    <label class="chk"><input type="checkbox" data-look="seconds" ${l.seconds ? 'checked' : ''}>Секунды в часах</label></section>`;
}

const SWATCHES = ['#2f7ae5', '#8f62d6', '#1fa593', '#e0524a', '#d98a1f', '#e0569c'];
const PRESET_NAMES = { dark: 'Тёмный', light: 'Светлый', accent: 'Акцент', glass: 'Стекло', sunset: 'Закат' };

function widgetSection(w) {
  const presets = Object.entries(PRESET_NAMES).map(([k, n]) => `<button type="button" class="chip" data-action="wpreset" data-p="${k}">${n}</button>`).join('');
  const colors = [['bg', 'Фон'], ['text', 'Текст'], ['accent', 'Акцент']].map(([k, n]) => `<label class="fld">${n}<input type="color" data-w="${k}" value="${w[k]}"></label>`).join('');
  const sizes = [[0.85, 'Мелкий'], [1, 'Обычный'], [1.2, 'Крупный']].map(([v, n]) => `<button type="button" data-action="wscale" data-v="${v}" aria-pressed="${w.scale === v}">${n}</button>`).join('');
  const toggles = [['date', 'Дата'], ['place', 'Место'], ['timer', 'Отсчёт'], ['left', 'Сколько осталось']].map(([k, n]) =>
    `<label class="chk"><input type="checkbox" data-w="${k}" ${w[k] ? 'checked' : ''}>${n}</label>`).join('');
  return `<section class="panel"><h3>Виджет</h3><div class="chips wrap">${presets}</div>
    <div class="colors">${colors}</div>
    <label class="fld">Прозрачность фона<input type="range" min="20" max="100" data-w="opacity" value="${w.opacity}"></label>
    <div class="seg">${sizes}</div><div class="checks">${toggles}</div>
    <div class="stack"><button type="button" data-action="widget">Добавить виджет на главный экран</button></div></section>`;
}

export function settingsView(state, canInstall) {
  const native = Boolean(globalThis.AndroidBridge);
  const themes = [['auto', 'Как в системе'], ['light', 'Светлая'], ['dark', 'Тёмная']].map(([k, n]) =>
    `<button type="button" data-action="theme" data-theme="${k}" aria-pressed="${state.settings.theme === k}">${n}</button>`).join('');
  const sw = SWATCHES.map((c) => `<button type="button" class="sw" style="--s:${c}" data-action="accent" data-color="${c}" aria-label="Акцент ${c}" aria-pressed="${state.settings.accent === c}"></button>`).join('')
    + `<button type="button" class="chip" data-action="accent" data-color="">По умолчанию</button>`;
  const rows = state.settings.categories.map((c) => `<div class="catrow"><input type="color" value="${c.color}" data-cat-color="${esc(c.id)}" aria-label="Цвет">
    <input value="${esc(c.name)}" maxlength="24" data-cat-name="${esc(c.id)}" aria-label="Название"><button type="button" data-action="cat-del" data-id="${esc(c.id)}" aria-label="Удалить">×</button></div>`).join('');
  return `<header class="top"><div><p class="date">Событий: ${state.events.length}</p><p class="greet">Настройки</p></div>
    <div class="avatar" aria-hidden="true">${esc((state.settings.name || '?').charAt(0).toUpperCase())}</div></header>
    <section class="panel"><h3>Профиль</h3><label class="fld">Ваше имя
      <input data-set="name" maxlength="30" value="${esc(state.settings.name)}" placeholder="Как к вам обращаться" autocomplete="off"></label></section>
    <section class="panel"><h3>Тема</h3><div class="seg">${themes}</div><h3>Цвет акцента</h3><div class="swatches">${sw}</div></section>
    ${lookSection(state.settings.look)}
    <section class="panel"><h3>Категории</h3>${rows}<div class="stack"><button type="button" data-action="cat-add">Добавить категорию</button></div></section>
    ${presetsSection(state)}
    ${native ? widgetSection(state.settings.widget) : ''}
    <section class="panel"><h3>Данные</h3><div class="stack">
      <button type="button" data-action="export">Экспортировать расписание (JSON)</button>
      <button type="button" data-action="import">Импортировать из файла</button>
      <button type="button" data-action="kwgt">Файл для виджета KWGT</button>
      ${canInstall ? '<button type="button" data-action="install">Установить на главный экран</button>' : ''}
      <button type="button" class="danger" data-action="clear">Очистить расписание</button></div></section>
    <section class="panel about"><h3>О приложении</h3>
      <p><b>${APP.name}</b> версии ${APP.version}</p><p>Автор: <b>${APP.author}</b></p>
      <p class="muted">© ${APP.year} ${APP.author}. Все права защищены. Копирование, изменение и распространение приложения без разрешения автора запрещены.</p></section>
    <input type="file" id="file" accept="application/json,.json" hidden>`;
}
