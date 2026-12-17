package app.madar.lock

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime
import java.time.ZoneId

class EnglishTest {
  private val zone = ZoneId.of("Asia/Baghdad")
  private fun at(text: String) = LocalDateTime.parse(text).atZone(zone).toInstant().toEpochMilli()
  private val min = 60_000L

  // 2026-12-14 is a Monday; rest = Friday (5)
  private val on = English.State().let { English.turnOn(it, 30, 5, false, 10, at("2026-12-14T07:00"), zone) }

  @Test fun daysTurnAtSeven() {
    assertEquals("2026-12-13", English.appDay(at("2026-12-14T06:59"), zone).toString())
    assertEquals("2026-12-14", English.appDay(at("2026-12-14T07:00"), zone).toString())
    assertEquals(1, English.weekday(English.appDay(at("2026-12-14T08:00"), zone)))
    assertEquals("2026-12-12", English.saturday(English.appDay(at("2026-12-14T08:00"), zone)).toString())
  }

  @Test fun closedUntilTheGoalIsTimed() {
    assertTrue(English.closed(on, at("2026-12-14T09:00"), zone))
    var s = English.start(on, 30, at("2026-12-14T09:00"), zone)
    assertTrue(English.closed(s, at("2026-12-14T09:29"), zone))
    assertFalse(English.closed(s, at("2026-12-14T09:30"), zone))
    s = English.settle(s, at("2026-12-14T09:31"), zone)
    assertEquals(30 * min, English.doneMs(s, at("2026-12-14T09:31"), zone))
    // the goal going up later the same day doesn't close it again
    s = English.sync(s, 45, 5, at("2026-12-14T12:00"), zone)
    assertFalse(English.closed(s, at("2026-12-14T12:00"), zone))
    // the next day starts from nothing, and before 07:00 it's still yesterday
    assertFalse(English.closed(s, at("2026-12-15T06:30"), zone))
    assertTrue(English.closed(s, at("2026-12-15T07:00"), zone))
  }

  @Test fun stopCountsWhatRan() {
    var s = English.start(on, 30, at("2026-12-14T09:00"), zone)
    s = English.stop(s, at("2026-12-14T09:10"), zone)
    assertEquals(10 * min, English.doneMs(s, at("2026-12-14T09:20"), zone))
    assertTrue(English.closed(s, at("2026-12-14T09:20"), zone))
    // a second start while one runs changes nothing; a new one adds up
    s = English.start(s, 20, at("2026-12-14T10:00"), zone)
    s = English.start(s, 180, at("2026-12-14T10:05"), zone)
    assertFalse(English.closed(s, at("2026-12-14T10:20"), zone))
  }

  @Test fun restDay() {
    // 2026-12-18 is a Friday
    assertFalse(English.closed(on, at("2026-12-18T09:00"), zone))
    // moving it to today (Monday) waits for next week
    val moved = English.sync(on, 30, 1, at("2026-12-14T09:00"), zone)
    assertTrue(English.closed(moved, at("2026-12-14T09:00"), zone))
    assertFalse(English.closed(moved, at("2026-12-18T09:00"), zone)) // this week's Friday still rests
    assertEquals("2026-12-19", moved.restFrom)
    assertFalse(English.closed(moved, at("2026-12-21T09:00"), zone)) // next Monday rests
    assertTrue(English.closed(moved, at("2026-12-25T09:00"), zone)) // next Friday doesn't
    // moved again within the week: still one rest day
    val again = English.sync(moved, 30, 2, at("2026-12-15T09:00"), zone)
    assertTrue(English.closed(again, at("2026-12-15T09:00"), zone))
    // back to what it is now: nothing waits
    assertEquals(English.NONE, English.sync(moved, 30, 5, at("2026-12-15T09:00"), zone).restNext)
    // the week comes: it takes over
    assertEquals(1, English.settle(moved, at("2026-12-19T08:00"), zone).rest)
    // its week has come and the site sends the same day before anything settled: it stays the rest day
    val kept = English.sync(moved, 30, 1, at("2026-12-19T08:00"), zone)
    assertEquals(1, kept.rest)
    assertEquals(English.NONE, kept.restNext)
    assertFalse(English.closed(kept, at("2026-12-21T09:00"), zone)) // Monday rests
    assertTrue(English.closed(kept, at("2026-12-25T09:00"), zone)) // Friday doesn't any more
  }

  @Test fun lowerGoalWaitsForOff() {
    val s = English.sync(on.copy(goal = 45), 30, 5, at("2026-12-14T09:00"), zone)
    assertEquals(45, s.goal)
    val off = English.State()
    assertFalse(English.closed(off, at("2026-12-14T09:00"), zone))
    assertEquals(20, English.sync(off, 20, 5, at("2026-12-14T09:00"), zone).goal)
  }

  @Test fun fewerClosedAppsAskForThePassword() {
    val all = on
    val ten = on.copy(top = true, count = 10)
    assertTrue(English.scopeLoosens(all, true, 10)) // everything → ten
    assertTrue(English.scopeLoosens(ten, true, 5)) // ten → five
    assertFalse(English.scopeLoosens(ten, true, 15)) // ten → fifteen
    assertFalse(English.scopeLoosens(ten, false, 10)) // ten → everything
    assertFalse(English.scopeLoosens(ten, true, 10))
    assertFalse(English.scopeLoosens(all.copy(on = false), true, 5)) // not on yet: nothing to loosen
  }
}
