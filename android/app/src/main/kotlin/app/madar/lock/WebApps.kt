package app.madar.lock

import android.content.Context
import android.content.pm.PackageManager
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
  data class App(val host: String?, val browser: String?, val names: Set<String>)

  private const val META = "org.chromium.webapk.shell_apk."
  private const val PREFS = "lock_webapps"
  private const val TASKS = "tasks"
  private const val KEEP = 60

  /** The installed packages among [pkgs] that are web apps. */
  fun find(c: Context, pkgs: Collection<String>): Map<String, App> = buildMap {
    for (pkg in pkgs) {
      val meta = runCatching { c.packageManager.getApplicationInfo(pkg, PackageManager.GET_META_DATA).metaData }.getOrNull() ?: continue
      val start = meta.getString(META + "startUrl") ?: continue
      val host = Sites.host(meta.getString(META + "scope") ?: start) ?: Sites.host(start)
      val names = listOfNotNull(
        runCatching { c.packageManager.getApplicationLabel(c.packageManager.getApplicationInfo(pkg, 0)).toString() }.getOrNull(),
        meta.getString(META + "shortName"), meta.getString(META + "name"),
      ).map { it.trim() }.filter { it.isNotEmpty() }.toSet()
      put(pkg, App(host, meta.getString(META + "runtimeHost")?.takeIf { it.isNotBlank() }, names))
    }
  }

  private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  @Volatile private var cache: LinkedHashMap<Int, String>? = null

  private fun tasks(c: Context): LinkedHashMap<Int, String> = cache ?: LinkedHashMap<Int, String>().also { m ->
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
    return apps.filter { (_, a) -> (a.browser == null || a.browser == browser) && t in a.names }.keys.singleOrNull()
  }
}
