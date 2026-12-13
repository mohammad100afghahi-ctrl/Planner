package app.madar.tv.lock

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime
import java.time.ZoneId

class TvEnglishTest {
  private val zone = ZoneId.of("Asia/Baghdad")
  private fun at(text: String) = LocalDateTime.parse(text).atZone(zone).toInstant().toEpochMilli()

  // 2026-12-14 is a Monday; rest = Friday (5)
  private val on = TvEnglish.turnOn(TvEnglish.State(), 30, 5, at("2026-12-14T07:00"), zone)

  @Test fun closedUntilReported() {
    assertTrue(TvEnglish.closed(on, at("2026-12-14T09:00"), zone))
    var s = TvEnglish.report(on, "2026-12-14", 20, 30, 5, at("2026-12-14T09:00"), zone)
    assertTrue(TvEnglish.closed(s, at("2026-12-14T09:00"), zone))
    s = TvEnglish.report(s, "2026-12-14", 30, 30, 5, at("2026-12-14T10:00"), zone)
    assertFalse(TvEnglish.closed(s, at("2026-12-14T10:00"), zone))
    // stays open the rest of the day, even with a session taken away or a higher goal
    s = TvEnglish.report(s, "2026-12-14", 10, 45, 5, at("2026-12-14T11:00"), zone)
    assertFalse(TvEnglish.closed(s, at("2026-12-15T06:59"), zone))
    assertTrue(TvEnglish.closed(s, at("2026-12-15T07:00"), zone))
  }

  @Test fun anotherDayDoesntCount() {
    val s = TvEnglish.report(on, "2026-12-13", 60, 30, 5, at("2026-12-14T09:00"), zone)
    assertTrue(TvEnglish.closed(s, at("2026-12-14T09:00"), zone))
  }

  @Test fun restAndGoal() {
    assertFalse(TvEnglish.closed(on, at("2026-12-18T09:00"), zone)) // Friday
    val moved = TvEnglish.report(on, "2026-12-14", 0, 20, 1, at("2026-12-14T09:00"), zone)
    assertEquals(30, moved.goal)
    assertTrue(TvEnglish.closed(moved, at("2026-12-14T09:00"), zone))
    assertFalse(TvEnglish.closed(moved, at("2026-12-21T09:00"), zone))
    assertTrue(TvEnglish.closed(moved, at("2026-12-25T09:00"), zone))
    // its week has come and the dashboard sends the same day: it stays the rest day
    val kept = TvEnglish.report(moved, "2026-12-21", 0, 30, 1, at("2026-12-21T09:00"), zone)
    assertEquals(1, kept.rest)
    assertEquals(TvEnglish.NONE, kept.restNext)
    assertFalse(TvEnglish.closed(kept, at("2026-12-28T09:00"), zone)) // next Monday rests
    assertTrue(TvEnglish.closed(kept, at("2026-12-25T09:00"), zone))
  }
}
