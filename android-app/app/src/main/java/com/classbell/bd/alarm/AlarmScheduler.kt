package com.classbell.bd.alarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.AlarmClock
import com.classbell.bd.MainActivity
import com.classbell.bd.data.local.AlarmScope
import com.classbell.bd.data.local.ClassBellDao
import com.classbell.bd.data.local.ClassEntryEntity
import com.classbell.bd.data.local.DayCode
import com.classbell.bd.data.local.EntryKind
import com.classbell.bd.data.settings.UserSettings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.temporal.ChronoUnit
import java.time.temporal.TemporalAdjusters
import java.util.Calendar
import kotlin.math.abs

object AlarmScheduler {
    private const val WINDOW_DAYS = 14L
    private const val MAX_ALARMS = 60
    private const val PREFS_NAME = "classbell_alarm_scheduler_prefs"
    private const val KEY_TRACKED_CODES = "tracked_request_codes"

    fun stableRequestCode(
        entryId: String,
        triggerMillis: Long,
        useAlarm: Boolean,
        isNightBefore: Boolean = false
    ): Int {
        val key = "$entryId|${triggerMillis / 60000}|$useAlarm|$isNightBefore"
        return abs(key.hashCode())
    }

    suspend fun rescheduleAll(context: Context, dao: ClassBellDao, settings: UserSettings) =
        reconcile(context, dao, settings)

    suspend fun reconcile(context: Context, dao: ClassBellDao, settings: UserSettings) = withContext(Dispatchers.IO) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        cancelAllTracked(context, alarmManager)

        val entries = dao.getAllActiveEntriesSync()
        val zone = ZoneId.systemDefault()
        val today = LocalDate.now(zone)
        val nowMillis = System.currentTimeMillis()
        val weekAnchor = settings.biweeklyWeekAStartDateIso?.let {
            runCatching { LocalDate.parse(it) }.getOrNull()
        }

        val candidates = mutableListOf<ScheduledTrigger>()
        val dedupKeys = mutableSetOf<String>()

