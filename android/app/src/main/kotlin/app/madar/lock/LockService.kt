package app.madar.lock

import android.app.ActivityManager
import android.accessibilityservice.AccessibilityService
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Rect
import android.os.Build
import app.madar.BuildConfig
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Browser
import android.util.Log

import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import app.madar.R

/**
 * Closes what the user chose to close. The point of it: every window on screen is checked,
 * not just the focused one, so split screen, pop-up view and picture-in-picture are no way
 * around. Reads window names, browser address bars and page titles, on the phone only.
 */
class LockService : AccessibilityService() {

  private val main = Handler(Looper.getMainLooper())
  private val scanRun = Runnable { scanNow() }
  private var scanAt = Long.MAX_VALUE
  private lateinit var screen: BlockScreen

  private var browsers = emptySet<String>()
  private var essentials = emptySet<String>()
  private var labels = emptyMap<String, String>()
  private var webApps = emptyMap<String, WebApps.App>()
  private var installedAt = 0L

  /** The site a browser window was last seen on: its address bar hides while scrolling. */
  private val lastHost = HashMap<Int, String>()
  private val tries = HashMap<Int, Int>()
  private var lastScan = 0L
  private var lastLimited = emptyList<String>()
  /** The apps on screen at the last look: their time since goes to Usage. */
  private var lastShown = emptyList<String>()
  /** Looks again soon for a window whose content wasn't there yet (an app still opening). */
  private var noRootTries = 0
  private var lastStop: Pair<String, Long> = "" to 0L

