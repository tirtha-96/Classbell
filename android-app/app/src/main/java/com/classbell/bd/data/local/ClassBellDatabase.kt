package com.classbell.bd.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [
        RoutineEntity::class,
        ClassEntryEntity::class,
        SkippedOccurrenceEntity::class,
        AnalysisCacheEntity::class
    ],
    version = 1,
    exportSchema = false
)
abstract class ClassBellDatabase : RoomDatabase() {
    abstract fun dao(): ClassBellDao

    companion object {
        @Volatile
        private var INSTANCE: ClassBellDatabase? = null

        fun getInstance(context: Context): ClassBellDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    ClassBellDatabase::class.java,
                    "classbell.db"
                ).build().also { INSTANCE = it }
            }
        }
    }
}
