package app.madar.lock

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Build
import android.os.SystemClock
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.ConcurrentHashMap

/**
 * What the site's «قفل» view may ask of the phone (LockBridge). Making things stricter is
 * always free; making them looser, once someone holds the password, waits here for it:
 * the page gets {needPassword} and opens LockLinkActivity, which asks and then runs it.
 */
object LockOps {
  /**
   * A loosening waiting for the password. [what] is written here, never taken from the page, and
   * the password sheet shows it: whoever holds the password sees exactly what they let through (so a
   * name an app gave itself goes in through plainName).
   */
  class Pending(val op: String, val what: String, val action: () -> Unit) {
    val at = SystemClock.elapsedRealtime()
  }

  @Volatile var pending: Pending? = null

  /** Only a request from the last couple of minutes can be let through. */
  fun waiting(): Pending? = pending?.takeIf { SystemClock.elapsedRealtime() - it.at < 2 * 60_000 }

  fun run(c: Context, op: String, a: JSONObject): JSONObject = when (op) {
    "state" -> state(c)
    "apps" -> JSONObject().put("apps", JSONArray(Phone.launchable(c).map { app(c, it.pkg, it.label) }))
    "site" -> JSONObject().put("host", siteHost(c, a.optString("text")))
    "rule.put" -> putRule(c, a)
    "rules.put" -> putRules(c, a)
    "rule.remove" -> {
      val old = LockStore.rules(c).firstOrNull { it.key == a.getString("key") } ?: return state(c)
      gate(c, op, true, "«${plainName(old.label)}» از فهرست بسته‌ها برداشته بشه") { LockStore.remove(c, old); LockStore.yours(c, old) }
    }
    "open.close" -> { LockStore.setOpenUntil(c, 0); state(c) }
    "phone.lock" -> {
      if (!Phone.serviceOn(c)) fail("اول «اجازهٔ دیدن پنجره‌ها» رو روشن کن")
      val minutes = minutes(a)
      LockStore.setLockUntil(c, LockClock.now(c) + minutes * 60_000L)
      state(c)
    }
    "phone.unlock" -> gate(c, op, true, "قفل کل گوشی همین الان باز بشه") { LockStore.setLockUntil(c, 0) }
    // «اول انگلیسی» (English): the page says what the English page knows and when its timer starts and stops; the phone counts
    "english.on" -> {
      if (!Phone.serviceOn(c)) fail("اول «اجازهٔ دیدن پنجره‌ها» رو روشن کن")
      val was = English.load(c)
      val top = a.optBoolean("top")
      val count = topCount(a, was.count)
      // already on: only what tightens (a lower goal, a rest day from today, the most used apps or fewer of them would loosen it for free)
      if (was.on) {
        English.sync(c, goal(a), weekday(a))
        if (was.top && !English.scopeLoosens(was, top, count) && (!top || count != was.count)) English.setScope(c, top, count)
      } else {
        English.on(c, goal(a), weekday(a), top, count)
      }
      state(c)
    }
    // everything ⇄ the N most used apps, and how many: fewer closed lets more through, so it waits for the password like «off»
    "english.scope" -> {
      val was = English.load(c)
      val top = a.optBoolean("top")
      val count = topCount(a, was.count)
      val what = if (!was.top) "«اول انگلیسی» فقط ${Fa.digits(count)} اپ پرکار رو ببنده، نه کل گوشی"
        else "«اول انگلیسی» به‌جای ${Fa.digits(was.count)} اپ پرکار فقط ${Fa.digits(count)} تا رو ببنده"
      gate(c, op, English.scopeLoosens(was, top, count), what) { English.setScope(c, top, count) }
    }
    "english.off" -> gate(c, op, English.load(c).on, "«اول انگلیسی» خاموش بشه و گوشی دیگه منتظر انگلیسی نمونه") { English.off(c) }
    "english.sync" -> { English.sync(c, goal(a), weekday(a)); state(c) }
    "english.start" -> {
      English.sync(c, goal(a), weekday(a))
      English.start(c, a.optInt("minutes").takeIf { it in 1..180 } ?: fail("bad minutes"))
      state(c)
    }
    "english.stop" -> { English.stop(c); state(c) }
    // one app (pkg) or several at once (pkgs, 1.26+): one password for all of them
    "always.add" -> {
      val pkgs = a.optJSONArray("pkgs")?.let { arr -> List(arr.length()) { arr.getString(it) } } ?: listOf(a.getString("pkg"))
      val add = pkgs.distinct().filter { it !in LockStore.alwaysOpen(c) && it != c.packageName }.takeIf { it.isNotEmpty() && it.size <= 60 }
        ?: return state(c)
      val names = add.map { "«${plainName(appLabel(c, it))}»" }
      val list = if (names.size == 1) names[0] else names.dropLast(1).joinToString("، ") + " و " + names.last()
      gate(c, op, phoneLocked(c), "$list موقع قفل کل گوشی باز ${if (names.size == 1) "بمونه" else "بمونن"}") {
        LockStore.setAlwaysOpen(c, LockStore.alwaysOpen(c) + add)
      }
    }
    "always.remove" -> { LockStore.setAlwaysOpen(c, LockStore.alwaysOpen(c) - a.getString("pkg")); state(c) }
    "open.for" -> {
      val minutes = a.getInt("minutes").takeIf { it in setOf(15, 60, 180) } ?: fail("bad minutes")
      gate(c, op, true, "همه‌چیز ${Fa.span(minutes * 60_000L)} باز بشه") {
        LockStore.setOpenUntil(c, LockClock.now(c) + minutes * 60_000L)
      }
    }
    "off" -> gate(c, op, true, "قفل کامل خاموش بشه و رمز برداشته بشه") {
      if (Guard.adminOn(c)) Guard.dropAdmin(c)
      LockStore.clearPassword(c)
    }
    // starting the lost-password week is not here: it takes a tap on the phone's own sheet (madar://lock/reset)
    "reset.cancel" -> { LockStore.cancelReset(c); state(c) }
    // the page left the view: a request still waiting for the password goes with it
    "leave" -> { pending = null; state(c) }
    // the home-screen widgets share this channel (widget/Widgets.op): the site's snapshot and the hidden page's sign-in
    "widget.snapshot", "widget.session", "widget.signout" -> app.madar.widget.Widgets.op(c, op, a)
    else -> fail("unknown op $op")
  }

