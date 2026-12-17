package app.madar.alarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.content.edit
import app.madar.widget.WidgetOpenActivity
import app.madar.widget.WidgetSync
import org.json.JSONArray
import org.json.JSONObject

/**
 * Task reminders that ring like an alarm clock, until «تأیید». What is to ring comes from the site
 * (`alarms` in its widget snapshot, ui-widget.js) and from a reminder's own push (NotifyService).
 * One exact alarm is kept for the next of them; when it goes off, RingService does the ringing.
 */
object Alarms {
  private const val TAG = "MadarAlarm"
  private const val PREFS = "madar_alarm"
  private const val ITEMS = "items"
  private const val PUSHED = "pushed"
  private const val RUNG = "rung"
  private const val RINGING = "ringing"
  private const val SNAP_AT = "snap_at"

  private const val REQ_FIRE = 1
  private const val REQ_SHOW = 2
  private const val KEEP_RUNG_MS = 2 * 24 * 3600_000L
  private const val LOOK_BEFORE_MS = 10 * 60_000L

  /** Sent inside the app when nothing rings any more: the ringing screen closes. */
  const val ACTION_QUIET = "app.madar.alarm.QUIET"

  private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun decode(a: JSONArray): List<Reminder> = (0 until a.length()).mapNotNull { i ->
    val o = a.optJSONObject(i) ?: return@mapNotNull null
    val title = AlarmRules.plain(o.optString("title")).take(300)
    val at = o.optLong("at")
    if (title.isEmpty() || at <= 0) null else Reminder(title, at)
  }

  private fun encode(list: List<Reminder>) = JSONArray(list.map { JSONObject().put("title", it.title).put("at", it.at) }).toString()

  private fun read(c: Context, key: String): List<Reminder> =
    prefs(c).getString(key, null)?.let { runCatching { decode(JSONArray(it)) }.getOrNull() }.orEmpty()

  /** The site has told this phone what rings (and hasn't signed out since): worth keeping fresh. */
  fun on(c: Context) = prefs(c).getLong(SNAP_AT, 0) > 0

  /** A snapshot of the site came in, over the channel or from the hidden page. */
  @Synchronized
  fun take(c: Context, snap: JSONObject) {
    val list = snap.optJSONArray("alarms") ?: return // a site from before the alarm
    val at = snap.optLong("at")
    if (at < prefs(c).getLong(SNAP_AT, 0)) return
    val first = !on(c)
    val items = decode(list)
    prefs(c).edit {
      putString(ITEMS, encode(items))
      putLong(SNAP_AT, at)
      // the day the alarm clock arrives, reminders from earlier today don't all go off at once
      if (first) putString(RUNG, encode(read(c, RUNG) + items.filter { it.at <= System.currentTimeMillis() - AlarmRules.SAME_MS }))
    }
    schedule(c)
    if (first) WidgetSync.schedule(c)
  }

  /** A reminder's push reached the phone. true: it rings (or already has), so it needs no notification. */
  @Synchronized
  fun push(c: Context, title: String, at: Long): Boolean {
    val now = System.currentTimeMillis()
    val r = Reminder(AlarmRules.plain(title), minOf(at, now))
    if (r.title.isEmpty() || now - r.at > AlarmRules.LATE_MS) return false
    if (AlarmRules.among(read(c, RUNG), r)) return true
    prefs(c).edit { putString(PUSHED, encode(read(c, PUSHED) + r)) }
    return schedule(c)
  }

  fun ringing(c: Context): List<Reminder> = read(c, RINGING)

  /** Sets (or takes away) the one exact alarm. false when the phone won't let us have one. */
  @Synchronized
  fun schedule(c: Context): Boolean {
    val now = System.currentTimeMillis()
    val next = AlarmRules.next(read(c, ITEMS) + read(c, PUSHED), read(c, RUNG), now)
    if (next == null) {
      c.getSystemService(AlarmManager::class.java)?.cancel(fireIntent(c))
      return true
    }
    // a look at the site shortly before, so one that was ticked off on another device stays quiet
    if (next - now > LOOK_BEFORE_MS + 60_000) WidgetSync.before(c, next - LOOK_BEFORE_MS)
    return setAt(c, maxOf(next, now + 500))
  }

  private fun setAt(c: Context, at: Long): Boolean {
    val am = c.getSystemService(AlarmManager::class.java) ?: return false
    return try {
      am.setAlarmClock(AlarmManager.AlarmClockInfo(at, showIntent(c)), fireIntent(c))
      Log.i(TAG, "next alarm in ${(at - System.currentTimeMillis()) / 1000}s")
      true
    } catch (e: SecurityException) {
      Log.w(TAG, "no exact alarms", e)
      false
    }
  }

  /** The phone restarted, the app was updated, the clock changed: the alarm is set again. */
  @Synchronized
  fun wake(c: Context) {
    // something was ringing when the phone went off: it goes on, from an alarm (which may start the service)
    if (ringing(c).isNotEmpty()) setAt(c, System.currentTimeMillis() + 500) else schedule(c)
  }

  /** The moment has come: what is due joins what is ringing. */
  @Synchronized
  fun fire(c: Context) {
    val now = System.currentTimeMillis()
    val rung = read(c, RUNG)
    val due = AlarmRules.due(read(c, ITEMS) + read(c, PUSHED), rung, now)
    if (due.isNotEmpty()) {
      prefs(c).edit {
        putString(RUNG, encode(rung.filter { it.at > now - KEEP_RUNG_MS } + due))
        putString(RINGING, encode(read(c, RINGING) + due))
        putString(PUSHED, encode(read(c, PUSHED).filter { !AlarmRules.among(due, it) && it.at > now - AlarmRules.LATE_MS }))
      }
    }
    val ringing = ringing(c)
    Log.i(TAG, "fire: ${due.size} due, ${ringing.size} ringing")
    if (ringing.isNotEmpty()) RingService.start(c)
    schedule(c)
  }

  /** «تأیید». */
  @Synchronized
  fun confirm(c: Context) {
    prefs(c).edit { remove(RINGING) }
    Log.i(TAG, "confirmed")
    quiet(c)
  }

  /** Signed out: nothing of the account rings. */
  @Synchronized
  fun clear(c: Context) {
    prefs(c).edit { clear() }
    c.getSystemService(AlarmManager::class.java)?.cancel(fireIntent(c))
    quiet(c)
  }

  private fun quiet(c: Context) {
    RingService.stop(c)
    c.sendBroadcast(Intent(ACTION_QUIET).setPackage(c.packageName))
  }

  private fun fireIntent(c: Context): PendingIntent = PendingIntent.getBroadcast(
    c, REQ_FIRE, Intent(c, AlarmReceiver::class.java).setAction(AlarmReceiver.FIRE),
    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
  )

  // what a tap on the phone's «next alarm» opens
  private fun showIntent(c: Context): PendingIntent = PendingIntent.getActivity(
    c, REQ_SHOW, Intent(c, WidgetOpenActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
  )
}
