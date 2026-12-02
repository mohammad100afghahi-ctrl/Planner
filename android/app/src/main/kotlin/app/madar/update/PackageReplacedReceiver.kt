package app.madar.update

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import app.madar.BuildConfig

/** Runs in the new version right after an update: one quiet "updated" note. */
class PackageReplacedReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    UpdateNotifier.cancelReady(context)
    UpdateNotifier.showDone(context, BuildConfig.VERSION_NAME)
  }
}
