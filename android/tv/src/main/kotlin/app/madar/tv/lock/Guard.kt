package app.madar.tv.lock

import android.content.Context
import android.view.accessibility.AccessibilityNodeInfo
import app.madar.tv.R

/**
 * Keeps the TV's lock from being switched off without the password (the phone's Guard, for TV
 * settings): the pages that turn the service off, force-stop, clear or remove مدار are closed like
 * a closed app. Other settings pages are left alone. A TV has no device admin, so this is all.
 */
object Guard {
  /** Settings apps (AOSP TvSettings, Google TV's, makers' own) and the package installer. */
  fun watches(pkg: String) = pkg.contains("settings", ignoreCase = true) || pkg.contains("packageinstaller") ||
    pkg == "com.google.android.permissioncontroller" || pkg == "com.android.permissioncontroller"

  private val off = Regex(
    "force[ -]?stop|uninstall|clear (data|storage|cache)|delete data|disable|turn off|توقف اجباری|اجبار به توقف|حذف نصب|" +
      "لغو نصب|پاک کردن داده|پاک کردن فضای|پاک کردن حافظه|غیرفعال کردن|خاموش کردن",
    RegexOption.IGNORE_CASE,
  )
  private val reset = Regex("^(reset accessibility settings|بازنشانی تنظیمات (دسترس|قابلیت دسترس).*)$", RegexOption.IGNORE_CASE)

  @Volatile private var systemWords: Set<String>? = null

  /** The settings app's own words for those buttons, in whatever language the TV is in. */
  private fun words(context: Context): Set<String> = systemWords ?: buildSet {
    for (pkg in listOf("com.android.tv.settings", "com.android.settings")) runCatching {
      val res = context.packageManager.getResourcesForApplication(pkg)
      listOf("force_stop", "uninstall_text", "clear_user_data_text", "device_apps_app_management_force_stop",
        "device_apps_app_management_uninstall", "device_apps_app_management_clear_data", "device_apps_app_management_disable")
        .forEach { n ->
          val id = res.getIdentifier(n, "string", pkg)
          if (id != 0) add(res.getString(id).trim().lowercase())
        }
    }
  }.also { systemWords = it }

  /**
   * مدار (or its lock's name) on the page together with a word that would switch it off; or the
   * lock service's own page, whose only control is the on/off switch (TV settings call it «Enable»,
   * which says nothing about off): titled with the service's name, or that name with a switch on a
   * page with hardly anything else.
   */
  /** Whether the page would switch the lock off, and whether مدار's name is on it at all. */
  fun look(context: Context, root: AccessibilityNodeInfo): Pair<Boolean, Boolean> {
    val service = context.getString(R.string.lock_service_label)
    val names = listOf(context.getString(R.string.app_name), service)
    var named = false
    var offWord = false
    var serviceTitle = false
    var serviceText = false
    var switch = false
    var texts = 0
    val queue = ArrayDeque(listOf(root))
    var left = 500
    while (queue.isNotEmpty() && left-- > 0) {
      val node = queue.removeFirst()
      if (node.isCheckable) switch = true
      for (cs in listOf(node.text, node.contentDescription)) {
        val t = cs?.toString()?.trim().orEmpty()
        if (t.isEmpty()) continue
        texts++
        if (reset.matches(t)) return true to true
        if (t == service) {
          serviceText = true
          if (node.viewIdResourceName.orEmpty().endsWith("decor_title")) serviceTitle = true
        }
        if (names.any { t == it || (t.length < 90 && t.contains(it)) }) named = true
        if (t.length < 60 && (off.containsMatchIn(t) || t.lowercase() in words(context))) offWord = true
      }
      for (i in 0 until node.childCount) node.getChild(i)?.let { queue.addLast(it) }
    }
    return (serviceTitle || (serviceText && switch && texts <= 6) || (named && offWord)) to named
  }
}
