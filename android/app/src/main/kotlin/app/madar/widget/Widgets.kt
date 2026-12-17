package app.madar.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Bundle
import android.speech.RecognizerIntent
import android.text.SpannableString
import android.text.style.StrikethroughSpan
import android.view.View
import android.widget.RemoteViews
import androidx.core.content.ContextCompat
import androidx.core.widget.RemoteViewsCompat
import app.madar.R
import app.madar.alarm.Alarms
import app.madar.lock.Families
import app.madar.lock.English
import app.madar.lock.Fa
import app.madar.lock.Kind as RuleKind
import app.madar.lock.LockClock
import app.madar.lock.LockStore
import app.madar.lock.Mode
import app.madar.lock.Phone
import app.madar.lock.Rule
import app.madar.lock.plainName
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.ceil

/**
 * Draws the six home-screen widgets, in the «شیشه‌ای» skin (res/drawable/widget_glass and friends).
 * Everything but «قفل» comes from the site's snapshot (WidgetStore), with the ticks not yet carried
 * laid over it; «قفل» is the phone's own (LockStore) and only shows, it never changes a thing.
 * «مادر» is never here.
 */
object Widgets {
  enum class Kind(val cls: Class<out AppWidgetProvider>, val site: Boolean) {
    TODAY(TodayWidget::class.java, true),
    NEXT(NextWidget::class.java, true),
    STREAK(StreakWidget::class.java, true),
    DUE(DueWidget::class.java, true),
    LOCK(LockWidget::class.java, false),
    ADD(AddWidget::class.java, true),
  }

  const val EXTRA_DO = "do"
  const val EXTRA_ID = "id"
  const val EXTRA_DONE = "done"
  const val EXTRA_VIEW = "view"
  val VIEWS = setOf("today", "brief", "lock", "english")

  private const val REQ_OPEN = 100
  private const val REQ_TICKS = 200
  private const val REQ_ROWS = 201
  private const val REQ_ADD = 300
  private const val REQ_VOICE = 301

  private fun ids(c: Context, k: Kind): IntArray =
    runCatching { AppWidgetManager.getInstance(c).getAppWidgetIds(ComponentName(c, k.cls)) }.getOrDefault(IntArray(0))

  fun placed(c: Context) = Kind.entries.any { ids(c, it).isNotEmpty() }

  /** A widget that needs the site (anything but «قفل») is on the home screen. */
  fun needSite(c: Context) = Kind.entries.any { it.site && ids(c, it).isNotEmpty() }

  // ---- what the site sends over the «قفل» channel (LockOps → here)

  fun op(c: Context, op: String, a: JSONObject): JSONObject = when (op) {
    "widget.snapshot" -> {
      WidgetStore.putSnap(c, a)
      Alarms.take(c, a)
      renderAll(c)
      if (WidgetStore.hasPending(c)) WidgetSync.now(c)
      // the hidden page needs its way in for a widget, and to keep what rings up to date
      JSONObject().put("needSession", (needSite(c) || Alarms.on(c)) && WidgetStore.session(c) != WidgetStore.Session.OK && !WidgetStore.hasToken(c))
    }
    "widget.session" -> {
      val hash = a.optString("token_hash")
      if (TOKEN.matches(hash)) {
        WidgetStore.putToken(c, hash)
        WidgetSync.now(c)
      }
      JSONObject()
    }
    "widget.signout" -> {
      WidgetStore.clear(c)
      Alarms.clear(c)
      WidgetPage.forget()
      renderAll(c)
      JSONObject()
    }
    else -> throw IllegalArgumentException("unknown op $op")
  }

  private val TOKEN = Regex("^[A-Za-z0-9_-]{16,200}$")

  /** Added, removed, the phone restarted: the hourly and midnight runs only while one is there, or reminders ring. */
  fun placedChanged(c: Context) {
    if (!placed(c) && !Alarms.on(c)) return WidgetSync.cancel(c)
    WidgetSync.schedule(c)
    val age = System.currentTimeMillis() - (WidgetStore.snap(c)?.optLong("at") ?: 0)
    if (age > 15 * 60_000) WidgetSync.now(c)
  }

