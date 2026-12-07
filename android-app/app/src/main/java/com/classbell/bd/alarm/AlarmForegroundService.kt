package com.classbell.bd.alarm

import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.Ringtone
import android.media.RingtoneManager
import android.os.Build
import android.os.IBinder
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat
import com.classbell.bd.R
import com.classbell.bd.ui.alert.ClassAlertActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Short-lived foreground service that rings on the ALARM audio stream with vibration,
 * launches the lock-screen ClassAlertActivity, and automatically stops itself after 60 seconds.
 */
class AlarmForegroundService : Service() {
    private var ringtone: Ringtone? = null
    private var autoStopJob: Job? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }

        NotificationRenderer.ensureChannels(this)
        val entryId = intent?.getStringExtra(AlarmScheduler.EXTRA_ENTRY_ID).orEmpty()
        val dateIso = intent?.getStringExtra(AlarmScheduler.EXTRA_DATE_ISO).orEmpty()
        val isTest = intent?.getBooleanExtra(AlarmScheduler.EXTRA_IS_TEST, false) ?: false

        val fgNotification = NotificationCompat.Builder(this, NotificationRenderer.CHANNEL_ALARM_SERVICE)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(getString(R.string.app_name))
            .setContentText(getString(R.string.alarm_ringing_now))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .build()

        startForeground(7001, fgNotification)
        startRinging()

        val alertIntent = Intent(this, ClassAlertActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            putExtra(AlarmScheduler.EXTRA_ENTRY_ID, entryId)
            putExtra(AlarmScheduler.EXTRA_DATE_ISO, dateIso)
            putExtra(AlarmScheduler.EXTRA_IS_TEST, isTest)
        }
        startActivity(alertIntent)

        autoStopJob?.cancel()
        autoStopJob = CoroutineScope(Dispatchers.Main).launch {
            delay(60_000L)
            stopSelf()
        }
        return START_NOT_STICKY
    }

    private fun startRinging() {
        val alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        ringtone = RingtoneManager.getRingtone(this, alarmUri)?.apply {
            audioAttributes = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                isLooping = true
            }
            play()
        }

        val pattern = longArrayOf(0, 500, 400, 500)
        val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        }
        vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0))
    }

    override fun onDestroy() {
        autoStopJob?.cancel()
        ringtone?.stop()
        val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        }
        vibrator.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        const val ACTION_STOP = "com.classbell.bd.STOP_ALARM"
    }
}
