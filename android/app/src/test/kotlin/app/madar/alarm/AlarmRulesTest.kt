package app.madar.alarm

import app.madar.alarm.AlarmRules.due
import app.madar.alarm.AlarmRules.next
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AlarmRulesTest {
  private val t = 1_797_000_000_000L
  private val min = 60_000L
  private val hour = 60 * min
  private fun r(title: String, at: Long) = Reminder(title, at)

  @Test fun ringsAtItsTimeAndNotBefore() {
    val items = listOf(r("آب", t))
    assertTrue(due(items, emptyList(), t - 5 * min).isEmpty())
    assertEquals(items, due(items, emptyList(), t))
    assertEquals(t, next(items, emptyList(), t - 5 * min))
  }

  @Test fun ringsOnce() {
    val items = listOf(r("آب", t))
    assertTrue(due(items, items, t + min).isEmpty())
    assertNull(next(items, items, t + min))
  }

  @Test fun itsPushIsTheSameReminder() {
    val rung = listOf(r("آب", t))
    assertTrue(AlarmRules.among(rung, r("‫آب‬", t + 40_000)))
    assertFalse(AlarmRules.among(rung, r("نان", t)))
    // the same words again later in the day are another reminder
    assertFalse(AlarmRules.among(rung, r("آب", t + 20 * min)))
  }

  @Test fun siteAndPushTogetherRingAsOne() {
    val items = listOf(r("آب", t), r("‫آب‬", t + 30_000))
    assertEquals(1, due(items, emptyList(), t + min).size)
  }

  @Test fun aLongTitleCutByThePush() {
    val long = "ک".repeat(300)
    assertTrue(AlarmRules.sameTitle(long, "ک".repeat(159) + "…"))
    assertFalse(AlarmRules.sameTitle("کار…", "کار بزرگ"))
  }

  @Test fun directionMarksDoNotCount() {
    assertEquals("جلسه ۱۲", AlarmRules.plain("‫جلسه ‏۱۲‬"))
  }

  @Test fun lateRingsAndTooLateDoesNot() {
    val items = listOf(r("آب", t))
    assertEquals(1, due(items, emptyList(), t + 3 * hour).size)
    assertTrue(due(items, emptyList(), t + 7 * hour).isEmpty())
    assertNull(next(items, emptyList(), t + 7 * hour))
  }

  @Test fun nextIsTheEarliestStillToRing() {
    val items = listOf(r("ب", t + 2 * hour), r("الف", t + hour), r("رفته", t))
    assertEquals(t + hour, next(items, listOf(r("رفته", t)), t + min))
  }

  @Test fun twoAtOnce() {
    val items = listOf(r("ب", t), r("الف", t))
    assertEquals(2, due(items, emptyList(), t).size)
  }
}