  // ---- drawing

  fun renderAll(c: Context) {
    Kind.entries.forEach { draw(c, it, ids(c, it)) }
    planRedraw(c)
  }

  fun render(c: Context, k: Kind, ids: IntArray = ids(c, k)) {
    draw(c, k, ids)
    if (k == Kind.NEXT || k == Kind.LOCK) planRedraw(c)
  }

  /** Every minute while this process is up (MadarApp): the minutes left on «بعدی» and «قفل». */
  fun minute(c: Context) {
    draw(c, Kind.NEXT, ids(c, Kind.NEXT))
    draw(c, Kind.LOCK, ids(c, Kind.LOCK))
    // a new day while the site's list is yesterday's
    val snap = WidgetStore.snap(c)
    if (snap != null && snap.optString("day") != today() && LockClock.minuteOfDay(c, System.currentTimeMillis()) % 15 == 3) WidgetSync.now(c)
  }

  private fun draw(c: Context, k: Kind, ids: IntArray) {
    if (ids.isEmpty()) return
    val m = AppWidgetManager.getInstance(c)
    ids.forEach { id ->
      runCatching {
        val v = when (k) {
          Kind.TODAY -> today(c, id)
          Kind.NEXT -> next(c)
          Kind.STREAK -> streak(c)
          Kind.DUE -> due(c, id)
          Kind.LOCK -> lock(c, id)
          Kind.ADD -> add(c, m.getAppWidgetOptions(id))
        }
        m.updateAppWidget(id, v)
      }.onFailure { android.util.Log.w("MadarWidget", "draw $k failed", it) }
    }
  }

  /** When nothing else will: «بعدی» counts down, «قفل» opens and closes by the clock. */
  private fun planRedraw(c: Context) {
    val now = System.currentTimeMillis()
    var at = Long.MAX_VALUE
    if (ids(c, Kind.NEXT).isNotEmpty() && upcoming(c, now) != null) at = now + 5 * 60_000
    if (ids(c, Kind.LOCK).isNotEmpty() && Phone.serviceOn(c)) {
      val mod = LockClock.minuteOfDay(c, LockClock.now(c))
      LockStore.rules(c).filter { it.mode == Mode.HOURS && it.from != it.to }.forEach { r ->
        listOf(r.from, r.to).forEach { b -> at = minOf(at, now + (((b - mod + 1440) % 1440).takeIf { it > 0 } ?: 1440) * 60_000L + 5_000) }
      }
    }
    if (at != Long.MAX_VALUE) WidgetSync.redrawIn(c, at - now)
  }

  // ---- «امروز»

  private data class Task(val id: String, val title: String, val done: Boolean, val at: Int?, val min: Int)

  private class Day(val tasks: List<Task>, val open: Int, val done: Int, val late: Int, val leftMin: Int)

  /** The site's list for today, with the ticks not carried yet laid over it; null when it isn't today's. */
  private fun day(c: Context): Day? {
    val s = WidgetStore.snap(c)?.takeIf { it.optString("day") == today() } ?: return null
    val ticks = WidgetStore.ticks(c).associate { it.id to it.done }
    var open = s.optInt("open")
    var done = s.optInt("done")
    var left = s.optInt("leftMin")
    val tasks = s.optJSONArray("tasks")?.let { a ->
      (0 until a.length()).mapNotNull { i ->
        val o = a.optJSONObject(i) ?: return@mapNotNull null
        val id = o.optString("id")
        val was = o.optBoolean("done")
        val now = ticks[id] ?: was
        val min = o.optInt("min")
        if (now != was) {
          if (now) { open--; done++; left -= min } else { open++; done--; left += min }
        }
        Task(id, o.optString("t"), now, if (o.has("at")) o.optInt("at") else null, min)
      }
    }.orEmpty()
    return Day(tasks, open.coerceAtLeast(0), done.coerceAtLeast(0), s.optInt("late"), left.coerceAtLeast(0))
  }

