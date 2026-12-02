package app.madar.lock

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import app.madar.R
import java.util.concurrent.TimeUnit

/** Says so when the lock should be on but its service isn't (Android or someone turned it off). */
class LockWatch(context: Context, params: WorkerParameters) : Worker(context, params) {

  override fun doWork(): Result {
    LockStore.finishResetIfDue(applicationContext)
    val nm = NotificationManagerCompat.from(applicationContext)
    if (LockStore.guarded(applicationContext) && !Phone.serviceOn(applicationContext)) warn(nm) else nm.cancel(ID)
    return Result.success()
  }

  @SuppressLint("MissingPermission") // checked just below
  private fun warn(nm: NotificationManagerCompat) {
    val c = applicationContext
    if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
    c.getSystemService(NotificationManager::class.java)
      .createNotificationChannel(NotificationChannel(CHANNEL, c.getString(R.string.lock_channel), NotificationManager.IMPORTANCE_HIGH))
    val open = PendingIntent.getActivity(
      c, ID, Intent(c, LockLinkActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE,
    )
    nm.notify(
      ID,
      NotificationCompat.Builder(c, CHANNEL).setSmallIcon(R.drawable.ic_notification).setAutoCancel(true).setOnlyAlertOnce(true)
        .setContentTitle(c.getString(R.string.lock_off_title)).setContentText(c.getString(R.string.lock_off_text)).setContentIntent(open).build(),
    )
  }

  companion object {
    private const val CHANNEL = "lock"
    private const val ID = 9101

    fun schedule(context: Context) {
      WorkManager.getInstance(context).enqueueUniquePeriodicWork(
        "lock-watch", ExistingPeriodicWorkPolicy.KEEP, PeriodicWorkRequestBuilder<LockWatch>(15, TimeUnit.MINUTES).build(),
      )
    }
  }
}
