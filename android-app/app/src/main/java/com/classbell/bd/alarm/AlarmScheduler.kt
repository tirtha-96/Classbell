package com.classbell.bd.alarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.AlarmClock
import com.classbell.bd.MainActivity
import com.classbell.bd.data.local.ClassBellDao
import com.classbell.bd.data.local.ClassEntryEntity
import com.classbell.bd.data.local.DayCode
import com.classbell.bd.data.local.EntryKind
import com.classbell.bd.data.local.ReminderMode
import com.classbell.bd.data.settings.UserSettings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.Calendar
import kotlin.math.abs

object AlarmScheduler {
    private const val WINDOW_DAYS = 14L
    private const val MAX_ALARMS = 60

    fun stableRequestCode(entryId: String, triggerMillis: Long, isNightBefore: Boolean = false): Int {
        val key = "$entryId|${triggerMillis / 60000}|$isNightBefore"
        return abs(key.hashCode())
    }

    suspend fun rescheduleAll(context: Context, dao: ClassBellDao, settings: UserSettings) = withContext(Dispatchers.IO) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val entries = dao.getAllActiveEntriesSync()
        val zone = ZoneId.systemDefault()
        val today = LocalDate.now(zone)
        val nowMillis = System.currentTimeMillis()

        val candidates = mutableListOf<ScheduledTrigger>()

        for (dayOffset in 0 until WINDOW_DAYS) {
            val date = today.plusDays(dayOffset)
            if (settings.vacationModeEnabled) {
                val until = settings.vacationUntilEpochDay
                if (until == null || date.toEpochDay() <= until) continue
            }

            val dayCode = DayCode.fromIsoDay(date.dayOfWeek.value)
            val dateIso = date.toString()

            for (entry in entries) {
                val matchesDate = when {
                    entry.kind == EntryKind.EXAM && entry.dateIso != null -> entry.dateIso == dateIso
                    entry.dayOfWeek != null -> entry.dayOfWeek == dayCode
                    else -> false
                }
                if (!matchesDate) continue
                if (dao.isSkipped(entry.id, dateIso)) continue

                val lead = entry.leadMinutesOverride ?: if (entry.kind == EntryKind.EXAM) {
                    settings.examLeadTimeMinutes
                } else {
                    settings.leadTimeMinutes
                }

                val startTime = LocalTime.of(entry.startMinutes / 60, entry.startMinutes % 60)
                val classZdt = ZonedDateTime.of(date, startTime, zone)
                val triggerZdt = classZdt.minusMinutes(lead.toLong())
                val triggerMillis = triggerZdt.toInstant().toEpochMilli()

                if (triggerMillis > nowMillis + 5_000L) {
                    val useAlarm = entry.alarmOverride ?: (settings.reminderMode == ReminderMode.NOTIFICATION_AND_ALARM)
                    candidates.add(
                        ScheduledTrigger(
                            entry = entry,
                            triggerMillis = triggerMillis,
                            occurrenceDateIso = dateIso,
                            useAlarm = useAlarm,
                            isNightBefore = false
                        )
                    )
                }

                // Optional 9 PM night-before exam reminder
                if (entry.kind == EntryKind.EXAM && settings.examNightBeforeEnabled) {
                    val prevEvening = ZonedDateTime.of(date.minusDays(1), LocalTime.of(21, 0), zone)
                    val prevMillis = prevEvening.toInstant().toEpochMilli()
                    if (prevMillis > nowMillis + 5_000L) {
                        candidates.add(
                            ScheduledTrigger(
                                entry = entry,
                                triggerMillis = prevMillis,
                                occurrenceDateIso = dateIso,
                                useAlarm = false,
                                isNightBefore = true
                            )
                        )
                    }
                }
            }
        }

