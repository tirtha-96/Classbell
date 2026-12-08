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
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime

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
                        AlarmScheduler.reconcile(context, dao, settings)
                        return@launch
                    }
                    NotificationRenderer.ACTION_SNOOZE -> {
                        val entryId = intent.getStringExtra(AlarmScheduler.EXTRA_ENTRY_ID) ?: return@launch
                        val dateIso = intent.getStringExtra(AlarmScheduler.EXTRA_DATE_ISO) ?: return@launch
                        val entry = dao.getEntryById(entryId) ?: return@launch
                        (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
                            .cancel(entryId.hashCode())
                        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
                        val classStartMillis = computeClassStartMillis(entry.startMinutes, entry.todayOverrideDateIso, entry.todayOverrideStartMinutes, dateIso)
                        AlarmScheduler.scheduleSingle(
                            context,
                            alarmManager,
                            AlarmScheduler.ScheduledTrigger(
                                entry = entry,
                                triggerMillis = System.currentTimeMillis() + settings.snoozeMinutes * 60_000L,
                                classStartMillis = classStartMillis,
                                occurrenceDateIso = dateIso,
                                useAlarm = settings.alarmEnabled || (entry.alarmOverride == true),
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

                val extraClassStart = intent.getLongExtra(AlarmScheduler.EXTRA_CLASS_START_MILLIS, -1L)
                val classStartMillis = if (extraClassStart > 0L) {
                    extraClassStart
                } else {
                    computeClassStartMillis(entry.startMinutes, entry.todayOverrideDateIso, entry.todayOverrideStartMinutes, dateIso)
                }

                val leadMinutes = if (isNightBefore) {
                    0
                } else {
                    ((classStartMillis - System.currentTimeMillis()) / 60_000L).toInt()
                        .coerceAtLeast(1)
                }

                NotificationRenderer.showClassNotification(
                    context = context,
                    entry = entry,
                    dateIso = dateIso,
                    leadMinutes = leadMinutes,
                    classStartMillis = classStartMillis,
                    isNightBefore = isNightBefore,
                    banglaDigits = settings.showBanglaDigits,
                    snoozeMinutes = settings.snoozeMinutes,
                    lockScreenPrivacy = settings.lockScreenPrivacy,
                    channelVersion = settings.notificationChannelVersion,
                    useFullScreenIntent = useAlarm && !isNightBefore
                )

                if (useAlarm && !isNightBefore) {
                    val svc = Intent(context, AlarmForegroundService::class.java).apply {
                        putExtra(AlarmScheduler.EXTRA_ENTRY_ID, entryId)
                        putExtra(AlarmScheduler.EXTRA_DATE_ISO, dateIso)
                    }
                    ContextCompat.startForegroundService(context, svc)
                }

                // Rolling window reconciliation after trigger fires
                AlarmScheduler.reconcile(context, dao, settings)
            } finally {
                pendingResult.finish()
            }
        }
    }

    private fun computeClassStartMillis(
        startMin: Int,
        overrideDateIso: String?,
        overrideStartMin: Int?,
        dateIso: String
    ): Long {
        val effectiveStart = if (overrideDateIso == dateIso && overrideStartMin != null) overrideStartMin else startMin
        val date = runCatching { LocalDate.parse(dateIso) }.getOrDefault(LocalDate.now())
        val time = LocalTime.of((effectiveStart / 60).coerceIn(0, 23), (effectiveStart % 60).coerceIn(0, 59))
        return ZonedDateTime.of(date, time, ZoneId.systemDefault()).toInstant().toEpochMilli()
    }
}

class BootAndTimeChangeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pendingResult = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val dao = ClassBellDatabase.getInstance(context).dao()
                val settings = SettingsDataStore(context).getSnapshot()
                AlarmScheduler.reconcile(context, dao, settings)
                ReminderTopUpWorker.enqueueDaily(context)
                com.classbell.bd.widget.NextClassesWidgetProvider.requestRefresh(context)
            } finally {
                pendingResult.finish()
            }
        }
    }
}
