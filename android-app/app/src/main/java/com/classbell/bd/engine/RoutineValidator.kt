package com.classbell.bd.engine

import java.util.Locale
import kotlin.math.abs

data class ParsedTimeToken(
    val rawHour: Int,
    val minute: Int,
    val minutes: Int,
    val hasExplicitMeridiem: Boolean,
    val meridiemHint: String?
)

data class ExpandDayResult(
    val days: List<String>,
    val usedShorthand: Boolean,
    val unconfirmedSingleLetter: Boolean
)

data class FieldDisagreement(
    val field: String,
    val read1: String?,
    val read2: String?
)

data class ValidatedEntry(
    val dto: ExtractedEntryDto,
    val resolvedDayCode: String?,
    val startMinutes: Int,
    val endMinutes: Int,
    val timeMissing: Boolean,
    val isBlocking: Boolean,
    val blockingReasons: List<String>,
    val isBiweekly: Boolean,
    val hasAlternative: Boolean,
    val needsConfirmation: Boolean,
    val fieldDisagreements: List<FieldDisagreement>,
    val needsReview: Boolean,
    val reviewReason: String?
)

data class ValidationReport(
    val entries: List<ValidatedEntry>,
    val flaggedCount: Int,
    val blockingCount: Int,
    val isPhotoUnclear: Boolean,
    val hasIssuesRequiringVerification: Boolean,
    val workingDaysDetected: List<String>,
    val warnings: List<String>,
    val availableSections: List<String>
)

object RoutineValidator {
    private val DAY_ORDER = listOf("SAT", "SUN", "MON", "TUE", "WED", "THU", "FRI")
    private val DAY_FULL_NAME = mapOf(
        "SAT" to "Saturday",
        "SUN" to "Sunday",
        "MON" to "Monday",
        "TUE" to "Tuesday",
        "WED" to "Wednesday",
        "THU" to "Thursday",
        "FRI" to "Friday"
    )
    private val FULL_DAY_TO_CODE = mapOf(
        "SATURDAY" to "SAT",
        "SUNDAY" to "SUN",
        "MONDAY" to "MON",
        "TUESDAY" to "TUE",
        "WEDNESDAY" to "WED",
        "THURSDAY" to "THU",
        "FRIDAY" to "FRI"
    )
    private val SHORTHAND_LETTER_MAP = mapOf(
        'S' to "SUN",
        'M' to "MON",
        'T' to "TUE",
        'W' to "WED",
        'R' to "THU",
        'A' to "SAT",
        'F' to "FRI"
    )

    private val banglaDigits = mapOf(
        '০' to '0', '১' to '1', '২' to '2', '৩' to '3', '৪' to '4',
        '৫' to '5', '৬' to '6', '৭' to '7', '৮' to '8', '৯' to '9'
    )

    fun normalizeDigits(input: String): String =
        input.map { banglaDigits[it] ?: it }.joinToString("")

    fun parseTimeToken(raw: String?): ParsedTimeToken? {
        if (raw.isNullOrBlank()) return null
        val norm = normalizeDigits(raw.trim()).lowercase(Locale.US)
        if (norm.isBlank()) return null

        val isPm = Regex("""\b(?:pm|p\.m\.)\b""").containsMatchIn(norm) ||
            Regex("""দুপুর|বিকাল|বিকালে|সন্ধ্যা|রাত""").containsMatchIn(norm)
        val isAm = Regex("""\b(?:am|a\.m\.)\b""").containsMatchIn(norm) ||
            norm.contains("সকাল")
        val hasExplicitMeridiem = isPm || isAm

        val hmMatch = Regex("""(\d{1,2})[:.](\d{2})""").find(norm)
        val h: Int
        val m: Int
        if (hmMatch != null) {
            h = hmMatch.groupValues[1].toIntOrNull() ?: return null
            m = hmMatch.groupValues[2].toIntOrNull() ?: return null
        } else {
            val hourOnly = Regex("""(?:^|\s)(\d{1,2})\s*(?:am|pm|a\.m\.|p\.m\.)(?=$|\s|[–—-])""").find(norm)
                ?: Regex("""(?:^|\s)(\d{1,2})\s*(?:টা|বাজে)(?=$|\s|[–—-]|[^\u0980-\u09FFa-z0-9])""").find(norm)
                ?: if (hasExplicitMeridiem) Regex("""(?:^|\s)(\d{1,2})(?=$|\s|[–—-])""").find(norm) else null
            if (hourOnly == null) return null
            h = hourOnly.groupValues[1].toIntOrNull() ?: return null
            m = 0
        }

        if (h !in 0..23 || m !in 0..59) return null

        var resolvedHour = h
        var meridiemHint: String? = null
        if (isPm) {
            meridiemHint = "PM"
            if (resolvedHour < 12) resolvedHour += 12
        } else if (isAm) {
            meridiemHint = "AM"
            if (resolvedHour == 12) resolvedHour = 0
        } else if (resolvedHour >= 13 || resolvedHour == 12) {
            meridiemHint = "PM"
        } else if (resolvedHour in 1..6) {
            resolvedHour += 12
            meridiemHint = "PM"
        }

        return ParsedTimeToken(
            rawHour = h,
            minute = m,
            minutes = resolvedHour * 60 + m,
            hasExplicitMeridiem = hasExplicitMeridiem,
            meridiemHint = meridiemHint
        )
    }

