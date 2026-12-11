package com.classbell.bd.data.share

import com.classbell.bd.data.local.AlarmScope
import com.classbell.bd.data.local.AppLanguage
import com.classbell.bd.data.local.AppTheme
import com.classbell.bd.data.local.ClassBellDao
import com.classbell.bd.data.local.ClassEntryEntity
import com.classbell.bd.data.local.DayCode
import com.classbell.bd.data.local.EntryKind
import com.classbell.bd.data.local.LockScreenPrivacy
import com.classbell.bd.data.local.ReminderMode
import com.classbell.bd.data.local.RoutineEntity
import com.classbell.bd.data.local.RoutineType
import com.classbell.bd.data.local.SkippedOccurrenceEntity
import com.classbell.bd.data.settings.SettingsDataStore
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

@Serializable
data class BackupRoutineDto(
    val id: String,
    val title: String,
    val type: String,
    val createdAt: Long,
    val selectedSectionsCsv: String = "",
    val validFromEpochDay: Long? = null,
    val validToEpochDay: Long? = null,
    val isActive: Boolean = true,
    val colorTagHex: String = "#1D4ED8"
)

@Serializable
data class BackupEntryDto(
    val id: String,
    val routineId: String,
    val kind: String = "CLASS",
    val subjectName: String,
    val subjectCode: String? = null,
    val teacher: String? = null,
    val room: String? = null,
    val building: String? = null,
    val section: String? = null,
    val dayOfWeek: String? = null,
    val dateIso: String? = null,
    val startMinutes: Int,
    val endMinutes: Int,
    val colorSeed: Int = 0,
    val enabled: Boolean = true,
    val leadMinutesOverride: Int? = null,
    val alarmOverride: Boolean? = null,
    val isBiweekly: Boolean = false,
    val weekParity: String? = null
)

@Serializable
data class BackupSkippedDto(
    val entryId: String,
    val dateIso: String
)

@Serializable
data class BackupSettingsDto(
    val language: String = "EN",
    val leadTimeMinutes: Int = 10,
    val reminderMode: String = "NOTIFICATION_ONLY",
    val snoozeMinutes: Int = 5,
    val showBanglaDigits: Boolean = false,
    val theme: String = "SYSTEM",
    val examLeadTimeMinutes: Int = 60,
    val examNightBeforeEnabled: Boolean = false,
    val lockScreenPrivacy: String = "SHOW_ALL",
    val alarmEnabled: Boolean = false,
    val alarmScope: String = "ALL_CLASSES",
    val alarmLeadTimeMinutes: Int = 10,
    val prepTravelMinutes: Int = 0,
    val alarmAutoStopSeconds: Int = 60,
    val alarmGradualVolume: Boolean = true,
    val alarmVibrate: Boolean = true,
    val alarmVolumePercent: Int = 85,
    val classRingtoneUri: String = "builtin:morning_bell",
    val examRingtoneUri: String = "builtin:exam_alert_tone",
    val selectedAlarmCourseKeysCsv: String = "",
    val biweeklyWeekAStartDateIso: String? = null,
    val weekStartDay: String = "SAT"
)

@Serializable
data class FullBackupSnapshot(
    val schemaVersion: Int = 1,
    val exportedAt: Long = System.currentTimeMillis(),
    val routines: List<BackupRoutineDto>,
    val entries: List<BackupEntryDto>,
    val skippedOccurrences: List<BackupSkippedDto> = emptyList(),
    val settings: BackupSettingsDto = BackupSettingsDto()
)

object BackupManager {
    private val json = Json {
        ignoreUnknownKeys = true
        prettyPrint = true
        encodeDefaults = true
    }

    suspend fun exportJson(dao: ClassBellDao, settingsStore: SettingsDataStore): String {
        val routines = dao.getAllRoutinesSync()
        val entries = dao.getAllEntriesSync()
        val skipped = dao.getAllSkippedSync()
        val s = settingsStore.getSnapshot()

        val snapshot = FullBackupSnapshot(
            routines = routines.map {
                BackupRoutineDto(
                    id = it.id,
                    title = it.title,
                    type = it.type.name,
                    createdAt = it.createdAt,
                    selectedSectionsCsv = it.selectedSectionsCsv,
                    validFromEpochDay = it.validFromEpochDay,
                    validToEpochDay = it.validToEpochDay,
                    isActive = it.isActive,
                    colorTagHex = it.colorTagHex
                )
            },
            entries = entries.map {
                BackupEntryDto(
                    id = it.id,
                    routineId = it.routineId,
                    kind = it.kind.name,
                    subjectName = it.subjectName,
                    subjectCode = it.subjectCode,
                    teacher = it.teacher,
                    room = it.room,
                    building = it.building,
                    section = it.section,
                    dayOfWeek = it.dayOfWeek?.name,
                    dateIso = it.dateIso,
                    startMinutes = it.startMinutes,
                    endMinutes = it.endMinutes,
                    colorSeed = it.colorSeed,
                    enabled = it.enabled,
                    leadMinutesOverride = it.leadMinutesOverride,
                    alarmOverride = it.alarmOverride,
                    isBiweekly = it.isBiweekly,
                    weekParity = it.weekParity
                )
            },
            skippedOccurrences = skipped.map { BackupSkippedDto(it.entryId, it.dateIso) },
            settings = BackupSettingsDto(
                language = s.language.name,
                leadTimeMinutes = s.leadTimeMinutes,
                reminderMode = s.reminderMode.name,
                snoozeMinutes = s.snoozeMinutes,
                showBanglaDigits = s.showBanglaDigits,
                theme = s.theme.name,
                examLeadTimeMinutes = s.examLeadTimeMinutes,
                examNightBeforeEnabled = s.examNightBeforeEnabled,
                lockScreenPrivacy = s.lockScreenPrivacy.name,
                alarmEnabled = s.alarmEnabled,
                alarmScope = s.alarmScope.name,
                alarmLeadTimeMinutes = s.alarmLeadTimeMinutes,
                prepTravelMinutes = s.prepTravelMinutes,
                alarmAutoStopSeconds = s.alarmAutoStopSeconds,
                alarmGradualVolume = s.alarmGradualVolume,
                alarmVibrate = s.alarmVibrate,
                alarmVolumePercent = s.alarmVolumePercent,
                classRingtoneUri = s.classRingtoneUri,
                examRingtoneUri = s.examRingtoneUri,
                selectedAlarmCourseKeysCsv = s.selectedAlarmCourseKeysCsv,
                biweeklyWeekAStartDateIso = s.biweeklyWeekAStartDateIso,
                weekStartDay = s.weekStartDay
            )
        )
        return json.encodeToString(snapshot)
    }