  private fun today(c: Context, id: Int): RemoteViews {
    val v = RemoteViews(c.packageName, R.layout.widget_today)
    val open = open(c, "today")
    v.setOnClickPendingIntent(R.id.head, open)
    v.setOnClickPendingIntent(R.id.empty, open)
    v.setOnClickPendingIntent(R.id.late, open)
    val d = day(c)
    if (d == null) {
      v.setTextViewText(R.id.count, "")
      v.setTextViewText(R.id.left, "")
      v.setViewVisibility(R.id.late, View.GONE)
      return empty(v, waiting(c))
    }
    val total = d.open + d.done
    v.setTextViewText(R.id.count, if (total > 0) "${Fa.digits(d.done)} از ${Fa.digits(total)}" else "")
    v.setTextViewText(R.id.left, if (d.open > 0 && d.leftMin > 0) duration(d.leftMin) else "")
    v.setViewVisibility(R.id.late, if (d.late > 0) View.VISIBLE else View.GONE)
    v.setTextViewText(R.id.late_text, "${Fa.digits(d.late)} کار عقب‌افتاده")
    if (d.tasks.isEmpty()) return empty(v, "برای امروز کاری نیست")
    v.setViewVisibility(R.id.list, View.VISIBLE)
    v.setViewVisibility(R.id.empty, View.GONE)
    v.setPendingIntentTemplate(
      R.id.list,
      PendingIntent.getBroadcast(c, REQ_TICKS, Intent(c, WidgetActions::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE),
    )
    val items = RemoteViewsCompat.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(1)
    d.tasks.forEach { t -> items.addItem(t.id.hashCode().toLong(), taskRow(c, t)) }
    RemoteViewsCompat.setRemoteAdapter(c, v, id, R.id.list, items.build())
    return v
  }

  private fun taskRow(c: Context, t: Task) = RemoteViews(c.packageName, R.layout.widget_task_row).apply {
    setImageViewResource(R.id.box, if (t.done) R.drawable.widget_tick_done else R.drawable.widget_tick_open)
    setContentDescription(R.id.tick, if (t.done) "انجام شده — دوباره بزن تا برگرده" else "انجام شد")
    // done: struck through and faint, like the site's list
    setTextViewText(R.id.title, if (t.done) SpannableString(t.title).apply { setSpan(StrikethroughSpan(), 0, length, 0) } else t.title)
    setTextColor(R.id.title, color(c, if (t.done) R.color.w_faint else R.color.w_text))
    setTextViewText(R.id.meta, if (!t.done && t.at != null) Fa.clock(t.at) else "")
    setOnClickFillInIntent(R.id.tick, Intent().putExtra(EXTRA_DO, "tick").putExtra(EXTRA_ID, t.id).putExtra(EXTRA_DONE, !t.done))
    setOnClickFillInIntent(R.id.title, Intent().putExtra(EXTRA_DO, "open").putExtra(EXTRA_VIEW, "today"))
  }

  // ---- «بعدی»

  private data class Next(val title: String, val at: Long, val icon: String)

  /** The next thing with a time, still to come today. */
  private fun upcoming(c: Context, now: Long): Next? {
    val a = WidgetStore.snap(c)?.optJSONArray("next") ?: return null
    val day = today()
    return (0 until a.length()).asSequence().mapNotNull { a.optJSONObject(it) }
      .map { Next(it.optString("t"), it.optLong("at"), it.optString("icon")) }
      .firstOrNull { it.at > now && dayOf(it.at) == day }
  }

  private fun next(c: Context): RemoteViews {
    val v = RemoteViews(c.packageName, R.layout.widget_next)
    v.setOnClickPendingIntent(android.R.id.background, open(c, "today"))
    val now = System.currentTimeMillis()
    val x = upcoming(c, now)
    if (x != null) {
      v.setImageViewResource(R.id.icon, icon(x.icon))
      v.setTextViewText(R.id.title, x.title)
      v.setTextViewText(R.id.sub, "ساعت ${clockOf(x.at)}")
      v.setViewVisibility(R.id.sub, View.VISIBLE)
      val min = ceil((x.at - now) / 60_000.0).toInt()
      v.setViewVisibility(R.id.until, View.VISIBLE)
      when {
        min <= 1 -> { v.setTextViewText(R.id.big, "همین الان"); v.setTextViewText(R.id.small, "") }
        min < 60 -> { v.setTextViewText(R.id.big, "${Fa.digits(min)} دقیقه"); v.setTextViewText(R.id.small, "مونده") }
        else -> {
          v.setTextViewText(R.id.big, "${Fa.digits(min / 60)} ساعت")
          v.setTextViewText(R.id.small, if (min % 60 > 0) "و ${Fa.digits(min % 60)} دقیقه مونده" else "مونده")
        }
      }
      return v
    }
    v.setViewVisibility(R.id.until, View.GONE)
    val d = day(c)
    val first = d?.tasks?.firstOrNull { !it.done }
    when {
      d == null -> { v.setImageViewResource(R.id.icon, R.drawable.wi_clock); v.setTextViewText(R.id.title, "مدار"); v.setTextViewText(R.id.sub, waiting(c)) }
      first != null -> { v.setImageViewResource(R.id.icon, R.drawable.wi_list); v.setTextViewText(R.id.title, first.title); v.setTextViewText(R.id.sub, "کار بعدی امروز") }
      else -> { v.setImageViewResource(R.id.icon, R.drawable.wi_check); v.setTextViewText(R.id.title, "کاری برای امروز نمونده"); v.setTextViewText(R.id.sub, "") }
    }
    v.setViewVisibility(R.id.sub, if (d != null && first == null) View.GONE else View.VISIBLE)
    return v
  }

  // ---- «زنجیره»

  private fun streak(c: Context): RemoteViews {
    val v = RemoteViews(c.packageName, R.layout.widget_streak)
    v.setOnClickPendingIntent(android.R.id.background, open(c, "today"))
    val s = WidgetStore.snap(c)?.optJSONObject("streak")
    if (s == null) {
      v.setTextViewText(R.id.days, "—")
      v.setTextViewText(R.id.sub, waiting(c))
      return v
    }
    v.setTextViewText(R.id.days, "${Fa.digits(s.optInt("days"))} روز")
    val fresh = WidgetStore.snap(c)?.optString("day") == today()
    val risk = s.optBoolean("atRisk")
    v.setTextViewText(R.id.sub, if (!fresh) "" else if (risk) "امروز هنوز کاری تموم نکردی" else "امروز ثبت شد")
    v.setTextColor(R.id.sub, color(c, if (fresh && risk && s.optInt("days") > 0) R.color.w_amber2 else R.color.w_muted))
    return v
  }

  // ---- «سررسیدها»

  private fun due(c: Context, id: Int): RemoteViews {
    val v = RemoteViews(c.packageName, R.layout.widget_list)
    head(c, v, R.drawable.wi_bell, R.color.crimson_text, "سررسیدها", "")
    val open = open(c, "brief")
    v.setOnClickPendingIntent(R.id.head, open)
    v.setOnClickPendingIntent(R.id.empty, open)
    val s = WidgetStore.snap(c) ?: return empty(v, waiting(c))
    val a = s.optJSONArray("due")
    if (a == null || a.length() == 0) return empty(v, "سررسید نزدیکی نیست")
    rowsTemplate(c, v)
    val items = RemoteViewsCompat.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(1)
    for (i in 0 until a.length()) {
      val o = a.optJSONObject(i) ?: continue
      val hot = o.optInt("n") <= 0
      val r = listRow(c, icon(o.optString("icon")), if (hot) R.color.w_rose else R.color.crimson_text, o.optString("t"), o.optString("sub"), if (hot) R.color.w_rose else R.color.w_muted)
      r.setOnClickFillInIntent(R.id.row, Intent().putExtra(EXTRA_VIEW, "brief"))
      items.addItem(i.toLong(), r)
    }
    RemoteViewsCompat.setRemoteAdapter(c, v, id, R.id.list, items.build())
    return v
  }

  // ---- «قفل»

  private fun lock(c: Context, id: Int): RemoteViews {
    val v = RemoteViews(c.packageName, R.layout.widget_list)
    val open = open(c, "lock")
    v.setOnClickPendingIntent(R.id.head, open)
    v.setOnClickPendingIntent(R.id.empty, open)
    val now = LockClock.now(c)
    val en = English.now(c)
    val note = when {
      LockStore.lockUntil(c) > now -> "کل گوشی تا ${Fa.time(c, LockStore.lockUntil(c))}"
      LockStore.openUntil(c) > now -> "باز تا ${Fa.time(c, LockStore.openUntil(c))}"
      English.closed(en, now, LockClock.zone(c)) ->
        "انگلیسی: ${Fa.digits(English.doneMs(en, now, LockClock.zone(c)) / 60_000)} از ${Fa.digits(en.goal)} دقیقه"
      else -> ""
    }
    head(c, v, R.drawable.wi_lock, R.color.w_rose, "قفل امروز", note)
    if (!Phone.serviceOn(c)) return empty(v, "قفل خاموشه")
    val rules = LockStore.listed(c)
    // a closed app's site is on the list as a row of its own (LockOps): once is enough here
    val withApp = rules.filter { it.kind == RuleKind.APP }.flatMap { Families.of(it.target)?.domains.orEmpty() }.toSet()
    val mod = LockClock.minuteOfDay(c, now)
    val shown = rules.filterNot { it.kind == RuleKind.SITE && it.target in withApp }.map { r -> r to lockLine(c, r, mod) }
      .sortedWith(compareBy({ it.second.order }, { it.second.rank }))
    if (shown.isEmpty()) return empty(v, "چیزی بسته نیست")
    rowsTemplate(c, v)
    val items = RemoteViewsCompat.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(1)
    shown.forEachIndexed { i, (r, line) ->
      val row = listRow(c, R.drawable.wi_lock, R.color.w_muted, plainName(r.label), line.text, line.color)
      // an app shows its own icon, filling the square; a site, the lock
      if (r.kind == RuleKind.APP) appIcon(c, r.target)?.let {
        row.setImageViewBitmap(R.id.app, it)
        row.setViewVisibility(R.id.app, View.VISIBLE)
        row.setViewVisibility(R.id.icon, View.GONE)
        row.setInt(R.id.icon_box, "setBackgroundResource", 0)
      }
      row.setOnClickFillInIntent(R.id.row, Intent().putExtra(EXTRA_VIEW, "lock"))
      items.addItem(i.toLong(), row)
    }
    RemoteViewsCompat.setRemoteAdapter(c, v, id, R.id.list, items.build())
    return v
  }

  private class Line(val text: String, val color: Int, val order: Int, val rank: Long)

  private fun lockLine(c: Context, r: Rule, mod: Int): Line = when (r.mode) {
    Mode.LIMIT -> {
      val left = r.minutes * 60_000L - LockStore.used(c, r.key)
      if (left > 0) Line("${Fa.span(left)} مونده", R.color.w_amber2, 0, left) else Line("امروز تموم شد", R.color.w_rose, 0, 0)
    }
    Mode.HOURS -> when {
      r.from == r.to -> Line("همیشه بسته", R.color.w_muted, 2, 0)
      r.closed(mod, 0) -> Line("بسته تا ${Fa.clock(r.to)}", R.color.w_rose, 1, 0)
      else -> Line("از ${Fa.clock(r.from)} بسته", R.color.w_muted, 1, 1)
    }
    Mode.ALWAYS -> Line("همیشه بسته", R.color.w_muted, 2, 0)
    Mode.NO_INSTALL -> Line("بدون نصب تازه", R.color.w_muted, 2, 0)
  }

  private val icons = HashMap<String, Bitmap?>()

  private fun appIcon(c: Context, pkg: String): Bitmap? = synchronized(icons) {
    icons.getOrPut(pkg) {
      runCatching {
        val d = c.packageManager.getApplicationIcon(pkg)
        val size = 72
        Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888).also { b -> d.setBounds(0, 0, size, size); d.draw(Canvas(b)) }
      }.getOrNull()
    }
  }

