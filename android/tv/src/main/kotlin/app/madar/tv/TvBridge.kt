package app.madar.tv

import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Base64
import android.util.Log
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import app.madar.tv.lock.Fa
import app.madar.tv.lock.Password
import app.madar.tv.lock.TvClock
import app.madar.tv.lock.TvEnglish
import app.madar.tv.lock.TvLock
import app.madar.tv.lock.TvLockService
import app.madar.tv.lock.plainName
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream

/**
 * The site's way to the app (ui-tv.js tvCall): a `MadarTV` object that only pages from the site's
 * own address get (an origin rule, so no other page or frame can talk to it). Messages are JSON
 * {id, op, args}; the answer is {id, ok} or {id, error}, and the app's own news is {event}.
 *  - sync: the reminders for the cards over other apps, guest mode and the line for the nudge (Reminders),
 *    and the night hours the screen may sleep (Night)
 *  - voice: speech to text, in Persian (TvActivity.listen), its words so far as the event «voice»; voice.stop
 *  - lock.*: the TV's lock (TvLock). What loosens it never comes from the page: the page asks,
 *    the app's own password dialog says what would open, and only then is it saved ({needPassword}
 *    now, the event «lock» once it's done or cancelled).
 */
class TvBridge(private val activity: TvActivity) : WebViewCompat.WebMessageListener {

  private val main = Handler(Looper.getMainLooper())
  private var proxy: JavaScriptReplyProxy? = null

