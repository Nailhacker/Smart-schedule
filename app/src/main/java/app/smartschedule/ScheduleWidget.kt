// © 2026 Nail Rashidov. Smart Schedule. Все права защищены.
package app.smartschedule

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.SystemClock
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import androidx.core.graphics.ColorUtils
import org.json.JSONObject
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Настройки виджета из экрана «Настройки → Виджет». */
data class WidgetConfig(
    val bg: Int, val text: Int, val accent: Int, val opacity: Int, val scale: Float,
    val date: Boolean, val place: Boolean, val left: Boolean, val timer: Boolean,
) {
    companion object {
        fun parse(json: String): WidgetConfig {
            val o = runCatching { JSONObject(json) }.getOrDefault(JSONObject())
            fun color(key: String, def: String) = runCatching { Color.parseColor(o.optString(key, def)) }.getOrDefault(Color.parseColor(def))
            return WidgetConfig(
                color("bg", "#1c1e22"), color("text", "#ffffff"), color("accent", "#60cdff"),
                o.optInt("opacity", 92).coerceIn(20, 100), o.optDouble("scale", 1.0).toFloat(),
                o.optBoolean("date", true), o.optBoolean("place", true), o.optBoolean("left", true), o.optBoolean("timer", true),
            )
        }
    }
}

/** Что сейчас показано на виджете (запоминаем, чтобы понять, когда играть анимацию смены). */
data class Shown(
    val label: String, val title: String, val time: String, val room: String, val caption: String,
    val targetMs: Long, val hasTimer: Boolean, val left: String, val date: String,
) {
    fun toJson(): String = JSONObject().put("label", label).put("title", title).put("time", time).put("room", room)
        .put("caption", caption).put("targetMs", targetMs).put("hasTimer", hasTimer).put("left", left).put("date", date).toString()

    companion object {
        fun fromJson(json: String): Shown? = runCatching {
            val o = JSONObject(json)
            Shown(o.getString("label"), o.getString("title"), o.getString("time"), o.getString("room"), o.getString("caption"),
                o.getLong("targetMs"), o.getBoolean("hasTimer"), o.getString("left"), o.getString("date"))
        }.getOrNull()
    }
}

class ScheduleWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = update(context, manager, ids)

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ACTION_REFRESH || intent.action == Intent.ACTION_BOOT_COMPLETED) refreshAll(context)
    }

    companion object {
        const val ACTION_REFRESH = "app.smartschedule.REFRESH"
        private val RU = Locale("ru")
        private val ZONE: ZoneId get() = ZoneId.systemDefault()

        fun refreshAll(ctx: Context) {
            val manager = AppWidgetManager.getInstance(ctx)
            update(ctx, manager, manager.getAppWidgetIds(ComponentName(ctx, ScheduleWidget::class.java)))
        }

        private fun millis(t: LocalDateTime) = t.atZone(ZONE).toInstant().toEpochMilli()

        private fun shownOf(events: List<Event>, now: LocalDateTime, current: Event?, next: Pair<Event, LocalDateTime>?): Shown {
            val date = DateTimeFormatter.ofPattern("EEEE, d MMMM", RU).format(now).replaceFirstChar { it.uppercase() }
            val left = "Осталось сегодня: " + Schedule.on(events, now.toLocalDate()).count { it.end.isAfter(now.toLocalTime()) }
            return when {
                current != null -> Shown("Сейчас", current.title, "${current.start}–${current.end}", current.room, "до конца",
                    millis(now.toLocalDate().atTime(current.end)), true, left, date)
                next != null -> {
                    val (e, start) = next
                    val day = if (start.toLocalDate() == now.toLocalDate()) "" else DateTimeFormatter.ofPattern("EEEE", RU).format(start) + ", "
                    Shown("Дальше", e.title, "$day${e.start}–${e.end}", e.room, "до начала", millis(start), true, left, date)
                }
                else -> Shown("", "Событий нет", "Добавьте их в приложении", "", "", 0L, false, left, date)
            }
        }

        private fun page(ctx: Context, s: Shown, c: WidgetConfig, live: Boolean): RemoteViews {
            val v = RemoteViews(ctx.packageName, R.layout.widget_page)
            val secondary = ColorUtils.setAlphaComponent(c.text, 0xB3)
            fun text(id: Int, value: String, color: Int, sp: Float) {
                v.setTextViewText(id, value)
                v.setTextColor(id, color)
                v.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_SP, sp * c.scale)
            }
            text(R.id.date, s.date, secondary, 12f)
            text(R.id.label, s.label, c.accent, 12f)
            text(R.id.title, s.title, c.text, 20f)
            text(R.id.info, if (c.place && s.room.isNotBlank()) "${s.time}, ${s.room}" else s.time, secondary, 13f)
            text(R.id.caption, s.caption, secondary, 12f)
            text(R.id.left, s.left, secondary, 12f)
            v.setTextColor(R.id.timer, c.text)
            v.setTextViewTextSize(R.id.timer, TypedValue.COMPLEX_UNIT_SP, 20f * c.scale)
            v.setViewVisibility(R.id.date, if (c.date) View.VISIBLE else View.GONE)
            v.setViewVisibility(R.id.left, if (c.left) View.VISIBLE else View.GONE)
            val showTimer = live && s.hasTimer && c.timer
            v.setViewVisibility(R.id.timerRow, if (showTimer) View.VISIBLE else View.GONE)
            if (showTimer) {
                v.setChronometerCountDown(R.id.timer, true)
                v.setChronometer(R.id.timer, SystemClock.elapsedRealtime() + (s.targetMs - System.currentTimeMillis()), null, true)
            }
            return v
        }

        private fun update(ctx: Context, manager: AppWidgetManager, ids: IntArray) {
            if (ids.isEmpty()) return
            val now = LocalDateTime.now()
            val events = Schedule.parse(Store.get(ctx))
            val current = Schedule.current(events, now)
            val next = Schedule.next(events, now)
            val config = WidgetConfig.parse(Store.getWidget(ctx))
            val shown = shownOf(events, now, current, next)
            val last = Shown.fromJson(Store.getLast(ctx))
            val changed = last != null && (last.label != shown.label || last.title != shown.title || last.time != shown.time)

            val views = RemoteViews(ctx.packageName, R.layout.widget)
            views.setInt(R.id.bg, "setColorFilter", config.bg)
            views.setInt(R.id.bg, "setImageAlpha", config.opacity * 255 / 100)
            views.removeAllViews(R.id.flipper)
            if (changed && last != null) {
                // Старое содержимое уезжает, новое выезжает (анимации заданы у ViewFlipper).
                views.addView(R.id.flipper, page(ctx, last, config, false))
                views.addView(R.id.flipper, page(ctx, shown, config, true))
                views.setDisplayedChild(R.id.flipper, 0)
                views.setDisplayedChild(R.id.flipper, 1)
            } else {
                views.addView(R.id.flipper, page(ctx, shown, config, true))
                views.setDisplayedChild(R.id.flipper, 0)
            }
            views.setOnClickPendingIntent(R.id.root, PendingIntent.getActivity(ctx, 0, Intent(ctx, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE))
            ids.forEach { manager.updateAppWidget(it, views) }
            Store.setLast(ctx, shown.toJson())
            scheduleRefresh(ctx, now, current, next)
        }

        /** Таймер идёт сам; будильник нужен, чтобы в момент начала или конца события сменить содержимое. */
        private fun scheduleRefresh(ctx: Context, now: LocalDateTime, current: Event?, next: Pair<Event, LocalDateTime>?) {
            val today = now.toLocalDate()
            val moments = listOfNotNull(current?.let { today.atTime(it.end) }, next?.second, today.plusDays(1).atStartOfDay())
            val at = millis(moments.min()) + 1000
            val intent = Intent(ctx, ScheduleWidget::class.java).setAction(ACTION_REFRESH)
            val pi = PendingIntent.getBroadcast(ctx, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            (ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
        }
    }
}
