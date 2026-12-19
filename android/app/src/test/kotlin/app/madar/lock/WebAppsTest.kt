package app.madar.lock

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WebAppsTest {
  private val apps = mapOf(
    "org.chromium.webapk.a" to WebApps.App("squoosh.app", "com.android.chrome", setOf("Squoosh", "Squoosh Test")),
    "org.chromium.webapk.b" to WebApps.App("example.com", "com.brave.browser", setOf("Example")),
    "org.chromium.webapk.c" to WebApps.App("other.com", "com.android.chrome", setOf("Twin")),
    "org.chromium.webapk.d" to WebApps.App("another.com", "com.android.chrome", setOf("Twin")),
  )

  @Test fun windowNamedLikeTheWebApp() {
    assertEquals("org.chromium.webapk.a", WebApps.named(apps, "com.android.chrome", "Squoosh"))
    assertEquals("org.chromium.webapk.a", WebApps.named(apps, "com.android.chrome", " Squoosh Test "))
    assertEquals("org.chromium.webapk.b", WebApps.named(apps, "com.brave.browser", "Example"))
  }

  @Test fun browserWindowsAreNotWebApps() {
    assertNull(WebApps.named(apps, "com.android.chrome", "Chrome: Squoosh"))
    assertNull(WebApps.named(apps, "com.android.chrome", "Chrome"))
    assertNull(WebApps.named(apps, "com.android.chrome", null))
    assertNull(WebApps.named(apps, "com.brave.browser", "Squoosh")) // another browser's web app
    assertNull(WebApps.named(apps, "com.android.chrome", "Twin")) // two with that name: neither
  }
}
