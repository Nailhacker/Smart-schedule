// © 2026 Nail Rashidov. Smart Schedule. Все права защищены.
package app.smartschedule

import org.json.JSONArray
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.temporal.ChronoUnit

data class Event(val title: String, val date: LocalDate, val start: LocalTime, val end: LocalTime, val repeat: String, val room: String)

/** Те же правила повторов, что и в js/schedule.js. */
object Schedule {
    fun parse(json: String): List<Event> = runCatching {
        val arr = JSONArray(json)
        (0 until arr.length()).mapNotNull { i ->
            runCatching {
                val o = arr.getJSONObject(i)
                Event(o.getString("title"), LocalDate.parse(o.getString("date")), LocalTime.parse(o.getString("start")),
                    LocalTime.parse(o.getString("end")), o.optString("repeat", "none"), o.optString("room"))
            }.getOrNull()
        }
    }.getOrDefault(emptyList())

    private fun occursOn(e: Event, d: LocalDate): Boolean {
        if (e.repeat == "none") return e.date == d
        if (d.isBefore(e.date) || d.dayOfWeek != e.date.dayOfWeek) return false
        if (e.repeat == "weekly") return true
        return ChronoUnit.WEEKS.between(e.date, d) % 2 == 0L
    }

    fun on(events: List<Event>, d: LocalDate) = events.filter { occursOn(it, d) }.sortedBy { it.start }

    fun current(events: List<Event>, now: LocalDateTime): Event? =
        on(events, now.toLocalDate()).firstOrNull { !it.start.isAfter(now.toLocalTime()) && it.end.isAfter(now.toLocalTime()) }

    fun next(events: List<Event>, now: LocalDateTime): Pair<Event, LocalDateTime>? {
        for (i in 0..60) {
            val d = now.toLocalDate().plusDays(i.toLong())
            for (e in on(events, d)) {
                val start = d.atTime(e.start)
                if (start.isAfter(now)) return e to start
            }
        }
        return null
    }
}
