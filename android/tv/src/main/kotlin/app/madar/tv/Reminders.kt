package app.madar.tv

import android.content.Context
import androidx.core.content.edit
import org.json.JSONArray
import org.json.JSONObject

/**
 * What the site told the app (TvBridge «sync», on every repaint that changes it): today's and
 * tomorrow's reminders, already worded (ui-tv.js tvSyncNative), whether guest mode is on, and one
 * line about what's next for the lock's nudge. The app keeps the last copy, so the cards still
 * come while مدار is behind YouTube; StayService looks every few seconds.
 * A card is shown once, and not at all once it's more than [LATE_MS] late (the TV was off).
 */
object Reminders {
  private const val ITEMS = "items"
  private const val GUEST_UNTIL = "guest_until"
  private const val NEXT = "next"
  private const val SHOWN = "shown"
  private const val LATE_MS = 10 * 60_000L

  class Item(val id: String, val at: Long, val title: String, val sub: String, val icon: String)

  private fun prefs(context: Context) = context.applicationContext.getSharedPreferences("cards", Context.MODE_PRIVATE)

  fun save(context: Context, items: JSONArray, guestUntil: Long, next: String) {
    // only what a card can show: no more than a day's worth, short text
    val clean = JSONArray()
    for (i in 0 until minOf(items.length(), 50)) {
      val o = items.optJSONObject(i) ?: continue
      val id = o.optString("id").take(80)
      val at = o.optLong("at")
      if (id.isEmpty() || at <= 0) continue
      clean.put(JSONObject().put("id", id).put("at", at).put("title", o.optString("title").take(200))
        .put("sub", o.optString("sub").take(120)).put("icon", o.optString("icon").take(20)))
    }
    prefs(context).edit { putString(ITEMS, clean.toString()); putLong(GUEST_UNTIL, guestUntil); putString(NEXT, next.take(200)) }
  }

  fun guest(context: Context) = prefs(context).getLong(GUEST_UNTIL, 0) > System.currentTimeMillis()

  fun next(context: Context) = prefs(context).getString(NEXT, "").orEmpty()

  /** The one card due now (the earliest), marked as shown; null when there's none or guest mode is on. */
  fun takeDue(context: Context, now: Long = System.currentTimeMillis()): Item? {
    if (guest(context)) return null
    val p = prefs(context)
    val shown = JSONObject(p.getString(SHOWN, "{}").orEmpty())
    val arr = JSONArray(p.getString(ITEMS, "[]").orEmpty())
    var due: Item? = null
    for (i in 0 until arr.length()) {
      val o = arr.getJSONObject(i)
      val at = o.getLong("at")
      val id = o.getString("id")
      if (at > now || now - at > LATE_MS || shown.has("$id@$at")) continue
      if (due == null || at < due.at) due = Item(id, at, o.optString("title"), o.optString("sub"), o.optString("icon"))
    }
    if (due != null) {
      shown.put("${due.id}@${due.at}", now)
      // forget what was shown more than two days ago
      shown.keys().asSequence().toList().forEach { if (now - shown.optLong(it) > 2 * 24 * 3600_000L) shown.remove(it) }
      p.edit { putString(SHOWN, shown.toString()) }
    }
    return due
  }

  fun glyph(icon: String) = when (icon) {
    "language" -> R.drawable.card_glyph_language
    else -> R.drawable.card_glyph_bell
  }
}
