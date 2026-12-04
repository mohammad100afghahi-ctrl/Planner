package app.madar.widget

import android.content.Context
import android.content.SharedPreferences
import androidx.core.content.edit
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/**
 * What the widgets show and what was done on them, kept on the phone:
 * - the last snapshot of the site (ui-widget.js widgetSnapshot): from the site open in the app, or
 *   from the hidden page (WidgetPage);
 * - ticks and new tasks from the home screen, until the hidden page has carried them to the site.
 *   A tick shows at once (Widgets lays it over the snapshot); a new task goes in under its own id, so
 *   carrying it twice can't make two;
 * - the hidden page's sign-in: a one-time token the site handed over, and whether the page's own
 *   session still works.
 * Never «قفل»: that's LockStore, and nothing here can change it.
 */
object WidgetStore {
  private const val PREFS = "madar_widget"
  private const val SNAP = "snap"
  private const val TICKS = "ticks"
  private const val ADDS = "adds"
  private const val TOKEN = "token"
  private const val TOKEN_AT = "token_at"
  private const val SESSION = "session"

  /** A magic-link token is good for an hour (Supabase's OTP expiry): one older than this isn't tried. */
  private const val TOKEN_TTL = 50 * 60_000L

  /** Something the hidden page couldn't carry over a whole day is dropped, not done a day late. */
  private const val PENDING_TTL = 24 * 3600_000L

  enum class Session { NONE, OK, OUT }

  data class Tick(val id: String, val done: Boolean, val at: Long)
  data class Add(val id: String, val text: String, val at: Long)

  private fun prefs(c: Context): SharedPreferences = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  // ---- the snapshot

  @Synchronized
  fun snap(c: Context): JSONObject? = prefs(c).getString(SNAP, null)?.let { runCatching { JSONObject(it) }.getOrNull() }

  /** The newer of two snapshots wins (the site in the app and the hidden page can both send one). */
  @Synchronized
  fun putSnap(c: Context, s: JSONObject) {
    if (s.optInt("v") != 1) return
    val old = snap(c)
    if (old != null && old.optLong("at") > s.optLong("at")) return
    prefs(c).edit { putString(SNAP, s.toString()) }
    settle(c, s)
  }

  /** Pending things the snapshot already shows done, and old ones, go. */
  private fun settle(c: Context, s: JSONObject?) {
    val now = System.currentTimeMillis()
    val shown = HashMap<String, Boolean>()
    s?.optJSONArray("tasks")?.let { a -> for (i in 0 until a.length()) a.optJSONObject(i)?.let { shown[it.optString("id")] = it.optBoolean("done") } }
    val ticks = ticks(c).filter { now - it.at < PENDING_TTL && shown[it.id] != it.done }
    val adds = adds(c).filter { now - it.at < PENDING_TTL && it.id !in shown }
    saveTicks(c, ticks)
    saveAdds(c, adds)
  }

  // ---- ticks

  @Synchronized
  fun ticks(c: Context): List<Tick> {
    val o = runCatching { JSONObject(prefs(c).getString(TICKS, "{}")!!) }.getOrDefault(JSONObject())
    return o.keys().asSequence().mapNotNull { id -> o.optJSONObject(id)?.let { Tick(id, it.optBoolean("done"), it.optLong("at")) } }.toList()
  }

  private fun saveTicks(c: Context, ticks: List<Tick>) {
    val o = JSONObject()
    ticks.forEach { o.put(it.id, JSONObject().put("done", it.done).put("at", it.at)) }
    prefs(c).edit { putString(TICKS, o.toString()) }
  }

  /** A tick on the widget; tapping again takes it back (and if that's how the site has it, nothing's left to do). */
  @Synchronized
  fun tick(c: Context, id: String, done: Boolean) {
    saveTicks(c, ticks(c).filter { it.id != id } + Tick(id, done, System.currentTimeMillis()))
    settle(c, snap(c))
  }

  // ---- new tasks

  @Synchronized
  fun adds(c: Context): List<Add> {
    val a = runCatching { JSONArray(prefs(c).getString(ADDS, "[]")!!) }.getOrDefault(JSONArray())
    return (0 until a.length()).mapNotNull { i -> a.optJSONObject(i)?.let { Add(it.optString("id"), it.optString("text"), it.optLong("at")) } }
  }

  private fun saveAdds(c: Context, adds: List<Add>) {
    val a = JSONArray()
    adds.forEach { a.put(JSONObject().put("id", it.id).put("text", it.text).put("at", it.at)) }
    prefs(c).edit { putString(ADDS, a.toString()) }
  }

  @Synchronized
  fun add(c: Context, text: String) {
    saveAdds(c, adds(c) + Add(UUID.randomUUID().toString(), text.trim().take(300), System.currentTimeMillis()))
  }

  fun hasPending(c: Context) = ticks(c).isNotEmpty() || adds(c).isNotEmpty()

  /**
   * The hidden page carried these. A tick only if it is still the one the page was given ([ticks]: id →
   * when it was made): a tap made while the page was at work waits for the next run.
   */
  @Synchronized
  fun handled(c: Context, ticks: Map<String, Long>, adds: Set<String>) {
    saveTicks(c, ticks(c).filter { ticks[it.id] != it.at })
    saveAdds(c, adds(c).filter { it.id !in adds })
  }

  // ---- the hidden page's sign-in

  @Synchronized
  fun session(c: Context): Session = runCatching { Session.valueOf(prefs(c).getString(SESSION, "NONE")!!) }.getOrDefault(Session.NONE)

  @Synchronized
  fun setSession(c: Context, s: Session) = prefs(c).edit { putString(SESSION, s.name) }

  @Synchronized
  fun putToken(c: Context, hash: String) = prefs(c).edit { putString(TOKEN, hash); putLong(TOKEN_AT, System.currentTimeMillis()) }

  @Synchronized
  fun hasToken(c: Context): Boolean {
    val p = prefs(c)
    return p.getString(TOKEN, null) != null && System.currentTimeMillis() - p.getLong(TOKEN_AT, 0) < TOKEN_TTL
  }

  /** The token goes to the page once: used or not, it's gone from here. */
  @Synchronized
  fun takeToken(c: Context): String? {
    val t = if (hasToken(c)) prefs(c).getString(TOKEN, null) else null
    prefs(c).edit { remove(TOKEN); remove(TOKEN_AT) }
    return t
  }

  /** The hidden page can get in: with its own session, or with a token waiting for it. */
  fun canSync(c: Context) = session(c) == Session.OK || hasToken(c)

  /** The site signed out in the app: nothing of the account stays on the home screen. */
  @Synchronized
  fun clear(c: Context) = prefs(c).edit { clear() }
}
