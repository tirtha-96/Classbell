package com.classbell.bd.data.local

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey
import kotlinx.serialization.Serializable

@Serializable
enum class RoutineType { WEEKLY, EXAM }

@Serializable
enum class EntryKind { CLASS, LAB, EXAM }

@Serializable
enum class DayCode(val labelEn: String, val labelBn: String, val javaDayValue: Int) {
    SAT("Saturday", "শনিবার", 6),
    SUN("Sunday", "রবিবার", 7),
    MON("Monday", "সোমবার", 1),
    TUE("Tuesday", "মঙ্গলবার", 2),
    WED("Wednesday", "বুধবার", 3),
    THU("Thursday", "বৃহস্পতিবার", 4),
    FRI("Friday", "শুক্রবার", 5);

    companion object {
        fun fromIsoDay(dayOfWeekValue: Int): DayCode =
            entries.firstOrNull { it.javaDayValue == dayOfWeekValue } ?: SAT
    }
}

enum class ReminderMode { NOTIFICATION_ONLY, NOTIFICATION_AND_ALARM }
enum class AppTheme { SYSTEM, LIGHT, DARK }
enum class AppLanguage(val tag: String) { EN("en"), BN("bn") }
enum class LockScreenPrivacy { SHOW_ALL, HIDE_DETAILS, HIDE_ON_LOCKSCREEN }
enum class AlarmScope { ALL_CLASSES, FIRST_CLASS_ONLY, SELECTED_COURSES, EXAMS_ONLY }

@Entity(tableName = "routines")
data class RoutineEntity(
    @PrimaryKey val id: String,
    val title: String,
    val type: RoutineType,
    val createdAt: Long,
    val selectedSectionsCsv: String = "",
    val validFromEpochDay: Long? = null,
    val validToEpochDay: Long? = null,
    val isActive: Boolean = true,
    val savedPhotoUri: String? = null,
    val colorTagHex: String = "#1D4ED8"
)

@Entity(
    tableName = "class_entries",
    foreignKeys = [
        ForeignKey(
            entity = RoutineEntity::class,
            parentColumns = ["id"],
            childColumns = ["routineId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [Index("routineId")]
)
data class ClassEntryEntity(
    @PrimaryKey val id: String,
    val routineId: String,
    val kind: EntryKind = EntryKind.CLASS,
    val subjectName: String,
    val subjectCode: String? = null,
    val teacher: String? = null,
    val room: String? = null,
    val building: String? = null,
    val section: String? = null,
    val dayOfWeek: DayCode? = null,
    val dateIso: String? = null,
    val startMinutes: Int,
    val endMinutes: Int,
    val colorSeed: Int,
    val enabled: Boolean = true,
    val leadMinutesOverride: Int? = null,
    val alarmOverride: Boolean? = null,
    val needsReview: Boolean = false,
    val reviewReason: String? = null,
    val confidence: Double = 1.0,
    val sourceText: String? = null,
    val isBiweekly: Boolean = false,
    val weekParity: String? = null,
    val todayOverrideDateIso: String? = null,
    val todayOverrideRoom: String? = null,
    val todayOverrideStartMinutes: Int? = null,
    val todayOverrideEndMinutes: Int? = null
)

@Entity(tableName = "skipped_occurrences", primaryKeys = ["entryId", "dateIso"])
data class SkippedOccurrenceEntity(
    val entryId: String,
    val dateIso: String
)

@Entity(tableName = "analysis_cache")
data class AnalysisCacheEntity(
    @PrimaryKey val imageHash: String,
    val responseJson: String,
    val cachedAt: Long
)

@Entity(tableName = "pending_offline_jobs")
data class PendingOfflineJobEntity(
    @PrimaryKey val id: String,
    val urisCsv: String,
    val typeHint: String,
    val createdAt: Long,
    val status: String = "QUEUED",
    val errorNote: String? = null,
    val smallImageConfirmed: Boolean = false
)
