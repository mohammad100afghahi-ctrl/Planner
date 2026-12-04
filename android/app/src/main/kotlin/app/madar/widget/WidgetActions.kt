package app.madar.widget

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * A tap on a row of «امروز»: its tick (done; tapped again, not done) or its title (open Madar).
 * The tick shows at once and goes to the site with the next run of the hidden page.
 */
class WidgetActions : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.getStringExtra(Widgets.EXTRA_DO)) {
      "tick" -> {
        val id = intent.getStringExtra(Widgets.EXTRA_ID)?.takeIf { it.isNotBlank() && it.length < 100 } ?: return
        WidgetStore.tick(context, id, intent.getBooleanExtra(Widgets.EXTRA_DONE, true))
        Widgets.render(context, Widgets.Kind.TODAY)
        Widgets.render(context, Widgets.Kind.NEXT)
        WidgetSync.now(context)
      }
      "open" -> runCatching {
        context.startActivity(
          Intent(context, WidgetOpenActivity::class.java)
            .putExtra(Widgets.EXTRA_VIEW, intent.getStringExtra(Widgets.EXTRA_VIEW))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
      }
    }
  }
}
