package com.classbell.bd

import com.classbell.bd.engine.ExtractedEntryDto
import com.classbell.bd.engine.ExtractedRoutineDto
import com.classbell.bd.engine.PeriodLegendDto
import com.classbell.bd.engine.RoutineValidator
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RoutineValidatorTest {

    private fun loadSharedVectors(): JsonObject {
        val stream = javaClass.classLoader!!.getResourceAsStream("shared-vectors.json")
            ?: error("shared-vectors.json missing in android test resources; run npm run sync:shared")
        val raw = stream.bufferedReader().use { it.readText() }
        return Json.parseToJsonElement(raw).jsonObject
    }

    @Test
    fun `runs all shared time parsing vectors`() {
        val root = loadSharedVectors()
        val timeVectors = root["timeVectors"]!!.jsonArray
        for (el in timeVectors) {
            val obj = el.jsonObject
            val input = obj["input"]!!.jsonPrimitive.content
            val expected = obj["expectedMinutes"]!!.jsonPrimitive.int
            assertEquals("Failed on time vector: $input", expected, RoutineValidator.parseTimeMinutes(input))
        }
    }

    @Test
    fun `runs all shared day expansion vectors`() {
        val root = loadSharedVectors()
        val dayVectors = root["dayVectors"]!!.jsonArray
        for (el in dayVectors) {
            val obj = el.jsonObject
            val input = obj["input"]!!.jsonPrimitive.content
            val expected = obj["expectedDays"]!!.jsonArray.map { it.jsonPrimitive.content }
            assertEquals("Failed on day vector: $input", expected, RoutineValidator.expandDayCodes(input))
        }
    }

    @Test
    fun `runs all shared normalized diff vectors`() {
        val vectors = loadSharedVectors()["normalizationVectors"]!!.jsonArray
        for (element in vectors) {
            val vector = element.jsonObject
            val field = vector["field"]!!.jsonPrimitive.content
            val left = vector["left"]!!.jsonPrimitive.content
            val right = vector["right"]!!.jsonPrimitive.content
            val expected = vector["equal"]!!.jsonPrimitive.boolean
            assertEquals(
                "Failed normalized diff vector: $field $left vs $right",
                expected,
                RoutineValidator.normalizedValuesEqual(field, left, right)
            )
        }
    }

    @Test
    fun `keeps harmless labels informational and separates amber from blocking red`() {
        val report = RoutineValidator.validate(
            ExtractedRoutineDto(
                documentType = "weekly_class_routine",
                entries = listOf(
                    ExtractedEntryDto(
                        dayOfWeek = "SUN",
                        startTime = "09:00",
                        endTime = "10:00",
                        subjectName = "Physics",
                        room = "Physics Lab",
                        sourceText = "Physics Lab",
                        confidence = 0.95
                    ),
                    ExtractedEntryDto(
                        dayOfWeek = "MON",
                        startTime = "10:00",
                        endTime = "11:00",
                        subjectName = "Chemistry",
                        room = "Gallery 1",
                        sourceText = "Gallery 1",
                        confidence = 0.84
                    ),
                    ExtractedEntryDto(
                        startTime = "11:00",
                        endTime = "12:00",
                        subjectName = "Biology",
                        confidence = 0.95
                    )
                )
            )
        )

        assertEquals(listOf("info", "amber", "red"), report.entries.map { it.reviewTier })
        assertEquals(2, report.flaggedCount)
        assertEquals(1, report.blockingCount)
        assertFalse(report.entries[0].needsReview)
        assertFalse(report.entries[1].isBlocking)
        assertTrue(report.entries[2].isBlocking)
    }

    @Test
    fun `handles sequence evening times, period legend, and blocking missing period times`() {
        val eveningDto = ExtractedRoutineDto(
            documentType = "weekly_class_routine",
            title = "Evening MBA",
            entries = listOf(
                ExtractedEntryDto(kind = "class", dayOfWeek = "FRI", startTime = "5:00", endTime = "6:20", subjectName = "Finance", confidence = 0.9, needsReview = false),
                ExtractedEntryDto(kind = "class", dayOfWeek = "FRI", startTime = "6:30", endTime = "9:30", subjectName = "Strategy", confidence = 0.9, needsReview = false)
            )
        )
        val eveningReport = RoutineValidator.validate(eveningDto)
        assertEquals(0, eveningReport.blockingCount)
        assertEquals(1110, eveningReport.entries[1].startMinutes)
        assertEquals(1290, eveningReport.entries[1].endMinutes)

        val periodNoLegend = ExtractedRoutineDto(
            documentType = "weekly_class_routine",
            entries = listOf(ExtractedEntryDto(kind = "class", dayOfWeek = "SUN", periodNumber = 2, subjectName = "Bangla", confidence = 0.9, needsReview = false))
        )
        val blockedReport = RoutineValidator.validate(periodNoLegend)
        assertEquals(1, blockedReport.blockingCount)
        assertTrue(blockedReport.entries[0].timeMissing)

        val periodWithLegend = periodNoLegend.copy(
            periodLegend = listOf(PeriodLegendDto(periodNumber = 2, startTime = "09:45", endTime = "10:30"))
        )
        val resolvedReport = RoutineValidator.validate(periodWithLegend)
        assertEquals(0, resolvedReport.blockingCount)
        assertEquals(9 * 60 + 45, resolvedReport.entries[0].startMinutes)
    }

    @Test
    fun `diffs Call 1 vs Call 2 per field and flags disagreements`() {
        val c1 = RoutineValidator.validate(
            ExtractedRoutineDto(
                documentType = "weekly_class_routine",
                entries = listOf(ExtractedEntryDto(dayOfWeek = "MON", startTime = "10:00 AM", endTime = "11:00 AM", subjectCode = "CSE 2201", subjectName = "Algo", room = "7A01", sourceText = "CSE 2201", confidence = 0.8, needsReview = false))
            )
        )
        val c2 = RoutineValidator.validate(
            ExtractedRoutineDto(
                documentType = "weekly_class_routine",
                entries = listOf(ExtractedEntryDto(dayOfWeek = "MON", startTime = "11:00 AM", endTime = "12:00 PM", subjectCode = "CSE 2201", subjectName = "Algo", room = "7A04", sourceText = "CSE 2201", confidence = 0.9, needsReview = false))
            )
        )
        val diffed = RoutineValidator.diffExtractionCalls(c1.entries, c2.entries)
        assertTrue(diffed[0].needsConfirmation)
        assertEquals("amber", diffed[0].reviewTier)
        assertFalse(diffed[0].fieldDisagreements.isEmpty())
    }

    @Test
    fun `does not flag equivalent normalized values across extraction passes`() {
        val first = RoutineValidator.validate(
            ExtractedRoutineDto(
                documentType = "seat_plan",
                entries = listOf(
                    ExtractedEntryDto(
                        kind = "exam",
                        dayOfWeek = "TUE",
                        date = "2026-12-15",
                        startTime = "16:00",
                        endTime = "17:00",
                        subjectCode = "CSE 3202",
                        subjectName = "Database Systems",
                        room = "R-501",
                        section = "A",
                        groupTag = "A1/B1",
                        rollRange = "200101-200160",
                        sourceText = "CSE 3202 Tue 16:00",
                        confidence = 0.95
                    )
                )
            )
        )
        val second = RoutineValidator.validate(
            ExtractedRoutineDto(
                documentType = "seat_plan",
                entries = listOf(
                    ExtractedEntryDto(
                        kind = "exam",
                        dayOfWeek = "মঙ্গলবার",
                        date = "১৫ ডিসেম্বর ২০২৬",
                        startTime = "04:00 PM",
                        endTime = "5:00 PM",
                        subjectCode = "CSE3202",
                        subjectName = "Database Systems",
                        room = "r ৫০১",
                        section = "a",
                        groupTag = "a1 / b1",
                        rollRange = "২০০১০১ – ২০০১৬০",
                        sourceText = "CSE 3202 Tue 16:00",
                        confidence = 0.95
                    )
                )
            )
        )

        val result = RoutineValidator.diffExtractionCalls(first.entries, second.entries)
        assertEquals(1, result.size)
        assertFalse(result[0].needsConfirmation)
        assertEquals("info", result[0].reviewTier)
        assertTrue(result[0].fieldDisagreements.isEmpty())
    }

    @Test
    fun `handles new schema fields legends, break filtering, alternativeGroup, weekParity and missedEntries`() {
        val dto = ExtractedRoutineDto(
            documentType = "weekly_class_routine",
            institutionType = "university",
            documentIssues = listOf("Day codes confirmed by legend"),
            legends = com.classbell.bd.engine.RoutineLegendsDto(
                periodMap = listOf(PeriodLegendDto(periodNumber = 1, startTime = "09:00", endTime = "09:50")),
                dayCodesUsed = true
            ),
            entries = listOf(
                ExtractedEntryDto(kind = "lecture", dayOfWeek = "S", periodNumber = 1, subjectCode = "PHY 101", subjectName = "Physics", confidence = 0.95),
                ExtractedEntryDto(kind = "break", dayOfWeek = "SUN", startTime = "13:00", endTime = "13:30", subjectName = "Lunch", confidence = 0.95),
                ExtractedEntryDto(kind = "lab", dayOfWeek = "SUN", startTime = "2:00", endTime = "4:00", subjectCode = "CSE 4101", subjectName = "AI Lab", weekParity = "odd", alternativeGroup = "opt-1", confidence = 0.9),
                ExtractedEntryDto(kind = "tutorial", dayOfWeek = "SUN", startTime = "2:00", endTime = "4:00", subjectCode = "CSE 4103", subjectName = "Graphics", alternativeGroup = "opt-1", confidence = 0.9)
            )
        )
        val report = RoutineValidator.validate(dto)
        assertEquals(3, report.entries.size)
        assertEquals("class", report.entries[0].dto.kind)
        assertTrue(report.entries[1].isBiweekly)
        assertTrue(report.entries[1].hasAlternative)
        assertTrue(report.warnings.contains("Day codes confirmed by legend"))

        val diffed = RoutineValidator.diffExtractionCalls(
            report.entries,
            report.entries,
            listOf(
                com.classbell.bd.engine.MissedEntryDto(
                    kind = "exam",
                    dayOfWeek = "THU",
                    startTime = "10:00",
                    endTime = "12:00",
                    subjectName = "Quiz 1"
                )
            )
        )
        assertTrue(diffed.any { it.dto.subjectName == "Quiz 1" && it.needsConfirmation })
    }

    @Test
    fun `verifies update manifest version comparison and SHA-256 integrity`() {
        val manifest = com.classbell.bd.data.update.ReleaseManifest(
            versionCode = 2,
            versionName = "1.1.0",
            changelog = "Bug fixes",
            apkUrl = "https://github.com/example/ClassBell/releases/download/v1.1.0/ClassBell.apk",
            sha256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        )
        assertTrue(com.classbell.bd.data.update.UpdateChecker.isUpdateNewer(manifest, 1))
        assertFalse(com.classbell.bd.data.update.UpdateChecker.isUpdateNewer(manifest, 2))
        assertEquals(
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            com.classbell.bd.data.update.UpdateChecker.sha256Hex("abc".toByteArray())
        )
    }
}
