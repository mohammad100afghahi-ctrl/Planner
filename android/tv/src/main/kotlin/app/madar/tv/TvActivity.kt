package app.madar.tv

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.speech.RecognizerIntent
import android.util.Log
import android.view.KeyEvent
import android.view.WindowManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.window.OnBackInvokedDispatcher
import androidx.core.content.edit

/**
 * The whole app: the site in a full-screen WebView. The site sees "MadarTV/<code>"
 * in the user agent and draws its TV dashboard (ui-tv.js) instead of the phone or
 * desktop layout, so every change to the dashboard reaches the TV without a new APK.
 *
 * The screen never sleeps while this is on top (FLAG_KEEP_SCREEN_ON keeps the
 * screensaver and the display timeout away). Google TV's "Energy saver", which
 * turns the display off after hours without a key press, ignores that flag by
 * design; it can only be set to its longest / "Never" in the TV's settings.
 */
class TvActivity : Activity() {

  private lateinit var web: WebView
  private val main = Handler(Looper.getMainLooper())
  private var offline = false
  private var heard: ((String, String) -> Unit)? = null

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    val background = getColor(R.color.background)
    web = WebView(this).apply {
      setBackgroundColor(background)
      settings.javaScriptEnabled = true
      settings.domStorageEnabled = true // the sign-in and the on-device copy of the data live in localStorage / IndexedDB
      settings.userAgentString = "${settings.userAgentString} MadarTV/${BuildConfig.VERSION_CODE}"
      webViewClient = Client()
      isFocusable = true
      isFocusableInTouchMode = true
    }
    setContentView(web)
    web.requestFocus()
    // before the first page: the site's MadarTV object is put on each page as it starts
    TvBridge(this).install(web)
    if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) web.loadUrl(BuildConfig.SITE_URL)
    StayService.start(this)
    askOverlayOnce()
    // Back first closes what the page has open (its tvBack); on the dashboard مدار goes behind
    // the home screen instead of closing
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { back() }
    }
  }

  private fun back() {
    if (offline) return run { moveTaskToBack(true) }
    web.evaluateJavascript("typeof tvBack === 'function' && tvBack() === true") { handled ->
      if (handled != "true") moveTaskToBack(true)
    }
  }

  /** Speech to text in Persian, through the TV's own recognizer (Google's on Google TV). */
  fun canListen() = speech().resolveActivity(packageManager) != null

  private fun speech() = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
    .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "fa-IR")
    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "fa-IR")
    .putExtra(RecognizerIntent.EXTRA_PROMPT, getString(R.string.voice_prompt))
    .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)

  /**
   * [onHeard] gets the words, or "" and why not: cancel / none / unavailable / denied (no microphone
   * permission) / network / failed. Google TV's voice input records for the app that asks, so the
   * first time the TV asks the user to allow the microphone (once, with the remote).
   */
  fun listen(onHeard: (String, String) -> Unit) = main.post {
    heard?.invoke("", "cancel")
    heard = onHeard
    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) recognize()
    else requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), MIC)
  }

  private fun recognize() {
    if (runCatching { startActivityForResult(speech(), VOICE) }.isFailure) done("", "unavailable")
  }

  private fun done(text: String, error: String) {
    val cb = heard ?: return
    heard = null
    cb(text, error)
  }

  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    if (requestCode != MIC) return
    if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) recognize() else done("", "denied")
  }

  @Deprecated("Deprecated in Java")
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    if (requestCode != VOICE) return
    val text = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull().orEmpty().trim()
    Log.i(TAG, "voice result $resultCode, ${text.length} chars")
    done(text, when (resultCode) {
      RESULT_OK -> if (text.isEmpty()) "none" else ""
      RecognizerIntent.RESULT_NO_MATCH -> "none"
      RecognizerIntent.RESULT_NETWORK_ERROR, RecognizerIntent.RESULT_SERVER_ERROR -> "network"
      RecognizerIntent.RESULT_AUDIO_ERROR, RecognizerIntent.RESULT_CLIENT_ERROR -> "failed"
      else -> "cancel"
    })
  }

  override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)
    web.saveState(outState)
  }

  override fun onStart() {
    super.onStart()
    onScreen = true
  }

  override fun onStop() {
    super.onStop()
    onScreen = false
  }

  override fun onResume() {
    super.onResume()
    web.onResume()
    web.resumeTimers()
  }

  override fun onPause() {
    super.onPause()
    web.onPause()
  }

  override fun onDestroy() {
    main.removeCallbacksAndMessages(null)
    web.destroy()
    super.onDestroy()
  }

  @Deprecated("Deprecated in Java")
  override fun onBackPressed() = back()

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    // the remote's search / microphone key: add a task by voice (when the remote sends it to apps at all)
    if (event.keyCode == KeyEvent.KEYCODE_SEARCH) {
      if (event.action == KeyEvent.ACTION_UP && !offline) web.evaluateJavascript("typeof tvVoiceStart === 'function' && tvVoiceStart()", null)
      return true
    }
    // the remote's OK button is Enter for the page (a ticked task is a click on its button)
    if (event.keyCode == KeyEvent.KEYCODE_DPAD_CENTER || event.keyCode == KeyEvent.KEYCODE_NUMPAD_ENTER) {
      return web.dispatchKeyEvent(KeyEvent(event.downTime, event.eventTime, event.action, KeyEvent.KEYCODE_ENTER, event.repeatCount, event.metaState))
    }
    return super.dispatchKeyEvent(event)
  }

  /** "Display over other apps" is what lets StayService bring مدار back when the TV wakes up. */
  private fun askOverlayOnce() {
    if (Settings.canDrawOverlays(this)) return
    val prefs = getSharedPreferences("tv", MODE_PRIVATE)
    if (prefs.getBoolean("overlay_asked", false)) return
    val settings = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName"))
    // many TVs have no such page; there it's granted once over adb (see PROJECT_CONTEXT.md)
    if (settings.resolveActivity(packageManager) == null) return
    prefs.edit { putBoolean("overlay_asked", true) }
    AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
      .setTitle(R.string.overlay_title)
      .setMessage(R.string.overlay_text)
      .setPositiveButton(R.string.overlay_go) { _, _ -> runCatching { startActivity(settings) } }
      .setNegativeButton(R.string.overlay_later, null)
      .show()
  }

  private fun showOffline() {
    offline = true
    val text = getString(R.string.offline_text)
    web.loadDataWithBaseURL(
      null,
      """<!doctype html><html dir="rtl"><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;
        background:#131316;color:#94a3b8;font:600 18px sans-serif">$text</body></html>""",
      "text/html", "utf-8", null,
    )
    main.removeCallbacksAndMessages(null)
    main.postDelayed({ offline = false; web.loadUrl(BuildConfig.SITE_URL) }, RETRY_MS)
  }

  private inner class Client : WebViewClient() {
    // only the site itself opens here; a TV has nowhere else to send a link
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
      !request.url.toString().startsWith(BuildConfig.SITE_URL)

    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
      // the service worker serves the site offline once it has been opened; this is the very first open
      if (request.isForMainFrame && !offline) {
        Log.w(TAG, "load failed: ${error.errorCode} ${error.description}")
        showOffline()
      }
    }

    // a WebView renderer that crashed or was killed for memory: start over with a fresh page
    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
      Log.w(TAG, "renderer gone (crash=${detail.didCrash()})")
      recreate()
      return true
    }
  }

  companion object {
    private const val TAG = "MadarTv"
    private const val RETRY_MS = 15_000L
    private const val VOICE = 7
    private const val MIC = 8

    /** StayService only brings the app back when it isn't already on screen. */
    @Volatile var onScreen = false
      private set

    fun open(context: android.content.Context) {
      context.startActivity(
        Intent(context, TvActivity::class.java)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
      )
    }
  }
}
