package app.madar.update

import android.content.Context
import android.util.Log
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
    private val online = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    fun checkNow(context: Context) {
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
