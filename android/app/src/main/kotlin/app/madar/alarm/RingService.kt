package app.madar.alarm

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import app.madar.R
import app.madar.lock.Ui

/**
 * Rings: the phone's own alarm sound, over and over on the alarm volume (so «بی‌صدا» doesn't stop it),
 * with vibration, and a notification that opens RingActivity over the lock screen. It stops for
 * «تأیید» and for nothing else; a phone call only holds it until the call is over.
 */
class RingService : Service() {
  private var player: MediaPlayer? = null
  private var focus: AudioFocusRequest? = null
  private var buzzing = false

  private val attrs = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val ringing = Alarms.ringing(this)
    val up = runCatching {
      val type = if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED else 0
      ServiceCompat.startForeground(this, ID, notification(this, ringing), type)
    }.onFailure {
      Log.w(TAG, "no foreground", it)
      if (ringing.isNotEmpty()) fallback(this, ringing)
    }.isSuccess
    if (!up || ringing.isEmpty()) {
      stopSelf()
      return START_NOT_STICKY
    }
    play()
    buzz()
    return START_STICKY
  }

  private fun play() {
    if (player != null) return
    val uris = listOfNotNull(
      RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_ALARM),
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
    ).distinct()
    player = uris.firstNotNullOfOrNull { open(it) }
    if (player == null) {
      Log.w(TAG, "no sound could be played")
      return
    }
    Log.i(TAG, "ringing")
    val am = getSystemService(AudioManager::class.java)
    focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
      .setAudioAttributes(attrs)
      .setWillPauseWhenDucked(false)
      .setOnAudioFocusChangeListener { change ->
        val p = player ?: return@setOnAudioFocusChangeListener
        runCatching {
          when (change) {
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> if (p.isPlaying) p.pause() // a call
            AudioManager.AUDIOFOCUS_GAIN -> if (!p.isPlaying) p.start()
          }
        }
      }
      .build()
    focus?.let { am.requestAudioFocus(it) }
  }

  private fun open(uri: Uri): MediaPlayer? {
    val p = MediaPlayer()
    return try {
      p.setAudioAttributes(attrs)
      p.setDataSource(this, uri)
      p.isLooping = true
      p.setWakeMode(applicationContext, PowerManager.PARTIAL_WAKE_LOCK)
      p.prepare()
      p.start()
      p
    } catch (e: Exception) {
      Log.w(TAG, "can't play $uri", e)
      p.release()
      null
    }
  }

  private fun vibrator(): Vibrator? =
    if (Build.VERSION.SDK_INT >= 31) getSystemService(VibratorManager::class.java)?.defaultVibrator
    else @Suppress("DEPRECATION") getSystemService(Vibrator::class.java)

  private fun buzz() {
    if (buzzing) return
    val v = vibrator() ?: return
    val wave = VibrationEffect.createWaveform(longArrayOf(0, 900, 900), 0)
    runCatching {
      if (Build.VERSION.SDK_INT >= 33) v.vibrate(wave, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
      else @Suppress("DEPRECATION") v.vibrate(wave, attrs)
      buzzing = true
    }
  }

  override fun onDestroy() {
    player?.let { p -> runCatching { p.stop() }; p.release() }
    player = null
    focus?.let { getSystemService(AudioManager::class.java).abandonAudioFocusRequest(it) }
    focus = null
    if (buzzing) vibrator()?.cancel()
    buzzing = false
    super.onDestroy()
  }

  companion object {
    private const val TAG = "MadarAlarm"
    private const val ID = 7301
    private const val CHANNEL = "task-alarm"
    private const val CHANNEL_LOUD = "task-alarm-loud"
    private const val REQ_SCREEN = 3
    private const val REQ_CONFIRM = 4
    private const val REQ_AGAIN = 5

    fun start(c: Context) {
      runCatching { ContextCompat.startForegroundService(c, Intent(c, RingService::class.java)) }
        .onFailure {
          Log.w(TAG, "can't start the ring service", it)
          fallback(c, Alarms.ringing(c))
        }
    }

    fun stop(c: Context) {
      c.stopService(Intent(c, RingService::class.java))
      NotificationManagerCompat.from(c).cancel(ID)
    }

    private fun builder(c: Context, channel: String, ringing: List<Reminder>): NotificationCompat.Builder {
      val titles = ringing.map { it.title }.ifEmpty { listOf(c.getString(R.string.alarm_label)) }
      val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
      val screen = PendingIntent.getActivity(c, REQ_SCREEN, RingActivity.intent(c), flags)
      val confirm = PendingIntent.getBroadcast(c, REQ_CONFIRM, Intent(c, AlarmReceiver::class.java).setAction(AlarmReceiver.CONFIRM), flags)
      // swiped away without «تأیید»: it comes back
      val again = PendingIntent.getBroadcast(c, REQ_AGAIN, Intent(c, AlarmReceiver::class.java).setAction(AlarmReceiver.FIRE), flags)
      return NotificationCompat.Builder(c, channel)
        .setSmallIcon(R.drawable.ic_notification)
        .setColor(Ui.CRIMSON)
        .setContentTitle(titles.first())
        .setContentText(if (titles.size > 1) titles.drop(1).joinToString("، ") else c.getString(R.string.alarm_label))
        .setCategory(NotificationCompat.CATEGORY_ALARM)
        .setPriority(NotificationCompat.PRIORITY_MAX)
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        .setOngoing(true)
        .setAutoCancel(false)
        .setContentIntent(screen)
        .setFullScreenIntent(screen, true)
        .setDeleteIntent(again)
        .addAction(R.drawable.wi_check, c.getString(R.string.alarm_confirm), confirm)
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
    }

    private fun notification(c: Context, ringing: List<Reminder>): Notification {
      // silent itself: the service plays the sound and vibrates, for as long as it takes
      val channel = NotificationChannel(CHANNEL, c.getString(R.string.alarm_channel), NotificationManager.IMPORTANCE_HIGH).apply {
        setSound(null, null)
        enableVibration(false)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      }
      c.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
      return builder(c, CHANNEL, ringing).build()
    }

    /** The phone wouldn't let the service run: a notification that rings by itself until it's answered. */
    @SuppressLint("MissingPermission")
    private fun fallback(c: Context, ringing: List<Reminder>) {
      runCatching {
        val channel = NotificationChannel(CHANNEL_LOUD, c.getString(R.string.alarm_channel), NotificationManager.IMPORTANCE_HIGH).apply {
          setSound(
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
            AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build(),
          )
          enableVibration(true)
          lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        c.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        val n = builder(c, CHANNEL_LOUD, ringing).build()
        n.flags = n.flags or Notification.FLAG_INSISTENT
        NotificationManagerCompat.from(c).notify(ID, n)
      }.onFailure { Log.w(TAG, "fallback failed", it) }
    }
  }
}
