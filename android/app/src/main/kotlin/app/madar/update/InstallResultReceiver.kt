package app.madar.update

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.util.Log
import androidx.core.content.IntentCompat
import app.madar.R

/** What the installer said about the update Updater handed it. */
class InstallResultReceiver : BroadcastReceiver() {

  override fun onReceive(context: Context, intent: Intent) {
    val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
    val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
    Log.i(TAG, "install status $status ${message.orEmpty()}")
    when (status) {
      PackageInstaller.STATUS_PENDING_USER_ACTION -> {
        val confirm = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java) ?: return
        UpdateNotifier.showReady(context, confirm)
      }
      // success: the app restarts as the new version and PackageReplacedReceiver says so
      PackageInstaller.STATUS_SUCCESS -> Unit
      // the user said no: leave it; the next check (hours later) asks again
      PackageInstaller.STATUS_FAILURE_ABORTED -> UpdateNotifier.cancelReady(context)
      PackageInstaller.STATUS_FAILURE_BLOCKED ->
        UpdateNotifier.showFailed(context, context.getString(R.string.update_failed_blocked))
      else -> UpdateNotifier.showFailed(context, message)
    }
  }

  companion object {
    private const val TAG = "MadarUpdater"
  }
}