    fun parseTimeMinutes(raw: String?): Int? = parseTimeToken(raw)?.minutes

    private fun isCourseOrProseText(trimmed: String): Boolean =
        Regex("""[A-Z]{2,5}\s*-?\s*\d{2,4}""", RegexOption.IGNORE_CASE).containsMatchIn(trimmed)

    fun expandDayCodesDetailed(
        raw: String?,
        allowShorthand: Boolean = true,
        conventionConfirmed: Boolean = true
    ): ExpandDayResult {
        if (raw.isNullOrBlank()) return ExpandDayResult(emptyList(), false, false)
        val trimmed = raw.trim()

        val leadingShorthandWithTime = Regex("""^(ST|MW|RA|[SMTWRAF])\s+\d{1,2}[:.]""", RegexOption.IGNORE_CASE).find(trimmed)
        if (leadingShorthandWithTime != null && allowShorthand) {
            return expandDayCodesDetailed(leadingShorthandWithTime.groupValues[1], allowShorthand, conventionConfirmed)
        }

        val parenDay = Regex("""\(([^)]+)\)""").find(trimmed)
        if (parenDay != null) {
            val inner = expandDayCodesDetailed(parenDay.groupValues[1], allowShorthand, conventionConfirmed)
            if (inner.days.isNotEmpty()) return inner
        }

        val parts = trimmed.split(Regex("""[/,&+|]+|\band\b""", RegexOption.IGNORE_CASE))
            .map { it.trim() }
            .filter { it.isNotEmpty() }
        if (parts.size > 1) {
            val out = mutableListOf<String>()
            var usedShorthand = false
            var unconfirmedSingle = false
            for (part in parts) {
                val sub = expandDayCodesDetailed(part, allowShorthand, conventionConfirmed)
                for (d in sub.days) if (!out.contains(d)) out.add(d)
                if (sub.usedShorthand) usedShorthand = true
                if (sub.unconfirmedSingleLetter) unconfirmedSingle = true
            }
            return ExpandDayResult(out, usedShorthand, unconfirmedSingle)
        }

        val upper = trimmed.uppercase(Locale.US)
        if (DAY_ORDER.contains(upper)) return ExpandDayResult(listOf(upper), false, false)
        FULL_DAY_TO_CODE[upper]?.let { return ExpandDayResult(listOf(it), false, false) }

        if (Regex("""\bSAT(?:URDAY)?\b""", RegexOption.IGNORE_CASE).containsMatchIn(trimmed) || upper.contains("শনি")) {
            return ExpandDayResult(listOf("SAT"), false, false)
        }
        if (Regex("""\bSUN(?:DAY)?\b""", RegexOption.IGNORE_CASE).containsMatchIn(trimmed) || upper.contains("রবি")) {
            return ExpandDayResult(listOf("SUN"), false, false)
        }
        if (Regex("""\bMON(?:DAY)?\b""", RegexOption.IGNORE_CASE).containsMatchIn(trimmed) || upper.contains("সোম")) {
            return ExpandDayResult(listOf("MON"), false, false)
        }
        if (Regex("""\bTUE(?:SDAY)?\b""", RegexOption.IGNORE_CASE).containsMatchIn(trimmed) || upper.contains("মঙ্গল")) {
            return ExpandDayResult(listOf("TUE"), false, false)
        }
        if (Regex("""\bWED(?:NESDAY)?\b""", RegexOption.IGNORE_CASE).containsMatchIn(trimmed) || upper.contains("বুধ")) {
            return ExpandDayResult(listOf("WED"), false, false)
        }
        if (Regex("""\bTHU(?:RSDAY)?\b""", RegexOption.IGNORE_CASE).containsMatchIn(trimmed) || upper.contains("বৃহ")) {
            return ExpandDayResult(listOf("THU"), false, false)
        }
        if (Regex("""\bFRI(?:DAY)?\b""", RegexOption.IGNORE_CASE).containsMatchIn(trimmed) || upper.contains("শুক্র")) {
            return ExpandDayResult(listOf("FRI"), false, false)
        }

        if (!allowShorthand || isCourseOrProseText(trimmed)) {
            return ExpandDayResult(emptyList(), false, false)
        }

        if (Regex("""^[SMTWRAF]{1,3}$""").matches(upper)) {
            val isKnownPair = upper == "ST" || upper == "MW" || upper == "RA"
            val isSingle = upper.length == 1
            if (!isKnownPair && !isSingle) return ExpandDayResult(emptyList(), false, false)

            val expanded = mutableListOf<String>()
            for (ch in upper) {
                val code = SHORTHAND_LETTER_MAP[ch]
                if (code != null && !expanded.contains(code)) expanded.add(code)
            }
            if (expanded.isNotEmpty()) {
                return ExpandDayResult(expanded, true, isSingle && !conventionConfirmed)
            }
        }

        return ExpandDayResult(emptyList(), false, false)
    }

