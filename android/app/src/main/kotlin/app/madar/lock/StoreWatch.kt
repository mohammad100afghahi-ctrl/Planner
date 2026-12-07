package app.madar.lock

import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.os.SystemClock
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import androidx.core.net.toUri
import app.madar.R
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/**
 * «بدون نصب تازه» (Mode.NO_INSTALL): the app store stays open — subscriptions, payments, updates, the
 * pages of apps already on the phone — and only a page that gets a new app is closed: one with the
 * store's «Install» / «Pre-register» button, or a price to buy one with.
 *
 * The words are the store's own, in the phone's language. Play's resource names are obfuscated, so
 * its strings are found by their English text and read again in the phone's language (once per store
 * version, off the main thread); until then, and if that fails, English and Persian (Stores.fallback).
 */
object StoreWatch {
  private const val TAG = "MadarLock"

  private class Words(val version: Long, val words: Set<String>)
  private val cache = ConcurrentHashMap<String, Words>()
  private val busy = ConcurrentHashMap.newKeySet<String>()
  private val checked = ConcurrentHashMap<String, Pair<Long, Long>>() // pkg -> (version, when)

  /** Does this window offer to get a new app? */
  fun offersInstall(c: Context, root: AccessibilityNodeInfo, pkg: String): Boolean {
    val own = wordsOf(c, pkg)
    val queue = ArrayDeque(listOf(root))
    var left = 700
    while (queue.isNotEmpty() && left-- > 0) {
      val node = queue.removeFirst()
      for (cs in listOf(node.text, node.contentDescription)) {
        val raw = cs?.toString() ?: continue
        val t = Stores.norm(raw)
        if (t.isEmpty()) continue
        // the button itself, or the text inside it
        if ((t in own || t in Stores.fallback) && (node.isClickable || node.parent?.isClickable == true)) return true
        // a price is only a button when the node itself is one (a subscription's price is just text)
        if (node.isClickable && Stores.price(raw)) return true
      }
      for (i in 0 until node.childCount) node.getChild(i)?.let { queue.addLast(it) }
    }
    return false
  }

  /** The ways into the store's pages that stay open, for the page that closed one (Play only). */
  fun shortcuts(c: Context, pkg: String): List<Pair<String, () -> Unit>> {
    if (pkg != Stores.PLAY) return emptyList()
    fun open(i: Intent) = runCatching { c.startActivity(i.setPackage(Stores.PLAY).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    return listOf(
      c.getString(R.string.lock_store_subs) to { open(Intent(Intent.ACTION_VIEW, "https://play.google.com/store/account/subscriptions".toUri())) },
      c.getString(R.string.lock_store_updates) to { open(Intent("com.google.android.finsky.VIEW_MY_DOWNLOADS")) },
    )
  }

  private fun wordsOf(c: Context, pkg: String): Set<String> {
    val now = SystemClock.elapsedRealtime()
    val seen = checked[pkg]
    val version = if (seen != null && now - seen.second < 60_000) seen.first else {
      runCatching { c.packageManager.getPackageInfo(pkg, 0).longVersionCode }.getOrDefault(-1L).also { checked[pkg] = it to now }
    }
    cache[pkg]?.takeIf { it.version == version }?.let { return it.words }
    if (busy.add(pkg)) {
      Thread {
        try {
          val found = runCatching { lookUp(c, pkg) }.getOrDefault(emptySet())
          cache[pkg] = Words(version, found)
          Log.i(TAG, "store words $pkg: ${found.size}")
        } finally {
          busy.remove(pkg)
        }
      }.start()
    }
    return emptySet()
  }

  /** Every string of the store whose English is one of Stores.english, as the phone's language has it. */
  private fun lookUp(c: Context, pkg: String): Set<String> {
    val app = c.createPackageContext(pkg, 0)
    val here = app.resources
    val en = app.createConfigurationContext(Configuration(here.configuration).apply { setLocale(Locale.ENGLISH) }).resources
    val type = (1..0xff).firstOrNull { t ->
      runCatching { here.getResourceTypeName((0x7f shl 24) or (t shl 16)) }.getOrNull() == "string"
    } ?: return emptySet()
    val out = HashSet<String>()
    var misses = 0
    var entry = 0
    while (misses < 32 && entry < 0xffff) {
      val id = (0x7f shl 24) or (type shl 16) or entry++
      val english = try {
        en.getString(id)
      } catch (_: Exception) {
        misses++
        continue
      }
      misses = 0
      if (Stores.norm(english) in Stores.english) {
        runCatching { Stores.norm(here.getString(id)) }.getOrNull()?.takeIf { it.isNotEmpty() }?.let { out += it }
      }
    }
    return out
  }
}
