package app.madar

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.View
import androidx.browser.trusted.TrustedWebActivityIntent
import androidx.core.content.edit
import androidx.core.net.toUri
import app.madar.update.UpdateWorker
import com.google.androidbrowserhelper.trusted.SessionStore
import com.google.androidbrowserhelper.trusted.SharedPreferencesTokenStore
import com.google.androidbrowserhelper.trusted.TwaLauncher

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
    return object : TwaLauncher(this, provider, SessionStore.makeSessionId(taskId), SharedPreferencesTokenStore(this)) {
      override fun onPrepareIntent(intent: TrustedWebActivityIntent): TrustedWebActivityIntent {
        browserStarting = true // the library finishes us right after this: see finish()
        return intent
      }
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
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK),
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

  private companion object {
    const val CHROME = "com.android.chrome"
    const val REQ_NOTIFICATIONS = 1
    const val KEY_ASKED_NOTIFICATIONS = "asked_notifications"
  }
}
