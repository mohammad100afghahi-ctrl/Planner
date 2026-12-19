package app.madar.tv

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Log
import android.graphics.Bitmap
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.util.Base64
import android.view.KeyEvent
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.window.OnBackInvokedDispatcher
import androidx.core.content.edit
import app.madar.tv.lock.Panel
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import kotlin.math.abs
import kotlin.math.sqrt

/**
 * The whole app: the site in a full-screen WebView. The site sees "MadarTV/<code>"
 * in the user agent and draws its TV dashboard (ui-tv.js) instead of the phone or
 * desktop layout, so every change to the dashboard reaches the TV without a new APK.
 *
 * The screen never sleeps while this is on top (FLAG_KEEP_SCREEN_ON keeps the
 * screensaver and the display timeout away). Google TV's "Energy saver", which
 * turns the display off after hours without a key press, ignores that flag by
 * design; it can only be set to its longest / "Never" in the TV's settings.
 * Inside the night hours the user set (Night) the flag is let go, so the TV sleeps.
 */
class TvActivity : Activity() {

  private lateinit var web: WebView
  private lateinit var root: FrameLayout
  private val main = Handler(Looper.getMainLooper())
  private var offline = false
  private var failed = false // the page now loading didn't come
  private var offlineView: OfflineView? = null
  private val retry = Runnable { web.loadUrl(BuildConfig.SITE_URL) }
  private var heard: ((String, String) -> Unit)? = null
  private var partial: ((String) -> Unit)? = null
  private var recognizer: SpeechRecognizer? = null
  private var got: ((JSONObject) -> Unit)? = null // record(): the page's answer
  private var recorder: Thread? = null
  @Volatile private var recEnd = REC_GOING
  private var lastKeyAt = 0L // the last OK (or search) on the remote: the microphone starts only right after one, once
  private val night = Night.Watch(this) // «خاموشی شب»: no holding the screen on in the night hours

  // the longest one listening goes: then it has to finish with what it heard, and if it can't, it's given up
  private val finish = Runnable { recognizer?.stopListening(); main.postDelayed(giveUp, GIVE_UP_MS) }
  private val giveUp = Runnable { recognizer?.let { it.cancel(); done("", "network") } }

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    wakeIfAsked(intent)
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
    root = FrameLayout(this).apply {
      addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    }
    setContentView(root)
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

  /**
   * Speech to text in Persian, from the TV's own speech recognition service (Google's on Google TV),
   * asked directly: its «speech input» window (RecognizerIntent) refuses other apps on Android 11 TVs
   * («call for recognition service without RECORD_AUDIO permissions», with the asking app's own
   * permission granted). The page shows its own «listening» window, with [onPartial] as words come.
   */
  fun canListen() = SpeechRecognizer.isRecognitionAvailable(this)