    fun expandDayCodes(raw: String?): List<String> = expandDayCodesDetailed(raw).days

    fun validate(raw: ExtractedRoutineDto, defaultDurationMinutes: Int = 50): ValidationReport {
        val mergedDocWarnings = (raw.warnings + raw.documentIssues).filter { it.isNotBlank() }

        if (raw.documentType == "unknown" || raw.documentType == "not_a_routine" || raw.entries.isEmpty()) {
            return ValidationReport(
                entries = emptyList(),
                flaggedCount = 0,
                blockingCount = 0,
                isPhotoUnclear = true,
                hasIssuesRequiringVerification = true,
                workingDaysDetected = emptyList(),
                warnings = mergedDocWarnings.distinct(),
                availableSections = emptyList()
            )
        }

        val hasExplicitShorthand = (raw.legends?.dayCodesUsed == true) || raw.entries.any { e ->
            Regex("""\b(ST|MW|RA)\b""").containsMatchIn((e.dayOfWeek ?: "").trim().uppercase(Locale.US)) ||
                e.daysOfWeek.isNotEmpty()
        }
        val fullDayCount = raw.entries.count { e ->
            expandDayCodesDetailed(e.dayOfWeek, allowShorthand = false).days.isNotEmpty()
        }
        val conventionConfirmed = hasExplicitShorthand || fullDayCount > 0

        val periodMap = (raw.periodLegend + (raw.legends?.periodMap ?: emptyList())).associateBy { it.periodNumber }

        // Expand shorthand multi-day codes strictly
        val expanded = mutableListOf<Pair<ExtractedEntryDto, Boolean>>()
        for (e in raw.entries) {
            val collected = mutableListOf<String>()
            var unconfirmed = false
            for (d in e.daysOfWeek) {
                val res = expandDayCodesDetailed(d, true, conventionConfirmed)
                if (res.unconfirmedSingleLetter) unconfirmed = true
                for (c in res.days) if (!collected.contains(c)) collected.add(c)
            }
            if (!e.dayOfWeek.isNullOrBlank()) {
                val res = expandDayCodesDetailed(e.dayOfWeek, true, conventionConfirmed)
                if (res.unconfirmedSingleLetter) unconfirmed = true
                for (c in res.days) if (!collected.contains(c)) collected.add(c)
            }
            if (collected.isEmpty() && !e.sourceText.isNullOrBlank()) {
                val lead = Regex("""^(ST|MW|RA|[SMTWRAF])(?=\s+\d|\s*[,/|]|$)""").find(e.sourceText.trim())
                if (lead != null) {
                    val res = expandDayCodesDetailed(lead.groupValues[1], true, conventionConfirmed)
                    if (res.unconfirmedSingleLetter) unconfirmed = true
                    for (c in res.days) if (!collected.contains(c)) collected.add(c)
                }
            }
            if (collected.isNotEmpty()) {
                for (code in collected) {
                    expanded.add(e.copy(dayOfWeek = code) to unconfirmed)
                }
            } else {
                expanded.add(e to false)
            }
        }

        // Deduplicate without merging differing sections, groups, rooms, or times
        val deduplicated = expanded.distinctBy { (e, _) ->
            listOf(
                e.dayOfWeek.orEmpty(),
                e.date.orEmpty(),
                e.startTime.orEmpty(),
                e.endTime.orEmpty(),
                e.subjectCode.orEmpty().trim().lowercase(Locale.US),
                e.subjectName.orEmpty().trim().lowercase(Locale.US),
                e.section.orEmpty().trim().lowercase(Locale.US),
                e.groupTag.orEmpty().trim().lowercase(Locale.US),
                e.room.orEmpty().trim().lowercase(Locale.US)
            ).joinToString("|")
        }

        val routineEveningCue = Regex("""\b(?:evening|emba|night)\b|সন্ধ্যা|রাত""", RegexOption.IGNORE_CASE)
            .containsMatchIn("${raw.title.orEmpty()} ${raw.institutionHint.orEmpty()} ${raw.shiftsDetected.joinToString(" ")}")

        val daySeqSeenPm = mutableMapOf<String, Boolean>()
        val daySeqLastStart = mutableMapOf<String, Int>()
        var hardUnclearCount = 0

        val nonClassBreaks = setOf("break", "assembly", "prayer")
        val initial = mutableListOf<ValidatedEntry>()

        for ((entry, dayUnconfirmed) in deduplicated) {
            val reasons = mutableListOf<String>()
            val blockingReasons = mutableListOf<String>()
            var isHardUnclear = false

            if (!entry.reviewReason.isNullOrBlank()) reasons.add(entry.reviewReason)
            if (dayUnconfirmed) reasons.add("Day shorthand convention unconfirmed")
            if (entry.verdict == "uncertain") reasons.add("Second read marked uncertain — confirm")
            if (entry.verdict == "not_in_image") reasons.add("Second read did not find this in image — confirm")

            val normalizedDay = expandDayCodes(entry.dayOfWeek).firstOrNull()

            var effectiveStart = entry.startTime
            var effectiveEnd = entry.endTime
            if (effectiveStart.isNullOrBlank() && entry.periodNumber != null) {
                val legend = periodMap[entry.periodNumber]
                if (legend != null) {
                    effectiveStart = legend.startTime
                    if (effectiveEnd.isNullOrBlank()) effectiveEnd = legend.endTime
                } else {
                    reasons.add("Period ${entry.periodNumber} time legend missing")
                }
            }

            val startToken = parseTimeToken(effectiveStart)
            val endToken = parseTimeToken(effectiveEnd)

            val seqKey = normalizedDay ?: entry.date ?: "GLOBAL"
            val seenPm = daySeqSeenPm[seqKey] ?: false
            val lastStart = daySeqLastStart[seqKey] ?: -1
            val entryEveningCue = routineEveningCue || Regex("""\b(?:evening|emba|night)\b|সন্ধ্যা|রাত""", RegexOption.IGNORE_CASE)
                .containsMatchIn("${entry.shift.orEmpty()} ${entry.sourceText.orEmpty()}")

            var timeMissing = entry.timeMissing || startToken == null
            var safeStart = 9 * 60
            var parsedEnd = 9 * 60 + defaultDurationMinutes

            if (startToken != null) {
                safeStart = startToken.minutes
                if (!startToken.hasExplicitMeridiem && startToken.rawHour in 7..11) {
                    if (entryEveningCue || seenPm || lastStart >= 12 * 60) {
                        safeStart = (startToken.rawHour + 12) * 60 + startToken.minute
                    }
                } else if (!startToken.hasExplicitMeridiem && lastStart > safeStart && safeStart + 12 * 60 <= 23 * 60) {
                    safeStart += 12 * 60
                }

                if (endToken != null) {
                    parsedEnd = endToken.minutes
                    if (!endToken.hasExplicitMeridiem && safeStart >= parsedEnd && endToken.rawHour in 1..11) {
                        val candidatePmEnd = (endToken.rawHour + 12) * 60 + endToken.minute
                        val allowEveningShift = endToken.rawHour <= 6 || safeStart >= 12 * 60 || entryEveningCue
                        if (allowEveningShift && candidatePmEnd - safeStart <= 240) {
                            parsedEnd = candidatePmEnd
                        }
                    }
                } else {
                    parsedEnd = safeStart + defaultDurationMinutes
                }

                if (safeStart >= 12 * 60) daySeqSeenPm[seqKey] = true
                daySeqLastStart[seqKey] = safeStart
            } else {
                timeMissing = true
                isHardUnclear = true
                reasons.add("Start time missing")
                blockingReasons.add("Missing start time")
            }

            if (entry.kind.lowercase(Locale.US) in nonClassBreaks) {
                continue
            }

            if (!timeMissing && safeStart >= parsedEnd) {
                reasons.add("Start time is not before end time")
                isHardUnclear = true
            }
            val duration = parsedEnd - safeStart
            if (!timeMissing && (duration < 20 || duration > 240)) {
                reasons.add("Duration unusual (${duration}m)")
            }
            if (!timeMissing && (safeStart < 6 * 60 || safeStart > 23 * 60)) {
                reasons.add("Time outside 06:00–23:00")
            }

            val trimmedName = entry.subjectName?.trim().orEmpty()
            val trimmedCode = entry.subjectCode?.trim().orEmpty()
            val resolvedName = trimmedName.ifEmpty { trimmedCode.ifEmpty { null } }

            if (resolvedName == null) {
                reasons.add("Subject name missing")
                isHardUnclear = true
            } else if (trimmedCode.isNotEmpty() && (trimmedName.isEmpty() || trimmedName.equals(trimmedCode, ignoreCase = true))) {
                reasons.add("Course code only — add full title if helpful")
            }

            if (entry.confidence < 0.6) {
                reasons.add("Low confidence (${(entry.confidence * 100).toInt()}%)")
                isHardUnclear = true
            }

            val isExamLike = raw.documentType == "exam_routine" || raw.documentType == "exam_schedule" || raw.documentType == "seat_plan" || entry.kind == "exam"
            if (!isExamLike && normalizedDay == null) {
                reasons.add("Day of week missing")
                blockingReasons.add("Missing day of week")
                isHardUnclear = true
            }
            if (isExamLike && entry.date.isNullOrBlank() && normalizedDay == null) {
                reasons.add("Exam date missing")
                blockingReasons.add("Missing exam date")
                isHardUnclear = true
            }

            if (isHardUnclear) hardUnclearCount++

            val ch = entry.creditHours
            val resolvedBiweekly = entry.isBiweekly ||
                entry.weekParity == "odd" ||
                entry.weekParity == "even" ||
                (ch != null && abs(ch - 0.75) < 0.01) ||
                Regex("""\b(?:odd\s*[/&]\s*even|even\s*[/&]\s*odd|odd\s*week|even\s*week|alt(?:ernate|ernative)?\s*week|bi-?weekly|fortnightly)\b""", RegexOption.IGNORE_CASE)
                    .containsMatchIn("${resolvedName.orEmpty()} ${entry.sourceText.orEmpty()} ${entry.alternativeLabel.orEmpty()}")

            val resolvedAlt = entry.hasAlternative ||
                !entry.alternativeGroup.isNullOrBlank() ||
                entry.alternatives.isNotEmpty() ||
                Regex("""\b(?:elective|optional|alt(?:ernate)?\s*week)\b""", RegexOption.IGNORE_CASE)
                    .containsMatchIn("${resolvedName.orEmpty()} ${entry.sourceText.orEmpty()}")

            val resolvedGroupTag = entry.groupTag?.trim()?.replace(" ", "")
                ?: entry.groupLabel?.let { lbl ->
                    Regex("""\b([A-Z]\d\s*[/&+]\s*[A-Z]\d|[A-Z][12])\b""", RegexOption.IGNORE_CASE)
                        .find(lbl)?.value?.replace(" ", "")?.uppercase(Locale.US)
                }
            val resolvedKind = when (entry.kind.lowercase(Locale.US)) {
                "exam" -> "exam"
                "lab" -> "lab"
                "class" -> if (!resolvedGroupTag.isNullOrBlank()) "lab" else "class"
                else -> "class"
            }
            val isCombinedGroup = (resolvedGroupTag != null && Regex("""[/,&+]""").containsMatchIn(resolvedGroupTag)) ||
                (!entry.groupLabel.isNullOrBlank() && Regex("""[/,&+]""").containsMatchIn(entry.groupLabel))
            val verdictNeedsConfirm = entry.verdict == "uncertain" || entry.verdict == "not_in_image"

            initial.add(
                ValidatedEntry(
                    dto = entry.copy(
                        dayOfWeek = normalizedDay,
                        subjectName = resolvedName,
                        kind = resolvedKind,
                        groupTag = resolvedGroupTag,
                        isAmbiguous = entry.isAmbiguous || (resolvedKind == "lab" && isCombinedGroup) || resolvedAlt,
                        isBiweekly = resolvedBiweekly,
                        hasAlternative = resolvedAlt
                    ),
                    resolvedDayCode = normalizedDay,
                    startMinutes = safeStart,
                    endMinutes = parsedEnd.coerceAtLeast(safeStart + 20),
                    timeMissing = timeMissing,
                    isBlocking = blockingReasons.isNotEmpty(),
                    blockingReasons = blockingReasons,
                    isBiweekly = resolvedBiweekly,
                    hasAlternative = resolvedAlt,
                    needsConfirmation = verdictNeedsConfirm,
                    fieldDisagreements = emptyList(),
                    needsReview = reasons.isNotEmpty() || entry.needsReview || resolvedAlt || blockingReasons.isNotEmpty() || verdictNeedsConfirm,
                    reviewReason = reasons.distinct().joinToString("; ").ifBlank { null }
                )
            )
        }

        // Link entries sharing the same alternativeGroup ID
        val altGroups = initial.mapIndexedNotNull { idx, item ->
            val gid = item.dto.alternativeGroup?.trim()
            if (!gid.isNullOrEmpty()) gid to idx else null
        }.groupBy({ it.first }, { it.second })

        for ((_, indices) in altGroups) {
            if (indices.size < 2) continue
            val names = indices.map { idx ->
                val d = initial[idx].dto
                if (!d.subjectCode.isNullOrBlank()) "${d.subjectCode} (${d.subjectName})" else d.subjectName ?: "Option"
            }
            for (idx in indices) {
                val item = initial[idx]
                val selfLabel = if (!item.dto.subjectCode.isNullOrBlank()) "${item.dto.subjectCode} (${item.dto.subjectName})" else item.dto.subjectName ?: "Option"
                val others = (item.dto.alternatives + names.filter { it != selfLabel }).distinct()
                initial[idx] = item.copy(
                    dto = item.dto.copy(hasAlternative = true, isAmbiguous = true, alternatives = others),
                    hasAlternative = true,
                    needsReview = true
                )
            }
        }

        // Overlap, duplicate same day, room format outlier
        val roomsWithDigits = initial.count { !it.dto.room.isNullOrBlank() && Regex("""\d""").containsMatchIn(it.dto.room!!) }
        val totalRooms = initial.count { !it.dto.room.isNullOrBlank() }
        val dominantNumericRooms = roomsWithDigits >= 3 && roomsWithDigits >= totalRooms * 0.6

        for (i in initial.indices) {
            val aRoom = initial[i].dto.room
            if (dominantNumericRooms && !aRoom.isNullOrBlank() && (!Regex("""\d""").containsMatchIn(aRoom) || aRoom.length > 22)) {
                initial[i] = initial[i].copy(
                    needsReview = true,
                    reviewReason = listOfNotNull(initial[i].reviewReason, "Room format unusual ($aRoom) — verify").joinToString("; ")
                )
            }
            for (j in i + 1 until initial.size) {
                val a = initial[i]
                val b = initial[j]
                val sameSlot = (a.resolvedDayCode != null && a.resolvedDayCode == b.resolvedDayCode) ||
                    (a.dto.date != null && a.dto.date == b.dto.date)
                val sameSection = (a.dto.section ?: "") == (b.dto.section ?: "")
                if (!sameSlot || !sameSection) continue

                val overlaps = !a.timeMissing && !b.timeMissing && a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes
                if (overlaps) {
                    if (a.dto.kind == "lab" && b.dto.kind == "lab") {
                        val aSingle = !a.dto.groupTag.isNullOrBlank() && !Regex("""[/,&+]""").containsMatchIn(a.dto.groupTag!!)
                        val bSingle = !b.dto.groupTag.isNullOrBlank() && !Regex("""[/,&+]""").containsMatchIn(b.dto.groupTag!!)
                        if (aSingle && bSingle && a.dto.groupTag != b.dto.groupTag) continue
                    }
                    if (a.hasAlternative || b.hasAlternative) continue

                    initial[i] = a.copy(
                        needsReview = true,
                        reviewReason = listOfNotNull(a.reviewReason, "Overlaps with ${b.dto.subjectName ?: "another class"}").joinToString("; ")
                    )
                    initial[j] = b.copy(
                        needsReview = true,
                        reviewReason = listOfNotNull(b.reviewReason, "Overlaps with ${a.dto.subjectName ?: "another class"}").joinToString("; ")
                    )
                } else {
                    val sameGroup = (a.dto.groupTag ?: "") == (b.dto.groupTag ?: "")
                    val aKey = (a.dto.subjectCode ?: a.dto.subjectName ?: "").trim().lowercase(Locale.US)
                    val bKey = (b.dto.subjectCode ?: b.dto.subjectName ?: "").trim().lowercase(Locale.US)
                    if (sameGroup && aKey.isNotEmpty() && aKey == bKey && a.dto.kind == b.dto.kind) {
                        val dupMsg = "Appears twice on same day at different times"
                        initial[i] = a.copy(needsReview = true, reviewReason = listOfNotNull(a.reviewReason, dupMsg).distinct().joinToString("; "))
                        initial[j] = b.copy(needsReview = true, reviewReason = listOfNotNull(b.reviewReason, dupMsg).distinct().joinToString("; "))
                    }
                }
            }
        }

        val workingDaysSet = initial.mapNotNull { it.resolvedDayCode }.toSet()
        val workingDaysDetected = DAY_ORDER.filter { workingDaysSet.contains(it) }
        val warnings = mergedDocWarnings.toMutableList()

        if (workingDaysDetected.size >= 2) {
            val firstIdx = DAY_ORDER.indexOf(workingDaysDetected.first())
            val lastIdx = DAY_ORDER.indexOf(workingDaysDetected.last())
            for (idx in (firstIdx + 1) until lastIdx) {
                val cand = DAY_ORDER[idx]
                if (!workingDaysSet.contains(cand)) {
                    warnings.add("Gap day detected: ${DAY_FULL_NAME[cand]} has 0 classes")
                }
            }
        }

        val sections = (raw.sectionsDetected + initial.mapNotNull { it.dto.section })
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .distinct()

        val flaggedCount = initial.count { it.needsReview }
        val blockingCount = initial.count { it.isBlocking }
        val unclearRatio = if (initial.isNotEmpty()) hardUnclearCount.toDouble() / initial.size.toDouble() else 1.0
        val isUnclear = initial.isEmpty() || unclearRatio > 0.6
        val isExamOrSeatPlan = raw.documentType in listOf("exam_routine", "exam_schedule", "seat_plan", "mixed")
        val hasLowConfidence = initial.any { it.dto.confidence < 0.85 }

        return ValidationReport(
            entries = initial,
            flaggedCount = flaggedCount,
            blockingCount = blockingCount,
            isPhotoUnclear = isUnclear,
            hasIssuesRequiringVerification = initial.isEmpty() || flaggedCount > 0 || warnings.isNotEmpty() || isExamOrSeatPlan || initial.size >= 15 || hasLowConfidence,
            workingDaysDetected = workingDaysDetected,
            warnings = warnings.distinct(),
            availableSections = sections
        )
    }

