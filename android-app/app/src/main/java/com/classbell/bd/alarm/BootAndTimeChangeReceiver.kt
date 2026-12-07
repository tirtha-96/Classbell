package com.classbell.bd.alarm

import android.app.AlarmManager
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import com.classbell.bd.data.local.ClassBellDatabase
import com.classbell.bd.data.local.SkippedOccurrenceEntity
import com.classbell.bd.data.settings.SettingsDataStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class AlarmBroadcastReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pendingResult = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val db = ClassBellDatabase.getInstance(context)
                val dao = db.dao()
                val settings = SettingsDataStore(context).getSnapshot()

                when (intent.action) {
                    NotificationRenderer.ACTION_SKIP_TODAY -> {
                        val entryId = intent.getStringExtra(AlarmScheduler.EXTRA_ENTRY_ID) ?: return@launch
                        val dateIso = intent.getStringExtra(AlarmScheduler.EXTRA_DATE_ISO) ?: return@launch
                        dao.skipOccurrence(SkippedOccurrenceEntity(entryId, dateIso))
                        (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
                            .cancel(entryId.hashCode())
                        AlarmScheduler.rescheduleAll(context, dao, settings)
                        return@launch
                    }
                    NotificationRenderer.ACTION_SNOOZE -> {
                        val entryId = intent.getStringExtra(AlarmScheduler.EXTRA_ENTRY_ID) ?: return@launch
                        val dateIso = intent.getStringExtra(AlarmScheduler.EXTRA_DATE_ISO) ?: return@launch
                        val entry = dao.getEntryById(entryId) ?: return@launch
                        (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
                            .cancel(entryId.hashCode())
                        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
                        AlarmScheduler.scheduleSingle(
                            context,
                            alarmManager,
                            AlarmScheduler.ScheduledTrigger(
                                entry = entry,
                                triggerMillis = System.currentTimeMillis() + settings.snoozeMinutes * 60_000L,
                                occurrenceDateIso = dateIso,
                                useAlarm = true,
                                isNightBefore = false
                            )
                        )
                        return@launch
                    }
                }

                val isTest = intent.getBooleanExtra(AlarmScheduler.EXTRA_IS_TEST, false)
                val useAlarm = intent.getBooleanExtra(AlarmScheduler.EXTRA_USE_ALARM, false)
                if (isTest) {
                    if (useAlarm) {
                        val svc = Intent(context, AlarmForegroundService::class.java).apply {
                            putExtra(AlarmScheduler.EXTRA_IS_TEST, true)
                        }
                        ContextCompat.startForegroundService(context, svc)
                    }
                    return@launch
                }

                val entryId = intent.getStringExtra(AlarmScheduler.EXTRA_ENTRY_ID) ?: return@launch
                val dateIso = intent.getStringExtra(AlarmScheduler.EXTRA_DATE_ISO) ?: return@launch
                val isNightBefore = intent.getBooleanExtra(AlarmScheduler.EXTRA_NIGHT_BEFORE, false)

                if (dao.isSkipped(entryId, dateIso)) return@launch
                val entry = dao.getEntryById(entryId) ?: return@launch

                NotificationRenderer.showClassNotification(
                    context = context,
                    entry = entry,
                    dateIso = dateIso,
                    leadMinutes = entry.leadMinutesOverride ?: settings.leadTimeMinutes,
                    isNightBefore = isNightBefore,
                    banglaDigits = settings.showBanglaDigits,
                    snoozeMinutes = settings.snoozeMinutes
                )

                if (useAlarm && !isNightBefore) {
                    val svc = Intent(context, AlarmForegroundService::class.java).apply {
                        putExtra(AlarmScheduler.EXTRA_ENTRY_ID, entryId)
                        putExtra(AlarmScheduler.EXTRA_DATE_ISO, dateIso)
                    }
                    ContextCompat.startForegroundService(context, svc)
                }

                // Rolling window: schedule next occurrence when this one fires
                AlarmScheduler.rescheduleAll(context, dao, settings)
            } finally {
                pendingResult.finish()
            }
        }
    }
}

class BootAndTimeChangeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pendingResult = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val dao = ClassBellDatabase.getInstance(context).dao()
                val settings = SettingsDataStore(context).getSnapshot()
                AlarmScheduler.rescheduleAll(context, dao, settings)
                ReminderTopUpWorker.enqueueDaily(context)
            } finally {
                pendingResult.finish()
            }
        }
    }
}
