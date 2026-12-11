package com.classbell.bd.engine

import android.content.Context
import android.net.Uri
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.classbell.bd.ClassBellApp
import com.classbell.bd.alarm.AlarmScheduler
import com.classbell.bd.data.local.ClassEntryEntity
import com.classbell.bd.data.local.DayCode
import com.classbell.bd.data.local.EntryKind
import com.classbell.bd.data.local.PendingOfflineJobEntity
import com.classbell.bd.data.local.RoutineEntity
import com.classbell.bd.data.local.RoutineType
import java.util.UUID

/**
 * Retries queued routine scans automatically when network connectivity is restored.
 *
 * Small-image confirmation happens at capture time in the UI before enqueueing, and the user's
 * choice is saved on [PendingOfflineJobEntity.smallImageConfirmed]. Because a background worker
 * cannot show a dialog, this worker never waits for or skips a job on [AnalysisOutcome.SmallImageWarning].
 * Queued scans are always saved to Room with needsReview = true so the user verifies them.
 */
class OfflineRoutineQueueWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val app = applicationContext as? ClassBellApp ?: return Result.failure()
        val dao = app.database.dao()
        val settings = app.settingsStore.getSnapshot()
        val jobs = dao.getQueuedOfflineJobsSync()
        if (jobs.isEmpty()) return Result.success()

        var shouldRetry = false

        for (job in jobs) {
            val uris = job.urisCsv.split("|").mapNotNull { runCatching { Uri.parse(it) }.getOrNull() }
            if (uris.isEmpty()) {
                dao.deleteOfflineJob(job.id)
                continue
            }
            val hint = runCatching { RoutineTypeHint.valueOf(job.typeHint) }.getOrDefault(RoutineTypeHint.AUTO)
            val resolved = runAnalysisWithoutDialog(
                smallImageConfirmed = job.smallImageConfirmed,
                runAnalyze = { allowSmall ->
                    app.routineAnalyzer.analyze(
                        context = applicationContext,
                        imageUris = uris,
                        typeHint = hint,
                        defaultDurationMinutes = 50,
                        allowSmallImages = allowSmall
                    )
                }
            )
            val defaultReviewReason = if (job.smallImageConfirmed || resolved.bypassedSmallImageWarning) {
                "Analyzed while reconnected (low-resolution photo) — please verify"
            } else {
                "Analyzed while reconnected — please verify"
            }

            when (val outcome = resolved.outcome) {
                is AnalysisOutcome.Success -> {
                    saveQueuedRoutine(
                        dao = dao,
                        uris = uris,
                        extracted = outcome.extracted,
                        report = outcome.validationReport,
                        defaultReviewReason = defaultReviewReason
                    )
                    AlarmScheduler.reconcile(applicationContext, dao, settings)
                    dao.deleteOfflineJob(job.id)
                }
                is AnalysisOutcome.PhotoNotClear -> {
                    val partial = outcome.partialResult
                    val partialReport = outcome.validationReport
                    if (partial != null && partialReport != null && partialReport.entries.isNotEmpty()) {
                        saveQueuedRoutine(
                            dao = dao,
                            uris = uris,
                            extracted = partial,
                            report = partialReport,
                            defaultReviewReason = outcome.reason
                        )
                        AlarmScheduler.reconcile(applicationContext, dao, settings)
                        dao.deleteOfflineJob(job.id)
                    } else {
                        dao.upsertOfflineJob(
                            job.copy(
                                status = "FAILED",
                                errorNote = outcome.reason
                            )
                        )
                    }
                }
                is AnalysisOutcome.OfflineBanglaNotice -> {
                    dao.upsertOfflineJob(job.copy(errorNote = outcome.message))
                    shouldRetry = true
                }
                is AnalysisOutcome.SmallImageWarning -> {
                    // Unreachable because runAnalysisWithoutDialog retries with allowSmallImages = true.
                    dao.upsertOfflineJob(
                        job.copy(
                            status = "FAILED",
                            errorNote = "Small image (${outcome.widthPx}x${outcome.heightPx}) could not be analyzed in background"
                        )
                    )
                }
            }
        }
        return if (shouldRetry) Result.retry() else Result.success()
    }

    private suspend fun saveQueuedRoutine(
        dao: com.classbell.bd.data.local.ClassBellDao,
        uris: List<Uri>,
        extracted: ExtractedRoutineDto,
        report: ValidationReport,
        defaultReviewReason: String
    ) {
        val routineId = "queued-${System.currentTimeMillis()}"
        val r = RoutineEntity(
            id = routineId,
            title = (extracted.title ?: "Queued Routine") + " (Verify)",
            type = if (extracted.documentType in listOf("exam_routine", "exam_schedule", "seat_plan")) {
                RoutineType.EXAM
            } else {
                RoutineType.WEEKLY
            },
            createdAt = System.currentTimeMillis(),
            isActive = true,
            savedPhotoUri = uris.firstOrNull()?.toString()
        )
        val entries = report.entries.mapIndexed { idx, v ->
            ClassEntryEntity(
                id = "$routineId-$idx",
                routineId = routineId,
                kind = when (v.dto.kind.lowercase()) {
                    "lab" -> EntryKind.LAB
                    "exam" -> EntryKind.EXAM
                    else -> EntryKind.CLASS
                },
                subjectName = v.dto.subjectName ?: "Class",
                subjectCode = v.dto.subjectCode,
                teacher = v.dto.teacher,
                room = v.dto.room,
                building = v.dto.building,
                section = v.dto.section,
                dayOfWeek = v.resolvedDayCode?.let { runCatching { DayCode.valueOf(it) }.getOrNull() },
                dateIso = v.dto.date,
                startMinutes = v.startMinutes,
                endMinutes = v.endMinutes,
                colorSeed = idx % 6,
                needsReview = true,
                reviewReason = v.reviewReason ?: defaultReviewReason,
                confidence = v.dto.confidence,
                sourceText = v.dto.sourceText
            )
        }
        dao.saveRoutineWithEntries(r, entries)
    }

    internal data class ResolvedQueuedAnalysis(
        val outcome: AnalysisOutcome,
        val bypassedSmallImageWarning: Boolean
    )

    companion object {
        private const val UNIQUE_WORK = "classbell_offline_routine_queue"

        /**
         * Executes queued analysis using the capture-time [smallImageConfirmed] preference.
         * If an unconfirmed legacy/modified queued image still emits [AnalysisOutcome.SmallImageWarning],
         * immediately retries with `allowSmallImages = true` so the background worker never waits for
         * or skips on a UI dialog.
         */
        internal suspend fun runAnalysisWithoutDialog(
            smallImageConfirmed: Boolean,
            runAnalyze: suspend (allowSmallImages: Boolean) -> AnalysisOutcome
        ): ResolvedQueuedAnalysis {
            val first = runAnalyze(smallImageConfirmed)
            if (first is AnalysisOutcome.SmallImageWarning) {
                return ResolvedQueuedAnalysis(
                    outcome = runAnalyze(true),
                    bypassedSmallImageWarning = true
                )
            }
            return ResolvedQueuedAnalysis(
                outcome = first,
                bypassedSmallImageWarning = false
            )
        }

        suspend fun enqueueScanWhenOnline(
            context: Context,
            uris: List<Uri>,
            typeHint: RoutineTypeHint,
            smallImageConfirmed: Boolean = false
        ) {
            val app = context.applicationContext as ClassBellApp
            app.database.dao().upsertOfflineJob(
                PendingOfflineJobEntity(
                    id = UUID.randomUUID().toString(),
                    urisCsv = uris.joinToString("|") { it.toString() },
                    typeHint = typeHint.name,
                    createdAt = System.currentTimeMillis(),
                    status = "QUEUED",
                    smallImageConfirmed = smallImageConfirmed
                )
            )
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val req = OneTimeWorkRequestBuilder<OfflineRoutineQueueWorker>()
                .setConstraints(constraints)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                UNIQUE_WORK,
                ExistingWorkPolicy.REPLACE,
                req
            )
        }
    }
}
