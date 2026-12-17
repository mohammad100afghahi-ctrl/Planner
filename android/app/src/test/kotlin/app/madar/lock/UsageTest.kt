package app.madar.lock

import org.junit.Assert.assertEquals
import org.junit.Test

class UsageTest {
  private val days = mapOf(
    "2026-12-09" to mapOf("old.app" to 50 * 3600_000L), // before the last seven days: doesn't count
    "2026-12-11" to mapOf("insta" to 2 * 3600_000L, "chat" to 600_000L, "madar.always" to 9 * 3600_000L),
    "2026-12-17" to mapOf("insta" to 3600_000L, "game" to 4 * 3600_000L, "tiny" to 30_000L),
  )

  @Test fun mostUsedFirstWithinTheDays() {
    assertEquals(listOf("game", "insta", "chat"), Usage.rank(days, "2026-12-11", setOf("madar.always")))
  }

  @Test fun underAMinuteIsNoHabit() {
    assert("tiny" !in Usage.rank(days, "2026-12-11", emptySet()))
  }

  @Test fun onlyTheTopN() {
    assertEquals(listOf("madar.always", "game"), Usage.rank(days, "2026-12-11", emptySet(), 2))
  }

  @Test fun aFadedFavouriteDropsOut() {
    // used a lot ten days ago, not since: not on the list any more
    assertEquals(false, "old.app" in Usage.rank(days, "2026-12-11", emptySet()))
    assertEquals(setOf("2026-12-11", "2026-12-17"), Usage.prune(days, "2026-12-11").keys)
  }
}
