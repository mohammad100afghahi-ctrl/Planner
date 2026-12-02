package app.madar.update

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.util.Log
import androidx.core.content.edit
import app.madar.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/**
 * Self-update from GitHub Releases, no cable, no store.
 *
 * android/release.sh publishes a release tagged `android-v<versionCode>` with the
 * signed APK. This checks the latest one; if it's newer than the running app it
 * streams the APK into a PackageInstaller session. Android only accepts it if it
 * is signed with the same key, so nobody else's APK can replace the app.
 * Where Android allows (12+, and once this app is the installer of record) the
 * update installs silently; otherwise InstallResultReceiver posts a
 * "tap to install" notification.
 */
class Updater(private val context: Context) {

  suspend fun run() = lock.withLock {
    withContext(Dispatchers.IO) { check() }
  }

  private fun check() {
    val release = latestRelease() ?: return
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    if (release.versionCode <= BuildConfig.VERSION_CODE) {
      prefs.edit { clear() }
      return
    }
    // Already handed this version to the installer recently: don't download it
    // again on every launch. If the user says no or swipes the "tap to install"
    // notification away, InstallResultReceiver forgets it and the next open asks again.
    val now = System.currentTimeMillis()
    if (prefs.getInt(KEY_PENDING_CODE, 0) == release.versionCode &&
      now - prefs.getLong(KEY_PENDING_AT, 0) < RETRY_AFTER_MS
    ) return

    val installer = context.packageManager.packageInstaller
    installer.mySessions.forEach { runCatching { installer.abandonSession(it.sessionId) } }

    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
      setAppPackageName(context.packageName)
      if (release.apkSize > 0) setSize(release.apkSize)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
      }
    }
    val sessionId = installer.createSession(params)
    try {
      installer.openSession(sessionId).use { session ->
        download(release.apkUrl) { input ->
          session.openWrite("madar.apk", 0, release.apkSize.takeIf { it > 0 } ?: -1).use { out ->
            input.copyTo(out)
            session.fsync(out)
          }
        }
        val callback = Intent(context, InstallResultReceiver::class.java)
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
          (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
        session.commit(PendingIntent.getBroadcast(context, sessionId, callback, flags).intentSender)
      }
      prefs.edit {
        putInt(KEY_PENDING_CODE, release.versionCode)
        putLong(KEY_PENDING_AT, now)
        putInt(KEY_PENDING_SESSION, sessionId)
      }
      Log.i(TAG, "handed v${release.versionCode} to the installer (session $sessionId)")
    } catch (e: Exception) {
      runCatching { installer.abandonSession(sessionId) }
      throw e
    }
  }

  private data class Release(val versionCode: Int, val apkUrl: String, val apkSize: Long)

  /** null = no release yet, or none for Android. */
  private fun latestRelease(): Release? {
    val conn = open(BuildConfig.RELEASES_API).apply {
      setRequestProperty("Accept", "application/vnd.github+json")
    }
    try {
      if (conn.responseCode == HttpURLConnection.HTTP_NOT_FOUND) return null
      if (conn.responseCode != HttpURLConnection.HTTP_OK) throw IOException("releases: HTTP ${conn.responseCode}")
      val json = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
      val code = TAG_PATTERN.matchEntire(json.optString("tag_name"))?.groupValues?.get(1)?.toIntOrNull()
        ?: return null
      val assets = json.optJSONArray("assets") ?: return null
      for (i in 0 until assets.length()) {
        val a = assets.getJSONObject(i)
        if (a.optString("name").endsWith(".apk")) {
          return Release(code, a.getString("browser_download_url"), a.optLong("size", -1))
        }
      }
      return null
    } finally {
      conn.disconnect()
    }
  }

  private fun download(url: String, write: (java.io.InputStream) -> Unit) {
    val conn = open(url)
    try {
      if (conn.responseCode != HttpURLConnection.HTTP_OK) throw IOException("apk: HTTP ${conn.responseCode}")
      conn.inputStream.use(write)
    } finally {
      conn.disconnect()
    }
  }

  private fun open(url: String) = (URL(url).openConnection() as HttpURLConnection).apply {
    connectTimeout = 15_000
    readTimeout = 60_000
    instanceFollowRedirects = true // GitHub serves assets via a redirect
    setRequestProperty("User-Agent", "Madar-Android")
  }

  companion object {
    /** The user turned down (or swiped away) this install: offer it again on the next check. */
    fun forgetPending(context: Context, sessionId: Int) {
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      if (prefs.getInt(KEY_PENDING_SESSION, -1) == sessionId) prefs.edit { clear() }
    }

    /** Only the session waiting now counts (not an older one this abandoned). */
    fun isPending(context: Context, sessionId: Int) =
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getInt(KEY_PENDING_SESSION, -1) == sessionId

    private const val TAG = "MadarUpdater"
    private const val PREFS = "updater"
    private const val KEY_PENDING_CODE = "pending_code"
    private const val KEY_PENDING_AT = "pending_at"
    private const val KEY_PENDING_SESSION = "pending_session"
    private const val RETRY_AFTER_MS = 6 * 60 * 60 * 1000L
    private val TAG_PATTERN = Regex("android-v(\\d+)")
    private val lock = Mutex()
  }
}
