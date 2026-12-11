package com.classbell.bd.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

@Database(
    entities = [
        RoutineEntity::class,
        ClassEntryEntity::class,
        SkippedOccurrenceEntity::class,
        AnalysisCacheEntity::class,
        PendingOfflineJobEntity::class
    ],
    version = 3,
    exportSchema = false
)
abstract class ClassBellDatabase : RoomDatabase() {
    abstract fun dao(): ClassBellDao

    companion object {
        @Volatile
        private var INSTANCE: ClassBellDatabase? = null

        val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE routines ADD COLUMN colorTagHex TEXT NOT NULL DEFAULT '#1D4ED8'")
                db.execSQL("ALTER TABLE class_entries ADD COLUMN isBiweekly INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE class_entries ADD COLUMN weekParity TEXT")
                db.execSQL("ALTER TABLE class_entries ADD COLUMN todayOverrideDateIso TEXT")
                db.execSQL("ALTER TABLE class_entries ADD COLUMN todayOverrideRoom TEXT")
                db.execSQL("ALTER TABLE class_entries ADD COLUMN todayOverrideStartMinutes INTEGER")
                db.execSQL("ALTER TABLE class_entries ADD COLUMN todayOverrideEndMinutes INTEGER")
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS pending_offline_jobs (" +
                        "id TEXT NOT NULL PRIMARY KEY, " +
                        "urisCsv TEXT NOT NULL, " +
                        "typeHint TEXT NOT NULL, " +
                        "createdAt INTEGER NOT NULL, " +
                        "status TEXT NOT NULL DEFAULT 'QUEUED', " +
                        "errorNote TEXT)"
                )
            }
        }

        val MIGRATION_2_3 = object : Migration(2, 3) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    "ALTER TABLE pending_offline_jobs ADD COLUMN smallImageConfirmed INTEGER NOT NULL DEFAULT 0"
                )
            }
        }

        fun getInstance(context: Context): ClassBellDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    ClassBellDatabase::class.java,
                    "classbell.db"
                )
                    .addMigrations(MIGRATION_1_2, MIGRATION_2_3)
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}
