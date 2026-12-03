package app.madar.tv

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.util.Log
import androidx.core.content.IntentCompat
import androidx.core.content.edit
import org.json.JSONArray
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/**
 * Self-update from GitHub Releases, like the phone app (app/…/update/Updater.kt).
 * android/release-tv.sh publishes `tv-v<versionCode>` with madar-tv.apk, marked
 * "not latest" so the phone app (which reads releases/latest) never sees it;
 * this reads the release list and takes the highest tv-v. Android only accepts
 * an APK signed with the same key. After the first update this app is its own
 * installer of record and updates install silently; until then Android asks
 * once, on the TV screen (OK on the remote).
 */
class TvUpdater(private val context: Context) {

  @Synchronized
  fun check() {
    val release = latest() ?: return
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    if (release.code <= BuildConfig.VERSION_CODE) {
      prefs.edit { clear() }
      return
    }
    val now = System.currentTimeMillis()
    if (prefs.getInt(KEY_CODE, 0) == release.code && now - prefs.getLong(KEY_AT, 0) < RETRY_AFTER_MS) return

    val installer = context.packageManager.packageInstaller
    installer.mySessions.forEach { runCatching { installer.abandonSession(it.sessionId) } }
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
      setAppPackageName(context.packageName)
      if (release.size > 0) setSize(release.size)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
      }
    }
    val sessionId = installer.createSession(params)
    try {
      installer.openSession(sessionId).use { session ->
        val conn = open(release.url)
        try {
          if (conn.responseCode != HttpURLConnection.HTTP_OK) throw IOException("apk: HTTP ${conn.responseCode}")
          conn.inputStream.use { input ->
            session.openWrite("madar-tv.apk", 0, release.size.takeIf { it > 0 } ?: -1).use { out ->
              input.copyTo(out)
              session.fsync(out)
            }
          }
        } finally {
          conn.disconnect()
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
          (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
        val callback = Intent(context, InstallResultReceiver::class.java)
        session.commit(PendingIntent.getBroadcast(context, sessionId, callback, flags).intentSender)
      }
      prefs.edit { putInt(KEY_CODE, release.code); putLong(KEY_AT, now) }
      Log.i(TAG, "handed tv-v${release.code} to the installer (session $sessionId)")
    } catch (e: Exception) {
      runCatching { installer.abandonSession(sessionId) }
      throw e
    }
  }

  private data class Release(val code: Int, val url: String, val size: Long)

  private fun latest(): Release? {
    val conn = open(BuildConfig.RELEASES_API).apply { setRequestProperty("Accept", "application/vnd.github+json") }
    try {
      if (conn.responseCode != HttpURLConnection.HTTP_OK) throw IOException("releases: HTTP ${conn.responseCode}")
      val list = JSONArray(conn.inputStream.bufferedReader().use { it.readText() })
      var best: Release? = null
      for (i in 0 until list.length()) {
        val r = list.getJSONObject(i)
        if (r.optBoolean("draft") || r.optBoolean("prerelease")) continue
        val code = TAG_PATTERN.matchEntire(r.optString("tag_name"))?.groupValues?.get(1)?.toIntOrNull() ?: continue
        if (best != null && code <= best.code) continue
        val assets = r.optJSONArray("assets") ?: continue
        for (j in 0 until assets.length()) {
          val a = assets.getJSONObject(j)
          if (a.optString("name") == APK_NAME) best = Release(code, a.getString("browser_download_url"), a.optLong("size", -1))
        }
      }
      return best
    } finally {
      conn.disconnect()
    }
  }

  private fun open(url: String) = (URL(url).openConnection() as HttpURLConnection).apply {
    connectTimeout = 15_000
    readTimeout = 60_000
    instanceFollowRedirects = true // GitHub serves assets via a redirect
    setRequestProperty("User-Agent", "Madar-TV")
  }

  companion object {
    private const val TAG = "MadarTvUpdater"
    private const val PREFS = "updater"
    private const val KEY_CODE = "pending_code"
    private const val KEY_AT = "pending_at"
    private const val RETRY_AFTER_MS = 6 * 60 * 60 * 1000L
    private const val APK_NAME = "madar-tv.apk"
    private val TAG_PATTERN = Regex("tv-v(\\d+)")

    fun forget(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit { clear() }
  }
}

/** What the installer said. "Needs a yes": show Android's own question on the TV screen right away. */
class InstallResultReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
    Log.i("MadarTvUpdater", "install status $status ${intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE).orEmpty()}")
    when (status) {
      PackageInstaller.STATUS_PENDING_USER_ACTION -> {
        val confirm = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java) ?: return
        runCatching { context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
          .onFailure { Log.w("MadarTvUpdater", "couldn't show the install question", it) }
      }
      PackageInstaller.STATUS_SUCCESS -> Unit // BootReceiver (MY_PACKAGE_REPLACED) puts مدار back on screen
      // said no, or it failed: try again on a later check
      else -> TvUpdater.forget(context)
    }
  }
}
