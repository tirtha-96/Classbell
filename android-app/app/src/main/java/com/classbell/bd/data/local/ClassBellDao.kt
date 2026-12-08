package com.classbell.bd.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface ClassBellDao {
    @Query("SELECT * FROM routines ORDER BY createdAt DESC")
    fun observeRoutines(): Flow<List<RoutineEntity>>

    @Query("SELECT * FROM routines WHERE isActive = 1")
    suspend fun getActiveRoutines(): List<RoutineEntity>

    @Query("SELECT * FROM class_entries WHERE routineId = :routineId ORDER BY startMinutes ASC")
    fun observeEntriesForRoutine(routineId: String): Flow<List<ClassEntryEntity>>

    @Query("SELECT e.* FROM class_entries e INNER JOIN routines r ON e.routineId = r.id WHERE r.isActive = 1 AND e.enabled = 1 ORDER BY e.startMinutes ASC")
    fun observeAllActiveEntries(): Flow<List<ClassEntryEntity>>

    @Query("SELECT e.* FROM class_entries e INNER JOIN routines r ON e.routineId = r.id WHERE r.isActive = 1 AND e.enabled = 1 ORDER BY e.startMinutes ASC")
    suspend fun getAllActiveEntriesSync(): List<ClassEntryEntity>

    @Query("SELECT * FROM class_entries WHERE id = :entryId LIMIT 1")
    suspend fun getEntryById(entryId: String): ClassEntryEntity?

    @Query("SELECT * FROM skipped_occurrences")
    fun observeSkippedOccurrences(): Flow<List<SkippedOccurrenceEntity>>

    @Query("SELECT EXISTS(SELECT 1 FROM skipped_occurrences WHERE entryId = :entryId AND dateIso = :dateIso)")
    suspend fun isSkipped(entryId: String, dateIso: String): Boolean

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertRoutine(routine: RoutineEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertEntries(entries: List<ClassEntryEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertEntry(entry: ClassEntryEntity)

    @Update
    suspend fun updateRoutine(routine: RoutineEntity)

    @Query("DELETE FROM routines WHERE id = :routineId")
    suspend fun deleteRoutine(routineId: String)

    @Query("DELETE FROM class_entries WHERE id = :entryId")
    suspend fun deleteEntry(entryId: String)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun skipOccurrence(skipped: SkippedOccurrenceEntity)

    @Query("SELECT * FROM analysis_cache WHERE imageHash = :hash LIMIT 1")
    suspend fun getCachedAnalysis(hash: String): AnalysisCacheEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun putCachedAnalysis(cache: AnalysisCacheEntity)

    @Query("SELECT * FROM routines")
    suspend fun getAllRoutinesSync(): List<RoutineEntity>

    @Query("SELECT * FROM class_entries")
    suspend fun getAllEntriesSync(): List<ClassEntryEntity>

    @Query("SELECT * FROM skipped_occurrences")
    suspend fun getAllSkippedSync(): List<SkippedOccurrenceEntity>

    @Query("SELECT * FROM pending_offline_jobs ORDER BY createdAt ASC")
    fun observePendingOfflineJobs(): Flow<List<PendingOfflineJobEntity>>

    @Query("SELECT * FROM pending_offline_jobs WHERE status = 'QUEUED' ORDER BY createdAt ASC")
    suspend fun getQueuedOfflineJobsSync(): List<PendingOfflineJobEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertOfflineJob(job: PendingOfflineJobEntity)

    @Query("DELETE FROM pending_offline_jobs WHERE id = :jobId")
    suspend fun deleteOfflineJob(jobId: String)

    @Query("UPDATE class_entries SET todayOverrideDateIso = :dateIso, todayOverrideRoom = :room, todayOverrideStartMinutes = :startMin, todayOverrideEndMinutes = :endMin WHERE id = :entryId")
    suspend fun setTodayOverride(entryId: String, dateIso: String, room: String?, startMin: Int?, endMin: Int?)

    @Query("DELETE FROM routines")
    suspend fun deleteAllRoutines()

    @Query("DELETE FROM skipped_occurrences")
    suspend fun deleteAllSkipped()

    @Query("DELETE FROM analysis_cache")
    suspend fun deleteAllCache()

    @Query("DELETE FROM pending_offline_jobs")
    suspend fun deleteAllOfflineJobs()

    @Transaction
    suspend fun wipeAllData() {
        deleteAllRoutines()
        deleteAllSkipped()
        deleteAllCache()
        deleteAllOfflineJobs()
    }

    @Transaction
    suspend fun saveRoutineWithEntries(routine: RoutineEntity, entries: List<ClassEntryEntity>) {
        upsertRoutine(routine)
        upsertEntries(entries)
    }
}