  /** A newly installed app (not an update): «بدون نصب تازه» closes it if a store got it (StoreWatch). */
  private val installs = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      if (!intent.getBooleanExtra(Intent.EXTRA_REPLACING, false)) main.post { reloadInstalled() }
    }
  }

  override fun onServiceConnected() {
    instance = this
    screen = BlockScreen(this)
    ContextCompat.registerReceiver(
      this, installs, IntentFilter(Intent.ACTION_PACKAGE_ADDED).apply { addDataScheme("package") }, ContextCompat.RECEIVER_NOT_EXPORTED,
    )
    reloadInstalled()
    tick()
  }

  override fun onDestroy() {
    if (instance === this) instance = null
    Usage.save(this)
    runCatching { unregisterReceiver(installs) }
    main.removeCallbacksAndMessages(null)
    if (::screen.isInitialized) screen.clear()
    super.onDestroy()
  }

  override fun onInterrupt() = Unit

  override fun onAccessibilityEvent(event: AccessibilityEvent) {
    // a web app's own window is up for a moment only, before the browser's page covers it
    event.packageName?.toString()?.takeIf { it in webApps }?.let { learn(event.windowId, it) }
    when (event.eventType) {
      AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED, AccessibilityEvent.TYPE_VIEW_SCROLLED -> {
        val pkg = event.packageName?.toString() ?: return
        // an app that is closed right now is caught at once, not on the next slow look
        if (closedNow(pkg)) scan(30) else if (pkg in browsers || Guard.near(pkg)) scan(250) else scan(1200)
      }
      else -> scan(30)
    }
  }

  /** A quick guess from the package alone (no window read): could it be closed right now? */
  private fun closedNow(pkg: String): Boolean {
    if (pkg == packageName || pkg !in labels || pkg in essentials || pkg in browsers) return false
    val now = LockClock.now(this)
    if (now < LockStore.openUntil(this)) return false
    if (pkg !in LockStore.alwaysOpen(this) && (now < LockStore.lockUntil(this) || (English.closed(this, now) && English.closes(this, pkg)))) return true
    return LockStore.rules(this).any { it.kind == Kind.APP && Families.sameApp(it, pkg, labels[pkg]) }
  }

  private fun scan(delay: Long) {
    val at = SystemClock.uptimeMillis() + delay
    if (at >= scanAt) return
    main.removeCallbacks(scanRun)
    scanAt = at
    main.postAtTime(scanRun, at)
  }

  /** Limits run out and hours begin with nothing happening on screen. */
  private fun tick() {
    if (getSystemService(PowerManager::class.java).isInteractive) scan(0)
    main.postDelayed({ tick() }, if (lastLimited.isEmpty()) 15_000 else 5_000)
  }

  private fun reloadInstalled() {
    browsers = Phone.browsers(this)
    essentials = Phone.essentials(this)
    labels = Phone.launchable(this).associate { it.pkg to it.label }
    webApps = WebApps.find(this, labels.keys, browsers)
    installedAt = SystemClock.elapsedRealtime()
    StoreWatch.closeNew(this).firstOrNull()?.let { (pkg, label) ->
      screen.show(
        BlockScreen.Block(
          getString(R.string.lock_new_app_title, plainName(label)), icon = appIcon(pkg), glyph = R.drawable.lock_glyph_lock,
          chip = getString(R.string.lock_new_app_chip), chipGlyph = R.drawable.lock_glyph_shield,
        ),
      )
    }
  }

  private sealed interface Hit {
    data class Closed(val rule: Rule) : Hit
    data class Site(val rule: Rule, val browser: Boolean) : Hit
    data class UnreadableBrowser(val label: String) : Hit
    data object PhoneLocked : Hit
    data object NoEnglish : Hit
    data object Tampering : Hit
  }

  private fun scanNow() {
    scanAt = Long.MAX_VALUE
    if (SystemClock.elapsedRealtime() - installedAt > 5 * 60_000) reloadInstalled()
    val nowUp = SystemClock.elapsedRealtime()
    val sinceLast = (nowUp - lastScan).coerceIn(0, 20_000)
    if (lastLimited.isNotEmpty()) LockStore.addUse(this, lastLimited, sinceLast)
    // free time only: while «اول انگلیسی» closes things, what's used instead isn't a habit (Usage)
    if (lastShown.isNotEmpty() && getSystemService(PowerManager::class.java).isInteractive && !English.closed(this, LockClock.now(this))) {
      Usage.add(this, lastShown, sinceLast)
    }
    lastScan = nowUp

    val seen = HashSet<Int>()
    val limited = LinkedHashSet<String>()
    var again = false
    val covers = ArrayList<Rect>()
    var browserUp = false
    var noRoot = false
    val shown = ArrayList<String>()
    val wins = appWindows().map { it to runCatching { it.root }.getOrNull() }
    browserWindows = wins.count { (_, r) -> r?.packageName?.toString() in browsers }
    // The install question on top (Madar's own update, most of all) is a dialog: going home or covering the window
    // behind it took the question away too. While it is up nothing behind it can be used, and it is watched itself.
    // Only Madar's own question (it names Madar), and only what lies under it: an app beside it (split screen) stays closed.
    // Play Protect asks too («scan this app?», «harmful app blocked») from Play's own window: that one only while Madar is
    // installing an update of its own (an install session of Madar's), as Play is closed like any app otherwise.
    val askingWin = wins.firstOrNull { (w, r) ->
      val p = r?.packageName?.toString()
      w.isActive && r != null && (p in Guard.installers || (p == Stores.PLAY && updating() && dialog(w))) && namesMadar(r, question = p == Stores.PLAY)
    }
    val asking = askingWin?.let { (w, _) -> Rect().also { w.getBoundsInScreen(it) } }
    for ((w, root) in wins) {
      if (root == null) { noRoot = true; continue }
      val pkg = root.packageName?.toString() ?: continue
      if (pkg in browsers) browserUp = true
      if (w === askingWin?.first && pkg == Stores.PLAY) {
        // the question itself stays, but not a page of Play's that turns the lock off (Guard)
        seen += w.id
        if (Guard.watches(this, pkg) && LockStore.guarded(this) && Guard.tampering(this, root)) { again = true; stop(w, root, pkg, Hit.Tampering, covers) }
        continue
      }
      if (asking != null && w !== askingWin?.first && pkg !in Guard.installers && Rect().also { w.getBoundsInScreen(it) }.contains(asking)) { seen += w.id; continue }
      seen += w.id
      if (pkg in webApps) learn(w, pkg)
      val host = if (pkg in browsers) browserHost(w, root, pkg) else null
      val web = if (pkg in browsers) webApp(w, pkg, host) else null
      val hit = check(w, root, pkg, host, web, limited)
      if (hit == null) {
        tries.remove(w.id)
        if (web != null) shown += web else if (counts(w, pkg)) shown += pkg
        continue
      }
      again = true
      stop(w, root, pkg, hit, covers)
    }
    lastShown = shown
    // Madar's page isn't up, whatever the browser last said; not when a window couldn't be read — often the
    // browser's own, for a moment, and the page left up then was closed, as the
    // browser says nothing more. A window that stays unreadable (some never can be read) doesn't keep it on for long.
    if (!browserUp && (!noRoot || noRootTries >= 8) && asking == null) MadarTab.noBrowserWindow()
    lastHost.keys.retainAll(seen)
    tries.keys.retainAll(seen)
    lastLimited = limited.toList()
    screen.cover(covers)
    noRootTries = if (noRoot) noRootTries + 1 else 0
    if (again) scan(700) else if (noRoot && noRootTries <= 8) scan(150)
  }

  /** An app's time on screen that tells what the user reaches for (Usage): not Madar, its page or what is always open. */
  private fun counts(w: AccessibilityWindowInfo, pkg: String): Boolean {
    if (pkg == packageName || pkg !in labels || pkg in essentials) return false
    return pkg !in browsers || !(MadarTab.onScreen(pkg) || inMadarTask(w, pkg) || madarTaskShown(pkg))
  }

  private fun appWindows(): List<AccessibilityWindowInfo> {
    val all = if (Build.VERSION.SDK_INT >= 30) {
      windowsOnAllDisplays.let { map -> (0 until map.size()).flatMap { map.valueAt(it) } }
    } else {
      windows
    }
    return all.filter { it.type == AccessibilityWindowInfo.TYPE_APPLICATION }
  }

  /**
   * [web]: the browser's window is the page of this installed web app (WebApps), which then counts as
   * that app everywhere — always open, the app's own rules, the rules of its site — not as the browser.
   */
  private fun check(
    w: AccessibilityWindowInfo, root: AccessibilityNodeInfo, browserPkg: String, host: String?, web: String?, limited: MutableSet<String>,
  ): Hit? {
    if (browserPkg == packageName) return null
    if (Guard.watches(this, browserPkg) && LockStore.guarded(this) && Guard.tampering(this, root)) return Hit.Tampering
    val now = LockClock.now(this)
    if (now < LockStore.openUntil(this)) return null

    val pkg = web ?: browserPkg
    val isBrowser = web == null && pkg in browsers
    val siteHost = host ?: web?.let { webApps[it]?.host }
    if (now < LockStore.lockUntil(this) && !openInPhoneLock(w, root, pkg, isBrowser, host)) return Hit.PhoneLocked
    if (English.closed(this, now) && English.closes(this, pkg) && !openInPhoneLock(w, root, pkg, isBrowser, host)) return Hit.NoEnglish

    val minute = LockClock.minuteOfDay(this, now)
    fun closed(rule: Rule): Boolean {
      if (rule.mode == Mode.LIMIT) limited += rule.key
      return rule.closed(minute, if (rule.mode == Mode.LIMIT) LockStore.used(this, rule.key) else 0)
    }
    val rules = LockStore.rules(this)
    rules.firstOrNull { Families.sameApp(it, pkg, labels[pkg]) && closed(it) }?.let { return Hit.Closed(it) }

    val sites = rules.filter { it.kind == Kind.SITE }
    if (sites.isEmpty()) return null
    if (siteHost != null) return sites.firstOrNull { Sites.matches(siteHost, it.target) && closed(it) }?.let { Hit.Site(it, isBrowser) }
    if (isBrowser && pkg !in Phone.addressBars) {
      return if (sites.any { it.closed(minute, LockStore.used(this, it.key)) }) Hit.UnreadableBrowser(labels[pkg] ?: pkg) else null
    }
    // no address to read: an installed web app, or a browser inside another app
    val title = pageTitle(w, root) ?: return null
    return sites.firstOrNull { Sites.titleMatches(title, it.target) && closed(it) }?.let { Hit.Site(it, isBrowser) }
  }

  private fun openInPhoneLock(w: AccessibilityWindowInfo, root: AccessibilityNodeInfo, pkg: String, isBrowser: Boolean, host: String?): Boolean {
    if (isBrowser) {
      if (pkg in LockStore.alwaysOpen(this)) return true
      // Madar's own site in its own task: the page shows an address when the browser couldn't check the site's link
      // to the app for a moment (a bad network) — still Madar
      if (host != null) return host == madarHost && (inMadarTask(w, pkg) || madarTaskShown(pkg))
      return MadarTab.onScreen(pkg) || inMadarTask(w, pkg) || madarTaskShown(pkg) || pageTitle(w, root) == getString(R.string.app_name)
    }
    // parts of the system with no icon of their own (permission questions, file pickers…) stay
    return pkg in essentials || pkg in LockStore.alwaysOpen(this) || pkg !in labels
  }

  /**
   * Madar's own page: the browser window sits in one of Madar's own tasks (the app opened it there,
   * as a verified TWA with no address bar; any other site in it shows one, so [host] isn't null).
   * Chrome 158 no longer gives the page's title to accessibility services, so the title alone
   * would close Madar itself. The window's task isn't public API: read from its description, where
   * it follows the window's title — a title of the app's choosing, so a description with the field
   * more than once counts as no answer. The task must also show this same browser on top. Where any
   * of that is missing, only the title is left.
   */
  private fun inMadarTask(w: AccessibilityWindowInfo, pkg: String): Boolean {
    val id = taskOf(w) ?: return false
    val am = getSystemService(ActivityManager::class.java) ?: return false
    return am.appTasks.any { t ->
      runCatching { t.taskInfo.let { it.taskId == id && it.topActivity?.packageName == pkg } }.getOrDefault(false)
    }
  }

  /**
   * Where the window doesn't say its task (some phones) and the browser's word was lost (Madar restarted, an update):
   * one of Madar's own tasks shows this browser and is on screen, and it is the only window of the browser there is —
   * a second one (split screen, a pop-up) could be anything.
   */
  private fun madarTaskShown(pkg: String): Boolean {
    if (Build.VERSION.SDK_INT < 31 || browserWindows != 1) return false
    val am = getSystemService(ActivityManager::class.java) ?: return false
    return am.appTasks.any { t ->
      runCatching { t.taskInfo.let { it.isVisible && it.topActivity?.packageName == pkg } }.getOrDefault(false)
    }
  }

  private var browserWindows = 0

  /** A window smaller than the screen it is on: a question over something, not a page of the app. */
  private fun dialog(w: AccessibilityWindowInfo): Boolean {
    val r = Rect().also { w.getBoundsInScreen(it) }
    val screen = resources.displayMetrics
    return r.width() < screen.widthPixels * 0.97 || r.height() < screen.heightPixels * 0.8
  }

  /** Madar is installing an update of its own (Updater's session, made in the last quarter of an hour). */
  private fun updating(): Boolean {
    if (Build.VERSION.SDK_INT < 30) return false
    val since = System.currentTimeMillis() - 15 * 60_000
    // still open (a finished or abandoned session isn't listed), for Madar itself
    return runCatching {
      packageManager.packageInstaller.mySessions.any { it.appPackageName == packageName && it.createdMillis > since }
    }.getOrDefault(false)
  }

  /**
   * A window with Madar's name on a line of its own: the install question for Madar's own update. [question]: Play's
   * window, which must also be a question, not a page — nothing to type in (a search for «مدار» would show the name too).
   */
  private fun namesMadar(root: AccessibilityNodeInfo, question: Boolean = false): Boolean {
    var named = false
    val name = getString(R.string.app_name)
    val queue = ArrayDeque(listOf(root))
    var left = 200
    while (queue.isNotEmpty() && left-- > 0) {
      val node = queue.removeFirst()
      // the label as the installer shows it, maybe wrapped in direction marks
      val t = node.text?.toString().orEmpty().filterNot { it in '\u200E'..'\u200F' || it in '\u202A'..'\u202E' || it in '\u2066'..'\u2069' }.trim()
      if (question && node.isEditable) return false
      if (t == name) { named = true; if (!question) return true }
      for (i in 0 until node.childCount) node.getChild(i)?.let { queue.addLast(it) }
    }
    return named && queue.isEmpty()
  }
  private val madarHost by lazy { Sites.host(BuildConfig.SITE_URL) }

  /** The window's task, read from its description (see [inMadarTask]); null where it isn't given. */
  private fun taskOf(w: AccessibilityWindowInfo): Int? {
    val found = TASK.findAll(w.toString()).toList()
    if (found.size != 1) return null
    return found[0].groupValues[1].toIntOrNull()?.takeIf { it >= 0 }
  }

  /** A web app's own window: its task is where the browser will show its pages. */
  private fun learn(w: AccessibilityWindowInfo, pkg: String) {
    taskOf(w)?.takeIf { WebApps.inTask(this, it) != pkg }?.let {
      Log.i(TAG, "web app task $it")
      WebApps.remember(this, it, pkg)
    }
  }

  private fun learn(windowId: Int, pkg: String) {
    appWindows().firstOrNull { it.id == windowId }?.let { learn(it, pkg) }
  }

  /**
   * The installed web app this browser window is the page of: its task is one a web app's window opened,
   * or the window has the web app's name (WebApps), for this browser; and no address of another site
   * shows (a link out opens the browser's bar there).
   */
  private fun webApp(w: AccessibilityWindowInfo, pkg: String, host: String?): String? {
    val task = taskOf(w)
    val found = task?.let { WebApps.inTask(this, it) }
      ?: WebApps.named(webApps, pkg, w.title?.toString())?.also { app -> task?.let { WebApps.remember(this, it, app) } }
      ?: return null
    val info = webApps[found] ?: return null
    if (info.browser != pkg) return null
    if (host != null && (info.host == null || !Sites.matches(host, info.host))) return null
    return found
  }

  /**
   * The address bar hides while a page scrolls, so the last address holds until the bar shows another. In a web
   * app's window too: a link out to another site stays that site, even once its bar hides (it only fails closed).
   */
  private fun browserHost(w: AccessibilityWindowInfo, root: AccessibilityNodeInfo, pkg: String): String? {
    var bar = false
    for (id in Phone.addressBars[pkg].orEmpty()) {
      val node = root.findAccessibilityNodeInfosByViewId("$pkg:id/$id").firstOrNull() ?: continue
      bar = true
      if (node.isFocused) return null // an address being typed is not a page yet
      Sites.host(node.text?.toString().orEmpty())?.let {
        lastHost[w.id] = it
        return it
      }
    }
    if (bar) lastHost.remove(w.id) // a new tab, or a search
    return lastHost[w.id]
  }

  /** The title of the page filling this window, if it is one. */
  private fun pageTitle(w: AccessibilityWindowInfo, root: AccessibilityNodeInfo): String? {
    val frame = Rect().also { w.getBoundsInScreen(it) }
    val queue = ArrayDeque(listOf(root))
    var left = 160
    while (queue.isNotEmpty() && left-- > 0) {
      val node = queue.removeFirst()
      if (node.className == "android.webkit.WebView") {
        val r = Rect().also { node.getBoundsInScreen(it) }
        val big = r.width().toLong() * r.height() * 2 > frame.width().toLong() * frame.height()
        val title = node.text?.toString()?.trim().orEmpty().ifEmpty { node.contentDescription?.toString()?.trim().orEmpty() }
        if (big && title.isNotEmpty()) return title
      }
      for (i in 0 until node.childCount) node.getChild(i)?.let { queue.addLast(it) }
    }
    return null
  }

  private fun stop(w: AccessibilityWindowInfo, root: AccessibilityNodeInfo, pkg: String, hit: Hit, covers: MutableList<Rect>) {
    val n = (tries[w.id] ?: 0) + 1
    tries[w.id] = n
    val pip = w.isInPictureInPictureMode
    if (pip) root.performAction(AccessibilityNodeInfo.ACTION_DISMISS)

    // Going home didn't take it away: a floating window. From here on only that window is
    // blacked out (its top edge stays, to close it by) and the rest of the phone is free.
    if (n > 2 && floating(w)) {
      covers += Rect().also { w.getBoundsInScreen(it) }
      return screen.hideMessage()
    }
    val focused = w.isActive && w.isFocused
    val leave: () -> Unit = {
      if (hit is Hit.Site && hit.browser && !pip && n <= 4) {
        // leave the page, not the browser; a tab left on the page would close the browser for good
        if (n == 1 && focused) performGlobalAction(GLOBAL_ACTION_BACK) else blankPage(pkg)
      } else if (!pip || n > 1) {
        performGlobalAction(GLOBAL_ACTION_HOME)
      }
      Unit
    }
    if (n > 1) return leave()

    // The first time: Madar's page goes up over the app first and the app is sent away once the page is
    // on screen (BlockScreen.show runs [leave] then). Added in the middle of the going-home animation, the
    // page sometimes stayed black on a Samsung until it was touched (2026-12-17).
    Log.i(TAG, "stop $n ${hit.javaClass.simpleName} pkg=$pkg pip=$pip")
    if (hit is Hit.Tampering) {
      return screen.show(BlockScreen.Block(getString(R.string.lock_tamper_title), glyph = R.drawable.lock_glyph_shield, note = getString(R.string.lock_tamper_text)), leave)
    }
    if (hit is Hit.NoEnglish) {
      countStop("english")
      return screen.show(english(), leave)
    }
    val name = plainName(
      when (hit) {
        is Hit.Closed -> hit.rule.label
        is Hit.Site -> hit.rule.label
        is Hit.UnreadableBrowser -> hit.label
        else -> getString(R.string.lock_phone)
      },
    )
    val title = getString(R.string.lock_closed_title, name)
    screen.show(
      when (hit) {
        is Hit.Closed -> why(hit.rule).let { (chip, glyph) -> BlockScreen.Block(title, icon = appIcon(hit.rule.target), glyph = R.drawable.lock_glyph_lock, chip = chip, chipGlyph = glyph) }
        is Hit.Site -> why(hit.rule).let { (chip, glyph) -> BlockScreen.Block(title, glyph = R.drawable.lock_glyph_globe, chip = chip, chipGlyph = glyph) }
        is Hit.UnreadableBrowser -> BlockScreen.Block(title, icon = appIcon(pkg), glyph = R.drawable.lock_glyph_globe, note = getString(R.string.lock_browser_text))
        else -> BlockScreen.Block(
          title, glyph = R.drawable.lock_glyph_phone,
          chip = getString(R.string.lock_until, Fa.time(this, LockStore.lockUntil(this))), chipGlyph = R.drawable.lock_glyph_clock,
        )
      },
      leave,
    )
    countStop(name)
  }

  private fun countStop(name: String) {
    val t = SystemClock.elapsedRealtime()
    if (lastStop.first != name || t - lastStop.second > 10_000) LockStore.countStop(this)
    lastStop = name to t
  }

  /** «اول انگلیسی»: how much is left of today's, and the way to the English page. */
  private fun english(): BlockScreen.Block {
    val s = English.now(this)
    val now = LockClock.now(this)
    val left = s.goal * 60_000L - English.doneMs(s, now, LockClock.zone(this))
    val running = s.runAt > 0 && now - s.runAt < s.runMs
    return BlockScreen.Block(
      getString(R.string.lock_english_title), glyph = R.drawable.lock_glyph_phone,
      chip = getString(if (running) R.string.lock_english_running else R.string.lock_english_left, Fa.span(left)),
      chipGlyph = R.drawable.lock_glyph_hourglass,
      go = "english", goLabel = getString(if (running) R.string.lock_english_back else R.string.lock_english_go),
    )
  }

  private fun appIcon(pkg: String) = runCatching { packageManager.getApplicationIcon(pkg) }.getOrNull()

  private fun floating(w: AccessibilityWindowInfo): Boolean {
    val r = Rect().also { w.getBoundsInScreen(it) }
    val d = resources.displayMetrics
    return r.width().toLong() * r.height() * 10 < d.widthPixels.toLong() * d.heightPixels * 8
  }

  /** The reason in a word or two, and its little picture. */
  private fun why(rule: Rule): Pair<String, Int> = when (rule.mode) {
    Mode.ALWAYS -> getString(R.string.lock_always) to R.drawable.lock_glyph_lock
    Mode.LIMIT -> getString(R.string.lock_limit_done, Fa.digits(rule.minutes)) to R.drawable.lock_glyph_hourglass
    Mode.HOURS -> getString(R.string.lock_until, Fa.clock(rule.to)) to R.drawable.lock_glyph_clock
    Mode.NO_INSTALL -> getString(R.string.lock_new_app_chip) to R.drawable.lock_glyph_shield // a store under it is never closed whole
  }

  private fun blankPage(pkg: String) {
    val open = Intent(Intent.ACTION_VIEW, "https://www.google.com/".toUri()).setPackage(pkg)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(Browser.EXTRA_APPLICATION_ID, packageName)
    runCatching { startActivity(open) }.onFailure { performGlobalAction(GLOBAL_ACTION_HOME) }
  }

  companion object {
    private const val TAG = "MadarLock"
    private val TASK = Regex("""taskId=(-?\d+)""")

    @Volatile private var instance: LockService? = null

    /** The rules changed: look again now. */
    fun poke() {
      instance?.let { s -> s.main.post { s.scan(0) } }
    }
  }
}
