package app.madar.lock

/** What the user chose to close. Pure Kotlin: tested in RulesTest. */
enum class Kind { APP, SITE }

/** NO_INSTALL: only for an app store (Stores) — the store is open, an app it newly installs is closed (StoreWatch). */
enum class Mode { ALWAYS, LIMIT, HOURS, NO_INSTALL }

/**
 * target: package name, or a bare domain (youtube.com). [minutes] a day for LIMIT;
 * closed from [from] to [to] (minutes of the day, may cross midnight) for HOURS.
 */
data class Rule(
  val kind: Kind,
  val target: String,
  val label: String,
  val mode: Mode = Mode.ALWAYS,
  val minutes: Int = 0,
  val from: Int = 0,
  val to: Int = 0,
) {
  val key get() = "$kind:$target"

  /** The whole app is closed now (a NO_INSTALL store never is: the apps it newly installs are). */
  fun closed(minuteOfDay: Int, usedMs: Long): Boolean = when (mode) {
    Mode.ALWAYS -> true
    Mode.NO_INSTALL -> false
    Mode.LIMIT -> usedMs >= minutes * 60_000L
    Mode.HOURS -> when {
      from == to -> true
      from < to -> minuteOfDay in from until to
      else -> minuteOfDay >= from || minuteOfDay < to
    }
  }
}

/**
 * A name as it may stand in a sentence of Madar's own (the closed page, the password sheet). Apps name
 * themselves: no line breaks, direction marks or other invisible characters, no «» that would end the
 * quote the name stands in, and not too long. The half-space (ZWNJ) of Persian names stays. Only for
 * showing: a rule keeps the label as it is, since Families.sameApp compares it.
 */
fun plainName(name: String): String {
  val out = StringBuilder()
  var n = 0
  var i = 0
  while (i < name.length && n < 40) {
    val cp = name.codePointAt(i)
    i += Character.charCount(cp)
    if (Character.isWhitespace(cp) || Character.isSpaceChar(cp)) {
      if (out.isEmpty() || out.last() == ' ') continue
      out.append(' ')
    } else {
      if (cp == '«'.code || cp == '»'.code || cp != ZWNJ && Character.getType(cp).toByte() in INVISIBLE) continue
      out.appendCodePoint(cp)
    }
    n++
  }
  return out.trim { it == ' ' || it.code == ZWNJ }.toString().ifEmpty { "?" }
}

private const val ZWNJ = 0x200C
private val INVISIBLE = setOf(Character.CONTROL, Character.FORMAT, Character.SURROGATE, Character.PRIVATE_USE, Character.UNASSIGNED)

/** Anything but a plainly stricter change needs the password. */
fun loosens(old: Rule?, new: Rule?): Boolean = when {
  old == null -> false
  new == null -> true
  old == new || new.mode == Mode.ALWAYS -> false
  old.mode == Mode.LIMIT && new.mode == Mode.LIMIT -> new.minutes > old.minutes
  else -> true
}

/** The app stores a rule can leave open for everything but getting a new app (Mode.NO_INSTALL). */
object Stores {
  const val PLAY = "com.android.vending"
  val packages = setOf(PLAY, "com.sec.android.app.samsungapps")

  /**
   * Of the apps on the phone (package -> the package that installed it), the ones a NO_INSTALL [stores]
   * installed that weren't [known] when the mode was chosen, and that the user hasn't decided on yet
   * (a rule of their own, or always open).
   */
  fun fresh(installedBy: Map<String, String?>, stores: Set<String>, known: Set<String>, ruled: Set<String>, alwaysOpen: Set<String>): List<String> =
    installedBy.filter { (pkg, by) -> by in stores && pkg !in known && pkg !in ruled && pkg !in alwaysOpen }.keys.sorted()

  /**
   * The rules to list: one NO_INSTALL [closed] for an app that is no longer on the phone stays (getting the app again,
   * from anywhere, finds it closed) but isn't shown. All of them while the list of what is on the phone is empty.
   */
  fun listed(rules: List<Rule>, closed: Set<String>, onPhone: Set<String>): List<Rule> =
    if (onPhone.isEmpty()) rules else rules.filterNot { it.kind == Kind.APP && it.target in closed && it.target !in onPhone }
}

