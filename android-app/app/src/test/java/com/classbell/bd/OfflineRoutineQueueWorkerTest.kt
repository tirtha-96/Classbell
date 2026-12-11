package com.classbell.bd

import com.classbell.bd.data.local.PendingOfflineJobEntity
import com.classbell.bd.engine.AnalysisOutcome
import com.classbell.bd.engine.ExtractedRoutineDto
import com.classbell.bd.engine.OfflineRoutineQueueWorker
import com.classbell.bd.engine.RoutineValidator
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflineRoutineQueueWorkerTest {

    private fun sampleSuccess(): AnalysisOutcome.Success {
        val dto = ExtractedRoutineDto(
            documentType = "weekly_class_routine",
            title = "CSE Routine",
            entries = emptyList()
        )
        return AnalysisOutcome.Success(dto, RoutineValidator.validate(dto, 50))
    }

    @Test
    fun `queued job with smallImageConfirmed true passes allowSmallImages true immediately`() = runBlocking {
        val observedFlags = mutableListOf<Boolean>()
        val resolved = OfflineRoutineQueueWorker.runAnalysisWithoutDialog(
            smallImageConfirmed = true,
            runAnalyze = { allowSmall ->
                observedFlags.add(allowSmall)
                sampleSuccess()
            }
        )

        assertEquals(listOf(true), observedFlags)
        assertTrue(resolved.outcome is AnalysisOutcome.Success)
        assertFalse(resolved.bypassedSmallImageWarning)
    }

    @Test
    fun `queued normal job with smallImageConfirmed false runs once without bypassing`() = runBlocking {
        val observedFlags = mutableListOf<Boolean>()
        val resolved = OfflineRoutineQueueWorker.runAnalysisWithoutDialog(
            smallImageConfirmed = false,
            runAnalyze = { allowSmall ->
                observedFlags.add(allowSmall)
                sampleSuccess()
            }
        )

        assertEquals(listOf(false), observedFlags)
        assertTrue(resolved.outcome is AnalysisOutcome.Success)
        assertFalse(resolved.bypassedSmallImageWarning)
    }

    @Test
    fun `worker never waits for or skips on SmallImageWarning for legacy unconfirmed jobs`() = runBlocking {
        val observedFlags = mutableListOf<Boolean>()
        val resolved = OfflineRoutineQueueWorker.runAnalysisWithoutDialog(
            smallImageConfirmed = false,
            runAnalyze = { allowSmall ->
                observedFlags.add(allowSmall)
                if (!allowSmall) {
                    AnalysisOutcome.SmallImageWarning(widthPx = 640, heightPx = 480)
                } else {
                    sampleSuccess()
                }
            }
        )

        assertEquals(listOf(false, true), observedFlags)
        assertTrue(resolved.outcome is AnalysisOutcome.Success)
        assertTrue(resolved.bypassedSmallImageWarning)
    }

    @Test
    fun `PendingOfflineJobEntity stores capture-time smallImageConfirmed flag`() {
        val defaultJob = PendingOfflineJobEntity(
            id = "job-1",
            urisCsv = "content://example/1",
            typeHint = "AUTO",
            createdAt = 1000L
        )
        val confirmedJob = PendingOfflineJobEntity(
            id = "job-2",
            urisCsv = "content://example/2",
            typeHint = "AUTO",
            createdAt = 2000L,
            smallImageConfirmed = true
        )

        assertFalse(defaultJob.smallImageConfirmed)
        assertTrue(confirmedJob.smallImageConfirmed)
    }
}
