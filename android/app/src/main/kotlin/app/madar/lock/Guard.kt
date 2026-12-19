package app.madar.lock

import android.app.admin.DeviceAdminReceiver
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.view.accessibility.AccessibilityNodeInfo
import app.madar.R

/**
 * Keeps the lock from being switched off without the password: the pages that turn the
 * service off, force-stop or remove the app are closed like any other closed app.
 */
object Guard {
  /** The system's install and uninstall question: Madar's own updates come through it. */
  val installers = setOf("com.google.android.packageinstaller", "com.android.packageinstaller", "com.samsung.android.packageinstaller")

  private val pages = listOf(
    "com.android.settings", "com.samsung.accessibility", "com.samsung.android.lool", "com.samsung.android.sm",
    *installers.toTypedArray(),
    "com.google.android.permissioncontroller", "com.android.permissioncontroller",
  )

  /** Pages worth a quick look (cheap: no call to Android). */
  fun near(pkg: String) = pkg in pages || pkg == Stores.PLAY

  /**
   * Play can remove Madar itself (Play Protect's «Uninstall» on its own card in «Manage apps & device»), so its
   * pages are watched only while uninstall protection is off. With it on Android refuses the uninstall anyway, and
   * watching Play then only closed «Manage apps & device» — app updates — whenever that card showed Madar.
   */
  fun watches(context: Context, pkg: String) = pkg in pages || (pkg == Stores.PLAY && !adminOn(context))

  private val off = Regex(
    "force[ -]?stop|uninstall|توقف اجباری|اجبار به توقف|حذف نصب|لغو نصب|إيقاف إجباري|إلغاء التثبيت|إزالة التثبيت|" +
      "durmaya zorla|kaldır\\b|clear (data|storage)|پاک کردن داده|پاک کردن فضای",
    RegexOption.IGNORE_CASE,
  )
  private val reset = Regex("^(reset accessibility settings|بازنشانی تنظیمات (دسترس|قابلیت دسترس).*)$", RegexOption.IGNORE_CASE)

  @Volatile private var systemWords: Set<String>? = null

  /** Settings' own words for the buttons, in whatever language the phone is in. */
  private fun words(context: Context): Set<String> = systemWords ?: buildSet {
    fun from(pkg: String, names: List<String>) = runCatching {
      val res = context.packageManager.getResourcesForApplication(pkg)
      names.forEach { n ->
        val id = res.getIdentifier(n, "string", pkg)
        if (id != 0) add(res.getString(id).trim().lowercase())
      }
    }
    from("com.android.settings", listOf("force_stop", "uninstall_text", "clear_user_data_text"))
  }.also { systemWords = it }

  fun tampering(context: Context, root: AccessibilityNodeInfo): Boolean {
    val name = context.getString(R.string.app_name)
    // the admin page while admin is off is the one that turns it on (setup step 2, in any order)
    val mine = listOfNotNull(
      context.getString(R.string.lock_service_description),
      context.getString(R.string.lock_admin_description).takeIf { adminOn(context) },
    ).map { it.take(24) }
    var named = false
    var offWord = false
    val queue = ArrayDeque(listOf(root))
    var left = 500
    while (queue.isNotEmpty() && left-- > 0) {
      val node = queue.removeFirst()
      for (cs in listOf(node.text, node.contentDescription)) {
        val t = cs?.toString()?.trim().orEmpty()
        if (t.isEmpty()) continue
        if (mine.any { t.contains(it) } || reset.matches(t)) return true
        if (t == name || (t.length < 90 && t.contains(name))) named = true
        if (t.length < 60 && (off.containsMatchIn(t) || t.lowercase() in words(context))) offWord = true
      }
      for (i in 0 until node.childCount) node.getChild(i)?.let { queue.addLast(it) }
    }
    return named && offWord
  }

  fun admin(context: Context) = ComponentName(context, LockAdmin::class.java)

  fun adminOn(context: Context) = context.getSystemService(DevicePolicyManager::class.java).isAdminActive(admin(context))

  fun dropAdmin(context: Context) = context.getSystemService(DevicePolicyManager::class.java).removeActiveAdmin(admin(context))
}

/** Holds no policy at all: while it is on, Android itself greys out Uninstall and Force stop. */
class LockAdmin : DeviceAdminReceiver() {
  override fun onDisableRequested(context: Context, intent: Intent): CharSequence = context.getString(R.string.lock_tamper_text)
}
