package app.madar.widget

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import app.madar.alarm.Alarms
import java.time.Duration
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.concurrent.TimeUnit

/**
 * When the hidden page runs (WidgetPage): right after something was done on a widget, every hour,
 * just after midnight (a new day is a new list) and shortly before a reminder rings. Only while a
 * widget that needs the site is on the home screen or the site says what rings (alarm/), and only
 * with a way in (WidgetStore.canSync). A run that only redraws (RENDER)
 * keeps «بعدی» and «قفل» counting down when this app's process isn't up.
 */
class WidgetSync(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
  override suspend fun doWork(): Result {
    val c = applicationContext
    // the next one waits for this one to end (REPLACE would cancel this very run)
    if (inputData.getBoolean(MIDNIGHT, false) && (Widgets.placed(c) || Alarms.on(c))) midnight(c, ExistingWorkPolicy.APPEND_OR_REPLACE)
    if (inputData.getBoolean(RENDER, false) || !siteWanted(c) || !WidgetStore.canSync(c)) {
      Widgets.renderAll(c)
      return Result.success()
    }
    val ok = WidgetPage.run(c)
    Widgets.renderAll(c)
    return if (!ok && WidgetStore.hasPending(c) && runAttemptCount < 3) Result.retry() else Result.success()
  }

  companion object {
    private const val NOW = "widget-now"
    private const val HOURLY = "widget-hourly"
    private const val AT_MIDNIGHT = "widget-midnight"
    private const val REDRAW = "widget-redraw"
    private const val BEFORE = "alarm-look"
    private const val MIDNIGHT = "midnight"
    private const val RENDER = "render"

    private val online = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    private fun siteWanted(c: Context) = Widgets.needSite(c) || Alarms.on(c)

    /** A run at [at], shortly before the next reminder rings. */
    fun before(c: Context, at: Long) {
      WorkManager.getInstance(c).enqueueUniqueWork(
        BEFORE, ExistingWorkPolicy.REPLACE,
        OneTimeWorkRequestBuilder<WidgetSync>().setConstraints(online)
          .setInitialDelay((at - System.currentTimeMillis()).coerceAtLeast(0), TimeUnit.MILLISECONDS).build(),
      )
    }

    /** Soon, not at once: taps in a row make one run (a newer request replaces one not yet started). */
    fun now(c: Context) {
      if (!WidgetStore.canSync(c) || !siteWanted(c)) return
      WorkManager.getInstance(c).enqueueUniqueWork(
        NOW, ExistingWorkPolicy.REPLACE,
        OneTimeWorkRequestBuilder<WidgetSync>().setConstraints(online).setInitialDelay(1500, TimeUnit.MILLISECONDS).build(),
      )
    }

    /** A widget is on the home screen: hourly and at midnight (kept if already set). */
    fun schedule(c: Context) {
      val wm = WorkManager.getInstance(c)
      wm.enqueueUniquePeriodicWork(
        HOURLY, ExistingPeriodicWorkPolicy.KEEP,
        PeriodicWorkRequestBuilder<WidgetSync>(1, TimeUnit.HOURS).setConstraints(online).build(),
      )
      midnight(c, ExistingWorkPolicy.KEEP)
    }

    private fun midnight(c: Context, policy: ExistingWorkPolicy) {
      val zone = ZoneId.systemDefault()
      val next = ZonedDateTime.of(LocalDate.now(zone).plusDays(1).atTime(0, 2), zone)
      val delay = Duration.between(ZonedDateTime.now(zone), next).toMillis().coerceAtLeast(60_000)
      WorkManager.getInstance(c).enqueueUniqueWork(
        AT_MIDNIGHT, policy,
        OneTimeWorkRequestBuilder<WidgetSync>().setConstraints(online).setInitialDelay(delay, TimeUnit.MILLISECONDS)
          .setInputData(workDataOf(MIDNIGHT to true)).build(),
      )
    }

    /** Draw again in [ms] even if this process is gone by then (minutes left on «بعدی», «قفل»). */
    fun redrawIn(c: Context, ms: Long) {
      WorkManager.getInstance(c).enqueueUniqueWork(
        REDRAW, ExistingWorkPolicy.REPLACE,
        OneTimeWorkRequestBuilder<WidgetSync>().setInitialDelay(ms.coerceAtLeast(60_000), TimeUnit.MILLISECONDS)
          .setInputData(workDataOf(RENDER to true)).build(),
      )
    }

    /** The last widget left the home screen. */
    fun cancel(c: Context) {
      val wm = WorkManager.getInstance(c)
      listOf(NOW, HOURLY, AT_MIDNIGHT, REDRAW).forEach { wm.cancelUniqueWork(it) }
    }
  }
}