object Sites {
  /** "https://www.YouTube.com/shorts/x" -> "youtube.com"; null when it isn't an address (a search, say). */
  fun host(text: String): String? {
    var s = text.trim().lowercase().replace("‎", "").replace("‏", "")
    if (s.isEmpty() || s.any { it.isWhitespace() }) return null
    s = s.substringAfter("://").substringBefore('/').substringBefore('?').substringBefore('#')
      .substringAfterLast('@').substringBefore(':').trim('.')
    if (!s.contains('.') || !s.all { it.isLetterOrDigit() || it == '.' || it == '-' }) return null
    // Google Translate shows a site under its own name: www-youtube-com.translate.goog
    if (s.endsWith(".translate.goog")) {
      s = s.removeSuffix(".translate.goog").replace("--", "\u0000").replace('-', '.').replace('\u0000', '-')
    }
    return s.removePrefix("www.").takeIf { it.contains('.') }
  }

  fun matches(host: String, domain: String) = host == domain || host.endsWith(".$domain")

  /** youtube.com -> youtube, bbc.co.uk -> bbc */
  fun brand(domain: String): String {
    val parts = domain.split('.')
    if (parts.size < 2) return domain
    val second = parts[parts.size - 2]
    return if (parts.size > 2 && parts.last().length == 2 && second.length <= 3) parts[parts.size - 3] else second
  }

  /** A page with no address bar (installed web app, in-app browser) is known by its title only. */
  fun titleMatches(title: String, domain: String): Boolean {
    val t = title.trim().lowercase().replace(Regex("^\\(\\d+\\+?\\) ?"), "")
    val b = brand(domain)
    if (b.length < 3) return false
    return t == b || t == domain || SEPARATORS.any { t.endsWith("$it$b") || t.startsWith("$b$it") }
  }

  private val SEPARATORS = listOf(" - ", " – ", " — ", " | ", " • ", " · ")
}

/** Apps whose site is the obvious way around: closing the app closes the site too. */
object Families {
  data class Family(val word: String, val domains: List<String>, val packages: Set<String>)

  private val all = listOf(
    Family("instagram", listOf("instagram.com"), setOf("com.instagram.android", "com.instagram.lite")),
    Family("youtube", listOf("youtube.com", "youtu.be"), setOf("com.google.android.youtube", "org.schabi.newpipe", "com.github.libretube")),
    Family("tiktok", listOf("tiktok.com"), setOf("com.zhiliaoapp.musically", "com.ss.android.ugc.trill", "com.tiktok.lite.go")),
    Family("facebook", listOf("facebook.com"), setOf("com.facebook.katana", "com.facebook.lite")),
    Family("twitter", listOf("x.com", "twitter.com"), setOf("com.twitter.android", "com.twitter.android.lite")),
    Family("reddit", listOf("reddit.com"), setOf("com.reddit.frontpage")),
    Family("pinterest", listOf("pinterest.com"), setOf("com.pinterest", "com.pinterest.twa")),
    Family("twitch", listOf("twitch.tv"), setOf("tv.twitch.android.app")),
    Family("snapchat", listOf("snapchat.com"), setOf("com.snapchat.android")),
    Family("threads", listOf("threads.net", "threads.com"), setOf("com.instagram.barcelona")),
  )

  fun of(pkg: String): Family? = all.firstOrNull { pkg in it.packages }

  /** Is [pkg] the closed app under another name (lite, modified or cloned build)? */
  fun sameApp(rule: Rule, pkg: String, label: String?): Boolean {
    if (rule.kind != Kind.APP) return false
    if (rule.target == pkg) return true
    val family = of(rule.target)
    if (family != null) {
      if (pkg in family.packages) return true
      // the maker's other apps (YouTube Music, Studio…) are their own choice in the list
      val own = pkg.startsWith("com.google.") || pkg.startsWith("com.instagram.") || pkg.startsWith("com.facebook.")
      if (!own && (pkg.contains(family.word) || label?.lowercase()?.contains(family.word) == true)) return true
    }
    return label != null && label.equals(rule.label, ignoreCase = true)
  }
}
