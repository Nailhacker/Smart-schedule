// Представления: функции возвращают HTML-строки. Любой пользовательский текст экранируется.
import * as S from './schedule.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (d, o) => new Intl.DateTimeFormat('ru', o).format(d);
const empty = (title, text) => `<div class="empty"><b>${title}</b><span>${text}</span></div>`;

export function eventCard(e, status = '', extra = '') {
  const meta = [e.room && `каб. ${esc(e.room)}`, e.teacher && esc(e.teacher), S.CATEGORIES[e.category]]
    .filter(Boolean).map((t) => `<span>${t}</span>`).join('');
  return `<button type="button" class="card ${status}" style="--c:var(--cat-${e.category})" data-action="edit" data-id="${esc(e.id)}">
    <span class="times"><b>${e.start}</b><span>${e.end}</span></span>
    <span class="body"><span class="title">${esc(e.title)}</span><span class="meta">${meta}</span>
    ${extra ? `<span class="note">${extra}</span>` : ''}${e.notes ? `<span class="note">${esc(e.notes)}</span>` : ''}</span>
    ${status === 'now' ? '<span class="badge">Идёт сейчас</span>' : ''}</button>`;
}

export function homeView(events, now) {
  const nowMin = S.minutesOf(now);
  const cur = S.currentEvent(events, now);
  const next = S.upcoming(events, now, 1)[0];
  const list = S.eventsOn(events, now);
  const prog = S.dayProgress(events, now);
  const h = now.getHours();
  const greet = h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';

  const curBlock = cur ? `<section class="hero" style="--c:var(--cat-${cur.category})">
    <span class="label">Сейчас</span><h2>${esc(cur.title)}</h2>
    <p>${cur.start}–${cur.end}${cur.room ? `, каб. ${esc(cur.room)}` : ''}</p>
    <p>Закончится через <b data-ts="${S.at(now, cur.end).getTime()}"></b></p>
    <div class="bar"><i style="width:${Math.round(((nowMin - S.toMin(cur.start)) / (S.toMin(cur.end) - S.toMin(cur.start))) * 100)}%"></i></div></section>` : '';

  const nextBlock = next ? `<section class="hero" style="--c:var(--cat-${next.event.category})">
    <span class="label">Дальше</span><h2>${esc(next.event.title)}</h2>
    <p>${S.toISO(next.date) === S.toISO(now) ? 'Сегодня' : fmt(next.date, { weekday: 'long', day: 'numeric', month: 'long' })}, ${next.event.start}–${next.event.end}${next.event.room ? `, каб. ${esc(next.event.room)}` : ''}</p>
    <p>Начнётся через <b data-ts="${next.startAt.getTime()}"></b></p></section>`
    : `<section class="hero">${empty('Ближайших занятий нет', 'Добавьте занятие кнопкой «+».')}</section>`;

  const dayBlock = prog ? `<section class="panel"><div class="row"><span>Прогресс дня</span><b>${prog.pct}%</b></div>
    <div class="bar"><i style="width:${prog.pct}%"></i></div>
    <p class="muted">Осталось занятий: <b>${prog.left}</b> из ${prog.total}</p></section>`
    : `<section class="panel"><p class="muted">Сегодня занятий нет.</p></section>`;

  return `<header class="top"><div><p class="date">${fmt(now, { weekday: 'long', day: 'numeric', month: 'long' })}</p><p class="greet">${greet}</p></div>
    <time class="clock" data-live="clock"></time></header>
    ${curBlock}${nextBlock}${dayBlock}
    <div class="quick"><button type="button" data-action="add">Добавить</button><button type="button" data-action="tomorrow">Завтра</button>
    <button type="button" data-action="goto-week">Неделя</button><button type="button" data-action="kwgt">Для KWGT</button></div>
    <h3>Сегодня</h3>${list.length ? list.map((e) => eventCard(e, S.statusOf(e, nowMin))).join('') : empty('Свободный день', 'Занятий на сегодня нет.')}`;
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
      : empty('В этот день свободно', 'Нажмите «+», чтобы добавить занятие.'));
}

export function weekView(events, view, now) {
  const days = [...Array(7)].map((_, i) => S.addDays(view.weekStart, i));
  const todayISO = S.toISO(now);
  const chips = days.map((d, i) => { const iso = S.toISO(d);
    return `<button type="button" class="day" data-action="day" data-date="${iso}" aria-pressed="${iso === view.selected}" ${iso === todayISO ? 'data-today' : ''}>
      <small>${S.SHORT[i]}</small><b>${d.getDate()}</b><i class="${S.eventsOn(events, d).length ? 'has' : ''}"></i></button>`; }).join('');
  const cats = ['all', ...Object.keys(S.CATEGORIES)].map((k) =>
    `<button type="button" class="chip" data-action="cat" data-cat="${k}" aria-pressed="${view.category === k}">${k === 'all' ? 'Все' : S.CATEGORIES[k]}</button>`).join('');
  const r = { day: 'numeric', month: 'short' };
  return `<header class="top"><div><p class="date">${fmt(days[0], r)} – ${fmt(days[6], r)}</p><p class="greet">Неделя</p></div>
    <div class="weeknav"><button type="button" data-action="prev" aria-label="Предыдущая неделя">‹</button><button type="button" data-action="today">Сегодня</button>
    <button type="button" data-action="next" aria-label="Следующая неделя">›</button></div></header>
    <div class="days">${chips}</div>
    <input id="q" type="search" placeholder="Поиск: название, кабинет, преподаватель" value="${esc(view.query)}" autocomplete="off">
    <div class="chips">${cats}</div><div id="list">${listHtml(events, view, now)}</div>`;
}

export function settingsView(state, canInstall) {
  const themes = [['auto', 'Как в системе'], ['light', 'Светлая'], ['dark', 'Тёмная']].map(([k, n]) =>
    `<button type="button" data-action="theme" data-theme="${k}" aria-pressed="${state.settings.theme === k}">${n}</button>`).join('');
  return `<header class="top"><div><p class="date">Событий: ${state.events.length}</p><p class="greet">Настройки</p></div></header>
    <section class="panel"><h3>Тема</h3><div class="seg">${themes}</div></section>
    <section class="panel"><h3>Данные</h3><div class="stack">
      <button type="button" data-action="export">Экспортировать расписание (JSON)</button>
      <button type="button" data-action="import">Импортировать из файла</button>
      <button type="button" data-action="kwgt">Файл для виджета KWGT</button>
      ${globalThis.AndroidBridge ? '<button type="button" data-action="widget">Добавить виджет на главный экран</button>' : ''}
      ${canInstall ? '<button type="button" data-action="install">Установить на главный экран</button>' : ''}
      <button type="button" class="danger" data-action="clear">Очистить расписание</button></div></section>
    <input type="file" id="file" accept="application/json,.json" hidden>`;
}
