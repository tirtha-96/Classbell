package com.classbell.bd

import android.app.Application
import com.classbell.bd.alarm.NotificationRenderer
import com.classbell.bd.alarm.ReminderTopUpWorker
import com.classbell.bd.data.local.ClassBellDatabase
import com.classbell.bd.data.settings.SettingsDataStore
import com.classbell.bd.engine.CloudflareProxyAnalyzer
import com.classbell.bd.engine.OfflineMlKitAnalyzer
import com.classbell.bd.engine.RoutineAnalyzer

class ClassBellApp : Application() {
    lateinit var database: ClassBellDatabase
        private set
    lateinit var settingsStore: SettingsDataStore
        private set
    lateinit var routineAnalyzer: RoutineAnalyzer
        private set

    override fun onCreate() {
        super.onCreate()
        database = ClassBellDatabase.getInstance(this)
        settingsStore = SettingsDataStore(this)
        routineAnalyzer = CloudflareProxyAnalyzer(
            dao = database.dao(),
            offlineFallback = OfflineMlKitAnalyzer()
        )
        NotificationRenderer.ensureChannels(this)
        ReminderTopUpWorker.enqueueDaily(this)
    }
}