    suspend fun restoreJson(
        rawJson: String,
        dao: ClassBellDao,
        settingsStore: SettingsDataStore
    ): Result<Int> = runCatching {
        val pkg = json.decodeFromString<FullBackupSnapshot>(rawJson)
        val routineEntities = pkg.routines.map { r ->
            RoutineEntity(
                id = r.id,
                title = r.title,
                type = runCatching { RoutineType.valueOf(r.type) }.getOrDefault(RoutineType.WEEKLY),
                createdAt = r.createdAt,
                selectedSectionsCsv = r.selectedSectionsCsv,
                validFromEpochDay = r.validFromEpochDay,
                validToEpochDay = r.validToEpochDay,
                isActive = r.isActive,
                colorTagHex = r.colorTagHex
            )
        }
        val entryEntities = pkg.entries.map { e ->
            ClassEntryEntity(
                id = e.id,
                routineId = e.routineId,
                kind = runCatching { EntryKind.valueOf(e.kind) }.getOrDefault(EntryKind.CLASS),
                subjectName = e.subjectName,
                subjectCode = e.subjectCode,
                teacher = e.teacher,
                room = e.room,
                building = e.building,
                section = e.section,
                dayOfWeek = e.dayOfWeek?.let { runCatching { DayCode.valueOf(it) }.getOrNull() },
                dateIso = e.dateIso,
                startMinutes = e.startMinutes,
                endMinutes = e.endMinutes,
                colorSeed = e.colorSeed,
                enabled = e.enabled,
                leadMinutesOverride = e.leadMinutesOverride,
                alarmOverride = e.alarmOverride,
                isBiweekly = e.isBiweekly,
                weekParity = e.weekParity
            )
        }

        for (r in routineEntities) {
            dao.upsertRoutine(r)
        }
        if (entryEntities.isNotEmpty()) {
            dao.upsertEntries(entryEntities)
        }
        for (sk in pkg.skippedOccurrences) {
            dao.skipOccurrence(SkippedOccurrenceEntity(sk.entryId, sk.dateIso))
        }

        val bs = pkg.settings
        settingsStore.update { cur ->
            cur.copy(
                language = runCatching { AppLanguage.valueOf(bs.language) }.getOrDefault(cur.language),
                leadTimeMinutes = bs.leadTimeMinutes,
                reminderMode = runCatching { ReminderMode.valueOf(bs.reminderMode) }.getOrDefault(cur.reminderMode),
                snoozeMinutes = bs.snoozeMinutes,
                showBanglaDigits = bs.showBanglaDigits,
                theme = runCatching { AppTheme.valueOf(bs.theme) }.getOrDefault(cur.theme),
                examLeadTimeMinutes = bs.examLeadTimeMinutes,
                examNightBeforeEnabled = bs.examNightBeforeEnabled,
                lockScreenPrivacy = runCatching { LockScreenPrivacy.valueOf(bs.lockScreenPrivacy) }.getOrDefault(cur.lockScreenPrivacy),
                alarmEnabled = bs.alarmEnabled,
                alarmScope = runCatching { AlarmScope.valueOf(bs.alarmScope) }.getOrDefault(cur.alarmScope),
                alarmLeadTimeMinutes = bs.alarmLeadTimeMinutes,
                prepTravelMinutes = bs.prepTravelMinutes,
                alarmAutoStopSeconds = bs.alarmAutoStopSeconds,
                alarmGradualVolume = bs.alarmGradualVolume,
                alarmVibrate = bs.alarmVibrate,
                alarmVolumePercent = bs.alarmVolumePercent,
                classRingtoneUri = bs.classRingtoneUri,
                examRingtoneUri = bs.examRingtoneUri,
                selectedAlarmCourseKeysCsv = bs.selectedAlarmCourseKeysCsv,
                biweeklyWeekAStartDateIso = bs.biweeklyWeekAStartDateIso,
                weekStartDay = if (bs.weekStartDay.equals("SUN", ignoreCase = true)) "SUN" else "SAT"
            )
        }
        routineEntities.size
    }
}