        val sorted = candidates.sortedBy { it.triggerMillis }.take(MAX_ALARMS)
        for (item in sorted) {
            scheduleSingle(context, alarmManager, item)
        }
    }

    fun scheduleSingle(
        context: Context,
        alarmManager: AlarmManager,
        trigger: ScheduledTrigger
    ) {
        val intent = Intent(context, AlarmBroadcastReceiver::class.java).apply {
            putExtra(EXTRA_ENTRY_ID, trigger.entry.id)
            putExtra(EXTRA_DATE_ISO, trigger.occurrenceDateIso)
            putExtra(EXTRA_USE_ALARM, trigger.useAlarm)
            putExtra(EXTRA_NIGHT_BEFORE, trigger.isNightBefore)
        }
        val reqCode = stableRequestCode(trigger.entry.id, trigger.triggerMillis, trigger.isNightBefore)
        val pending = PendingIntent.getBroadcast(
            context,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val showIntent = PendingIntent.getActivity(
            context,
            reqCode,
            Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val canExact = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            alarmManager.canScheduleExactAlarms()
        } else {
            true
        }

        if (canExact) {
            alarmManager.setAlarmClock(
                AlarmManager.AlarmClockInfo(trigger.triggerMillis, showIntent),
                pending
            )
        } else {
            alarmManager.setAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP,
                trigger.triggerMillis,
                pending
            )
        }
    }

    fun scheduleTestReminderInOneMinute(context: Context, useAlarm: Boolean) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val triggerMillis = System.currentTimeMillis() + 60_000L
        val intent = Intent(context, AlarmBroadcastReceiver::class.java).apply {
            putExtra(EXTRA_IS_TEST, true)
            putExtra(EXTRA_USE_ALARM, useAlarm)
        }
        val pending = PendingIntent.getBroadcast(
            context,
            999001,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val showIntent = PendingIntent.getActivity(
            context,
            999002,
            Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val canExact = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            alarmManager.canScheduleExactAlarms()
        } else {
            true
        }
        if (canExact) {
            alarmManager.setAlarmClock(AlarmManager.AlarmClockInfo(triggerMillis, showIntent), pending)
        } else {
            alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerMillis, pending)
        }
    }

    /**
     * Optional Clock app alarm for the first class of each weekday.
     * Explains in UI that Clock app alarms cannot always be cleaned up automatically.
     */
    fun launchClockAppAlarmForFirstClass(
        context: Context,
        entry: ClassEntryEntity,
        leadMinutes: Int
    ) {
        val totalMin = (entry.startMinutes - leadMinutes).coerceAtLeast(0)
        val hour = totalMin / 60
        val minute = totalMin % 60
        val calDay = when (entry.dayOfWeek) {
            DayCode.SAT -> Calendar.SATURDAY
            DayCode.SUN -> Calendar.SUNDAY
            DayCode.MON -> Calendar.MONDAY
            DayCode.TUE -> Calendar.TUESDAY
            DayCode.WED -> Calendar.WEDNESDAY
            DayCode.THU -> Calendar.THURSDAY
            DayCode.FRI -> Calendar.FRIDAY
            null -> Calendar.SUNDAY
        }
        val label = listOfNotNull(entry.subjectName, entry.room).joinToString(" • ")
        val intent = Intent(AlarmClock.ACTION_SET_ALARM).apply {
            putExtra(AlarmClock.EXTRA_HOUR, hour)
            putExtra(AlarmClock.EXTRA_MINUTES, minute)
            putExtra(AlarmClock.EXTRA_MESSAGE, label)
            putExtra(AlarmClock.EXTRA_DAYS, arrayListOf(calDay))
            putExtra(AlarmClock.EXTRA_SKIP_UI, true)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runCatching { context.startActivity(intent) }
    }

    data class ScheduledTrigger(
        val entry: ClassEntryEntity,
        val triggerMillis: Long,
        val occurrenceDateIso: String,
        val useAlarm: Boolean,
        val isNightBefore: Boolean
    )

    const val EXTRA_ENTRY_ID = "entry_id"
    const val EXTRA_DATE_ISO = "date_iso"
    const val EXTRA_USE_ALARM = "use_alarm"
    const val EXTRA_NIGHT_BEFORE = "night_before"
    const val EXTRA_IS_TEST = "is_test"
}
