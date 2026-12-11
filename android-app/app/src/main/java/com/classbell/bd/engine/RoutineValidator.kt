package com.classbell.bd.engine

import java.util.Locale
import java.time.LocalDate
import java.time.format.DateTimeFormatter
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

data class ValidationFlag(
    val code: String,
    val severity: String,
    val reasonEn: String,
    val reasonBn: String,
    val suggestedEndMinutes: Int? = null
)

data class ValidatedEntry(
    val dto: ExtractedEntryDto,
    val resolvedDayCode: String?,
    val startMinutes: Int,
    val endMinutes: Int,
    val timeMissing: Boolean,
    val isBlocking: Boolean,
    val blockingReasons: List<String>,
    val reviewTier: String = "info",
    val flags: List<ValidationFlag> = emptyList(),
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
    private val DAY_BN_NAME = mapOf(
        "SAT" to "শনিবার",
        "SUN" to "রবিবার",
        "MON" to "সোমবার",
        "TUE" to "মঙ্গলবার",
        "WED" to "বুধবার",
        "THU" to "বৃহস্পতিবার",
        "FRI" to "শুক্রবার"
    )
    private val KNOWN_SHORT_SUBJECT_ACRONYMS = setOf(
        "ICT", "BGS", "PHY", "CHE", "BIO", "MAT", "ENG", "BAN", "BNG", "ECO", "ACC",
        "FIN", "MGT", "BUS", "LAW", "CSE", "EEE", "ECE", "BBA", "MBA", "HSC", "SSC",
        "ART", "PE", "GK", "IT", "CS", "AI", "ME", "CE", "TE", "IPE", "SWE", "MIS",
        "SOC", "GEO", "HIS", "REL", "AGR", "LAB"
    )
    private val NON_GREGORIAN_RE = Regex(
        """বৈশাখ|জ্যৈষ্ঠ|আষাঢ়|আষাঢ়|শ্রাবণ|ভাদ্র|আশ্বিন|কার্তিক|অগ্রহায়ণ|অগ্রহায়ণ|পৌষ|মাঘ|ফাল্গুন|চৈত্র|বঙ্গাব্দ|মহররম|সফর|রবিউল|জমাদিউল|রজব|শাবান|রমজান|শাওয়াল|শাওয়াল|জিলকদ|জিলহজ|হিজরি|\b(?:hijri|muharram|safar|rajab|shaban|ramadan|shawwal|dhul)\b""",
        RegexOption.IGNORE_CASE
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

    private val comparisonDayOrder = listOf("SAT", "SUN", "MON", "TUE", "WED", "THU", "FRI")
    private val englishMonths = mapOf(
        "jan" to 1, "january" to 1, "feb" to 2, "february" to 2, "mar" to 3, "march" to 3,
        "apr" to 4, "april" to 4, "may" to 5, "jun" to 6, "june" to 6, "jul" to 7, "july" to 7,
        "aug" to 8, "august" to 8, "sep" to 9, "sept" to 9, "september" to 9, "oct" to 10,
        "october" to 10, "nov" to 11, "november" to 11, "dec" to 12, "december" to 12
    )
    private val banglaMonths = mapOf(
        "জানুয়ারি" to 1, "জানুয়ারি" to 1, "ফেব্রুয়ারি" to 2, "ফেব্রুয়ারি" to 2, "মার্চ" to 3,
        "এপ্রিল" to 4, "মে" to 5, "জুন" to 6, "জুলাই" to 7, "আগস্ট" to 8, "সেপ্টেম্বর" to 9,
        "অক্টোবর" to 10, "নভেম্বর" to 11, "ডিসেম্বর" to 12
    )

    private fun isoDate(year: Int, month: Int, day: Int): String? =
        runCatching { LocalDate.of(year, month, day).format(DateTimeFormatter.ISO_LOCAL_DATE) }.getOrNull()

    fun normalizeDateForComparison(raw: String?): String {
        if (raw.isNullOrBlank()) return ""
        val value = normalizeDigits(raw.trim()).replace(Regex("""[،,]"""), " ")
        Regex("""\b(\d{4})-(\d{1,2})-(\d{1,2})\b""").find(value)?.let { m ->
            return isoDate(m.groupValues[1].toInt(), m.groupValues[2].toInt(), m.groupValues[3].toInt())
                ?: value.lowercase(Locale.US)
        }
        Regex("""\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b""").find(value)?.let { m ->
            return isoDate(m.groupValues[3].toInt(), m.groupValues[2].toInt(), m.groupValues[1].toInt())
                ?: value.lowercase(Locale.US)
        }
        val english = Regex("""\b(\d{1,2})\s+([a-z]+)\.?\s+(\d{4})\b""", RegexOption.IGNORE_CASE).find(value)
        val englishReverse = Regex("""\b([a-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})\b""", RegexOption.IGNORE_CASE).find(value)
        (english ?: englishReverse)?.let { m ->
            val day = (if (english != null) m.groupValues[1] else m.groupValues[2]).toInt()
            val monthName = (if (english != null) m.groupValues[2] else m.groupValues[1]).lowercase(Locale.US)
            englishMonths[monthName]?.let { month ->
                return isoDate(m.groupValues[3].toInt(), month, day) ?: value.lowercase(Locale.US)
            }
        }
        Regex("""(\d{1,2})\s*([ঁ-৿]+)\s*(\d{4})""").find(value)?.let { m ->
            banglaMonths[m.groupValues[2]]?.let { month ->
                return isoDate(m.groupValues[3].toInt(), month, m.groupValues[1].toInt())
                    ?: value.lowercase(Locale.US)
            }
        }
        return value.lowercase(Locale.US).replace(Regex("""\s+"""), " ")
    }

    fun normalizeDayForComparison(raw: String?): String {
        if (raw.isNullOrBlank()) return ""
        val expanded = expandDayCodesDetailed(raw, true, true).days
        if (expanded.isEmpty()) return raw.trim().lowercase(Locale.US).replace(Regex("""\s+"""), " ")
        return comparisonDayOrder.filter { expanded.contains(it) }.joinToString(",")
    }

    fun normalizeTimeForComparison(raw: String?): String {
        if (raw.isNullOrBlank()) return ""
        val parsed = parseTimeToken(raw)
            ?: return normalizeDigits(raw.trim()).lowercase(Locale.US).replace(Regex("""\s+"""), " ")
        return "%02d:%02d".format(Locale.US, parsed.minutes / 60 % 24, parsed.minutes % 60)
    }

    fun normalizeRoomForComparison(raw: String?): String {
        if (raw.isNullOrBlank()) return ""
        return normalizeDigits(raw.trim()).lowercase(Locale.US)
            .replace(Regex("""[‐‑‒–—―]"""), "-")
            .replace(Regex("""\s*-\s*"""), "-")
            .replace(Regex("""^([a-z]+)-(?=\d)"""), "$1")
            .replace(Regex("""^([a-z]+)\s+(?=\d)"""), "$1")
            .replace(Regex("""\s+"""), " ")
    }

    fun normalizeCourseCodeForComparison(raw: String?): String {
        if (raw.isNullOrBlank()) return ""
        val value = normalizeDigits(raw.trim()).uppercase(Locale.US).replace(Regex("""\s+"""), " ")
        val match = Regex("""^([A-Z]{2,}[A-Z0-9]*?)\s*-?\s*(\d+[A-Z]?)$""").matchEntire(value)
        return if (match != null) match.groupValues[1] + match.groupValues[2] else value
    }

    fun normalizeGroupForComparison(raw: String?): String =
        normalizeDigits(raw.orEmpty()).trim().replace(Regex("""\s+"""), "").uppercase(Locale.US)

    fun normalizeRollRangeForComparison(raw: String?): String =
        normalizeDigits(raw.orEmpty()).trim()
            .replace(Regex("""[‐‑‒–—―]"""), "-")
            .replace(Regex("""\s*-\s*"""), "-")
            .replace(Regex("""\s+"""), "")

    fun normalizedValuesEqual(field: String, read1: String?, read2: String?): Boolean {
        val normalizer: (String?) -> String = when (field) {
            "dayOfWeek" -> ::normalizeDayForComparison
            "date" -> ::normalizeDateForComparison
            "startTime", "endTime" -> ::normalizeTimeForComparison
            "room" -> ::normalizeRoomForComparison
            "subjectCode" -> ::normalizeCourseCodeForComparison
            "section", "groupTag" -> ::normalizeGroupForComparison
            "rollRange" -> ::normalizeRollRangeForComparison
            else -> { it -> it.orEmpty().trim() }
        }
        return normalizer(read1) == normalizer(read2)
    }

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

    fun computeWeekdayFromIsoDate(rawDate: String?): String? {
        val iso = normalizeDateForComparison(rawDate)
        val parsed = runCatching { LocalDate.parse(iso) }.getOrNull() ?: return null
        return when (parsed.dayOfWeek.value) {
            1 -> "MON"
            2 -> "TUE"
            3 -> "WED"
            4 -> "THU"
            5 -> "FRI"
            6 -> "SAT"
            7 -> "SUN"
            else -> null
        }
    }

    fun looksLikeTeacherInitialsOnly(subjectName: String?, subjectCode: String?): Boolean {
        if (!subjectCode.isNullOrBlank()) return false
        val trimmed = subjectName?.trim().orEmpty()
        if (trimmed.isEmpty()) return false
        if (Regex("""^(?:Dr\.?|Prof\.?|Md\.?|Mr\.?|Ms\.?|Mrs\.?)\s*[A-Z](?:\.?\s*[A-Z]){0,3}\.?$""", RegexOption.IGNORE_CASE).matches(trimmed)) {
            return true
        }
        if (Regex("""^[A-Z]\.(?:\s*[A-Z]\.){1,3}$""").matches(trimmed)) return true
        if (Regex("""^[A-Z]{2,3}$""").matches(trimmed) && trimmed !in KNOWN_SHORT_SUBJECT_ACRONYMS) return true
        return false
    }

    fun detectPrintedSubjectCode(sourceText: String?): String? {
        if (sourceText.isNullOrBlank()) return null
        val text = normalizeDigits(sourceText)
        Regex("""\b([A-Z]{2,5}[-\s]?\d{3,4}[A-Z]?)\b""").find(text)?.let { m ->
            val cand = m.groupValues[1].trim()
            if (!Regex("""^(?:ROOM|HALL|LAB|SEC|GRP|ROLL|PAGE|DAY)\b""", RegexOption.IGNORE_CASE).containsMatchIn(cand)) {
                return cand
            }
        }
        Regex("""(?:code|sub\.?\s*code|কোড|বিষয়\s*কোড)\s*[:#-]?\s*(\d{3,6})\b""", RegexOption.IGNORE_CASE).find(text)?.let {
            return it.groupValues[1]
        }
        Regex("""(?<!(?:room|rm|hall|roll|কক্ষ|রোল)\s*)\((\d{3,6})\)""", RegexOption.IGNORE_CASE).find(text)?.let {
            return it.groupValues[1]
        }
        return null
    }

    private fun formatMinutes12h(mins: Int): String {
        val totalH = (mins / 60) % 24
        val m = mins % 60
        val period = if (totalH >= 12) "PM" else "AM"
        val h12 = if (totalH % 12 == 0) 12 else totalH % 12
        return "%02d:%02d %s".format(Locale.US, h12, m, period)
    }

    fun validate(
        raw: ExtractedRoutineDto,
        defaultDurationMinutes: Int = 50,
        todayIso: String = LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE)
    ): ValidationReport {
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
            val flags = mutableListOf<ValidationFlag>()
            var isHardUnclear = false

            fun addFlag(flag: ValidationFlag) {
                if (flags.none { it.code == flag.code && it.reasonEn == flag.reasonEn }) flags.add(flag)
            }

            if (!entry.reviewReason.isNullOrBlank()) {
                val rr = entry.reviewReason.trim()
                reasons.add(rr)
                addFlag(ValidationFlag("MODEL_REVIEW_NOTE", "amber", rr, "যাচাই প্রয়োজন: $rr"))
            }
            if (dayUnconfirmed) {
                reasons.add("Day shorthand convention unconfirmed")
                addFlag(ValidationFlag("UNCONFIRMED_DAY_SHORTHAND", "amber", "Day shorthand convention unconfirmed", "দিনের সংক্ষিপ্ত কোড নিশ্চিত নয়"))
            }
            if (entry.verdict == "uncertain") {
                reasons.add("Second read marked uncertain — confirm")
                addFlag(ValidationFlag("SECOND_READ_UNCERTAIN", "amber", "Second read marked uncertain — confirm", "দ্বিতীয় যাচাইয়ে অনিশ্চিত — মিলিয়ে নিন"))
            }
            if (entry.verdict == "not_in_image") {
                reasons.add("Second read did not find this in image — confirm")
                addFlag(ValidationFlag("SECOND_READ_NOT_IN_IMAGE", "amber", "Second read did not find this in image — confirm", "দ্বিতীয় যাচাইয়ে ছবিতে পাওয়া যায়নি — মিলিয়ে নিন"))
            }

            val normalizedDay = expandDayCodes(entry.dayOfWeek).firstOrNull()

            var effectiveStart = entry.startTime
            var effectiveEnd = entry.endTime
            var periodLegendMissing = false
            if (entry.periodNumber != null) {
                val legend = periodMap[entry.periodNumber]
                if (legend != null) {
                    if (effectiveStart.isNullOrBlank()) effectiveStart = legend.startTime
                    if (effectiveEnd.isNullOrBlank()) effectiveEnd = legend.endTime
                } else if (effectiveStart.isNullOrBlank() || periodMap.isNotEmpty()) {
                    periodLegendMissing = true
                    val msgEn = "Period ${entry.periodNumber} time legend missing"
                    val msgBn = "${entry.periodNumber} নং পিরিয়ডের সময় তালিকা পাওয়া যায়নি"
                    reasons.add(msgEn)
                    blockingReasons.add(msgEn)
                    isHardUnclear = true
                    addFlag(ValidationFlag("PERIOD_LEGEND_MISSING", "red", msgEn, msgBn))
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
                        val allowEveningShift = endToken.rawHour <= 6 || entryEveningCue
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
                if (!periodLegendMissing) {
                    blockingReasons.add("Missing start time")
                    addFlag(ValidationFlag("MISSING_START_TIME", "red", "Start time missing", "শুরুর সময় পাওয়া যায়নি"))
                }
            }

            if (entry.kind.lowercase(Locale.US) in nonClassBreaks) {
                continue
            }

            var endBeforeStartHandled = false
            if (!timeMissing && endToken != null && safeStart >= parsedEnd) {
                endBeforeStartHandled = true
                val pmCandidate = if (parsedEnd < 12 * 60) parsedEnd + 12 * 60 else -1
                val pmDuration = pmCandidate - safeStart
                if (pmCandidate in 0 until (24 * 60) && pmDuration in 20..240) {
                    val sugText = formatMinutes12h(pmCandidate)
                    val msgEn = "End before start — did you mean $sugText?"
                    val msgBn = "শেষের সময় শুরুর আগে — এটি কি $sugText হবে?"
                    reasons.add(msgEn)
                    addFlag(ValidationFlag("END_BEFORE_START_PM_FIX", "amber", msgEn, msgBn, pmCandidate))
                } else {
                    val msgEn = "Start time is not before end time"
                    val msgBn = "শেষের সময় শুরুর সময়ের আগে"
                    reasons.add(msgEn)
                    blockingReasons.add(msgEn)
                    isHardUnclear = true
                    addFlag(ValidationFlag("END_BEFORE_START", "red", msgEn, msgBn))
                }
            }
            if (!timeMissing) {
                val effectiveEndForBounds = if (endBeforeStartHandled) safeStart else parsedEnd
                if (safeStart < 6 * 60 || safeStart > 22 * 60 || effectiveEndForBounds > 22 * 60) {
                    reasons.add("Time outside 06:00–22:00")
                    addFlag(ValidationFlag("TIME_OUT_OF_BOUNDS", "amber", "Time outside 06:00–22:00", "সময় সকাল ৬টা–রাত ১০টার বাইরে"))
                }
                if (!endBeforeStartHandled) {
                    val duration = parsedEnd - safeStart
                    if (duration < 20 || duration > 240) {
                        reasons.add("Duration unusual (${duration}m)")
                        addFlag(ValidationFlag("DURATION_OUT_OF_BOUNDS", "amber", "Duration unusual (${duration}m)", "অস্বাভাবিক সময়কাল ($duration মিনিট)"))
                    }
                }
            }

            val trimmedName = entry.subjectName?.trim().orEmpty()
            val trimmedCode = entry.subjectCode?.trim().orEmpty()
            val resolvedName = trimmedName.ifEmpty { trimmedCode.ifEmpty { null } }

            if (resolvedName == null) {
                reasons.add("Subject name missing")
                blockingReasons.add("Unreadable entry")
                isHardUnclear = true
                addFlag(ValidationFlag("MISSING_SUBJECT", "red", "Subject name missing", "বিষয়ের নাম পাওয়া যায়নি"))
            } else {
                if (trimmedCode.isEmpty()) {
                    val printedCode = detectPrintedSubjectCode(entry.sourceText)
                    if (printedCode != null) {
                        val msgEn = "Subject code (\"$printedCode\") printed in cell but not extracted"
                        val msgBn = "বিষয় কোড (\"$printedCode\") আলাদাভাবে পড়া যায়নি"
                        reasons.add(msgEn)
                        addFlag(ValidationFlag("MISSING_SUBJECT_CODE", "amber", msgEn, msgBn))
                    }
                }
                if (looksLikeTeacherInitialsOnly(trimmedName, trimmedCode)) {
                    val msgEn = "\"$trimmedName\" looks like teacher initials, not a subject"
                    val msgBn = "\"$trimmedName\" শিক্ষকের নামের সংক্ষিপ্ত রূপ মনে হচ্ছে"
                    reasons.add(msgEn)
                    addFlag(ValidationFlag("SUBJECT_LOOKS_LIKE_TEACHER_INITIALS", "amber", msgEn, msgBn))
                }
            }

            if (entry.confidence < 0.6) {
                val pct = (entry.confidence * 100).toInt()
                reasons.add("Unreadable confidence ($pct%)")
                blockingReasons.add("Unreadable entry")
                isHardUnclear = true
                addFlag(ValidationFlag("UNREADABLE_CONFIDENCE", "red", "Unreadable text ($pct% confidence)", "লেখা অস্পষ্ট ($pct% নিশ্চিত)"))
            } else if (entry.confidence < 0.85) {
                val pct = (entry.confidence * 100).toInt()
                reasons.add("Low confidence ($pct%)")
                addFlag(ValidationFlag("LOW_CONFIDENCE", "amber", "Low confidence ($pct%) — check against photo", "কম নিশ্চিত ($pct%) — মূল ছবি মিলিয়ে নিন"))
            }

            val isExamLike = raw.documentType == "exam_routine" || raw.documentType == "exam_schedule" || raw.documentType == "seat_plan" || entry.kind == "exam"
            val normIsoDate = normalizeDateForComparison(entry.date)
            val validIsoDate = if (Regex("""^\d{4}-\d{2}-\d{2}$""").matches(normIsoDate)) normIsoDate else null
            val nonGregorianRaw = when {
                !entry.rawDateText.isNullOrBlank() && validIsoDate == null -> entry.rawDateText.trim()
                validIsoDate == null && !entry.date.isNullOrBlank() && NON_GREGORIAN_RE.containsMatchIn(entry.date) -> entry.date.trim()
                else -> null
            }
            if (nonGregorianRaw != null) {
                val msgEn = "Bangla/Hijri date (\"$nonGregorianRaw\") — enter Gregorian date"
                val msgBn = "বঙ্গাব্দ/হিজরি তারিখ (\"$nonGregorianRaw\") — ইংরেজি তারিখ দিন"
                reasons.add(msgEn)
                blockingReasons.add(msgEn)
                isHardUnclear = true
                addFlag(ValidationFlag("NON_GREGORIAN_DATE", "red", msgEn, msgBn))
            }
            if (validIsoDate != null && normalizedDay != null) {
                val expectedDay = computeWeekdayFromIsoDate(validIsoDate)
                if (expectedDay != null && expectedDay != normalizedDay) {
                    val msgEn = "Date $validIsoDate is ${DAY_FULL_NAME[expectedDay]}, not ${DAY_FULL_NAME[normalizedDay]}"
                    val msgBn = "$validIsoDate তারিখটি ${DAY_BN_NAME[expectedDay]}, ${DAY_BN_NAME[normalizedDay]} নয়"
                    reasons.add(msgEn)
                    blockingReasons.add(msgEn)
                    isHardUnclear = true
                    addFlag(ValidationFlag("WEEKDAY_DATE_MISMATCH", "red", msgEn, msgBn))
                }
            }
            if (isExamLike && validIsoDate != null && validIsoDate < todayIso) {
                val msgEn = "Exam date ($validIsoDate) is in the past"
                val msgBn = "পরীক্ষার তারিখ ($validIsoDate) পেরিয়ে গেছে"
                reasons.add(msgEn)
                addFlag(ValidationFlag("EXAM_DATE_IN_PAST", "amber", msgEn, msgBn))
            }
            if (!isExamLike && normalizedDay == null) {
                reasons.add("Day of week missing")
                blockingReasons.add("Missing day of week")
                isHardUnclear = true
                addFlag(ValidationFlag("MISSING_DAY", "red", "Day of week missing", "বার (দিন) পাওয়া যায়নি"))
            }
            if (isExamLike && validIsoDate == null && entry.date.isNullOrBlank() && normalizedDay == null && nonGregorianRaw == null) {
                reasons.add("Exam date missing")
                blockingReasons.add("Missing exam date")
                isHardUnclear = true
                addFlag(ValidationFlag("MISSING_EXAM_DATE", "red", "Exam date missing", "পরীক্ষার তারিখ পাওয়া যায়নি"))
            }

            if (normalizedDay == "FRI") {
                addFlag(ValidationFlag("FRIDAY_ENTRY", "info", "Friday session — kept as printed", "শুক্রবারের ক্লাস — রুটিন অনুযায়ী রাখা হয়েছে"))
            }
            if (entry.isDittoNormalized) {
                addFlag(ValidationFlag("DITTO_NORMALIZED", "info", "Expanded from ditto mark above", "উপরের \"ঐ\" চিহ্ন থেকে পূরণ করা হয়েছে"))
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
            val hasRedFlag = flags.any { it.severity == "red" }
            val hasAmberFlag = flags.any { it.severity == "amber" }
            val reviewTier = when {
                hasRedFlag || blockingReasons.isNotEmpty() || isHardUnclear || timeMissing -> "red"
                hasAmberFlag || reasons.isNotEmpty() || entry.needsReview || resolvedAlt || verdictNeedsConfirm ||
                    entry.confidence < 0.85 -> "amber"
                else -> "info"
            }
            if (reviewTier != "info" && entry.box2d.size != 4) {
                reasons.add("Source location missing — inspect the full image")
            }

            initial.add(
                ValidatedEntry(
                    dto = entry.copy(
                        dayOfWeek = normalizedDay,
                        date = validIsoDate ?: entry.date,
                        subjectName = resolvedName,
                        kind = resolvedKind,
                        groupTag = resolvedGroupTag,
                        isAmbiguous = entry.isAmbiguous || (resolvedKind == "lab" && isCombinedGroup) || resolvedAlt,
                        isBiweekly = resolvedBiweekly,
                        hasAlternative = resolvedAlt
                    ),
                    resolvedDayCode = normalizedDay,
                    startMinutes = safeStart,
                    endMinutes = if (endBeforeStartHandled) parsedEnd else parsedEnd.coerceAtLeast(safeStart + 20),
                    timeMissing = timeMissing,
                    isBlocking = blockingReasons.isNotEmpty() || hasRedFlag,
                    blockingReasons = blockingReasons,
                    reviewTier = reviewTier,
                    flags = flags,
                    isBiweekly = resolvedBiweekly,
                    hasAlternative = resolvedAlt,
                    needsConfirmation = verdictNeedsConfirm,
                    fieldDisagreements = emptyList(),
                    needsReview = reviewTier == "amber" || reviewTier == "red",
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
                    needsReview = true,
                    reviewTier = if (item.reviewTier == "red") "red" else "amber"
                )
            }
        }

        // Rule 4: Same group/section/shift/stream overlap and duplicate same-day checks
        for (i in initial.indices) {
            for (j in i + 1 until initial.size) {
                val a = initial[i]
                val b = initial[j]
                val sameSlot = if (!a.dto.date.isNullOrBlank() && !b.dto.date.isNullOrBlank()) {
                    a.dto.date == b.dto.date
                } else {
                    a.resolvedDayCode != null && a.resolvedDayCode == b.resolvedDayCode
                }
                val sameSection = (a.dto.section ?: "").trim().lowercase(Locale.US) == (b.dto.section ?: "").trim().lowercase(Locale.US)
                val sameShift = (a.dto.shift ?: "").trim().lowercase(Locale.US) == (b.dto.shift ?: "").trim().lowercase(Locale.US)
                val sameStream = (a.dto.stream ?: "").trim().lowercase(Locale.US) == (b.dto.stream ?: "").trim().lowercase(Locale.US)
                if (!sameSlot || !sameSection || !sameShift || !sameStream) continue

                val aValidRange = !a.timeMissing && a.endMinutes > a.startMinutes
                val bValidRange = !b.timeMissing && b.endMinutes > b.startMinutes
                val overlaps = aValidRange && bValidRange && a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes
                if (overlaps) {
                    val aSingle = !a.dto.groupTag.isNullOrBlank() && !Regex("""[/,&+]""").containsMatchIn(a.dto.groupTag!!)
                    val bSingle = !b.dto.groupTag.isNullOrBlank() && !Regex("""[/,&+]""").containsMatchIn(b.dto.groupTag!!)
                    if (aSingle && bSingle && a.dto.groupTag != b.dto.groupTag) continue
                    if (a.hasAlternative || b.hasAlternative) continue

                    val aMsgEn = "Overlaps with ${b.dto.subjectName ?: "another class"}"
                    val aMsgBn = "${b.dto.subjectName ?: "অন্য ক্লাস"}-এর সাথে সময় মিলে গেছে"
                    val bMsgEn = "Overlaps with ${a.dto.subjectName ?: "another class"}"
                    val bMsgBn = "${a.dto.subjectName ?: "অন্য ক্লাস"}-এর সাথে সময় মিলে গেছে"
                    initial[i] = a.copy(
                        needsReview = true,
                        reviewTier = if (a.reviewTier == "red") "red" else "amber",
                        flags = a.flags + ValidationFlag("OVERLAP", "amber", aMsgEn, aMsgBn),
                        reviewReason = listOfNotNull(a.reviewReason, aMsgEn).joinToString("; ")
                    )
                    initial[j] = b.copy(
                        needsReview = true,
                        reviewTier = if (b.reviewTier == "red") "red" else "amber",
                        flags = b.flags + ValidationFlag("OVERLAP", "amber", bMsgEn, bMsgBn),
                        reviewReason = listOfNotNull(b.reviewReason, bMsgEn).joinToString("; ")
                    )
                } else {
                    val sameGroup = (a.dto.groupTag ?: "") == (b.dto.groupTag ?: "")
                    val aKey = (a.dto.subjectCode ?: a.dto.subjectName ?: "").trim().lowercase(Locale.US)
                    val bKey = (b.dto.subjectCode ?: b.dto.subjectName ?: "").trim().lowercase(Locale.US)
                    if (sameGroup && aKey.isNotEmpty() && aKey == bKey && a.dto.kind == b.dto.kind) {
                        val dupMsg = "Appears twice on same day at different times"
                        val dupMsgBn = "একই দিনে দুবার আছে — মিলিয়ে নিন"
                        initial[i] = a.copy(
                            needsReview = true,
                            reviewTier = if (a.reviewTier == "red") "red" else "amber",
                            flags = a.flags + ValidationFlag("DUPLICATE_SAME_DAY", "amber", dupMsg, dupMsgBn),
                            reviewReason = listOfNotNull(a.reviewReason, dupMsg).distinct().joinToString("; ")
                        )
                        initial[j] = b.copy(
                            needsReview = true,
                            reviewTier = if (b.reviewTier == "red") "red" else "amber",
                            flags = b.flags + ValidationFlag("DUPLICATE_SAME_DAY", "amber", dupMsg, dupMsgBn),
                            reviewReason = listOfNotNull(b.reviewReason, dupMsg).distinct().joinToString("; ")
                        )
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
        val isExamOrSeatPlan = raw.documentType in listOf("exam_routine", "exam_schedule", "seat_plan")
        val hasLowConfidence = initial.any { it.dto.confidence < 0.85 }

        return ValidationReport(
            entries = initial,
            flaggedCount = flaggedCount,
            blockingCount = blockingCount,
            isPhotoUnclear = isUnclear,
            hasIssuesRequiringVerification = flaggedCount > 0 || isExamOrSeatPlan || hasLowConfidence,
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
                        (normalizedValuesEqual("dayOfWeek", e2.resolvedDayCode, e1.resolvedDayCode) ||
                            normalizedValuesEqual("date", e2.dto.date, e1.dto.date))
                }?.index ?: -1
            } else -1

            if (matchIdx < 0) {
                val key1 = "${e1.resolvedDayCode ?: normalizeDateForComparison(e1.dto.date)}|${normalizeCourseCodeForComparison(e1.dto.subjectCode ?: e1.dto.subjectName)}|${normalizeGroupForComparison(e1.dto.section)}"
                matchIdx = call2.withIndex().firstOrNull { (j, e2) ->
                    !used2.contains(j) &&
                        "${e2.resolvedDayCode ?: normalizeDateForComparison(e2.dto.date)}|${normalizeCourseCodeForComparison(e2.dto.subjectCode ?: e2.dto.subjectName)}|${normalizeGroupForComparison(e2.dto.section)}" == key1
                }?.index ?: -1
            }

            if (matchIdx < 0 && idx < call2.size && !used2.contains(idx)) {
                matchIdx = idx
            }

            if (matchIdx < 0) {
                e1.copy(
                    needsConfirmation = true,
                    needsReview = true,
                    reviewTier = if (e1.reviewTier == "red") "red" else "amber"
                )
            } else {
                used2.add(matchIdx)
                val e2 = call2[matchIdx]
                val diffs = mutableListOf<FieldDisagreement>()
                if (!normalizedValuesEqual("dayOfWeek", e1.resolvedDayCode, e2.resolvedDayCode)) diffs.add(FieldDisagreement("dayOfWeek", e1.resolvedDayCode, e2.resolvedDayCode))
                if (!normalizedValuesEqual("date", e1.dto.date, e2.dto.date)) diffs.add(FieldDisagreement("date", e1.dto.date, e2.dto.date))
                val start1 = if (e1.timeMissing) null else "%02d:%02d".format(Locale.US, e1.startMinutes / 60 % 24, e1.startMinutes % 60)
                val start2 = if (e2.timeMissing) null else "%02d:%02d".format(Locale.US, e2.startMinutes / 60 % 24, e2.startMinutes % 60)
                if (!normalizedValuesEqual("startTime", start1, start2)) diffs.add(FieldDisagreement("startTime", start1, start2))
                val end1 = if (e1.timeMissing) null else "%02d:%02d".format(Locale.US, e1.endMinutes / 60 % 24, e1.endMinutes % 60)
                val end2 = if (e2.timeMissing) null else "%02d:%02d".format(Locale.US, e2.endMinutes / 60 % 24, e2.endMinutes % 60)
                if (!normalizedValuesEqual("endTime", end1, end2)) diffs.add(FieldDisagreement("endTime", end1, end2))
                if (!normalizedValuesEqual("room", e1.dto.room, e2.dto.room)) diffs.add(FieldDisagreement("room", e1.dto.room, e2.dto.room))
                if (!normalizedValuesEqual("subjectCode", e1.dto.subjectCode, e2.dto.subjectCode)) diffs.add(FieldDisagreement("subjectCode", e1.dto.subjectCode, e2.dto.subjectCode))
                if (!normalizedValuesEqual("section", e1.dto.section, e2.dto.section)) diffs.add(FieldDisagreement("section", e1.dto.section, e2.dto.section))
                if (!normalizedValuesEqual("groupTag", e1.dto.groupTag, e2.dto.groupTag)) diffs.add(FieldDisagreement("groupTag", e1.dto.groupTag, e2.dto.groupTag))
                if (!normalizedValuesEqual("rollRange", e1.dto.rollRange, e2.dto.rollRange)) diffs.add(FieldDisagreement("rollRange", e1.dto.rollRange, e2.dto.rollRange))

                val verdictUncertain = e2.dto.verdict == "uncertain" || e2.dto.verdict == "not_in_image"
                if (diffs.isEmpty() && !verdictUncertain) {
                    e1.copy(dto = e1.dto.copy(verdict = e2.dto.verdict ?: e1.dto.verdict))
                } else {
                    e1.copy(
                        dto = e1.dto.copy(verdict = e2.dto.verdict ?: e1.dto.verdict),
                        needsConfirmation = true,
                        needsReview = true,
                        reviewTier = if (e1.reviewTier == "red") "red" else "amber",
                        fieldDisagreements = diffs
                    )
                }
            }
        }.toMutableList()

        call2.forEachIndexed { j, e2 ->
            if (!used2.contains(j)) {
                merged.add(e2.copy(
                    needsConfirmation = true,
                    needsReview = true,
                    reviewTier = if (e2.reviewTier == "red") "red" else "amber"
                ))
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
                    merged.add(mv.copy(
                        needsConfirmation = true,
                        needsReview = true,
                        reviewTier = if (mv.reviewTier == "red") "red" else "amber"
                    ))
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
