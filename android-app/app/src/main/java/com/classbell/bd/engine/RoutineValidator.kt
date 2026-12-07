package com.classbell.bd.engine

import java.util.Locale

data class ValidatedEntry(
    val dto: ExtractedEntryDto,
    val startMinutes: Int,
    val endMinutes: Int,
    val needsReview: Boolean,
    val reviewReason: String?
)

data class ValidationReport(
    val entries: List<ValidatedEntry>,
    val flaggedCount: Int,
    val isPhotoUnclear: Boolean,
    val hasIssuesRequiringVerification: Boolean
)

object RoutineValidator {
    private val banglaDigits = mapOf(
        '০' to '0', '১' to '1', '২' to '2', '৩' to '3', '৪' to '4',
        '৫' to '5', '৬' to '6', '৭' to '7', '৮' to '8', '৯' to '9'
    )

    fun normalizeDigits(input: String): String =
        input.map { banglaDigits[it] ?: it }.joinToString("")

    fun parseTimeMinutes(raw: String?): Int? {
        if (raw.isNullOrBlank()) return null
        val normalized = normalizeDigits(raw.trim()).lowercase(Locale.US)
        val match = Regex("""(\d{1,2})[:.](\d{2})""").find(normalized) ?: return null
        val hour = match.groupValues[1].toIntOrNull() ?: return null
        val minute = match.groupValues[2].toIntOrNull() ?: return null
        if (hour !in 0..23 || minute !in 0..59) return null
        return hour * 60 + minute
    }

    fun validate(raw: ExtractedRoutineDto, defaultDurationMinutes: Int = 50): ValidationReport {
        if (raw.documentType == "unknown" || raw.entries.isEmpty()) {
            return ValidationReport(
                entries = emptyList(),
                flaggedCount = 0,
                isPhotoUnclear = true,
                hasIssuesRequiringVerification = true
            )
        }

        // Merge exact duplicates
        val deduplicated = raw.entries.distinctBy { entry ->
            listOf(
                entry.dayOfWeek.orEmpty(),
                entry.date.orEmpty(),
                entry.startTime.orEmpty(),
                entry.subjectName.orEmpty().trim().lowercase(Locale.US),
                entry.section.orEmpty().trim().lowercase(Locale.US)
            ).joinToString("|")
        }

        val initial = deduplicated.map { entry ->
            val reasons = mutableListOf<String>()
            if (entry.needsReview && !entry.reviewReason.isNullOrBlank()) {
                reasons.add(entry.reviewReason)
            }

            val parsedStart = parseTimeMinutes(entry.startTime)
            var parsedEnd = parseTimeMinutes(entry.endTime)

            val safeStart = parsedStart ?: (9 * 60)
            if (parsedStart == null) {
                reasons.add("Start time missing")
            }

            if (parsedEnd == null) {
                parsedEnd = safeStart + defaultDurationMinutes
                reasons.add("End time missing (defaulted to ${defaultDurationMinutes}m)")
            }

            if (safeStart >= parsedEnd) {
                reasons.add("Start time is not before end time")
            }

            val duration = parsedEnd - safeStart
            if (duration < 20 || duration > 240) {
                reasons.add("Duration unusual (${duration} min)")
            }

            if (safeStart < 6 * 60 || parsedEnd > 22 * 60) {
                reasons.add("Time outside 06:00–22:00")
            }

            if (entry.room.isNullOrBlank()) {
                reasons.add("Room missing")
            }

            if (entry.confidence < 0.8) {
                reasons.add("Low confidence (${(entry.confidence * 100).toInt()}%)")
            }

            if (raw.documentType != "exam_schedule" && entry.kind != "exam" && entry.dayOfWeek.isNullOrBlank()) {
                reasons.add("Day of week missing")
            }

            ValidatedEntry(
                dto = entry,
                startMinutes = safeStart,
                endMinutes = parsedEnd.coerceAtLeast(safeStart + 20),
                needsReview = reasons.isNotEmpty() || entry.needsReview,
                reviewReason = reasons.distinct().joinToString("; ").ifBlank { null }
            )
        }.toMutableList()

        // Same-section overlap check
        for (i in initial.indices) {
            for (j in i + 1 until initial.size) {
                val a = initial[i]
                val b = initial[j]
                val sameDayOrDate = (a.dto.dayOfWeek != null && a.dto.dayOfWeek == b.dto.dayOfWeek) ||
                    (a.dto.date != null && a.dto.date == b.dto.date)
                val sameSection = (a.dto.section ?: "") == (b.dto.section ?: "")
                val overlaps = a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes
                if (sameDayOrDate && sameSection && overlaps) {
                    initial[i] = a.copy(
                        needsReview = true,
                        reviewReason = listOfNotNull(a.reviewReason, "Overlaps with ${b.dto.subjectName ?: "another class"}").joinToString("; ")
                    )
                    initial[j] = b.copy(
                        needsReview = true,
                        reviewReason = listOfNotNull(b.reviewReason, "Overlaps with ${a.dto.subjectName ?: "another class"}").joinToString("; ")
                    )
                }
            }
        }

        val flaggedCount = initial.count { it.needsReview }
        val unclear = initial.isEmpty() || (flaggedCount.toDouble() / initial.size.toDouble()) > 0.25

        return ValidationReport(
            entries = initial,
            flaggedCount = flaggedCount,
            isPhotoUnclear = unclear,
            hasIssuesRequiringVerification = flaggedCount > 0
        )
    }
}