  private fun speech() = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
    .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "fa-IR")
    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "fa-IR")
    .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
    .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
    .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, packageName)

  /**
   * [onHeard] gets the words, or "" and why not: cancel / none / unavailable / denied (no microphone
   * permission) / network / language / failed. Only right after a key on the remote (the microphone
   * button or the search key): the page alone can't start the microphone. The first time, the TV asks
   * the user to allow the microphone (once, with the remote).
   */
  fun listen(onHeard: (String, String) -> Unit, onPartial: (String) -> Unit) = main.post {
    val pressed = SystemClock.uptimeMillis() - lastKeyAt <= PRESS_MS
    if (!pressed || recognizer != null || Reminders.guest(this)) return@post onHeard("", "cancel")
    lastKeyAt = 0L // one press, one listening
    heard?.invoke("", "cancel")
    heard = onHeard
    partial = onPartial
    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) recognize()
    else requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), MIC)
  }

  /** The page's «لغو» (or Back): the answer is "cancel". */
  fun stopListening() = main.post {
    if (recorder != null) { recEnd = REC_CANCEL; return@post }
    recognizer?.cancel()
    done("", "cancel")
  }

  /**
   * The same press, but the TV only records: the page sends the sound to Google's transcription
   * (supabase/functions/transcribe), which knows Persian far better than the TV's recognizer.
   * [onDone] gets {audio: base64 WAV, 16 kHz mono} — or, when the microphone gives nothing but digital
   * silence (a remote whose microphone only the system's recognizer can open), the recognizer's own
   * {text} after all — or {error}: cancel / none / denied / unavailable / failed (+ the recognizer's).
   * Recording ends by itself after a pause once something was said, or on the page's «تموم شد» ([finishRecording]).
   */
  fun record(onDone: (JSONObject) -> Unit, onPartial: (String) -> Unit) = main.post {
    val pressed = SystemClock.uptimeMillis() - lastKeyAt <= PRESS_MS
    if (!pressed || recorder != null || recognizer != null || Reminders.guest(this)) return@post onDone(JSONObject().put("error", "cancel"))
    lastKeyAt = 0L // one press, one recording
    got?.invoke(JSONObject().put("error", "cancel"))
    got = onDone
    partial = onPartial
    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) startRecording()
    else requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), MIC)
  }

  /** «تموم شد»: what was said so far goes, without waiting for the pause. */
  fun finishRecording() { if (recorder != null) recEnd = REC_FINISH }

  @SuppressLint("MissingPermission") // asked in record()
  private fun startRecording() {
    val min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    if (min <= 0) return recDone(JSONObject().put("error", "unavailable"))
    val ar = runCatching {
      AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(min, RATE))
    }.getOrNull()
    if (ar == null || ar.state != AudioRecord.STATE_INITIALIZED) {
      ar?.release()
      return recDone(JSONObject().put("error", "unavailable"))
    }
    recEnd = REC_GOING
    recorder = Thread({ capture(ar) }, "madar-record").also { it.start() }
  }

  /**
   * On its own thread, 100 ms at a time. «Said something» = louder than three times the room's own
   * level (the first 300 ms) and than a floor; after that, 1.2 s quieter than that ends it. Nothing
   * said in 7 s, or 15 s in all, ends it too.
   */
  private fun capture(ar: AudioRecord) {
    val pcm = ByteArrayOutputStream()
    val chunk = ShortArray(RATE / 10)
    val bytes = ByteArray(chunk.size * 2)
    var ms = 0
    var peakAll = 0
    var room = Double.MAX_VALUE
    var spoke = false
    var quietMs = 0
    var failed = false
    try {
      ar.startRecording()
      while (recEnd == REC_GOING && ms < RECORD_MS) {
        val n = ar.read(chunk, 0, chunk.size)
        if (n <= 0) { failed = true; break }
        var sum = 0.0
        var peak = 0
        for (i in 0 until n) {
          val v = chunk[i].toInt()
          sum += v.toDouble() * v
          peak = maxOf(peak, abs(v))
          bytes[2 * i] = (v and 0xff).toByte()
          bytes[2 * i + 1] = ((v shr 8) and 0xff).toByte()
        }
        pcm.write(bytes, 0, n * 2)
        ms += n * 1000 / RATE
        peakAll = maxOf(peakAll, peak)
        val rms = sqrt(sum / n)
        if (ms <= 300) room = minOf(room, rms)
        val loud = rms > maxOf(room * 3, SPEECH_RMS)
        if (loud) { spoke = true; quietMs = 0 } else if (spoke) quietMs += n * 1000 / RATE
        if (spoke && quietMs >= PAUSE_MS) break
        if (!spoke && ms >= NOTHING_MS) break
        if (ms >= 1500 && peakAll < SILENT_PEAK) break // no microphone behind it at all
      }
    } catch (e: Exception) {
      Log.w(TAG, "record failed", e)
      failed = true
    } finally {
      runCatching { ar.stop() }
      ar.release()
    }
    val end = recEnd
    val audio = if (spoke || peakAll >= HEARD_PEAK || (end == REC_FINISH && ms >= 700)) wav(pcm.toByteArray()) else null
    Log.i(TAG, "record: ${ms}ms, peak $peakAll, spoke=$spoke, end=$end")
    main.post {
      recorder = null
      when {
        end == REC_CANCEL -> recDone(JSONObject().put("error", "cancel"))
        failed && audio == null -> recDone(JSONObject().put("error", "failed"))
        peakAll < SILENT_PEAK && end == REC_GOING -> {
          // digital silence: this microphone is the system recognizer's only (some voice remotes); ask it instead
          heard = { text, error -> recDone(JSONObject().put("text", text).put("error", error)) }
          recognize()
        }
        audio != null -> recDone(JSONObject().put("audio", Base64.encodeToString(audio, Base64.NO_WRAP)))
        else -> recDone(JSONObject().put("error", "none"))
      }
    }
  }

  private fun recDone(answer: JSONObject) {
    partial = null
    val cb = got ?: return
    got = null
    cb(answer)
  }

  /** 16-bit mono PCM at [RATE] in a WAV file: what Google's transcription takes as audio/wav. */
  private fun wav(pcm: ByteArray): ByteArray {
    val out = ByteArrayOutputStream(44 + pcm.size)
    fun int(v: Int) { out.write(v and 0xff); out.write((v shr 8) and 0xff); out.write((v shr 16) and 0xff); out.write((v shr 24) and 0xff) }
    fun short(v: Int) { out.write(v and 0xff); out.write((v shr 8) and 0xff) }
    out.write("RIFF".toByteArray()); int(36 + pcm.size); out.write("WAVE".toByteArray())
    out.write("fmt ".toByteArray()); int(16); short(1); short(1); int(RATE); int(RATE * 2); short(2); short(16)
    out.write("data".toByteArray()); int(pcm.size); out.write(pcm)
    return out.toByteArray()
  }

  private fun recognize() {
    if (!SpeechRecognizer.isRecognitionAvailable(this)) return done("", "unavailable")
    val r = runCatching { SpeechRecognizer.createSpeechRecognizer(this) }.getOrNull() ?: return done("", "unavailable")
    recognizer = r
    r.setRecognitionListener(object : RecognitionListener {
      private fun first(b: Bundle?) = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty().trim()
      override fun onResults(results: Bundle?) {
        val text = first(results)
        Log.i(TAG, "voice: ${text.length} chars")
        done(text, if (text.isEmpty()) "none" else "")
      }
      override fun onPartialResults(partialResults: Bundle?) {
        first(partialResults).takeIf { it.isNotEmpty() }?.let { partial?.invoke(it) }
      }
      override fun onError(error: Int) {
        Log.i(TAG, "voice error $error")
        done("", when (error) {
          SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "none"
          SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT, SpeechRecognizer.ERROR_SERVER -> "network"
          SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "denied"
          LANGUAGE_NOT_SUPPORTED, LANGUAGE_UNAVAILABLE -> "language"
          else -> "failed"
        })
      }
      override fun onReadyForSpeech(params: Bundle?) { Log.i(TAG, "voice: listening") }
      override fun onBeginningOfSpeech() = Unit
      override fun onRmsChanged(rmsdB: Float) = Unit
      override fun onBufferReceived(buffer: ByteArray?) = Unit
      override fun onEndOfSpeech() = Unit
      override fun onEvent(eventType: Int, params: Bundle?) = Unit
    })
    runCatching { r.startListening(speech()) }.onFailure { return done("", "failed") }
    main.postDelayed(finish, LISTEN_MS)
  }

  private fun done(text: String, error: String) {
    main.removeCallbacks(finish)
    main.removeCallbacks(giveUp)
    recognizer?.let { r -> recognizer = null; main.post { runCatching { r.destroy() } } }
    partial = null
    val cb = heard ?: return
    heard = null
    cb(text, error)
  }

  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    if (requestCode != MIC) return
    val granted = grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED
    when {
      got != null -> if (granted) startRecording() else recDone(JSONObject().put("error", "denied"))
      granted -> recognize()
      else -> done("", "denied")
    }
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
    // gone from the screen (home, another app) while listening: stop the microphone. Not on pause, so
    // a see-through window of the TV's own over مدار doesn't cut it off.
    if (recognizer != null) { recognizer?.cancel(); done("", "cancel") }
    if (recorder != null) recEnd = REC_CANCEL
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    wakeIfAsked(intent)
  }

  /** The night is over (Night.WakeReceiver): this start turns the screen on — Android 14+ ignores the wake lock's own wake-up. */
  private fun wakeIfAsked(intent: Intent?) {
    if (intent?.getBooleanExtra(EXTRA_WAKE, false) != true) return
    intent.removeExtra(EXTRA_WAKE)
    turnScreenOn(true)
    main.postDelayed({ turnScreenOn(false) }, 10_000) // only this once, not every later start
  }

  @Suppress("DEPRECATION")
  private fun turnScreenOn(on: Boolean) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) setTurnScreenOn(on)
    else if (on) window.addFlags(WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
    else window.clearFlags(WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
  }

  override fun onResume() {
    super.onResume()
    night.start()
    web.onResume()
    web.resumeTimers()
  }

  override fun onPause() {
    super.onPause()
    night.stop()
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
    if (event.keyCode in PRESS_KEYS) lastKeyAt = SystemClock.uptimeMillis()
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
    lateinit var p: Panel
    p = Panel(this, R.drawable.card_glyph_tv, getString(R.string.app_name))
      .title(getString(R.string.overlay_title))
      .text(getString(R.string.overlay_text))
      .buttons(
        getString(R.string.overlay_go) to { p.close(); runCatching { startActivity(settings) } },
        getString(R.string.overlay_later) to { p.cancel() },
      )
      .show()
  }

  /**
   * The site didn't come (the very first open, before the service worker has it): مدار's own page
   * over the WebView's, and another try every [RETRY_MS] until one comes.
   */
  private fun showOffline() {
    offline = true
    val v = offlineView ?: OfflineView(this, RETRY_MS).also {
      offlineView = it
      root.addView(it, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
      it.alpha = 0f
      it.animate().alpha(1f).setDuration(240).start()
    }
    v.countdown(RETRY_MS)
    main.removeCallbacks(retry)
    main.postDelayed(retry, RETRY_MS)
  }

  private fun hideOffline() {
    offline = false
    main.removeCallbacks(retry)
    val v = offlineView ?: return
    offlineView = null
    v.animate().alpha(0f).setDuration(240).withEndAction { root.removeView(v) }.start()
  }

  private inner class Client : WebViewClient() {
    // only the site itself opens here; a TV has nowhere else to send a link
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
      !request.url.toString().startsWith(BuildConfig.SITE_URL)

    override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
      failed = false
    }

    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
      // the service worker serves the site offline once it has been opened; this is the very first open
      if (request.isForMainFrame) {
        Log.w(TAG, "load failed: ${error.errorCode} ${error.description}")
        failed = true
        showOffline()
      }
    }

    override fun onPageFinished(view: WebView, url: String?) {
      if (offline && !failed) hideOffline()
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
    private const val MIC = 8
    private const val PRESS_MS = 4_000L
    private const val LISTEN_MS = 15_000L
    private const val GIVE_UP_MS = 6_000L
    // record(): 16 kHz is what speech needs; the rest are the pause and loudness that end it
    private const val RATE = 16_000
    private const val RECORD_MS = 15_000
    private const val NOTHING_MS = 7_000
    private const val PAUSE_MS = 1_200
    private const val SPEECH_RMS = 300.0
    private const val SILENT_PEAK = 8
    private const val HEARD_PEAK = 1_500
    private const val REC_GOING = 0
    private const val REC_FINISH = 1
    private const val REC_CANCEL = 2
    private val PRESS_KEYS = setOf(KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER, KeyEvent.KEYCODE_BUTTON_A, KeyEvent.KEYCODE_SEARCH)
    // SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED / ERROR_LANGUAGE_UNAVAILABLE (API 31; older TVs never send them)
    private const val LANGUAGE_NOT_SUPPORTED = 12
    private const val LANGUAGE_UNAVAILABLE = 13

    /** StayService only brings the app back when it isn't already on screen. */
    @Volatile var onScreen = false
      private set

    private const val EXTRA_WAKE = "wake"

    /** wake = turn the screen on too (the end of the night hours, Night.WakeReceiver). */
    fun open(context: android.content.Context, wake: Boolean = false) {
      context.startActivity(
        Intent(context, TvActivity::class.java)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
          .putExtra(EXTRA_WAKE, wake)
      )
    }
  }
}
