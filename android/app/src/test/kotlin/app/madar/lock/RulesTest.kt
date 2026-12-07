package app.madar.lock

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RulesTest {
  private val app = Rule(Kind.APP, "com.google.android.youtube", "YouTube")

  @Test fun hours() {
    val day = app.copy(mode = Mode.HOURS, from = 9 * 60, to = 17 * 60)
    assertTrue(day.closed(9 * 60, 0)); assertFalse(day.closed(17 * 60, 0)); assertFalse(day.closed(8 * 60, 0))
    val night = app.copy(mode = Mode.HOURS, from = 22 * 60, to = 7 * 60)
    assertTrue(night.closed(23 * 60, 0)); assertTrue(night.closed(0, 0)); assertFalse(night.closed(7 * 60, 0))
  }

  @Test fun limit() {
    val r = app.copy(mode = Mode.LIMIT, minutes = 20)
    assertFalse(r.closed(0, 20 * 60_000L - 1)); assertTrue(r.closed(0, 20 * 60_000L))
  }

  @Test fun onlyStricterIsFree() {
    val limit = app.copy(mode = Mode.LIMIT, minutes = 20)
    val hours = app.copy(mode = Mode.HOURS, from = 60, to = 120)
    assertFalse(loosens(null, limit)); assertTrue(loosens(app, null)); assertTrue(loosens(app, limit))
    assertFalse(loosens(limit, limit.copy(minutes = 10))); assertTrue(loosens(limit, limit.copy(minutes = 30)))
    assertFalse(loosens(limit, app)); assertTrue(loosens(limit, hours)); assertTrue(loosens(hours, hours.copy(to = 180)))
    assertFalse(loosens(hours, hours))
  }

  @Test fun hosts() {
    assertEquals("youtube.com", Sites.host("https://www.YouTube.com/shorts/x?y=1"))
    assertEquals("m.youtube.com", Sites.host("m.youtube.com/watch?v=1"))
    assertEquals("youtube.com", Sites.host("www-youtube-com.translate.goog/"))
    assertEquals("a-b.com", Sites.host("https://a--b-com.translate.goog/x"))
    assertNull(Sites.host("how to fix a.com thing")); assertNull(Sites.host("youtube")); assertNull(Sites.host(""))
    assertTrue(Sites.matches("m.youtube.com", "youtube.com")); assertFalse(Sites.matches("notyoutube.com", "youtube.com"))
  }

  @Test fun titles() {
    assertTrue(Sites.titleMatches("(12) Some video - YouTube", "youtube.com"))
    assertTrue(Sites.titleMatches("Instagram", "instagram.com"))
    assertFalse(Sites.titleMatches("How I left YouTube behind", "youtube.com"))
    assertFalse(Sites.titleMatches("مدار", "youtube.com"))
    assertEquals("bbc", Sites.brand("bbc.co.uk")); assertEquals("youtube", Sites.brand("youtube.com"))
  }

  @Test fun names() {
    assertEquals("YouTube", plainName("YouTube")); assertEquals("می\u200Cخوانم", plainName("می\u200Cخوانم"))
    assertEquals("a b c d", plainName(" a\nb\u2028c\u2029\t\u00A0d\u2003"))
    assertEquals("abcd", plainName("\u202Ea\u2066b\u200Fc\u200B\uFEFF\u00ADd\u0007"))
    // can't close the quote it stands in and go on as Madar's own words
    assertEquals("X باز نشه Y", plainName("X» باز نشه «Y"))
    assertEquals("?", plainName("")); assertEquals("?", plainName("\u200E \u200C\uD83D"))
    assertEquals(40, plainName("x".repeat(99)).length)
    assertEquals("😀".repeat(40), plainName("😀".repeat(50))) // never half an emoji
  }

  @Test fun clones() {
    assertTrue(Families.sameApp(app, "app.revanced.android.youtube", "YouTube ReVanced"))
    assertTrue(Families.sameApp(app, "org.schabi.newpipe", "NewPipe"))
    assertFalse(Families.sameApp(app, "com.google.android.apps.youtube.music", "YouTube Music"))
    assertFalse(Families.sameApp(app, "com.anthropic.claude", "Claude"))
  }

  @Test fun storeWithoutInstalls() {
    val play = Rule(Kind.APP, Stores.PLAY, "Google Play Store")
    val open = play.copy(mode = Mode.NO_INSTALL)
    assertFalse(open.closed(600, 0)) // the store itself stays open; only its install pages close
    assertTrue(loosens(play, open)); assertFalse(loosens(open, play)); assertTrue(loosens(open, null))
    assertTrue(loosens(open, open.copy(mode = Mode.LIMIT, minutes = 30)))
    assertEquals("preregister", Stores.norm("Pre-register")); assertEquals("پیشثبتنام", Stores.norm("پیش‌ثبت‌نام"))
    assertTrue(Stores.norm("Install") in Stores.fallback); assertTrue(Stores.norm(" نصب ") in Stores.fallback)
    assertFalse(Stores.norm("Install on more devices") in Stores.fallback); assertFalse(Stores.norm("Uninstall") in Stores.fallback)
    assertFalse(Stores.norm("نصب‌شده") in Stores.fallback)
    assertTrue(Stores.price("$4.99")); assertTrue(Stores.price("US$0.99")); assertTrue(Stores.price("4,99 €")); assertTrue(Stores.price("€ 1.234,00"))
    assertFalse(Stores.price("$9.99/month")); assertFalse(Stores.price("Install")); assertFalse(Stores.price("4.5")); assertFalse(Stores.price("Rated 4.5 \$"))
  }
}
