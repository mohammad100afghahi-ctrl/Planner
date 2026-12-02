package app.madar.update

import android.content.Context
import android.util.Log
import androidx.core.content.edit
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Runs Updater on app launch and twice a day, whenever there's internet. */
class UpdateWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

  override suspend fun doWork(): Result = try {
    Updater(applicationContext).run()
    Result.success()
  } catch (e: IOException) {
    Log.w(TAG, "update check failed, will retry", e)
    Result.retry()
  } catch (e: Exception) {
    Log.e(TAG, "update check failed", e)
    Result.success()
  }

  companion object {
    private const val TAG = "MadarUpdater"
    private const val PREFS = "update-checks"
    private const val KEY_LAST = "last"
    private const val SOON_MS = 60 * 60 * 1000L
    private val online = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    /**
     * The page loaded or came back on screen (the icon over a live task never makes a new
     * LauncherActivity, so the launch check alone left an open app on an old version for days).
     * At most hourly; Updater itself doesn't fetch the same version again within 6 hours.
     */
    fun checkSoon(context: Context) {
      val last = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong(KEY_LAST, 0)
      if (System.currentTimeMillis() - last in 0 until SOON_MS) return
      checkNow(context)
    }

    fun checkNow(context: Context) {
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit { putLong(KEY_LAST, System.currentTimeMillis()) }
      Log.i(TAG, "checking for a newer version")
      WorkManager.getInstance(context).enqueueUniqueWork(
        "update-now",
        ExistingWorkPolicy.KEEP,
        OneTimeWorkRequestBuilder<UpdateWorker>().setConstraints(online).build(),
      )
    }

    fun schedulePeriodic(context: Context) {
      WorkManager.getInstance(context).enqueueUniquePeriodicWork(
        "update-periodic",
        ExistingPeriodicWorkPolicy.KEEP,
        PeriodicWorkRequestBuilder<UpdateWorker>(12, TimeUnit.HOURS).setConstraints(online).build(),
      )
    }
  }
}
