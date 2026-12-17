package app.madar.lock

import org.junit.Assert.assertEquals
import org.junit.Test

class UsageTest {
  private val days = mapOf(
    "2026-11-01" to mapOf("ancient.app" to 50 * 3600_000L), // before the month kept: doesn't count
    "2026-12-11" to mapOf("insta" to 2 * 3600_000L, "chat" to 600_000L, "madar.always" to 9 * 3600_000L),
    "2026-12-17" to mapOf("insta" to 3600_000L, "game" to 4 * 3600_000L, "tiny" to 30_000L),
  )
  private val from = "2026-11-18"

  @Test fun mostUsedFirstWithinTheDays() {
    assertEquals(listOf("game", "insta", "chat"), Usage.rank(days, from, setOf("madar.always")))
  }

  @Test fun underAMinuteIsNoHabit() {
    assert("tiny" !in Usage.rank(days, from, emptySet()))
  }

  @Test fun onlyTheTopN() {
    assertEquals(listOf("madar.always", "game"), Usage.rank(days, from, emptySet(), 2))
    assertEquals(4, Usage.rank(days, from, emptySet(), 5).size)
  }

  @Test fun onlyTheMonthKept() {
    assert("ancient.app" !in Usage.rank(days, from, emptySet()))
    assertEquals(setOf("2026-12-11", "2026-12-17"), Usage.prune(days, from).keys)
  }

  @Test fun aFadedFavouriteDropsOutAfterSevenCountedDays() {
    // used a lot on one day, then seven more days with time counted and none for it: off the list
    val later = (1..7).associate { "2026-12-${10 + it}" to mapOf("chat" to 3600_000L) }
    val withOld = later + ("2026-12-10" to mapOf("old.fav" to 50 * 3600_000L))
    assertEquals(listOf("chat"), Usage.rank(withOld, from, emptySet()))
    // with one of those days missing, it is still within the last seven counted days
    assertEquals(listOf("old.fav", "chat"), Usage.rank(withOld - "2026-12-17", from, emptySet()))
  }

  @Test fun daysWithNothingCountedChangeNothing() {
    // a week of English never done (no free time, so nothing counted) leaves the list as it was
    val idle = (18..24).associate { "2026-12-$it" to emptyMap<String, Long>() }
    assertEquals(Usage.rank(days, from, emptySet()), Usage.rank(days + idle, from, emptySet()))
  }
}
