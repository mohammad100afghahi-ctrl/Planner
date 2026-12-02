package app.madar.lock

import android.app.Activity
import android.app.AlertDialog
import android.app.TimePickerDialog
import android.app.admin.DevicePolicyManager
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.widget.BaseAdapter
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.ScrollView
import android.widget.Toast
import androidx.core.net.toUri
import androidx.core.widget.doAfterTextChanged
import app.madar.R
import kotlin.concurrent.thread

/**
 * The «قفل» page. Making things stricter is always free; making them looser, once
 * someone holds the password, asks for it.
 */
class LockActivity : Activity() {
  private val ui by lazy { Ui(this) }
  private lateinit var page: LinearLayout

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    page = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      layoutDirection = View.LAYOUT_DIRECTION_RTL
    }
    val scroll = ScrollView(this).apply {
      addView(page)
      isFillViewport = true
      setOnApplyWindowInsetsListener { _, insets ->
        val (top, bottom) = if (Build.VERSION.SDK_INT >= 30) {
          val i = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
          i.top to i.bottom
        } else {
          @Suppress("DEPRECATION")
          insets.systemWindowInsetTop to insets.systemWindowInsetBottom
        }
        page.setPadding(ui.dp(16), top + ui.dp(20), ui.dp(16), bottom + ui.dp(28))
        insets
      }
    }
    setContentView(scroll)
  }

  override fun onResume() {
    super.onResume()
    LockStore.finishResetIfDue(this)
    render()
  }

  override fun onDestroy() {
    if (isFinishing) LockSession.end()
    super.onDestroy()
  }

  // ---- page

  private fun render() {
    page.removeAllViews()
    page.addView(ui.text("قفل", 24f, Ui.WHITE, bold = true))
    val stops = LockStore.stopsToday(this)
    if (stops > 0) page.addView(ui.text("امروز ${Fa.digits(stops)} بار جلوت رو گرفت", 13f, Ui.MUTED), ui.margins(top = 4))
    setupCard()?.let { page.addView(it, ui.margins(top = 18)) }
    openNowCard()?.let { page.addView(it, ui.margins(top = 14)) }
    page.addView(rulesCard(Kind.APP, "اپ‌های بسته", "افزودن اپ") { pickApp("کدوم اپ بسته بشه؟", ::newAppRule) }, ui.margins(top = 14))
    page.addView(rulesCard(Kind.SITE, "سایت‌های بسته", "افزودن سایت", ::askSite), ui.margins(top = 14))
    page.addView(phoneCard(), ui.margins(top = 14))
    if (LockStore.hasPassword(this)) page.addView(passwordCard(), ui.margins(top = 14))
  }

  private fun setupCard(): View? {
    val service = Phone.serviceOn(this)
    val admin = Guard.adminOn(this)
    val password = LockStore.hasPassword(this)
    if (service && admin && password) return null
    return ui.card().apply {
      addView(ui.text("روشن کردن قفل", 15f, Ui.WHITE, bold = true))
      fun step(title: String, done: Boolean, action: () -> Unit) =
        addView(ui.row(title, if (done) "روشن" else "بزن", if (done) Ui.GREEN else Ui.CRIMSON_TEXT, onClick = if (done) null else action), ui.margins(top = 4))
      step("۱. اجازهٔ دیدن پنجره‌ها", service, ::openAccessibility)
      step("۲. جلوگیری از حذف", admin, ::openAdmin)
      step("۳. رمز، دست یه نفر دیگه", password, ::newPassword)
      if (!service) {
        addView(
          ui.text("اگه گزینه‌ش خاکستری بود: یه بار بزنش، بعد از صفحهٔ اطلاعات اپ ← ⋮ ← «Allow restricted settings» رو بزن و برگرد.", 12f, Ui.MUTED),
          ui.margins(top = 8),
        )
        addView(ui.button("صفحهٔ اطلاعات اپ") { open(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:$packageName".toUri())) }, ui.margins(top = 10))
      }
    }
  }

  private fun openNowCard(): View? {
    val now = LockClock.now(this)
    val until = LockStore.openUntil(this)
    if (now >= until) return null
    return ui.card().apply {
      addView(ui.text("همه‌چیز تا ساعت ${Fa.time(this@LockActivity, until)} بازه", 14f, Ui.CRIMSON_TEXT, bold = true))
      addView(ui.button("همین الان ببند", primary = true) { LockStore.setOpenUntil(this@LockActivity, 0); render() }, ui.margins(top = 12))
    }
  }

  private fun rulesCard(kind: Kind, title: String, add: String, onAdd: () -> Unit) = ui.card().apply {
    addView(ui.text(title, 15f, Ui.WHITE, bold = true))
    LockStore.rules(this@LockActivity).filter { it.kind == kind }.forEach { rule ->
      val icon = if (kind == Kind.APP) ImageView(context).apply { setImageDrawable(iconOf(rule.target)) } else null
      addView(ui.row(rule.label, describe(rule), icon = icon) { editRule(rule) }, ui.margins(top = 4))
    }
    addView(ui.button(add, onClick = onAdd), ui.margins(top = 12))
  }

  private fun iconOf(pkg: String) = runCatching { packageManager.getApplicationIcon(pkg) }.getOrNull()

  private fun describe(rule: Rule) = when (rule.mode) {
    Mode.ALWAYS -> "همیشه"
    Mode.LIMIT -> "${Fa.digits(LockStore.used(this, rule.key) / 60_000)} از ${Fa.digits(rule.minutes)} دقیقه"
    Mode.HOURS -> "${Fa.clock(rule.from)} تا ${Fa.clock(rule.to)}"
  }

  private fun phoneCard() = ui.card().apply {
    val me = this@LockActivity
    val until = LockStore.lockUntil(me)
    val locked = LockClock.now(me) < until
    addView(ui.text("قفل کل گوشی", 15f, Ui.WHITE, bold = true))
    addView(
      ui.text(
        if (locked) "تا ساعت ${Fa.time(me, until)} قفله" else "تماس، پیامک، مخاطبین، ساعت، نقشه و مدار باز می‌مونن، با اپ‌هایی که خودت اضافه کنی.",
        12f, if (locked) Ui.CRIMSON_TEXT else Ui.MUTED,
      ),
      ui.margins(top = 4),
    )
    LockStore.alwaysOpen(me).forEach { pkg ->
      val label = runCatching { packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString() }.getOrDefault(pkg)
      addView(
        ui.row(label, "باز می‌مونه", icon = ImageView(context).apply { setImageDrawable(iconOf(pkg)) }) {
          ask("$label از فهرست بازها برداشته بشه؟", "بردار") { LockStore.setAlwaysOpen(me, LockStore.alwaysOpen(me) - pkg); render() }
        },
        ui.margins(top = 4),
      )
    }
    addView(
      ui.button("افزودن اپ همیشه باز") {
        gate(locked) { pickApp("کدوم اپ موقع قفل باز بمونه؟") { LockStore.setAlwaysOpen(me, LockStore.alwaysOpen(me) + it.pkg); render() } }
      },
      ui.margins(top = 12),
    )
    if (locked) {
      addView(ui.button("باز کردن گوشی") { gate(true) { LockStore.setLockUntil(me, 0); render() } }, ui.margins(top = 10))
    } else {
      addView(ui.button("قفل کن", primary = true, onClick = ::askPhoneLock), ui.margins(top = 10))
    }
  }

  private fun passwordCard() = ui.card().apply {
    val me = this@LockActivity
    addView(ui.text("با رمز", 15f, Ui.WHITE, bold = true))
    addView(ui.button("باز کردن موقت", onClick = ::openForAWhile), ui.margins(top = 12))
    addView(ui.button("خاموش کردن قفل") { gate(true, always = true) { turnOff() } }, ui.margins(top = 10))
    val reset = LockStore.resetAt(me)
    if (reset == 0L) {
      addView(
        ui.button("رمز گم شده") {
          ask("رمز ۷ روز دیگه برداشته می‌شه. تا اون موقع همه‌چیز بسته می‌مونه.", "شروع کن") { LockStore.startReset(me); render() }
        },
        ui.margins(top = 10),
      )
    } else {
      addView(ui.text("رمز ${Fa.span(reset - LockClock.now(me))} دیگه برداشته می‌شه", 12f, Ui.CRIMSON_TEXT), ui.margins(top = 12))
      addView(ui.button("پشیمون شدم، رمز بمونه") { LockStore.cancelReset(me); render() }, ui.margins(top = 10))
    }
  }

  // ---- rules

  private fun newAppRule(app: Phone.App) {
    val rule = Rule(Kind.APP, app.pkg, app.label)
    if (LockStore.rules(this).any { it.key == rule.key }) return toast("این اپ توی فهرست هست")
    editRule(rule, isNew = true)
  }

  private fun askSite() {
    val input = field("youtube.com", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI)
    val dialog = AlertDialog.Builder(this).setTitle("آدرس سایت").setView(padded(input)).setPositiveButton("بعدی", null).setNegativeButton("بی‌خیال", null).show()
    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
      val host = Sites.host(input.text.toString())?.removePrefix("m.")
      when {
        host == null -> input.error = "مثل youtube.com"
        LockStore.rules(this).any { it.kind == Kind.SITE && it.target == host } -> input.error = "این سایت توی فهرست هست"
        else -> { dialog.dismiss(); editRule(Rule(Kind.SITE, host, host), isNew = true) }
      }
    }
  }

  private fun editRule(rule: Rule, isNew: Boolean = false) {
    val options = listOf("همیشه بسته", "سقف روزانه", "ساعت‌های بسته") + if (isNew) emptyList() else listOf("برداشتن از فهرست")
    AlertDialog.Builder(this).setTitle(rule.label).setItems(options.toTypedArray()) { _, i ->
      val old = if (isNew) null else rule
      when (i) {
        0 -> apply(old, rule.copy(mode = Mode.ALWAYS))
        1 -> askMinutes("چند دقیقه در روز؟", rule.minutes.takeIf { it > 0 } ?: 20) { apply(old, rule.copy(mode = Mode.LIMIT, minutes = it)) }
        2 -> askTime("از ساعت", rule.from) { from -> askTime("تا ساعت", rule.to) { to -> apply(old, rule.copy(mode = Mode.HOURS, from = from, to = to)) } }
        3 -> apply(old, null)
      }
    }.setNegativeButton("بی‌خیال", null).show()
  }

  private fun apply(old: Rule?, new: Rule?) = gate(loosens(old, new)) {
    if (new == null) old?.let { LockStore.remove(this, it) } else {
      LockStore.put(this, new)
      // the site is the first way around a closed app: it goes on the list with it, as rows of their own
      if (old == null && new.kind == Kind.APP) {
        Families.of(new.target)?.domains.orEmpty().forEach { d ->
          val site = new.copy(kind = Kind.SITE, target = d, label = d)
          if (LockStore.rules(this).none { it.key == site.key }) LockStore.put(this, site)
        }
      }
    }
    render()
  }

  private fun askPhoneLock() {
    if (!Phone.serviceOn(this)) return toast("اول «اجازهٔ دیدن پنجره‌ها» رو روشن کن")
    askMinutes("چند دقیقه قفل باشه؟", 30) { minutes ->
      LockStore.setLockUntil(this, LockClock.now(this) + minutes * 60_000L)
      render()
    }
  }

  // ---- password

  /** [always]: even inside an editing sitting. */
  private fun gate(needed: Boolean, always: Boolean = false, action: () -> Unit) {
    if (!needed || !LockStore.guarded(this) || (LockSession.editing && !always)) return action()
    askPassword { LockSession.start(); action() }
  }

  private fun askPassword(onRight: () -> Unit) {
    val wait = LockStore.waitMs(this)
    if (wait > 0) return toast("چند بار اشتباه زدی؛ ${Fa.span(wait)} دیگه دوباره امتحان کن")
    val input = field("رمز", PASSWORD)
    val dialog = AlertDialog.Builder(this).setTitle("رمز قفل").setView(padded(input)).setPositiveButton("باز کن", null).setNegativeButton("بی‌خیال", null).show()
    val ok = dialog.getButton(AlertDialog.BUTTON_POSITIVE)
    ok.setOnClickListener {
      ok.isEnabled = false
      val typed = input.text.toString()
      thread {
        val right = LockStore.check(this, typed)
        runOnUiThread {
          ok.isEnabled = true
          val again = LockStore.waitMs(this)
          when {
            right -> { dialog.dismiss(); onRight() }
            again > 0 -> { dialog.dismiss(); toast("اشتباه بود؛ ${Fa.span(again)} دیگه دوباره امتحان کن") }
            else -> { input.text.clear(); input.error = "اشتباهه" }
          }
        }
      }
    }
  }

  private fun newPassword() {
    val first = field("رمز (دست‌کم ${Fa.digits(LockStore.MIN_PASSWORD)} حرف یا عدد)", PASSWORD)
    val second = field("دوباره همون رمز", PASSWORD)
    val box = padded(first).apply { addView(second, ui.margins(top = 8)) }
    val dialog = AlertDialog.Builder(this).setTitle("گوشی رو بده به کسی که رمز دستش می‌مونه")
      .setView(box).setPositiveButton("ثبت رمز", null).setNegativeButton("بی‌خیال", null).show()
    val ok = dialog.getButton(AlertDialog.BUTTON_POSITIVE)
    ok.setOnClickListener {
      val pw = first.text.toString()
      when {
        pw.length < LockStore.MIN_PASSWORD -> first.error = "کوتاهه"
        pw != second.text.toString() -> second.error = "یکی نیستن"
        else -> {
          ok.isEnabled = false
          thread {
            LockStore.setPassword(this, pw)
            runOnUiThread { dialog.dismiss(); LockSession.end(); render() }
          }
        }
      }
    }
  }

  private fun openForAWhile() = gate(true, always = true) {
    val choices = listOf("۱۵ دقیقه" to 15, "۱ ساعت" to 60, "۳ ساعت" to 180)
    AlertDialog.Builder(this).setTitle("چقدر باز باشه؟").setItems(choices.map { it.first }.toTypedArray()) { _, i ->
      LockStore.setOpenUntil(this, LockClock.now(this) + choices[i].second * 60_000L)
      LockSession.end() // open for a while is not leave to change the rules
      render()
    }.setNegativeButton("بی‌خیال") { _, _ -> LockSession.end() }.setOnCancelListener { LockSession.end() }.show()
  }

  private fun turnOff() {
    if (Guard.adminOn(this)) Guard.dropAdmin(this)
    LockStore.clearPassword(this)
    toast("رمز و محافظت برداشته شد")
    page.postDelayed({ render() }, 400)
  }

  // ---- setup pages

  private fun openAccessibility() = open(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))

  private fun openAdmin() = open(
    Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
      .putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, Guard.admin(this))
      .putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION, getString(R.string.lock_admin_description)),
  )

  private fun open(intent: Intent) {
    runCatching { startActivity(intent) }.onFailure { toast("این صفحه روی گوشیت باز نشد") }
  }

  // ---- small dialogs

  private fun pickApp(title: String, onPick: (Phone.App) -> Unit) {
    val all = Phone.launchable(this)
    var shown = all
    val adapter = object : BaseAdapter() {
      override fun getCount() = shown.size
      override fun getItem(i: Int) = shown[i]
      override fun getItemId(i: Int) = i.toLong()
      override fun getView(i: Int, convert: View?, parent: ViewGroup): View =
        ui.row(shown[i].label, "", icon = ImageView(this@LockActivity).apply { setImageDrawable(iconOf(shown[i].pkg)) }, onClick = null)
    }
    val search = field("جستجو", InputType.TYPE_CLASS_TEXT)
    val list = ListView(this).apply { this.adapter = adapter; divider = null }
    val box = padded(search).apply { addView(list, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ui.dp(420)).apply { topMargin = ui.dp(8) }) }
    val dialog = AlertDialog.Builder(this).setTitle(title).setView(box).setNegativeButton("بی‌خیال", null).show()
    search.doAfterTextChanged { q ->
      shown = all.filter { it.label.contains(q.toString().trim(), ignoreCase = true) }
      adapter.notifyDataSetChanged()
    }
    list.setOnItemClickListener { _, _, i, _ -> dialog.dismiss(); onPick(shown[i]) }
  }

  private fun askMinutes(title: String, start: Int, onOk: (Int) -> Unit) {
    val input = field("", InputType.TYPE_CLASS_NUMBER).apply { setText(start.toString()); selectAll() }
    val dialog = AlertDialog.Builder(this).setTitle(title).setView(padded(input)).setPositiveButton("باشه", null).setNegativeButton("بی‌خیال", null).show()
    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
      val n = input.text.toString().toIntOrNull()
      if (n == null || n !in 1..1440) input.error = "بین ۱ تا ۱۴۴۰" else { dialog.dismiss(); onOk(n) }
    }
  }

  private fun askTime(title: String, start: Int, onOk: (Int) -> Unit) =
    TimePickerDialog(this, { _, h, m -> onOk(h * 60 + m) }, start / 60 % 24, start % 60, true).apply { setTitle(title) }.show()

  private fun ask(message: String, yes: String, onYes: () -> Unit) {
    AlertDialog.Builder(this).setMessage(message).setPositiveButton(yes) { _, _ -> onYes() }.setNegativeButton("بی‌خیال", null).show()
  }

  private fun field(hint: String, type: Int) = EditText(this).apply {
    this.hint = hint
    inputType = type
    isSingleLine = true
    textDirection = View.TEXT_DIRECTION_FIRST_STRONG_RTL
    textAlignment = View.TEXT_ALIGNMENT_VIEW_START
    // isSingleLine resets the dots of a password field
    if (type == PASSWORD) transformationMethod = android.text.method.PasswordTransformationMethod.getInstance()
    typeface = android.graphics.Typeface.DEFAULT // a password field turns monospace, hint and all
  }

  private fun padded(child: View) = LinearLayout(this).apply {
    orientation = LinearLayout.VERTICAL
    layoutDirection = View.LAYOUT_DIRECTION_RTL
    setPadding(ui.dp(22), ui.dp(12), ui.dp(22), 0)
    addView(child)
  }

  private fun toast(s: String) = Toast.makeText(this, s, Toast.LENGTH_LONG).show()

  private companion object {
    const val PASSWORD = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
  }
}