  fun state(c: Context): JSONObject {
    LockStore.finishResetIfDue(c)
    val now = LockClock.now(c)
    return JSONObject()
      .put("service", Phone.serviceOn(c))
      .put("admin", Guard.adminOn(c))
      .put("password", LockStore.hasPassword(c))
      .put("now", now)
      .put("openUntil", LockStore.openUntil(c))
      .put("lockUntil", LockStore.lockUntil(c))
      .put("resetAt", LockStore.resetAt(c))
      .put("waitMs", LockStore.waitMs(c))
      .put("stops", LockStore.stopsToday(c))
      .put("minPassword", LockStore.MIN_PASSWORD)
      .put("rules", JSONArray(LockStore.listed(c).map { rule(c, it) }))
      // the stores that can be «بدون نصب تازه» (Mode.NO_INSTALL); an app without this has no such mode
      .put("stores", JSONArray(Stores.packages.toList()))
      .put("alwaysOpen", JSONArray(LockStore.alwaysOpen(c).map { app(c, it, null) }.sortedBy { it.getString("label").lowercase() }))
      .put("english", English.info(c).also { en ->
        // «اپ‌های پرکار»: which ones it closes now (none yet while it is still learning), and the counts there are to pick from
        en.put("counts", JSONArray(Usage.COUNTS))
        if (en.optBoolean("top")) Usage.top(c, en.getInt("count"))?.let { top -> en.put("apps", JSONArray(top.map { app(c, it, null) })) } ?: en.put("learning", true)
      })
  }

  // ---- rules

