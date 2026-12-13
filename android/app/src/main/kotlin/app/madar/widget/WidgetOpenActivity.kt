package app.madar.widget

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.core.net.toUri
import app.madar.BuildConfig
import app.madar.LauncherActivity
import app.madar.lock.LockBridge

/**
 * A widget opens Madar at a view («امروز», «بریف», «قفل»): the page that is already up and connected
 * just switches to it (it came up in Madar's task, in front of the page); otherwise the site from
 * scratch at ?view=, like LockLinkActivity does for «قفل».
 */
class WidgetOpenActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    app.madar.lock.MadarTab.launching()
    val view = intent?.getStringExtra(Widgets.EXTRA_VIEW)?.takeIf { it in Widgets.VIEWS } ?: "today"
    if (isTaskRoot || !LockBridge.show(view)) {
      runCatching {
        startActivity(
          Intent(Intent.ACTION_VIEW, (BuildConfig.SITE_URL + "?view=$view").toUri(), this, LauncherActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
            .putExtra(LauncherActivity.EXTRA_FRESH, true),
        )
      }
    }
    finish()
  }

  override fun finish() {
    super.finish()
    if (Build.VERSION.SDK_INT >= 34) overrideActivityTransition(OVERRIDE_TRANSITION_CLOSE, 0, 0)
    else @Suppress("DEPRECATION") overridePendingTransition(0, 0)
  }
}
