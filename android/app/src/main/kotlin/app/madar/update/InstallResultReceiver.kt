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
    val sessionId = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1)
    if (intent.action == ACTION_DISMISSED) {
      // the "tap to install" notification was swiped away: ask again next time
      Updater.forgetPending(context, sessionId)
      return
    }
    val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
    val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
    Log.i(TAG, "install status $status ${message.orEmpty()}")
    when (status) {
      PackageInstaller.STATUS_PENDING_USER_ACTION -> {
        val confirm = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java) ?: return
        UpdateNotifier.showReady(context, confirm, sessionId)
      }
      // success: the app restarts as the new version and PackageReplacedReceiver says so
      PackageInstaller.STATUS_SUCCESS -> Unit
      // the user said no (or tapped the wrong button): the next open of the app asks again.
      // (Updater abandoning an older session lands here too; that one is left alone.)
      PackageInstaller.STATUS_FAILURE_ABORTED -> if (Updater.isPending(context, sessionId)) {
        UpdateNotifier.cancelReady(context)
        Updater.forgetPending(context, sessionId)
      }
      PackageInstaller.STATUS_FAILURE_BLOCKED ->
        UpdateNotifier.showFailed(context, context.getString(R.string.update_failed_blocked))
      else -> UpdateNotifier.showFailed(context, message)
    }
  }

  companion object {
    const val ACTION_DISMISSED = "app.madar.update.DISMISSED"
    private const val TAG = "MadarUpdater"
  }
}
