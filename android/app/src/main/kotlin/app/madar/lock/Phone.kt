package app.madar.lock

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Settings
import android.provider.Telephony
import android.telecom.TelecomManager
import androidx.core.net.toUri

/** What is installed, and what each app is. */
object Phone {
  data class App(val pkg: String, val label: String)

  /** Browsers whose address bar can be read (view ids of the address field). */
  val addressBars: Map<String, List<String>> = buildMap {
    val chromium = listOf("url_bar")
    listOf(
      "com.android.chrome", "com.chrome.beta", "com.chrome.dev", "com.chrome.canary", "com.microsoft.emmx",
      "com.brave.browser", "com.vivaldi.browser", "com.kiwibrowser.browser", "org.chromium.chrome",
      "com.opera.mini.native", "com.opera.gx",
    ).forEach { put(it, chromium) }
    listOf("com.sec.android.app.sbrowser", "com.sec.android.app.sbrowser.beta").forEach {
      put(it, listOf("location_bar_edit_text", "custom_tab_toolbar_url_bar_text"))
    }
    listOf("com.opera.browser", "com.opera.browser.beta").forEach { put(it, listOf("url_field", "address_bar_url_text")) }
    listOf("org.mozilla.firefox", "org.mozilla.firefox_beta", "org.mozilla.fenix", "org.mozilla.focus").forEach {
      put(it, listOf("mozac_browser_toolbar_url_view", "mozac_browser_toolbar_origin_view"))
    }
    put("com.duckduckgo.mobile.android", listOf("omnibarTextInput"))
  }

  fun launchable(context: Context): List<App> {
    val pm = context.packageManager
    return pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
      .map { App(it.activityInfo.packageName, it.loadLabel(pm).toString()) }
      .filter { it.pkg != context.packageName }
      .distinctBy { it.pkg }
      .sortedBy { it.label.lowercase() }
  }

  /** Everything that opens any web address. */
  fun browsers(context: Context): Set<String> =
    context.packageManager.queryIntentActivities(
      Intent(Intent.ACTION_VIEW, "https://example.com/".toUri()).addCategory(Intent.CATEGORY_BROWSABLE),
      PackageManager.MATCH_ALL,
    ).map { it.activityInfo.packageName }.toSet() - context.packageName

  fun launchers(context: Context): Set<String> =
    context.packageManager.queryIntentActivities(
      Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_ALL,
    ).map { it.activityInfo.packageName }.toSet()

  /** Open even while the whole phone is locked: calls, messages, contacts, clock, maps. */
  fun essentials(context: Context): Set<String> = buildSet {
    addAll(launchers(context))
    add(context.packageName)
    context.getSystemService(TelecomManager::class.java)?.defaultDialerPackage?.let { add(it) }
    runCatching { Telephony.Sms.getDefaultSmsPackage(context) }.getOrNull()?.let { add(it) }
    addAll(
      listOf(
        "com.android.phone", "com.android.server.telecom", "com.samsung.android.incallui", "com.samsung.android.dialer",
        "com.google.android.dialer", "com.android.contacts", "com.google.android.contacts", "com.samsung.android.app.contacts",
        "com.samsung.android.messaging", "com.google.android.apps.messaging", "com.android.emergency",
        "com.sec.android.app.clockpackage", "com.google.android.deskclock", "com.google.android.apps.maps",
      ),
    )
  }

  fun serviceOn(context: Context): Boolean {
    val me = ComponentName(context, LockService::class.java)
    return Settings.Secure.getString(context.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES)
      .orEmpty().split(':').any { ComponentName.unflattenFromString(it) == me }
  }
}