    fun diffExtractionCalls(
        call1: List<ValidatedEntry>,
        call2: List<ValidatedEntry>,
        missedEntries: List<MissedEntryDto> = emptyList()
    ): List<ValidatedEntry> {
        if (call2.isEmpty() && missedEntries.isEmpty()) return call1
        val used2 = mutableSetOf<Int>()

        val merged = call1.mapIndexed { idx, e1 ->
            val src1 = e1.dto.sourceText?.trim()?.lowercase(Locale.US).orEmpty()
            var matchIdx = if (src1.isNotEmpty()) {
                call2.withIndex().firstOrNull { (j, e2) ->
                    !used2.contains(j) && e2.dto.sourceText?.trim()?.lowercase(Locale.US) == src1 &&
                        (e2.resolvedDayCode == e1.resolvedDayCode || e2.dto.date == e1.dto.date)
                }?.index ?: -1
            } else -1

            if (matchIdx < 0) {
                val key1 = "${e1.resolvedDayCode ?: e1.dto.date ?: ""}|${(e1.dto.subjectCode ?: e1.dto.subjectName ?: "").trim().lowercase(Locale.US)}|${(e1.dto.section ?: "").lowercase(Locale.US)}"
                matchIdx = call2.withIndex().firstOrNull { (j, e2) ->
                    !used2.contains(j) &&
                        "${e2.resolvedDayCode ?: e2.dto.date ?: ""}|${(e2.dto.subjectCode ?: e2.dto.subjectName ?: "").trim().lowercase(Locale.US)}|${(e2.dto.section ?: "").lowercase(Locale.US)}" == key1
                }?.index ?: -1
            }

            if (matchIdx < 0 && idx < call2.size && !used2.contains(idx)) {
                matchIdx = idx
            }

            if (matchIdx < 0) {
                e1.copy(needsConfirmation = true, needsReview = true)
            } else {
                used2.add(matchIdx)
                val e2 = call2[matchIdx]
                val diffs = mutableListOf<FieldDisagreement>()
                if (e1.resolvedDayCode != e2.resolvedDayCode) diffs.add(FieldDisagreement("dayOfWeek", e1.resolvedDayCode, e2.resolvedDayCode))
                if ((e1.dto.date ?: "") != (e2.dto.date ?: "")) diffs.add(FieldDisagreement("date", e1.dto.date, e2.dto.date))
                if (e1.startMinutes != e2.startMinutes) diffs.add(FieldDisagreement("startTime", e1.startMinutes.toString(), e2.startMinutes.toString()))
                if (e1.endMinutes != e2.endMinutes) diffs.add(FieldDisagreement("endTime", e1.endMinutes.toString(), e2.endMinutes.toString()))
                if ((e1.dto.room ?: "").lowercase(Locale.US) != (e2.dto.room ?: "").lowercase(Locale.US)) diffs.add(FieldDisagreement("room", e1.dto.room, e2.dto.room))
                if ((e1.dto.subjectCode ?: "").uppercase(Locale.US) != (e2.dto.subjectCode ?: "").uppercase(Locale.US)) diffs.add(FieldDisagreement("subjectCode", e1.dto.subjectCode, e2.dto.subjectCode))
                if ((e1.dto.section ?: "").uppercase(Locale.US) != (e2.dto.section ?: "").uppercase(Locale.US)) diffs.add(FieldDisagreement("section", e1.dto.section, e2.dto.section))
                if ((e1.dto.groupTag ?: "").uppercase(Locale.US) != (e2.dto.groupTag ?: "").uppercase(Locale.US)) diffs.add(FieldDisagreement("groupTag", e1.dto.groupTag, e2.dto.groupTag))
                if ((e1.dto.rollRange ?: "").trim() != (e2.dto.rollRange ?: "").trim()) diffs.add(FieldDisagreement("rollRange", e1.dto.rollRange, e2.dto.rollRange))

                val verdictUncertain = e2.dto.verdict == "uncertain" || e2.dto.verdict == "not_in_image"
                if (diffs.isEmpty() && !verdictUncertain) {
                    e1.copy(dto = e1.dto.copy(verdict = e2.dto.verdict ?: e1.dto.verdict))
                } else {
                    e1.copy(
                        dto = e1.dto.copy(verdict = e2.dto.verdict ?: e1.dto.verdict),
                        needsConfirmation = true,
                        needsReview = true,
                        fieldDisagreements = diffs
                    )
                }
            }
        }.toMutableList()

        call2.forEachIndexed { j, e2 ->
            if (!used2.contains(j)) {
                merged.add(e2.copy(needsConfirmation = true, needsReview = true))
            }
        }

        if (missedEntries.isNotEmpty()) {
            val missedReport = validate(
                ExtractedRoutineDto(
                    documentType = "weekly_class_routine",
                    entries = missedEntries.map { m ->
                        ExtractedEntryDto(
                            kind = m.kind,
                            dayOfWeek = m.dayOfWeek,
                            daysOfWeek = m.daysOfWeek,
                            date = m.date,
                            startTime = m.startTime,
                            endTime = m.endTime,
                            subjectCode = m.subjectCode,
                            subjectName = m.subjectName,
                            room = m.room,
                            building = m.building,
                            section = m.section,
                            groupTag = m.groupTag,
                            groupLabel = m.groupLabel,
                            creditHours = m.creditHours,
                            isBiweekly = m.isBiweekly,
                            weekParity = m.weekParity,
                            pageIndex = m.pageIndex,
                            box2d = m.box2d,
                            sourceText = m.sourceText,
                            confidence = 0.75,
                            needsReview = true,
                            reviewReason = m.reason ?: "Missed in first read — please confirm"
                        )
                    }
                )
            )
            for (mv in missedReport.entries) {
                val exists = merged.any { existing ->
                    existing.resolvedDayCode == mv.resolvedDayCode &&
                        existing.dto.date == mv.dto.date &&
                        existing.startMinutes == mv.startMinutes &&
                        (existing.dto.subjectCode ?: existing.dto.subjectName ?: "").lowercase(Locale.US) ==
                        (mv.dto.subjectCode ?: mv.dto.subjectName ?: "").lowercase(Locale.US)
                }
                if (!exists) {
                    merged.add(mv.copy(needsConfirmation = true, needsReview = true))
                }
            }
        }

        return merged
    }

