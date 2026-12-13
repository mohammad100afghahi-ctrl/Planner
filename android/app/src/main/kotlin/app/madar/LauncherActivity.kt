package app.madar

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.View
import androidx.browser.customtabs.CustomTabsCallback
import androidx.browser.customtabs.CustomTabsSession
import androidx.browser.trusted.TrustedWebActivityIntent
import androidx.core.content.edit
import androidx.core.net.toUri
import app.madar.lock.LockBridge
import app.madar.lock.MadarTab
import app.madar.update.UpdateWorker
import com.google.androidbrowserhelper.trusted.SessionStore
import com.google.androidbrowserhelper.trusted.SharedPreferencesTokenStore
import com.google.androidbrowserhelper.trusted.TwaLauncher
import kotlin.random.Random

/**
 * Opens the live site full-screen in Chrome (Trusted Web Activity), so every
 * change pushed to the site shows up here at once. Native work (update check)
 * starts alongside.
 */
class LauncherActivity : com.google.androidbrowserhelper.trusted.LauncherActivity() {

  private var waitForPermission = false

  override fun onCreate(savedInstanceState: Bundle?) {
    // Android 13+: the site's push notifications are shown by this app, so the
    // app itself needs the notification permission. Ask once, before the site opens.
    waitForPermission = savedInstanceState == null && shouldAskNotificationPermission()
    uncovering = savedInstanceState != null // this process was gone while the page was open
    MadarTab.launching()
    super.onCreate(savedInstanceState)
    uncovering = false
    if (isFinishing || closeOnResume) return
    UpdateWorker.checkNow(this)
    if (waitForPermission) {
      // the window is see-through (for the splash); keep the question on Madar's own background
      window.setBackgroundDrawableResource(R.color.background)
      prefs().edit { putBoolean(KEY_ASKED_NOTIFICATIONS, true) }
      requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_NOTIFICATIONS)
    }
  }

  override fun shouldLaunchImmediately(): Boolean = !waitForPermission

  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    if (requestCode == REQ_NOTIFICATIONS && waitForPermission) {
      waitForPermission = false
      launchTwa()
    }
  }

  /** Prefer Chrome: that's where the site's login and push subscription already live. */
  override fun createTwaLauncher(): TwaLauncher {
    val provider = if (isEnabledApp(CHROME)) CHROME else null // null: the library picks a browser
    LockBridge.warm(this, provider)
    MadarTab.browser = provider
    launcher = object : TwaLauncher(this, provider, sessionId(), SharedPreferencesTokenStore(this)) {
      override fun onPrepareIntent(intent: TrustedWebActivityIntent): TrustedWebActivityIntent {
        browserStarting = true // the library finishes us right after this: see finish()
        return intent
      }
    }
    return launcher!!
  }

  private var launcher: TwaLauncher? = null

  /**
   * Chrome keys a session by this id, so a link opened while the page is up (same id) lands in the
   * same tab. A launch from scratch (EXTRA_FRESH: madar://lock, or the icon after Chrome was gone)
   * takes a new one: on the old id the earlier launcher's callback, still alive in this process,
   * would keep the «قفل» channel and every reload after that would leave the page without one.
   */
  private fun sessionId(): Int {
    if (intent?.getBooleanExtra(EXTRA_FRESH, false) == true || session == null) session = SessionStore.makeSessionId(taskId) + nextGeneration() * (1 shl 20)
    return session!!
  }

  /**
   * Not an id an earlier process used either: after an update (or the system killing this process)
   * the page stays in the same task, and on the dead process's id Chrome kept its dead callback — the
   * page got a port, but nothing it sent reached the app. makeSessionId is just the task id; the
   * library's own launcher (up to app 1.4) used exactly that, 1.5–1.7 counted 0, 1, 2… in memory and
   * 1.8 counted 1, 2… in prefs. So: random, away from those small numbers, never the last one again.
   */
  private fun nextGeneration(): Int {
    val last = prefs().getInt(KEY_GENERATION, 0)
    var next: Int
    do next = Random.nextInt(100, 2000) while (next == last)
    prefs().edit { putInt(KEY_GENERATION, next) }
    return next
  }

  // the library makes the session that opens the page; the «قفل» view talks to the phone over it
  private fun session(): CustomTabsSession? = runCatching {
    TwaLauncher::class.java.getDeclaredField("mSession").apply { isAccessible = true }.get(launcher) as CustomTabsSession?
  }.getOrNull()

  override fun getCustomTabsCallback(): CustomTabsCallback {
    val base = super.getCustomTabsCallback()
    return object : CustomTabsCallback() {
      override fun onNavigationEvent(navigationEvent: Int, extras: Bundle?) {
        base.onNavigationEvent(navigationEvent, extras)
        when (navigationEvent) {
          TAB_SHOWN -> MadarTab.shown()
          // a page loading in the background (a reload while hidden) doesn't count; one just opened does
          NAVIGATION_STARTED, NAVIGATION_FINISHED -> if (MadarTab.justLaunched()) MadarTab.shown()
          TAB_HIDDEN -> MadarTab.hidden()
        }
        if (navigationEvent == NAVIGATION_FINISHED) LockBridge.loaded(this@LauncherActivity, session())
        // a page load, or back to the app over a live task: a newer version, if any, starts installing
        if (navigationEvent == NAVIGATION_FINISHED || navigationEvent == TAB_SHOWN) {
          Log.i("MadarUpdater", "page event $navigationEvent")
          UpdateWorker.checkSoon(this@LauncherActivity)
        }
      }
      override fun extraCallback(callbackName: String, args: Bundle?) = base.extraCallback(callbackName, args)
      override fun extraCallbackWithResult(callbackName: String, args: Bundle?): Bundle? = base.extraCallbackWithResult(callbackName, args)
      // this launcher's own session, even once it is gone: see LockBridge.ready
      override fun onMessageChannelReady(extras: Bundle?) = LockBridge.ready(session())
      override fun onPostMessage(message: String, extras: Bundle?) = LockBridge.receive(session(), message)
    }
  }

  // The library finishes this activity as soon as Chrome shows the page, which leaves
  // Chrome's page alone in the task: Android then takes the task for Chrome, and going
  // home flies into Chrome's icon. So stay (invisible) under the page, as the task's root.
  private var browserStarting = false
  private var underBrowser = false

  // Back on top of the task, the library wants to finish: right when the user closed the
  // page, wrong when the page vanished in the background (Chrome was updated or killed)
  // and the icon was tapped. Only the tap brings a new intent (launchMode singleTop), and
  // it comes after the library's finish(), so the decision waits for onResume.
  private var uncovering = false
  private var closeOnResume = false

  override fun finish() {
    if (browserStarting && isTaskRoot) {
      browserStarting = false
      underBrowser = true
      return
    }
    browserStarting = false
    if (uncovering) closeOnResume = true else super.finish()
  }

  override fun onRestart() {
    uncovering = true
    super.onRestart()
    uncovering = false
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    if (!closeOnResume) return
    closeOnResume = false
    // from scratch; the address is what tells the library this isn't a duplicate launch
    startActivity(
      Intent(Intent.ACTION_VIEW, intent.data ?: BuildConfig.SITE_URL.toUri(), this, LauncherActivity::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK).putExtra(EXTRA_FRESH, true),
    )
  }

  override fun onResume() {
    super.onResume()
    if (closeOnResume) {
      closeOnResume = false
      super.finish()
    }
  }

  override fun onStop() {
    super.onStop()
    if (underBrowser) {
      // nothing of ours (the splash) may show when the page closes over us
      window.setBackgroundDrawableResource(android.R.color.transparent)
      setContentView(View(this))
    }
  }

  private fun shouldAskNotificationPermission(): Boolean =
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
      checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED &&
      !prefs().getBoolean(KEY_ASKED_NOTIFICATIONS, false)

  private fun isEnabledApp(pkg: String): Boolean = try {
    packageManager.getApplicationInfo(pkg, 0).enabled
  } catch (_: PackageManager.NameNotFoundException) {
    false
  }

  private fun prefs() = getSharedPreferences("launcher", MODE_PRIVATE)

  companion object {
    /** Start from scratch: a new tab with its own session (see sessionId). */
    const val EXTRA_FRESH = "app.madar.FRESH"
    private var session: Int? = null
    private const val KEY_GENERATION = "session_generation"
    private const val CHROME = "com.android.chrome"
    private const val REQ_NOTIFICATIONS = 1
    private const val KEY_ASKED_NOTIFICATIONS = "asked_notifications"
  }
}
