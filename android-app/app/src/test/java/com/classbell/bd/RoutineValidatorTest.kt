package com.classbell.bd

import com.classbell.bd.engine.ExtractedEntryDto
import com.classbell.bd.engine.ExtractedRoutineDto
import com.classbell.bd.engine.PeriodLegendDto
import com.classbell.bd.engine.RoutineValidator
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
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
        assertFalse(diffed[0].fieldDisagreements.isEmpty())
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
}

