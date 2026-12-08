package app.madar.lock

import android.content.Context
import android.os.Build
import android.util.Log

/**
 * «بدون نصب تازه» (Mode.NO_INSTALL): the store stays open — subscriptions, payments, updates — and an app
 * it installs that wasn't on the phone when the mode was chosen is closed at once (an ALWAYS rule, as if
 * the user had added it), so opening it takes the password. Installs from the store's website count too.
 * Uninstalling such an app takes its rule along (a rule the user made themself stays).
 *
 * The store's own pages aren't watched: Play hides its Install button from accessibility services that
 * aren't accessibility tools (accessibilityDataSensitive), and claiming to be one (isAccessibilityTool)
 * gets Madar blocked as harmful by Play Protect (app 1.16).
 */
object StoreWatch {
  private const val TAG = "MadarLock"

  /** Closes the apps a NO_INSTALL store newly installed; returns them (package to label) for the service to show. */
  fun closeNew(c: Context): List<Pair<String, String>> {
    val rules = LockStore.rules(c)
    val stores = rules.filter { it.mode == Mode.NO_INSTALL && it.kind == Kind.APP }.map { it.target }.toSet()
    if (stores.isEmpty()) return emptyList()
    val apps = Phone.launchable(c)
    val known = LockStore.storeKnown(c)
    // no list of what was there before (it is made with the rule): nothing can be told new, so start one now
    if (known.isEmpty()) return emptyList<Pair<String, String>>().also { LockStore.setStoreKnown(c, apps.map { it.pkg }.toSet()) }
    // closed here and since uninstalled: the rule goes with the app (a rule the user made stays, for a reinstall)
    val closed = LockStore.storeClosed(c)
    val gone = Stores.gone(closed, apps.map { it.pkg }.toSet())
    if (gone.isNotEmpty()) {
      LockStore.removeApps(c, gone)
      Log.i(TAG, "closed from a store and uninstalled, rule removed: ${gone.size}")
    }
    val ruled = LockStore.rules(c).filter { it.kind == Kind.APP }.map { it.target }.toSet()
    val fresh = Stores.fresh(apps.filter { it.pkg !in known }.associate { it.pkg to installer(c, it.pkg) }, stores, known, ruled, LockStore.alwaysOpen(c))
    // whatever was looked at once is decided: a rule the user removes later with the password stays removed.
    // An uninstalled app isn't known any more, so getting it again counts as new.
    LockStore.setStoreKnown(c, known - gone + apps.map { it.pkg })
    LockStore.setStoreClosed(c, closed - gone + fresh)
    val label = apps.associate { it.pkg to it.label }
    fresh.forEach { pkg -> LockStore.put(c, Rule(Kind.APP, pkg, label[pkg] ?: pkg)) }
    if (fresh.isNotEmpty()) Log.i(TAG, "new from a store, closed: ${fresh.size}")
    return fresh.map { it to (label[it] ?: it) }
  }

  private fun installer(c: Context, pkg: String): String? = runCatching {
    if (Build.VERSION.SDK_INT >= 30) {
      c.packageManager.getInstallSourceInfo(pkg).installingPackageName
    } else {
      @Suppress("DEPRECATION")
      c.packageManager.getInstallerPackageName(pkg)
    }
  }.getOrNull()
}