  private fun putRule(c: Context, a: JSONObject): JSONObject {
    val r = a.getJSONObject("rule")
    val kind = Kind.valueOf(r.getString("kind"))
    val target = if (kind == Kind.SITE) siteHost(c, r.getString("target"), allowListed = true) else r.getString("target")
    // the label also matches renamed and cloned copies of the app (Families.sameApp): it comes from
    // the phone, never from the page, or renaming a rule would quietly let a copy through
    val label = when {
      kind == Kind.SITE -> target
      else -> LockStore.rules(c).firstOrNull { it.kind == Kind.APP && it.target == target }?.label ?: appLabel(c, target)
    }
    val new = withMode(Rule(kind, target, label), r)
    val old = if (a.optBoolean("isNew")) null else LockStore.rules(c).firstOrNull { it.key == new.key }
    if (old == null && LockStore.rules(c).any { it.key == new.key }) {
      fail(if (kind == Kind.APP) "این اپ توی فهرست هست" else "این سایت توی فهرست هست")
    }
    val what = if (old == null) "" else "«${plainName(old.label)}» بشه ${describe(new)} (الان: ${describe(old)})"
    return gate(c, "rule.put", loosens(old, new), what) {
      LockStore.put(c, new)
      LockStore.yours(c, new)
      // the site is the first way around a closed app: it goes on the list with it, as rows of their own
      if (old == null && new.kind == Kind.APP) {
        Families.of(new.target)?.domains.orEmpty().forEach { d ->
          val site = new.copy(kind = Kind.SITE, target = d, label = d)
          if (LockStore.rules(c).none { it.key == site.key }) LockStore.put(c, site)
        }
      }
    }
  }

  /** Several rules that are already listed, changed at once (1.36+): one password for all of them. */
  private fun putRules(c: Context, a: JSONObject): JSONObject {
    val arr = a.getJSONArray("rules")
    val listed = LockStore.rules(c).associateBy { it.key }
    val changes = List(arr.length()) { i ->
      val r = arr.getJSONObject(i)
      val old = listed[r.getString("key")] ?: fail("این مورد دیگه توی فهرست نیست")
      old to withMode(old, r)
    }.filter { (old, new) -> old != new }
    // the sheet names every one that loosens, those with the same change together
    val loose = changes.filter { (old, new) -> loosens(old, new) }
    val what = loose.groupBy({ (old, new) -> describe(new) to describe(old) }, { (old, _) -> "«${plainName(old.label)}»" })
      .map { (change, names) -> "${names.joinToString("، ")} ${if (names.size == 1) "بشه" else "بشن"} ${change.first} (الان: ${change.second})" }
      .joinToString("\n", prefix = if (loose.size > 1) "${Fa.digits(loose.size)} مورد با هم:\n" else "")
    return gate(c, "rules.put", loose.isNotEmpty(), what) {
      LockStore.putAll(c, changes.map { it.second })
      changes.forEach { LockStore.yours(c, it.second) }
    }
  }

  /** [rule] with the mode and times the page asks for, checked. */
  private fun withMode(rule: Rule, r: JSONObject): Rule {
    val mode = Mode.valueOf(r.getString("mode"))
    if (mode == Mode.NO_INSTALL && (rule.kind != Kind.APP || rule.target !in Stores.packages)) fail("این حالت فقط برای فروشگاه برنامه‌هاست")
    return rule.copy(
      mode = mode,
      minutes = if (mode == Mode.LIMIT) minutes(r) else 0,
      from = if (mode == Mode.HOURS) clock(r.getInt("from")) else 0,
      to = if (mode == Mode.HOURS) clock(r.getInt("to")) else 0,
    )
  }

  private fun siteHost(c: Context, text: String, allowListed: Boolean = false): String {
    val host = Sites.host(text)?.removePrefix("m.") ?: fail("مثل youtube.com")
    if (!allowListed && LockStore.rules(c).any { it.kind == Kind.SITE && it.target == host }) fail("این سایت توی فهرست هست")
    return host
  }

