package com.classbell.bd

import com.classbell.bd.engine.ExtractedEntryDto
import com.classbell.bd.engine.ExtractedRoutineDto
import com.classbell.bd.engine.RoutineValidator
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RoutineValidatorTest {
    @Test
    fun `converts Bangla digits in time strings`() {
        val normalized = RoutineValidator.normalizeDigits("০৯:৩০")
        assertEquals("09:30", normalized)
        assertEquals(9 * 60 + 30, RoutineValidator.parseTimeMinutes("০৯:৩০"))
    }

    @Test
    fun `flags missing room and same-section overlaps`() {
        val dto = ExtractedRoutineDto(
            documentType = "weekly_class_routine",
            entries = listOf(
                ExtractedEntryDto(
                    kind = "class",
                    dayOfWeek = "SUN",
                    startTime = "09:00",
                    endTime = "10:30",
                    subjectName = "Physics",
                    room = null,
                    section = "A",
                    confidence = 0.95,
                    needsReview = false
                ),
                ExtractedEntryDto(
                    kind = "class",
                    dayOfWeek = "SUN",
                    startTime = "10:00",
                    endTime = "11:00",
                    subjectName = "Chemistry",
                    room = "204",
                    section = "A",
                    confidence = 0.95,
                    needsReview = false
                )
            )
        )
        val report = RoutineValidator.validate(dto)
        assertEquals(2, report.flaggedCount)
        assertTrue(report.isPhotoUnclear)
    }

    @Test
    fun `passes clean non-overlapping entries`() {
        val dto = ExtractedRoutineDto(
            documentType = "weekly_class_routine",
            entries = listOf(
                ExtractedEntryDto(
                    kind = "class",
                    dayOfWeek = "MON",
                    startTime = "08:30",
                    endTime = "09:50",
                    subjectName = "Discrete Math",
                    room = "Room 304",
                    section = "A",
                    confidence = 0.96,
                    needsReview = false
                )
            )
        )
        val report = RoutineValidator.validate(dto)
        assertEquals(0, report.flaggedCount)
        assertFalse(report.isPhotoUnclear)
    }
}