  fun install(web: WebView) {
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
      Log.w(TAG, "this WebView has no message listener: no bridge")
      return
    }
    val site = Uri.parse(BuildConfig.SITE_URL)
    val origin = "${site.scheme}://${site.host}" + if (site.port > 0) ":${site.port}" else ""
    WebViewCompat.addWebMessageListener(web, "MadarTV", setOf(origin), this)
  }

  override fun onPostMessage(view: WebView, message: WebMessageCompat, sourceOrigin: Uri, isMainFrame: Boolean, replyProxy: JavaScriptReplyProxy) {
    if (!isMainFrame) return
    proxy = replyProxy
    val m = runCatching { JSONObject(message.data.orEmpty()) }.getOrNull() ?: return
    val id = m.optInt("id")
    val args = m.optJSONObject("args") ?: JSONObject()
    runCatching { handle(m.optString("op"), args) { reply(id, it) } }.onFailure {
      Log.w(TAG, "op ${m.optString("op")} failed", it)
      send(JSONObject().put("id", id).put("error", it.message ?: "error"))
    }
  }

  private fun reply(id: Int, ok: JSONObject) = send(JSONObject().put("id", id).put("ok", ok))

  fun event(name: String, data: JSONObject = JSONObject()) = send(data.put("event", name))

  private fun send(o: JSONObject) {
    main.post { runCatching { proxy?.postMessage(o.toString()) } }
  }

  private fun handle(op: String, a: JSONObject, done: (JSONObject) -> Unit) {
    when (op) {
      "hello" -> done(JSONObject().put("version", BuildConfig.VERSION_CODE).put("voice", activity.canListen()).put("record", true).put("lock", true).put("english", true).put("sleep", true))
      "sync" -> {
        Reminders.save(activity, a.optJSONArray("items") ?: JSONArray(), a.optLong("guestUntil"), a.optString("next"))
        if (a.has("sleepFrom")) Night.save(activity, a.optInt("sleepFrom", -1), a.optInt("sleepTo", -1))
        done(JSONObject())
      }
      "voice" -> activity.listen({ text, error -> done(JSONObject().put("text", text).put("error", error)) }) { words ->
        event("voice", JSONObject().put("text", words))
      }
      "voice.stop" -> { activity.stopListening(); done(JSONObject()) }
      // the page's microphone (ui-tv.js tvVoiceStart): the TV records, Google writes it down (transcribe)
      "record" -> activity.record({ done(it) }) { words -> event("voice", JSONObject().put("text", words)) }
      "voice.finish" -> { activity.finishRecording(); done(JSONObject()) }
      // «اول انگلیسی»: today's timer minutes from the dashboard, and on / off from the lock page (off is a loosening)
      "english" -> {
        TvEnglish.report(activity, a.optString("day"), a.optInt("doneMin").coerceIn(0, 24 * 60), goal(a), rest(a))
        done(JSONObject())
      }
      "lock.english" -> main.post {
        if (a.optBoolean("on")) {
          TvEnglish.on(activity, goal(a), rest(a))
          return@post done(lockState())
        }
        if (!TvEnglish.load(activity).on || !TvLock.guarded(activity)) {
          TvEnglish.off(activity)
          return@post done(lockState())
        }
        done(JSONObject().put("needPassword", true))
        Password.ask(activity, activity.getString(R.string.pw_what_english_off)) { TvEnglish.off(activity); event("lock") }
      }
      "lock.state" -> done(lockState())
      "lock.apps" -> Thread { runCatching { done(JSONObject().put("apps", apps())) }.onFailure { done(JSONObject().put("apps", JSONArray())) } }.start()
      "lock.set" -> main.post { set(a, done) }
      "lock.close" -> { TvLock.setOpenUntil(activity, 0); done(lockState()) }
      "lock.password" -> main.post { Password.set(activity) { event("lock") }; done(JSONObject()) }
      "lock.unpassword" -> main.post {
        Password.ask(activity, activity.getString(R.string.pw_what_clear)) { TvLock.clearPassword(activity); event("lock") }
        done(JSONObject())
      }
      "lock.lost" -> main.post { Password.lost(activity) { event("lock") }; done(JSONObject()) }
      "lock.settings" -> main.post { done(JSONObject().put("opened", openA11ySettings())) }
      else -> throw IllegalArgumentException("unknown op $op")
    }
  }

  /**
   * The TV's accessibility screen, where «قفل مدار» is turned on. Not by a bare startActivity:
   * Android TV ships placeholder screens (com.android.tv.frameworkpackagestubs) that answer the
   * settings actions at the lowest priority and only say «no app can perform this action», and on a
   * TV whose settings app doesn't take ACCESSIBILITY_SETTINGS (a TCL on Android 11, 2026-12-07) the
   * placeholder is all there is. So: a real screen that answers it, then the TV settings app's own
   * accessibility page by name, then the settings app's front page with a card saying where to go.
   * "a11y", "settings", or "" when nothing opened (the page says so).
   */
  private fun openA11ySettings(): String {
    if (launch(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))) return "a11y"
    if (TV_A11Y_PAGES.any { launch(Intent().setClassName(TV_SETTINGS, it)) }) return "a11y"
    val front = activity.packageManager.getLeanbackLaunchIntentForPackage(TV_SETTINGS)
    if (!launch(Intent(Settings.ACTION_SETTINGS)) && (front == null || !launch(front))) return ""
    TvCard.show(
      activity, activity.getString(R.string.card_settings), activity.getString(R.string.card_settings_title),
      activity.getString(R.string.card_settings_sub), R.drawable.lock_glyph_lock, 30_000,
    )
    return "settings"
  }

  /**
   * Opens [intent] in a screen that really does it: by name, never a placeholder, never the chooser,
   * and only the TV's own (system) apps — an installed app that claims to be the settings would
   * otherwise get opened without the chooser, as if it were.
   */
  private fun launch(intent: Intent): Boolean {
    val pm = activity.packageManager
    val targets = intent.component
      ?.let { listOfNotNull(runCatching { pm.getActivityInfo(it, 0) }.getOrNull()) }
      ?: pm.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY).map { it.activityInfo }
    return targets.any { a ->
      a.exported && (a.applicationInfo.flags and (ApplicationInfo.FLAG_SYSTEM or ApplicationInfo.FLAG_UPDATED_SYSTEM_APP)) != 0 &&
        !a.packageName.endsWith("frameworkpackagestubs") && "Stub" !in a.name &&
        (a.permission == null || activity.checkSelfPermission(a.permission) == PackageManager.PERMISSION_GRANTED) &&
        runCatching { activity.startActivity(Intent(intent).setClassName(a.packageName, a.name).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess
    }
  }

  private fun lockState(): JSONObject {
    val c = activity
    val s = TvLock.settings(c)
    val labels = installed().associate { it.first to it.second }
    return JSONObject()
      .put("service", TvLockService.enabled(c)).put("running", TvLockService.running)
      .put("password", TvLock.hasPassword(c)).put("waitMs", TvLock.waitMs(c)).put("resetAt", TvLock.resetAt(c))
      .put("now", TvClock.now(c)).put("openUntil", TvLock.openUntil(c))
      .put("apps", JSONArray(s.apps.map { JSONObject().put("pkg", it).put("label", labels[it] ?: it) }))
      .put("limitMin", s.limitMin).put("nudgeMin", s.nudgeMin).put("from", s.from).put("to", s.to)
      .put("usedMin", TvLock.usedMs(c) / 60_000)
      .put("english", TvEnglish.info(c))
  }

  private fun goal(a: JSONObject) = a.optInt("goal").takeIf { it in 1..180 } ?: throw IllegalArgumentException("bad goal")

  private fun rest(a: JSONObject) = a.optInt("rest", -1).takeIf { it in 0..6 } ?: throw IllegalArgumentException("bad rest day")

  /** The page asks for a change; the app decides whether it needs the password and words the question. */
  private fun set(a: JSONObject, done: (JSONObject) -> Unit) {
    val c = activity
    val old = TvLock.settings(c)
    val known = installed().map { it.first }.toSet()
    val apps = a.optJSONArray("apps")?.let { arr -> (0 until arr.length()).map { arr.getString(it) }.filter { it in known || it in old.apps }.toSet() } ?: old.apps
    fun minutes(key: String, now: Int, range: IntRange) = if (a.has(key)) a.getInt(key).takeIf { it in range } ?: now else now
    val hours = a.has("from") || a.has("to")
    val n = TvLock.Settings(
      apps, minutes("limitMin", old.limitMin, 0..24 * 60), minutes("nudgeMin", old.nudgeMin, 0..24 * 60),
      if (hours) a.optInt("from", -1).takeIf { it in -1..1439 } ?: -1 else old.from,
      if (hours) a.optInt("to", -1).takeIf { it in -1..1439 } ?: -1 else old.to,
    )
    if (!old.loosenedBy(n) || !TvLock.guarded(c)) {
      TvLock.save(c, n)
      return done(lockState())
    }
    done(JSONObject().put("needPassword", true))
    Password.ask(c, describe(old, n)) { TvLock.save(c, n); event("lock") }
  }

  /** Exactly what the change lets through, for the password dialog. */
  private fun describe(o: TvLock.Settings, n: TvLock.Settings): String {
    val labels = installed().associate { it.first to it.second }
    val parts = ArrayList<String>()
    val gone = o.apps.filter { it !in n.apps }
    if (gone.isNotEmpty()) parts += activity.getString(R.string.pw_what_apps, gone.joinToString("، ") { plainName(labels[it] ?: it) })
    if (o.limitMin > 0 && (n.limitMin == 0 || n.limitMin > o.limitMin)) {
      parts += if (n.limitMin == 0) activity.getString(R.string.pw_what_no_limit)
      else activity.getString(R.string.pw_what_limit, Fa.length(o.limitMin * 60_000L), Fa.length(n.limitMin * 60_000L))
    }
    if (o.hasHours && (0 until 1440).any { o.inHours(it) && !n.inHours(it) }) {
      parts += if (!n.hasHours) activity.getString(R.string.pw_what_no_hours)
      else activity.getString(R.string.pw_what_hours, Fa.clock(n.from), Fa.clock(n.to))
    }
    return parts.joinToString(" و ")
  }

  /** The apps on this TV that open from its home screen (not مدار itself): package and name. */
  private fun installed(): List<Pair<String, String>> {
    val pm = activity.packageManager
    val seen = LinkedHashMap<String, String>()
    for (category in listOf(Intent.CATEGORY_LEANBACK_LAUNCHER, Intent.CATEGORY_LAUNCHER)) {
      pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(category), PackageManager.MATCH_ALL).forEach {
        val pkg = it.activityInfo.packageName
        if (pkg != activity.packageName && pkg !in seen) seen[pkg] = it.loadLabel(pm).toString()
      }
    }
    return seen.entries.map { it.key to it.value }.sortedBy { it.second.lowercase() }
  }

  private fun apps(): JSONArray {
    val pm = activity.packageManager
    val px = (48 * activity.resources.displayMetrics.density).toInt()
    return JSONArray(installed().map { (pkg, label) ->
      val icon = runCatching {
        val d = pm.getApplicationIcon(pkg)
        val b = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
        d.setBounds(0, 0, px, px)
        d.draw(Canvas(b))
        val out = ByteArrayOutputStream()
        b.compress(Bitmap.CompressFormat.PNG, 100, out)
        "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
      }.getOrDefault("")
      JSONObject().put("pkg", pkg).put("label", label).put("icon", icon)
    })
  }

  private companion object {
    const val TAG = "MadarTv"
    const val TV_SETTINGS = "com.android.tv.settings"
    /** its accessibility page: the name on Android 12+ Google TV, then the older one */
    val TV_A11Y_PAGES = listOf(
      "com.android.tv.settings.oemlink.AccessibilitySettingsActivity",
      "com.android.tv.settings.accessibility.AccessibilityActivity",
    )
  }
}
