package com.classbell.bd.alarm

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.classbell.bd.data.local.ClassBellDatabase
import com.classbell.bd.data.settings.SettingsDataStore
import java.util.concurrent.TimeUnit

class ReminderTopUpWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val dao = ClassBellDatabase.getInstance(applicationContext).dao()
        val settings = SettingsDataStore(applicationContext).getSnapshot()
        AlarmScheduler.reconcile(applicationContext, dao, settings)
        com.classbell.bd.widget.NextClassesWidgetProvider.requestRefresh(applicationContext)
        return Result.success()
    }

    companion object {
        private const val WORK_NAME = "classbell_daily_alarm_topup"

        fun enqueueDaily(context: Context) {
            val request = PeriodicWorkRequestBuilder<ReminderTopUpWorker>(24, TimeUnit.HOURS)
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.UPDATE,
                request
            )
        }
    }
}
