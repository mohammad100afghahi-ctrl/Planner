package app.madar.lock

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import androidx.core.content.edit
import org.json.JSONObject

/**
 * Installed web apps (WebAPKs). Each has its own package and icon, so it can be chosen in the lists like
 * any app, but its pages are drawn by the browser: on screen the window is the browser's. Tapping the
 * icon shows the web app's own window first (its splash or a see-through launcher) and the browser's
 * page opens in that same task, so the task tells whose page it is. Learnt from that moment and kept
 * (a task reopened from recents shows the browser only). Where the moment was missed (Madar was updated
 * or restarted), the browser's window name tells: Chrome names a web app's window by the app's name
 * alone, and every window of its own «Chrome: …», whatever the page. A page in the task that shows an
 * address of another site is the browser again (LockService).
 */
object WebApps {
  data class App(val host: String?, val browser: String, val names: Set<String>)

  private const val META = "org.chromium.webapk.shell_apk."
  private const val PREFS = "lock_webapps"
  private const val TASKS = "tasks"
  private const val KEEP = 60
  private const val BOOT = "boot"
  private const val PREFIX = "org.chromium.webapk."
  private const val PLAY = "com.android.vending"

  /**
   * The installed packages among [pkgs] that are web apps: named as Chrome names them, for an installed
   * [browsers] one, and put on the phone by Play (which installs them for the browser) or the browser
   * itself. Any app could carry the same lines in its manifest; one installed by hand isn't trusted.
   */
  fun find(c: Context, pkgs: Collection<String>, browsers: Set<String>): Map<String, App> = buildMap {
    val pm = c.packageManager
    for (pkg in pkgs) {
      if (!pkg.startsWith(PREFIX)) continue
      val meta = runCatching { pm.getApplicationInfo(pkg, PackageManager.GET_META_DATA).metaData }.getOrNull() ?: continue
      val start = meta.getString(META + "startUrl") ?: continue
      val browser = meta.getString(META + "runtimeHost")?.trim()?.takeIf { it in browsers } ?: continue
      val by = runCatching { if (Build.VERSION.SDK_INT >= 30) pm.getInstallSourceInfo(pkg).installingPackageName else @Suppress("DEPRECATION") pm.getInstallerPackageName(pkg) }.getOrNull()
      if (by != PLAY && by != browser) continue
      val host = Sites.host(meta.getString(META + "scope") ?: start) ?: Sites.host(start)
      val names = listOfNotNull(
        runCatching { pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString() }.getOrNull(),
        meta.getString(META + "shortName"), meta.getString(META + "name"),
      ).map { it.trim() }.filter { it.isNotEmpty() }.toSet()
      put(pkg, App(host, browser, names))
    }
  }

  private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  @Volatile private var cache: LinkedHashMap<Int, String>? = null

  /** Kept for this boot only: a task reopened after a restart is known by its window's name. */
  private fun tasks(c: Context): LinkedHashMap<Int, String> = cache ?: LinkedHashMap<Int, String>().also { m ->
    val boot = System.currentTimeMillis() - SystemClock.elapsedRealtime()
    if (kotlin.math.abs(prefs(c).getLong(BOOT, 0) - boot) > 60_000) prefs(c).edit { remove(TASKS); putLong(BOOT, boot) }
    runCatching {
      val o = JSONObject(prefs(c).getString(TASKS, "{}") ?: "{}")
      o.keys().forEach { k -> k.toIntOrNull()?.let { m[it] = o.getString(k) } }
    }
    cache = m
  }

  fun inTask(c: Context, task: Int): String? = tasks(c)[task]

  fun remember(c: Context, task: Int, pkg: String) {
    val m = tasks(c)
    if (m[task] == pkg) return
    m.remove(task)
    m[task] = pkg
    while (m.size > KEEP) m.remove(m.keys.first())
    prefs(c).edit { putString(TASKS, JSONObject(m.mapKeys { it.key.toString() }.toMap()).toString()) }
  }

  /** The one web app of [browser] whose name is the window's whole name, if just one. */
  fun named(apps: Map<String, App>, browser: String, title: String?): String? {
    val t = title?.trim().orEmpty()
    if (t.isEmpty()) return null
    return apps.filter { (_, a) -> a.browser == browser && t in a.names }.keys.singleOrNull()
  }
}
