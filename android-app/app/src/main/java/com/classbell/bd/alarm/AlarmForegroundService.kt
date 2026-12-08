package com.classbell.bd.alarm

import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.IBinder
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat
import com.classbell.bd.R
import com.classbell.bd.data.local.ClassBellDatabase
import com.classbell.bd.data.local.EntryKind
import com.classbell.bd.data.settings.SettingsDataStore
import com.classbell.bd.ui.alert.ClassAlertActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Short-lived foreground service that rings via RingtoneCatalogAndPlayer on USAGE_ALARM
 * with optional gradual volume crescendo, vibration, full-screen ClassAlertActivity, and auto-stop.
 */
class AlarmForegroundService : Service() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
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

        serviceScope.launch {
            val (settings, entry) = withContext(Dispatchers.IO) {
                val s = SettingsDataStore(this@AlarmForegroundService).getSnapshot()
                val e = if (entryId.isNotBlank()) {
                    ClassBellDatabase.getInstance(this@AlarmForegroundService).dao().getEntryById(entryId)
                } else null
                s to e
            }

            val toneUri = if (entry?.kind == EntryKind.EXAM) {
                settings.examRingtoneUri
            } else {
                settings.classRingtoneUri
            }

            RingtoneCatalogAndPlayer.startPlayback(
                context = this@AlarmForegroundService,
                toneId = toneUri,
                volumePercent = settings.alarmVolumePercent,
                gradual = settings.alarmGradualVolume,
                looping = true,
                scope = serviceScope
            )

            if (settings.alarmVibrate) {
                startVibration()
            }

            val autoStopMs = (settings.alarmAutoStopSeconds.coerceIn(15, 300)) * 1000L
            autoStopJob?.cancel()
            autoStopJob = serviceScope.launch {
                delay(autoStopMs)
                stopSelf()
            }
        }

        val alertIntent = Intent(this, ClassAlertActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            putExtra(AlarmScheduler.EXTRA_ENTRY_ID, entryId)
            putExtra(AlarmScheduler.EXTRA_DATE_ISO, dateIso)
            putExtra(AlarmScheduler.EXTRA_IS_TEST, isTest)
        }
        startActivity(alertIntent)

        return START_NOT_STICKY
    }

    private fun startVibration() {
        val pattern = longArrayOf(0, 500, 400, 500)
        val vibrator = getVibratorCompat()
        vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0))
    }

    private fun getVibratorCompat(): Vibrator =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        }

    override fun onDestroy() {
        autoStopJob?.cancel()
        RingtoneCatalogAndPlayer.stopPlayback(this)
        runCatching { getVibratorCompat().cancel() }
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        const val ACTION_STOP = "com.classbell.bd.STOP_ALARM"
    }
}
