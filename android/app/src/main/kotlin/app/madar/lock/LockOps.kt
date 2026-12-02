package app.madar.lock

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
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
  class Pending(val op: String, val action: () -> Unit)

  @Volatile var pending: Pending? = null

  fun run(c: Context, op: String, a: JSONObject): JSONObject = when (op) {
    "state" -> state(c)
    "apps" -> JSONObject().put("apps", JSONArray(Phone.launchable(c).map { app(c, it.pkg, it.label) }))
    "site" -> JSONObject().put("host", siteHost(c, a.optString("text")))
    "rule.put" -> putRule(c, a)
    "rule.remove" -> {
      val old = LockStore.rules(c).firstOrNull { it.key == a.getString("key") } ?: return state(c)
      gate(c, op, true) { LockStore.remove(c, old) }
    }
    "open.close" -> { LockStore.setOpenUntil(c, 0); state(c) }
    "phone.lock" -> {
      if (!Phone.serviceOn(c)) fail("اول «اجازهٔ دیدن پنجره‌ها» رو روشن کن")
      val minutes = minutes(a)
      LockStore.setLockUntil(c, LockClock.now(c) + minutes * 60_000L)
      state(c)
    }
    "phone.unlock" -> gate(c, op, true) { LockStore.setLockUntil(c, 0) }
    "always.add" -> {
      val pkg = a.getString("pkg")
      gate(c, op, phoneLocked(c)) { LockStore.setAlwaysOpen(c, LockStore.alwaysOpen(c) + pkg) }
    }
    "always.remove" -> { LockStore.setAlwaysOpen(c, LockStore.alwaysOpen(c) - a.getString("pkg")); state(c) }
    "open.for" -> {
      val minutes = a.getInt("minutes").takeIf { it in setOf(15, 60, 180) } ?: fail("bad minutes")
      gate(c, op, true, always = true) {
        LockStore.setOpenUntil(c, LockClock.now(c) + minutes * 60_000L)
        LockSession.end() // open for a while is not leave to change the rules
      }
    }
    "off" -> gate(c, op, true, always = true) {
      if (Guard.adminOn(c)) Guard.dropAdmin(c)
      LockStore.clearPassword(c)
    }
    "reset.start" -> { if (LockStore.hasPassword(c) && LockStore.resetAt(c) == 0L) LockStore.startReset(c); state(c) }
    "reset.cancel" -> { LockStore.cancelReset(c); state(c) }
    // the page left the view: the sitting the password opened ends with it
    "leave" -> { LockSession.end(); pending = null; state(c) }
    else -> fail("unknown op $op")
  }

  fun state(c: Context): JSONObject {
    LockStore.finishResetIfDue(c)
    val now = LockClock.now(c)
    return JSONObject()
      .put("service", Phone.serviceOn(c))
      .put("admin", Guard.adminOn(c))
      .put("password", LockStore.hasPassword(c))
      .put("editing", LockSession.editing)
      .put("now", now)
      .put("openUntil", LockStore.openUntil(c))
      .put("lockUntil", LockStore.lockUntil(c))
      .put("resetAt", LockStore.resetAt(c))
      .put("waitMs", LockStore.waitMs(c))
      .put("stops", LockStore.stopsToday(c))
      .put("minPassword", LockStore.MIN_PASSWORD)
      .put("rules", JSONArray(LockStore.rules(c).map { rule(c, it) }))
      .put("alwaysOpen", JSONArray(LockStore.alwaysOpen(c).map { app(c, it, null) }.sortedBy { it.getString("label").lowercase() }))
  }

  // ---- rules

  private fun putRule(c: Context, a: JSONObject): JSONObject {
    val r = a.getJSONObject("rule")
    val kind = Kind.valueOf(r.getString("kind"))
    val mode = Mode.valueOf(r.getString("mode"))
    val target = if (kind == Kind.SITE) siteHost(c, r.getString("target"), allowListed = true) else r.getString("target")
    val label = if (kind == Kind.SITE) target else r.optString("label").ifBlank { target }
    val minutes = if (mode == Mode.LIMIT) minutes(r) else 0
    val from = if (mode == Mode.HOURS) clock(r.getInt("from")) else 0
    val to = if (mode == Mode.HOURS) clock(r.getInt("to")) else 0
    val new = Rule(kind, target, label, mode, minutes, from, to)
    val old = if (a.optBoolean("isNew")) null else LockStore.rules(c).firstOrNull { it.key == new.key }
    if (old == null && LockStore.rules(c).any { it.key == new.key }) {
      fail(if (kind == Kind.APP) "این اپ توی فهرست هست" else "این سایت توی فهرست هست")
    }
    return gate(c, "rule.put", loosens(old, new)) {
      LockStore.put(c, new)
      // the site is the first way around a closed app: it goes on the list with it, as rows of their own
      if (old == null && new.kind == Kind.APP) {
        Families.of(new.target)?.domains.orEmpty().forEach { d ->
          val site = new.copy(kind = Kind.SITE, target = d, label = d)
          if (LockStore.rules(c).none { it.key == site.key }) LockStore.put(c, site)
        }
      }
    }
  }

  private fun siteHost(c: Context, text: String, allowListed: Boolean = false): String {
    val host = Sites.host(text)?.removePrefix("m.") ?: fail("مثل youtube.com")
    if (!allowListed && LockStore.rules(c).any { it.kind == Kind.SITE && it.target == host }) fail("این سایت توی فهرست هست")
    return host
  }

  private fun minutes(o: JSONObject) = o.optInt("minutes").takeIf { it in 1..1440 } ?: fail("بین ۱ تا ۱۴۴۰ دقیقه")

  private fun clock(m: Int) = m.takeIf { it in 0 until 24 * 60 } ?: fail("bad time")

  private fun phoneLocked(c: Context) = LockClock.now(c) < LockStore.lockUntil(c)

  // ---- password

  /** [always]: even inside an editing sitting. */
  private fun gate(c: Context, op: String, needed: Boolean, always: Boolean = false, action: () -> Unit): JSONObject {
    if (!needed || !LockStore.guarded(c) || (LockSession.editing && !always)) {
      pending = null
      action()
      return state(c)
    }
    pending = Pending(op, action)
    return JSONObject().put("needPassword", true).put("waitMs", LockStore.waitMs(c))
  }

  /** The password was right: the change that waited for it. */
  fun runPending(): String? {
    val p = pending ?: return null
    pending = null
    LockSession.start()
    p.action()
    return p.op
  }

  // ---- what the page draws

  private fun rule(c: Context, r: Rule) = JSONObject()
    .put("key", r.key).put("kind", r.kind.name).put("target", r.target).put("label", r.label)
    .put("mode", r.mode.name).put("minutes", r.minutes).put("from", r.from).put("to", r.to)
    .put("usedMin", LockStore.used(c, r.key) / 60_000)
    .apply { if (r.kind == Kind.APP) put("icon", icon(c, r.target)) }

  private fun app(c: Context, pkg: String, label: String?): JSONObject {
    val name = label ?: runCatching {
      c.packageManager.getApplicationLabel(c.packageManager.getApplicationInfo(pkg, 0)).toString()
    }.getOrDefault(pkg)
    return JSONObject().put("pkg", pkg).put("label", name).put("icon", icon(c, pkg))
  }

  private val icons = ConcurrentHashMap<String, String>()

  /** The app's launcher icon as a small PNG for an <img>; "" when it has none. */
  private fun icon(c: Context, pkg: String): String = icons.getOrPut(pkg) {
    runCatching {
      val d = c.packageManager.getApplicationIcon(pkg)
      val size = 96
      val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
      d.setBounds(0, 0, size, size)
      d.draw(Canvas(bmp))
      val out = ByteArrayOutputStream()
      bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
      "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }.getOrDefault("")
  }

  private fun fail(message: String): Nothing = throw IllegalArgumentException(message)
}
