package app.madar.update

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import app.madar.LauncherActivity
import app.madar.R

/** The app's own notifications about updating itself (the site's push ones are separate). */
object UpdateNotifier {
  private const val CHANNEL = "app-updates"
  private const val ID_READY = 9001
  private const val ID_DONE = 9002
  private const val ID_FAILED = 9003

  fun createChannel(context: Context) {
    val channel = NotificationChannel(CHANNEL, context.getString(R.string.update_channel), NotificationManager.IMPORTANCE_DEFAULT)
    context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
  }

  /** Android wants a tap before installing: the notification is that tap. */
  fun showReady(context: Context, confirm: Intent, sessionId: Int) {
    val tap = PendingIntent.getActivity(
      context, ID_READY, confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val dismissed = PendingIntent.getBroadcast(
      context, ID_READY,
      Intent(context, InstallResultReceiver::class.java)
        .setAction(InstallResultReceiver.ACTION_DISMISSED)
        .putExtra(PackageInstaller.EXTRA_SESSION_ID, sessionId),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    notify(context, ID_READY, base(context)
      .setContentTitle(context.getString(R.string.update_ready_title))
      .setContentText(context.getString(R.string.update_ready_text))
      .setContentIntent(tap)
      .setDeleteIntent(dismissed)
      .setOnlyAlertOnce(true))
  }

  fun cancelReady(context: Context) = NotificationManagerCompat.from(context).cancel(ID_READY)

  fun showDone(context: Context, versionName: String) {
    val open = PendingIntent.getActivity(
      context, ID_DONE, Intent(context, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      PendingIntent.FLAG_IMMUTABLE,
    )
    notify(context, ID_DONE, base(context)
      .setContentTitle(context.getString(R.string.update_done_title))
      .setContentText(context.getString(R.string.update_done_text, versionName))
      .setContentIntent(open)
      .setSilent(true))
  }

  fun showFailed(context: Context, reason: String?) {
    notify(context, ID_FAILED, base(context)
      .setContentTitle(context.getString(R.string.update_failed_title))
      .apply { if (!reason.isNullOrBlank()) setContentText(reason).setStyle(NotificationCompat.BigTextStyle().bigText(reason)) })
  }

  private fun base(context: Context) = NotificationCompat.Builder(context, CHANNEL)
    .setSmallIcon(R.drawable.ic_notification)
    .setAutoCancel(true)

  @SuppressLint("MissingPermission") // checked just below
  private fun notify(context: Context, id: Int, builder: NotificationCompat.Builder) {
    if (context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED &&
      android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.TIRAMISU
    ) return
    NotificationManagerCompat.from(context).notify(id, builder.build())
  }
}
