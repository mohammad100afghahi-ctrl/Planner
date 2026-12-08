package app.madar.lock

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.browser.customtabs.CustomTabsSession
import app.madar.BuildConfig
import org.json.JSONObject
import kotlin.concurrent.thread

/**
 * The «قفل» page is a view of the site; this is its line to the phone. Chrome opens a
 * message channel between the page and this app (Digital Asset Links: use_as_origin) after
 * every page load. The page asks ({id, op, args}) and gets ({id, ok, data | error}).
 * Every rule still lives on the phone and every loosening is checked here, never on the page.
 */
object LockBridge {
  private const val TAG = "MadarBridge"
  private val main = Handler(Looper.getMainLooper())
  private var session: CustomTabsSession? = null
  private var app: Context? = null

  val origin: Uri get() = Uri.parse(BuildConfig.SITE_URL).buildUpon().path("").build()

  /**
   * A page finished loading in the app's tab: offer it a channel. A request of the old page still
   * waiting for the password goes with it (not on NAVIGATION_STARTED: opening madar://lock/password
   * starts a navigation too, and the sheet would find nothing to ask for).
   */
  fun loaded(context: Context, s: CustomTabsSession?) {
    LockOps.pending = null
    app = context.applicationContext
    session = s ?: return
    request(s, 5)
  }

  private fun request(s: CustomTabsSession, tries: Int) {
    // Chrome turns the request down until it has been warmed up once (see warm)
    val asked = s.requestPostMessageChannel(origin, origin, android.os.Bundle())
    Log.i(TAG, "channel requested: $asked")
    if (!asked && tries > 1) main.postDelayed({ if (session === s) request(s, tries - 1) }, 700)
  }

  /** Chrome only opens message channels for a client that has warmed it up. */
  fun warm(context: Context, browser: String?) {
    browser ?: return
    runCatching { androidx.browser.customtabs.CustomTabsClient.connectAndInitialize(context.applicationContext, browser) }
  }

  /**
   * Chrome keys a session by its id, which is the task's: after the app is opened again in the same
   * task (madar://lock, a notification) the channel can come up on an earlier launcher's callback.
   * So the channel is answered over the session whose callback reported it, whichever that is.
   */
  private var channel: CustomTabsSession? = null

  fun ready(s: CustomTabsSession?) {
    channel = s ?: session
    Log.i(TAG, "channel ready")
    // the first message hands the page its port
    send(JSONObject().put("type", "hello").put("version", BuildConfig.VERSION_CODE).put("name", BuildConfig.VERSION_NAME))
  }

  fun receive(s: CustomTabsSession?, message: String) {
    if (s != null) channel = s
    val context = app ?: return
    val req = runCatching { JSONObject(message) }.getOrNull() ?: return
    val id = req.optInt("id")
    val op = req.optString("op")
    val args = req.optJSONObject("args") ?: JSONObject()
    // password hashing takes a moment: off the main thread, answers back on it
    thread {
      val reply = runCatching { LockOps.run(context, op, args) }
        .fold({ JSONObject().put("id", id).put("ok", true).put("data", it) }, {
          Log.w(TAG, "op $op failed", it)
          JSONObject().put("id", id).put("ok", false).put("error", it.message ?: "error")
        })
      main.post { send(reply) }
    }
  }

  /** After a change the page didn't ask for over the channel (the password dialog ran it). */
  fun pushState(context: Context, done: String? = null) {
    val c = context.applicationContext
    thread {
      val state = runCatching { LockOps.state(c) }.getOrNull() ?: return@thread
      main.post { send(JSONObject().put("type", "state").put("data", state).apply { if (done != null) put("done", done) }) }
    }
  }

  /**
   * The page is up with a live channel: switch it to a view. false when there's no such page. Only a
   * channel that reported ready in this process counts: a session on a dead process's id still
   * delivers to the page, but nothing comes back.
   */
  fun show(view: String): Boolean {
    val r = channel?.postMessage(JSONObject().put("type", "open").put("view", view).toString(), null)
    Log.i(TAG, "show $view: $r")
    return r == 0
  }

  /**
   * One Binder call carries at most about 1 MB and a String goes over as UTF-16, so a long message
   * (the app list with its icons, on a phone with hundreds of apps) goes in pieces that the page puts
   * back together: {type:"part", part, i, n, data}. JSON escaping («/» → «\/») can double a piece.
   */
  private const val PIECE = 50_000
  private var parts = 0

  fun send(o: JSONObject) {
    val s = o.toString()
    if (s.length <= PIECE) {
      if (post(s)) return
    } else {
      val id = ++parts
      val cut = pieces(s)
      val sent = cut.withIndex().all { (i, p) ->
        post(JSONObject().put("type", "part").put("part", id).put("i", i).put("n", cut.size).put("data", p).toString())
      }
      if (sent) return
    }
    // didn't get through: an answer still says so, or the page would take the line for dead
    if (o.has("id") && o.optBoolean("ok")) send(JSONObject().put("id", o.getInt("id")).put("ok", false).put("error", "جواب گوشی به صفحه نرسید"))
  }

  private fun post(s: String): Boolean {
    val r = (channel ?: session)?.postMessage(s, null)
    if (r != 0) Log.w(TAG, "postMessage result $r (${s.length} chars)")
    return r == 0
  }

  /** Never between the two halves of a surrogate pair (an emoji in an app's name). */
  private fun pieces(s: String): List<String> {
    val out = ArrayList<String>()
    var at = 0
    while (at < s.length) {
      var end = minOf(s.length, at + PIECE)
      if (end < s.length && Character.isHighSurrogate(s[end - 1])) end--
      out += s.substring(at, end)
      at = end
    }
    return out
  }
}
