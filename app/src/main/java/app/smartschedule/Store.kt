// © 2026 Nail Rashidov. Smart Schedule. Все права защищены.
package app.smartschedule

import android.content.Context

/** Всё, что приложение отдаёт нативной части: события, настройки виджета, резервная копия. */
object Store {
    private fun prefs(c: Context) = c.getSharedPreferences("schedule", Context.MODE_PRIVATE)
    fun get(c: Context): String = prefs(c).getString("events", "[]") ?: "[]"
    fun set(c: Context, json: String) = prefs(c).edit().putString("events", json).apply()
    fun getWidget(c: Context): String = prefs(c).getString("widget", "{}") ?: "{}"
    fun setWidget(c: Context, json: String) = prefs(c).edit().putString("widget", json).apply()
    fun getBackup(c: Context): String = prefs(c).getString("backup", "") ?: ""
    fun setBackup(c: Context, json: String) = prefs(c).edit().putString("backup", json).apply()
    fun getLast(c: Context): String = prefs(c).getString("last", "") ?: ""
    fun setLast(c: Context, json: String) = prefs(c).edit().putString("last", json).apply()
}
