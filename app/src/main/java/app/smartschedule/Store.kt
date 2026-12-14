package app.smartschedule

import android.content.Context

object Store {
    private const val PREFS = "schedule"
    fun get(ctx: Context): String = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("events", "[]") ?: "[]"
    fun set(ctx: Context, json: String) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("events", json).apply()
}
