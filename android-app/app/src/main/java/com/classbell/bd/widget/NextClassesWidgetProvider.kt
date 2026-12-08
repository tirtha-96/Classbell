package com.classbell.bd.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import com.classbell.bd.MainActivity
import com.classbell.bd.R
import com.classbell.bd.alarm.NotificationRenderer
import com.classbell.bd.data.local.ClassBellDatabase
import com.classbell.bd.data.local.DayCode
import com.classbell.bd.data.local.EntryKind
import com.classbell.bd.data.settings.SettingsDataStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.LocalTime

class NextClassesWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val pendingResult = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                updateWidgetsNow(context, appWidgetManager, appWidgetIds)
            } finally {
                pendingResult.finish()
            }
        }
    }

    companion object {
        fun requestRefresh(context: Context) {
            CoroutineScope(Dispatchers.IO).launch {
                val mgr = AppWidgetManager.getInstance(context)
                val ids = mgr.getAppWidgetIds(ComponentName(context, NextClassesWidgetProvider::class.java))
                if (ids.isNotEmpty()) {
                    updateWidgetsNow(context, mgr, ids)
                }
            }
        }

        private suspend fun updateWidgetsNow(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetIds: IntArray
        ) {
            val dao = ClassBellDatabase.getInstance(context).dao()
            val settings = SettingsDataStore(context).getSnapshot()
            val bn = settings.showBanglaDigits
            val today = LocalDate.now()
            val todayIso = today.toString()
            val todayCode = DayCode.fromIsoDay(today.dayOfWeek.value)
            val nowMin = LocalTime.now().hour * 60 + LocalTime.now().minute

            val entries = dao.getAllActiveEntriesSync()
                .filter { e ->
                    val matchesDay = if (e.kind == EntryKind.EXAM && e.dateIso != null) {
                        e.dateIso == todayIso
                    } else {
                        e.dayOfWeek == todayCode
                    }
                    if (!matchesDay) return@filter false
                    val effStart = if (e.todayOverrideDateIso == todayIso && e.todayOverrideStartMinutes != null) {
                        e.todayOverrideStartMinutes
                    } else {
                        e.startMinutes
                    }
                    effStart >= nowMin && !dao.isSkipped(e.id, todayIso)
                }
                .sortedBy {
                    if (it.todayOverrideDateIso == todayIso && it.todayOverrideStartMinutes != null) {
                        it.todayOverrideStartMinutes
                    } else {
                        it.startMinutes
                    }
                }
                .take(3)

            val launchIntent = PendingIntent.getActivity(
                context,
                88101,
                Intent(context, MainActivity::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            for (widgetId in appWidgetIds) {
                val views = RemoteViews(context.packageName, R.layout.widget_next_classes)
                views.setOnClickPendingIntent(R.id.widget_root, launchIntent)
                views.setTextViewText(
                    R.id.widget_header,
                    if (bn) "আজকের পরবর্তী ক্লাস" else "Next classes today"
                )

                val itemIds = listOf(R.id.widget_item_1, R.id.widget_item_2, R.id.widget_item_3)
                if (entries.isEmpty()) {
                    views.setViewVisibility(R.id.widget_item_1, View.VISIBLE)
                    views.setTextViewText(
                        R.id.widget_item_1,
                        if (bn) "আজ আর কোনো ক্লাস নেই" else "No more classes today"
                    )
                    views.setViewVisibility(R.id.widget_item_2, View.GONE)
                    views.setViewVisibility(R.id.widget_item_3, View.GONE)
                } else {
                    itemIds.forEachIndexed { idx, viewId ->
                        val e = entries.getOrNull(idx)
                        if (e == null) {
                            views.setViewVisibility(viewId, View.GONE)
                        } else {
                            val effStart = if (e.todayOverrideDateIso == todayIso && e.todayOverrideStartMinutes != null) e.todayOverrideStartMinutes else e.startMinutes
                            val effEnd = if (e.todayOverrideDateIso == todayIso && e.todayOverrideEndMinutes != null) e.todayOverrideEndMinutes else e.endMinutes
                            val effRoom = if (e.todayOverrideDateIso == todayIso && !e.todayOverrideRoom.isNullOrBlank()) e.todayOverrideRoom else e.room
                            val timeStr = NotificationRenderer.formatRange(effStart, effEnd, bn)
                            val line = listOfNotNull(timeStr, e.subjectName, effRoom?.let { NotificationRenderer.formatDigits(it, bn) }).joinToString(" · ")
                            views.setViewVisibility(viewId, View.VISIBLE)
                            views.setTextViewText(viewId, line)
                        }
                    }
                }
                appWidgetManager.updateAppWidget(widgetId, views)
            }
        }
    }
}
