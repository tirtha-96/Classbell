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
 * Queued scans are saved to Room with needsReview = true so the user checks them before relying blindly.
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

        for (job in jobs) {
            val uris = job.urisCsv.split("|").mapNotNull { runCatching { Uri.parse(it) }.getOrNull() }
            if (uris.isEmpty()) {
                dao.deleteOfflineJob(job.id)
                continue
            }
            val hint = runCatching { RoutineTypeHint.valueOf(job.typeHint) }.getOrDefault(RoutineTypeHint.AUTO)
            val outcome = app.routineAnalyzer.analyze(applicationContext, uris, hint, 50)
            if (outcome is AnalysisOutcome.Success) {
                val routineId = "queued-${System.currentTimeMillis()}"
                val r = RoutineEntity(
                    id = routineId,
                    title = (outcome.extracted.title ?: "Queued Routine") + " (Verify)",
                    type = if (outcome.extracted.documentType in listOf("exam_routine", "exam_schedule", "seat_plan")) {
                        RoutineType.EXAM
                    } else {
                        RoutineType.WEEKLY
                    },
                    createdAt = System.currentTimeMillis(),
                    isActive = true,
                    savedPhotoUri = uris.firstOrNull()?.toString()
                )
                val entries = outcome.validationReport.entries.mapIndexed { idx, v ->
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
                        reviewReason = v.reviewReason ?: "Analyzed while reconnected — please verify",
                        confidence = v.dto.confidence,
                        sourceText = v.dto.sourceText
                    )
                }
                dao.saveRoutineWithEntries(r, entries)
                AlarmScheduler.reconcile(applicationContext, dao, settings)
                dao.deleteOfflineJob(job.id)
            }
        }
        return Result.success()
    }

    companion object {
        private const val UNIQUE_WORK = "classbell_offline_routine_queue"

        suspend fun enqueueScanWhenOnline(context: Context, uris: List<Uri>, typeHint: RoutineTypeHint) {
            val app = context.applicationContext as ClassBellApp
            app.database.dao().upsertOfflineJob(
                PendingOfflineJobEntity(
                    id = UUID.randomUUID().toString(),
                    urisCsv = uris.joinToString("|") { it.toString() },
                    typeHint = typeHint.name,
                    createdAt = System.currentTimeMillis(),
                    status = "QUEUED"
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
