package app.smartschedule

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import java.time.Duration
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

class ScheduleWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = update(context, manager, ids)

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ACTION_REFRESH || intent.action == Intent.ACTION_BOOT_COMPLETED) refreshAll(context)
    }

    companion object {
        const val ACTION_REFRESH = "app.smartschedule.REFRESH"
        private val RU = Locale("ru")

        fun refreshAll(ctx: Context) {
            val manager = AppWidgetManager.getInstance(ctx)
            update(ctx, manager, manager.getAppWidgetIds(ComponentName(ctx, ScheduleWidget::class.java)))
        }

        private fun update(ctx: Context, manager: AppWidgetManager, ids: IntArray) {
            if (ids.isEmpty()) return
            val now = LocalDateTime.now()
            val events = Schedule.parse(Store.get(ctx))
            val current = Schedule.current(events, now)
            val next = Schedule.next(events, now)
            val views = build(ctx, events, now, current, next)
            ids.forEach { manager.updateAppWidget(it, views) }
            scheduleRefresh(ctx, now, current, next)
        }

        private fun build(ctx: Context, events: List<Event>, now: LocalDateTime, current: Event?, next: Pair<Event, LocalDateTime>?): RemoteViews {
            val v = RemoteViews(ctx.packageName, R.layout.widget)
            v.setTextViewText(R.id.date, DateTimeFormatter.ofPattern("EEEE, d MMMM", RU).format(now).replaceFirstChar { it.uppercase() })
            val left = Schedule.on(events, now.toLocalDate()).count { it.end.isAfter(now.toLocalTime()) }
            v.setTextViewText(R.id.left, "Осталось сегодня: $left")
            var target: LocalDateTime? = null
            fun place(e: Event) = if (e.room.isNotBlank()) ", ${e.room}" else ""
            when {
                current != null -> {
                    v.setTextViewText(R.id.label, "Сейчас")
                    v.setTextViewText(R.id.title, current.title)
                    v.setTextViewText(R.id.info, "${current.start}–${current.end}${place(current)}")
                    v.setTextViewText(R.id.caption, "до конца")
                    target = now.toLocalDate().atTime(current.end)
                }
                next != null -> {
                    val (e, start) = next
                    val day = if (start.toLocalDate() == now.toLocalDate()) "" else DateTimeFormatter.ofPattern("EEEE", RU).format(start) + ", "
                    v.setTextViewText(R.id.label, "Дальше")
                    v.setTextViewText(R.id.title, e.title)
                    v.setTextViewText(R.id.info, "$day${e.start}–${e.end}${place(e)}")
                    v.setTextViewText(R.id.caption, "до начала")
                    target = start
                }
                else -> {
                    v.setTextViewText(R.id.label, "")
                    v.setTextViewText(R.id.title, "Событий нет")
                    v.setTextViewText(R.id.info, "Добавьте их в приложении")
                }
            }
            if (target != null) {
                val ms = Duration.between(now, target).toMillis()
                v.setChronometerCountDown(R.id.timer, true)
                v.setChronometer(R.id.timer, SystemClock.elapsedRealtime() + ms, null, true)
                v.setViewVisibility(R.id.timerRow, View.VISIBLE)
            } else {
                v.setViewVisibility(R.id.timerRow, View.GONE)
            }
            val open = PendingIntent.getActivity(ctx, 0, Intent(ctx, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
            v.setOnClickPendingIntent(R.id.root, open)
            return v
        }

        /** Таймер в виджете идёт сам; будильник нужен, чтобы в момент начала или конца занятия сменить текст. */
        private fun scheduleRefresh(ctx: Context, now: LocalDateTime, current: Event?, next: Pair<Event, LocalDateTime>?) {
            val today = now.toLocalDate()
            val moments = listOfNotNull(current?.let { today.atTime(it.end) }, next?.second, today.plusDays(1).atStartOfDay())
            val at = moments.min().atZone(ZoneId.systemDefault()).toInstant().toEpochMilli() + 1000
            val intent = Intent(ctx, ScheduleWidget::class.java).setAction(ACTION_REFRESH)
            val pi = PendingIntent.getBroadcast(ctx, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            (ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
        }
    }
}
