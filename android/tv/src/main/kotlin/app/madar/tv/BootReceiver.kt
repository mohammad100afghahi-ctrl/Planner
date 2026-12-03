package app.madar.tv

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** The TV was switched on from cold, or مدار was just updated: start StayService and put مدار on screen. */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> StayService.start(context, open = true)
    }
  }
}