  private fun minutes(o: JSONObject) = o.optInt("minutes").takeIf { it in 1..1440 } ?: fail("بین ۱ تا ۱۴۴۰ دقیقه")

  private fun goal(o: JSONObject) = o.optInt("goal").takeIf { it in 1..180 } ?: fail("bad goal")

  private fun weekday(o: JSONObject) = o.optInt("rest", -1).takeIf { it in 0..6 } ?: fail("bad rest day")

  /** How many of the most used apps «اول انگلیسی» closes: one of Usage.COUNTS, [was] when the page doesn't say. */
  private fun topCount(o: JSONObject, was: Int) =
    if (!o.has("count")) was else o.optInt("count").takeIf { it in Usage.COUNTS } ?: fail("bad count")

  private fun clock(m: Int) = m.takeIf { it in 0 until 24 * 60 } ?: fail("bad time")

  // «اول انگلیسی» closes the phone the same way, so its open list is just as guarded meanwhile
  private fun phoneLocked(c: Context) = LockClock.now(c).let { it < LockStore.lockUntil(c) || English.closed(c, it) }

  private fun appLabel(c: Context, pkg: String) = runCatching {
    c.packageManager.getApplicationLabel(c.packageManager.getApplicationInfo(pkg, 0)).toString()
  }.getOrDefault(pkg)

  private fun describe(r: Rule) = when (r.mode) {
    Mode.ALWAYS -> "همیشه بسته"
    Mode.LIMIT -> "روزی ${Fa.digits(r.minutes)} دقیقه"
    Mode.HOURS -> "بسته از ${Fa.clock(r.from)} تا ${Fa.clock(r.to)}"
    Mode.NO_INSTALL -> "باز، ولی برنامه‌ای که تازه ازش نصب بشه بسته می‌مونه"
  }

  // ---- password

  /**
   * Every loosening asks for the password, each on its own: one right password lets through the
   * one change it was shown, not a while of free changes (and not the pages that switch the lock off).
   */
  private fun gate(c: Context, op: String, needed: Boolean, what: String, action: () -> Unit): JSONObject {
    if (!needed || !LockStore.guarded(c)) {
      pending = null
      action()
      return state(c)
    }
    pending = Pending(op, what, action)
    return JSONObject().put("needPassword", true).put("waitMs", LockStore.waitMs(c))
  }

  /** The password was right: the one change that waited for it. */
  fun runPending(): String? {
    val p = waiting() ?: return null
    pending = null
    p.action()
    return p.op
  }

  // ---- what the page draws

  private fun rule(c: Context, r: Rule) = JSONObject()
    .put("key", r.key).put("kind", r.kind.name).put("target", r.target).put("label", r.label)
    .put("mode", r.mode.name).put("minutes", r.minutes).put("from", r.from).put("to", r.to)
    .put("usedMin", LockStore.used(c, r.key) / 60_000)
    .apply { if (r.kind == Kind.APP) put("icon", icon(c, r.target)) }

  private fun app(c: Context, pkg: String, label: String?) =
    JSONObject().put("pkg", pkg).put("label", label ?: appLabel(c, pkg)).put("icon", icon(c, pkg))

  private val icons = ConcurrentHashMap<String, String>()

  /**
   * The app's launcher icon as a small WebP for an <img>; "" when it has none. Lossy: a few hundred
   * of them go to the page in one list (PNG was ~5 KB each, and LockBridge sends it all in pieces).
   */
  private fun icon(c: Context, pkg: String): String = icons.getOrPut(pkg) {
    runCatching {
      val d = c.packageManager.getApplicationIcon(pkg)
      val size = 96
      val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
      d.setBounds(0, 0, size, size)
      d.draw(Canvas(bmp))
      val out = ByteArrayOutputStream()
      val webp = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) Bitmap.CompressFormat.WEBP_LOSSY else @Suppress("DEPRECATION") Bitmap.CompressFormat.WEBP
      bmp.compress(webp, 80, out)
      "data:image/webp;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }.getOrDefault("")
  }

  private fun fail(message: String): Nothing = throw IllegalArgumentException(message)
}
