package app.madar.widget

import android.annotation.SuppressLint
import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import app.madar.BuildConfig
import app.madar.alarm.Alarms
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import kotlin.coroutines.resume

/**
 * The site, run unseen in a WebView of this app, for the widgets when the app is closed (ui-widget.js,
 * IN_WIDGET_APP). It signs in with a session of its own, does what was done on the widgets with the
 * site's own code, hands back a snapshot and is gone. Nothing is drawn. One at a time: two pages on
 * the same session would each refresh its token and push the other out.
 *
 * The page talks over "MadarWidget" ({id, op, args} → {id, ok} | {id, error}), offered to the site's
 * origin only, and the WebView goes nowhere else.
 */
object WidgetPage {
  private const val TAG = "MadarWidget"
  private const val TIMEOUT_MS = 60_000L
  private val one = Mutex()
  private val main = Handler(Looper.getMainLooper())

  private val site: Uri get() = Uri.parse(BuildConfig.WIDGET_URL)
  private val origin: String get() = site.let { "${it.scheme}://${it.host}" + if (it.port > 0) ":${it.port}" else "" }
  private fun sameSite(u: Uri) = u.scheme == site.scheme && u.host == site.host && u.port == site.port

  /** true when the page handed back a snapshot. */
  suspend fun run(c: Context): Boolean = one.withLock {
    withContext(Dispatchers.Main) {
      withTimeoutOrNull(TIMEOUT_MS) { load(c.applicationContext) } ?: run {
        Log.w(TAG, "page timed out")
        false
      }
    }
  }

  @SuppressLint("SetJavaScriptEnabled")
  private suspend fun load(c: Context): Boolean = suspendCancellableCoroutine { cont ->
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
      Log.w(TAG, "WebView too old for the widgets' page")
      cont.resume(false)
      return@suspendCancellableCoroutine
    }
    val web = runCatching { WebView(c) }.getOrElse {
      Log.w(TAG, "no WebView", it)
      cont.resume(false)
      return@suspendCancellableCoroutine
    }
    var over = false
    fun close() {
      web.stopLoading()
      web.destroy()
    }
    fun finish(ok: Boolean) {
      if (over) return
      over = true
      main.postDelayed({ close() }, 400) // the last answer reaches the page first
      if (cont.isActive) cont.resume(ok)
    }
    cont.invokeOnCancellation { main.post { if (!over) { over = true; close() } } }

    web.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      allowFileAccess = false
      allowContentAccess = false
      userAgentString = "$userAgentString MadarWidget/${BuildConfig.VERSION_CODE}"
    }
    web.webViewClient = object : WebViewClient() {
      override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = !sameSite(request.url)
    }

    // what the page was given, so only that is taken off the list when it says it's done
    var given = emptyMap<String, Long>()
    WebViewCompat.addWebMessageListener(web, "MadarWidget", setOf(origin)) { _, message, source, isMainFrame, reply ->
      if (!isMainFrame || over || source.toString().trimEnd('/') != origin) return@addWebMessageListener
      val req = runCatching { JSONObject(message.data ?: "") }.getOrNull() ?: return@addWebMessageListener
      val id = req.optInt("id")
      val op = req.optString("op")
      val args = req.optJSONObject("args") ?: JSONObject()
      val ok: JSONObject? = when (op) {
        "token" -> JSONObject().apply { WidgetStore.takeToken(c)?.let { put("token_hash", it) } }
        "job" -> {
          val ticks = WidgetStore.ticks(c)
          given = ticks.associate { it.id to it.at }
          JSONObject()
            .put("ticks", JSONArray(ticks.map { JSONObject().put("id", it.id).put("done", it.done) }))
            .put("adds", JSONArray(WidgetStore.adds(c).map { JSONObject().put("id", it.id).put("text", it.text) }))
        }
        "snapshot" -> {
          args.optJSONObject("snap")?.let { WidgetStore.putSnap(c, it); Alarms.take(c, it) }
          val handled = args.optJSONObject("handled") ?: JSONObject()
          WidgetStore.handled(c, strings(handled.optJSONArray("ticks")).let { ids -> given.filterKeys { it in ids } }, strings(handled.optJSONArray("adds")))
          WidgetStore.setSession(c, WidgetStore.Session.OK)
          JSONObject()
        }
        "signed-out" -> {
          WidgetStore.setSession(c, WidgetStore.Session.OUT)
          JSONObject()
        }
        else -> null
      }
      Log.i(TAG, "page: $op")
      reply.postMessage((if (ok != null) JSONObject().put("id", id).put("ok", ok) else JSONObject().put("id", id).put("error", "unknown op")).toString())
      when (op) {
        "snapshot" -> finish(true)
        "signed-out" -> finish(false)
      }
    }
    web.loadUrl(BuildConfig.WIDGET_URL)
  }

  private fun strings(a: JSONArray?): Set<String> = a?.let { (0 until it.length()).map { i -> it.optString(i) }.toSet() }.orEmpty()

  /** Signed out in the app: the hidden page's session goes too (it's the only WebView this app has). */
  fun forget() = main.post {
    runCatching {
      WebStorage.getInstance().deleteAllData()
      CookieManager.getInstance().removeAllCookies(null)
    }
  }
}
