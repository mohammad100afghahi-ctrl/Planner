package app.madar

import android.app.Application
import app.madar.lock.LockWatch
import app.madar.update.UpdateNotifier
import app.madar.update.UpdateWorker

class MadarApp : Application() {
  override fun onCreate() {
    super.onCreate()
    UpdateNotifier.createChannel(this)
    UpdateWorker.schedulePeriodic(this)
    LockWatch.schedule(this)
  }
}