  // ---- «افزودن»

  private fun add(c: Context, opts: Bundle?): RemoteViews {
    val v = RemoteViews(c.packageName, R.layout.widget_add)
    v.setOnClickPendingIntent(R.id.add, PendingIntent.getActivity(c, REQ_ADD, Intent(c, AddTaskActivity::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
    v.setOnClickPendingIntent(
      R.id.voice,
      PendingIntent.getActivity(c, REQ_VOICE, Intent(c, AddTaskActivity::class.java).putExtra(AddTaskActivity.EXTRA_VOICE, true), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE),
    )
    val width = opts?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH) ?: 0
    v.setViewVisibility(R.id.voice, if ((width in 1 until 100) || !canHear(c)) View.GONE else View.VISIBLE)
    return v
  }

  fun canHear(c: Context) = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).resolveActivity(c.packageManager) != null

  // ---- shared

  private fun empty(v: RemoteViews, text: String): RemoteViews {
    v.setViewVisibility(R.id.list, View.GONE)
    v.setViewVisibility(R.id.empty, View.VISIBLE)
    v.setTextViewText(R.id.empty, text)
    return v
  }

  /** No list of today's yet: on its way, or the site has to be opened once (for the hidden page's sign-in). */
  private fun waiting(c: Context) = if (WidgetStore.canSync(c)) "یه لحظه…" else "مدار رو یه بار باز کن"

  private fun head(c: Context, v: RemoteViews, icon: Int, tint: Int, title: String, note: String) {
    v.setImageViewResource(R.id.head_icon, icon)
    v.setInt(R.id.head_icon, "setColorFilter", color(c, tint))
    v.setTextViewText(R.id.head_title, title)
    v.setTextViewText(R.id.head_note, note)
  }

  /** Rows of «سررسیدها» and «قفل» only open Madar: straight to the activity, no stop on the way. */
  private fun rowsTemplate(c: Context, v: RemoteViews) {
    v.setViewVisibility(R.id.list, View.VISIBLE)
    v.setViewVisibility(R.id.empty, View.GONE)
    v.setPendingIntentTemplate(
      R.id.list,
      PendingIntent.getActivity(c, REQ_ROWS, Intent(c, WidgetOpenActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE),
    )
  }

  private fun listRow(c: Context, icon: Int, tint: Int, title: String, sub: String, subColor: Int) =
    RemoteViews(c.packageName, R.layout.widget_list_row).apply {
      setImageViewResource(R.id.icon, icon)
      setInt(R.id.icon, "setColorFilter", color(c, tint))
      setTextViewText(R.id.title, title)
      setTextViewText(R.id.sub, sub)
      setViewVisibility(R.id.sub, if (sub.isEmpty()) View.GONE else View.VISIBLE)
      setTextColor(R.id.sub, color(c, subColor))
    }

  fun open(c: Context, view: String): PendingIntent = PendingIntent.getActivity(
    c, REQ_OPEN + VIEWS.indexOf(view),
    Intent(c, WidgetOpenActivity::class.java).putExtra(EXTRA_VIEW, view).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
  )

  private fun icon(name: String) = when (name) {
    "bell" -> R.drawable.wi_bell
    "language" -> R.drawable.wi_lang
    "credit-card" -> R.drawable.wi_card
    "screwdriver-wrench", "hammer" -> R.drawable.wi_wrench
    "list-check" -> R.drawable.wi_list
    else -> R.drawable.wi_clock
  }

  private fun color(c: Context, res: Int) = ContextCompat.getColor(c, res)

  private val zone: ZoneId get() = ZoneId.systemDefault()
  private fun today() = LocalDate.now(zone).toString()
  private fun dayOf(ms: Long) = Instant.ofEpochMilli(ms).atZone(zone).toLocalDate().toString()
  private fun clockOf(ms: Long) = Instant.ofEpochMilli(ms).atZone(zone).toLocalTime().let { Fa.clock(it.hour * 60 + it.minute) }

  /** The site's formatDuration. */
  private fun duration(min: Int): String {
    val h = min / 60
    val m = min % 60
    return when {
      h > 0 && m > 0 -> "${Fa.digits(h)} ساعت و ${Fa.digits(m)} دقیقه"
      h > 0 -> "${Fa.digits(h)} ساعت"
      else -> "${Fa.digits(m)} دقیقه"
    }
  }
}
