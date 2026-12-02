package app.madar

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.core.content.edit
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
    super.onCreate(savedInstanceState)
    if (isFinishing) return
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
    if (isEnabledApp(CHROME)) {
      return TwaLauncher(this, CHROME, SessionStore.makeSessionId(taskId), SharedPreferencesTokenStore(this))
    }
    return super.createTwaLauncher()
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