    fun applyVerificationCorrections(raw: ExtractedRoutineDto): ExtractedRoutineDto {
        if (raw.corrections.isEmpty() || raw.entries.isEmpty()) return raw
        val updated = raw.entries.toMutableList()
        for (corr in raw.corrections) {
            val idx = corr.entryIndex ?: continue
            if (idx !in updated.indices || corr.newValue == null) continue
            val e = updated[idx]
            val fieldKey = corr.field?.trim()?.lowercase(Locale.US) ?: continue
            updated[idx] = when (fieldKey) {
                "dayofweek", "day" -> e.copy(dayOfWeek = corr.newValue)
                "date" -> e.copy(date = corr.newValue)
                "starttime", "start_time" -> e.copy(startTime = corr.newValue)
                "endtime", "end_time" -> e.copy(endTime = corr.newValue)
                "room" -> e.copy(room = corr.newValue)
                "building" -> e.copy(building = corr.newValue)
                "subjectcode", "course_code" -> e.copy(subjectCode = corr.newValue)
                "subjectname", "course_name" -> e.copy(subjectName = corr.newValue)
                "section" -> e.copy(section = corr.newValue)
                "grouptag", "group_tag" -> e.copy(groupTag = corr.newValue)
                "grouplabel", "group_label" -> e.copy(groupLabel = corr.newValue)
                "rollrange", "roll_range" -> e.copy(rollRange = corr.newValue)
                "shift" -> e.copy(shift = corr.newValue)
                else -> e
            }
        }
        return raw.copy(entries = updated)
    }
}