        for (dayOffset in 0 until WINDOW_DAYS) {
            val date = today.plusDays(dayOffset)
            if (settings.vacationModeEnabled) {
                val until = settings.vacationUntilEpochDay
                if (until == null || date.toEpochDay() <= until) continue
            }

            val dayCode = DayCode.fromIsoDay(date.dayOfWeek.value)
            val dateIso = date.toString()

            val dayEntries = entries.filter { entry ->
                val matchesDate = when {
                    entry.kind == EntryKind.EXAM && entry.dateIso != null -> entry.dateIso == dateIso
                    entry.dayOfWeek != null -> entry.dayOfWeek == dayCode
                    else -> false
                }
                if (!matchesDate) return@filter false
                if (entry.isBiweekly && weekAnchor != null) {
                    val startDow = if (settings.weekStartDay.equals("SUN", ignoreCase = true)) {
                        DayOfWeek.SUNDAY
                    } else {
                        DayOfWeek.SATURDAY
                    }
                    val anchorWeekStart = weekAnchor.with(TemporalAdjusters.previousOrSame(startDow))
                    val targetWeekStart = date.with(TemporalAdjusters.previousOrSame(startDow))
                    val weeksDiff = ChronoUnit.WEEKS.between(anchorWeekStart, targetWeekStart)
                    val currentParity = if (abs(weeksDiff) % 2L == 0L) "A" else "B"
                    val expectedParity = when (entry.weekParity?.trim()?.uppercase()) {
                        "A", "ODD" -> "A"
                        "B", "EVEN" -> "B"
                        else -> "A"
                    }
                    if (currentParity != expectedParity) return@filter false
                }
                true
            }.sortedBy {
                if (it.todayOverrideDateIso == dateIso && it.todayOverrideStartMinutes != null) {
                    it.todayOverrideStartMinutes
                } else {
                    it.startMinutes
                }
            }

            val firstClassIdForDay = dayEntries.firstOrNull { !dao.isSkippedSyncSafe(dao, it.id, dateIso) }?.id

            for (entry in dayEntries) {
                if (dao.isSkipped(entry.id, dateIso)) continue

                val effectiveStartMin = if (entry.todayOverrideDateIso == dateIso && entry.todayOverrideStartMinutes != null) {
                    entry.todayOverrideStartMinutes
                } else {
                    entry.startMinutes
                }

                // Multi-routine duplicate reminder deduplication
                val dedupKey = "$dateIso|$effectiveStartMin|${entry.subjectName.trim().lowercase()}"
                if (!dedupKeys.add(dedupKey)) continue

                val startTime = LocalTime.of((effectiveStartMin / 60).coerceIn(0, 23), (effectiveStartMin % 60).coerceIn(0, 59))
                val classZdt = ZonedDateTime.of(date, startTime, zone)
                val classStartMillis = classZdt.toInstant().toEpochMilli()

                val notifLead = entry.leadMinutesOverride ?: if (entry.kind == EntryKind.EXAM) {
                    settings.examLeadTimeMinutes
                } else {
                    settings.leadTimeMinutes
                }
                val notifTriggerMillis = classZdt.minusMinutes(notifLead.toLong()).toInstant().toEpochMilli()

                val alarmEligible = shouldAlarmFireForEntry(
                    entry = entry,
                    settings = settings,
                    isFirstClassOfDay = entry.id == firstClassIdForDay
                )
                val alarmLead = settings.alarmLeadTimeMinutes + settings.prepTravelMinutes
                val alarmTriggerMillis = classZdt.minusMinutes(alarmLead.toLong()).toInstant().toEpochMilli()

                val sameMinute = alarmEligible && abs(notifTriggerMillis - alarmTriggerMillis) < 45_000L

                if (sameMinute) {
                    if (alarmTriggerMillis > nowMillis + 5_000L) {
                        candidates.add(
                            ScheduledTrigger(
                                entry = entry,
                                triggerMillis = alarmTriggerMillis,
                                classStartMillis = classStartMillis,
                                occurrenceDateIso = dateIso,
                                useAlarm = true,
                                isNightBefore = false
                            )
                        )
                    }
                } else {
                    if (notifTriggerMillis > nowMillis + 5_000L) {
                        candidates.add(
                            ScheduledTrigger(
                                entry = entry,
                                triggerMillis = notifTriggerMillis,
                                classStartMillis = classStartMillis,
                                occurrenceDateIso = dateIso,
                                useAlarm = false,
                                isNightBefore = false
                            )
                        )
                    }
                    if (alarmEligible && alarmTriggerMillis > nowMillis + 5_000L) {
                        candidates.add(
                            ScheduledTrigger(
                                entry = entry,
                                triggerMillis = alarmTriggerMillis,
                                classStartMillis = classStartMillis,
                                occurrenceDateIso = dateIso,
                                useAlarm = true,
                                isNightBefore = false
                            )
                        )
                    }
                }

                // Exam 8 PM (20:00) night-before reminder
                if (entry.kind == EntryKind.EXAM && settings.examNightBeforeEnabled) {
                    val prevEvening = ZonedDateTime.of(date.minusDays(1), LocalTime.of(20, 0), zone)
                    val prevMillis = prevEvening.toInstant().toEpochMilli()
                    if (prevMillis > nowMillis + 5_000L) {
                        candidates.add(
                            ScheduledTrigger(
                                entry = entry,
                                triggerMillis = prevMillis,
                                classStartMillis = classStartMillis,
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
        val newTrackedCodes = mutableSetOf<String>()
        for (item in sorted) {
            val reqCode = scheduleSingle(context, alarmManager, item)
            newTrackedCodes.add(reqCode.toString())
        }
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putStringSet(KEY_TRACKED_CODES, newTrackedCodes)
            .apply()
    }

    private suspend fun ClassBellDao.isSkippedSyncSafe(dao: ClassBellDao, entryId: String, dateIso: String): Boolean =
        dao.isSkipped(entryId, dateIso)

    fun shouldAlarmFireForEntry(
        entry: ClassEntryEntity,
        settings: UserSettings,
        isFirstClassOfDay: Boolean
    ): Boolean {
        entry.alarmOverride?.let { return it }
        if (!settings.alarmEnabled) return false
        return when (settings.alarmScope) {
            AlarmScope.ALL_CLASSES -> true
            AlarmScope.FIRST_CLASS_ONLY -> isFirstClassOfDay || entry.kind == EntryKind.EXAM
            AlarmScope.EXAMS_ONLY -> entry.kind == EntryKind.EXAM
            AlarmScope.SELECTED_COURSES -> {
                val keys = settings.selectedAlarmCourseKeysCsv
                    .split(",")
                    .map { it.trim().lowercase() }
                    .filter { it.isNotBlank() }
                    .toSet()
                val codeKey = entry.subjectCode?.trim()?.lowercase().orEmpty()
                val nameKey = entry.subjectName.trim().lowercase()
                (codeKey.isNotEmpty() && keys.contains(codeKey)) || keys.contains(nameKey)
            }
        }
    }

    private fun cancelAllTracked(context: Context, alarmManager: AlarmManager) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val prevCodes = prefs.getStringSet(KEY_TRACKED_CODES, emptySet()).orEmpty()
        for (codeStr in prevCodes) {
            val code = codeStr.toIntOrNull() ?: continue
            val intent = Intent(context, AlarmBroadcastReceiver::class.java)
            val existing = PendingIntent.getBroadcast(
                context,
                code,
                intent,
                PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
            )
            if (existing != null) {
                alarmManager.cancel(existing)
                existing.cancel()
            }
        }
    }

    fun cancelAllAlarms(context: Context) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        cancelAllTracked(context, alarmManager)
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .remove(KEY_TRACKED_CODES)
            .apply()
    }

    fun scheduleSingle(
        context: Context,
        alarmManager: AlarmManager,
        trigger: ScheduledTrigger
    ): Int {
        val intent = Intent(context, AlarmBroadcastReceiver::class.java).apply {
            putExtra(EXTRA_ENTRY_ID, trigger.entry.id)
            putExtra(EXTRA_DATE_ISO, trigger.occurrenceDateIso)
            putExtra(EXTRA_USE_ALARM, trigger.useAlarm)
            putExtra(EXTRA_NIGHT_BEFORE, trigger.isNightBefore)
            putExtra(EXTRA_CLASS_START_MILLIS, trigger.classStartMillis)
        }
        val reqCode = stableRequestCode(trigger.entry.id, trigger.triggerMillis, trigger.useAlarm, trigger.isNightBefore)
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

        if (trigger.useAlarm && canExact) {
            alarmManager.setAlarmClock(
                AlarmManager.AlarmClockInfo(trigger.triggerMillis, showIntent),
                pending
            )
        } else if (canExact) {
            alarmManager.setExactAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP,
                trigger.triggerMillis,
                pending
            )
        } else {
            alarmManager.setAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP,
                trigger.triggerMillis,
                pending
            )
        }
        return reqCode
    }

    fun getNextAlarmClockTriggerMillis(context: Context): Long? {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        return am.nextAlarmClock?.triggerTime
    }

    fun scheduleTestReminderInTenSeconds(context: Context, useAlarm: Boolean) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val triggerMillis = System.currentTimeMillis() + 10_000L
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
        if (canExact && useAlarm) {
            alarmManager.setAlarmClock(AlarmManager.AlarmClockInfo(triggerMillis, showIntent), pending)
        } else if (canExact) {
            alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerMillis, pending)
        } else {
            alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerMillis, pending)
        }
    }

    fun scheduleTestReminderInOneMinute(context: Context, useAlarm: Boolean) =
        scheduleTestReminderInTenSeconds(context, useAlarm)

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
        val classStartMillis: Long,
        val occurrenceDateIso: String,
        val useAlarm: Boolean,
        val isNightBefore: Boolean
    )

    const val EXTRA_ENTRY_ID = "entry_id"
    const val EXTRA_DATE_ISO = "date_iso"
    const val EXTRA_USE_ALARM = "use_alarm"
    const val EXTRA_NIGHT_BEFORE = "night_before"
    const val EXTRA_IS_TEST = "is_test"
    const val EXTRA_CLASS_START_MILLIS = "class_start_millis"
}
