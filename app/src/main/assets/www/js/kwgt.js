// © 2026 Nail Rashidov. Smart Schedule. Все права защищены.
// Снимок расписания для KWGT. Поле flat — готовые строки, upcoming — события с unix-временем для живого отсчёта.
import * as S from './schedule.js';

const brief = (e, date) => ({
  title: e.title, start: e.start, end: e.end, room: e.room, teacher: e.teacher, category: S.catOf(e.category).name,
  date: S.toISO(date), startEpoch: Math.floor(S.at(date, e.start) / 1000), endEpoch: Math.floor(S.at(date, e.end) / 1000),
});

export function buildKwgtPayload(events, now = new Date()) {
  const cur = S.currentEvent(events, now);
  const list = S.upcoming(events, now, 8).map((u) => brief(u.event, u.date));
  const next = list[0] ?? null;
  const today = S.eventsOn(events, now).map((e) => brief(e, now));
  const nowMin = S.minutesOf(now);
  const curB = cur ? brief(cur, now) : null;
  const sameDay = next?.date === S.toISO(now);
  return {
    schema: 'smart-schedule-kwgt/1',
    generatedAt: now.toISOString(),
    generatedEpoch: Math.floor(now / 1000),
    date: S.toISO(now),
    weekday: S.WEEKDAYS[S.weekdayIndex(now)],
    weekdayShort: S.SHORT[S.weekdayIndex(now)],
    current: curB,
    next,
    today,
    upcoming: list,
    flat: {
      currentTitle: curB?.title ?? '', currentTime: curB ? `${curB.start}–${curB.end}` : '', currentRoom: curB?.room ?? '',
      currentEndEpoch: curB?.endEpoch ?? 0,
      nextTitle: next?.title ?? '', nextTime: next ? `${next.start}–${next.end}` : '', nextRoom: next?.room ?? '',
      nextDay: next ? (sameDay ? 'Сегодня' : S.WEEKDAYS[S.weekdayIndex(S.fromISO(next.date))]) : '',
      nextStartEpoch: next?.startEpoch ?? 0,
      todayCount: today.length,
      todayLeft: today.filter((e) => e.endEpoch * 1000 > now.getTime() && S.toMin(e.end) > nowMin).length,
    },
  };
}
