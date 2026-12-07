package com.classbell.bd.alarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import com.classbell.bd.MainActivity
import com.classbell.bd.R
import com.classbell.bd.data.local.ClassEntryEntity
import com.classbell.bd.data.local.EntryKind
import com.classbell.bd.ui.alert.ClassAlertActivity

object NotificationRenderer {
    const val CHANNEL_CLASS_REMINDER = "classbell_reminders_v1"
    const val CHANNEL_ALARM_SERVICE = "classbell_alarm_fg_v1"

    fun ensureChannels(context: Context) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val reminderChannel = NotificationChannel(
            CHANNEL_CLASS_REMINDER,
            context.getString(R.string.notif_channel_name),
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = context.getString(R.string.notif_channel_desc)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            enableVibration(true)
        }
        val alarmChannel = NotificationChannel(
            CHANNEL_ALARM_SERVICE,
            context.getString(R.string.alarm_channel_name),
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            setSound(null, null)
        }
        nm.createNotificationChannel(reminderChannel)
        nm.createNotificationChannel(alarmChannel)
    }

    fun showClassNotification(
        context: Context,
        entry: ClassEntryEntity,
        dateIso: String,
        leadMinutes: Int,
        isNightBefore: Boolean,
        banglaDigits: Boolean,
        snoozeMinutes: Int
    ) {
        ensureChannels(context)
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val notifId = entry.id.hashCode()

        val timeText = formatRange(entry.startMinutes, entry.endMinutes, banglaDigits)
        val startsInText = if (isNightBefore) {
            context.getString(R.string.notif_tomorrow_exam)
        } else {
            context.getString(R.string.notif_starts_in, formatDigits(leadMinutes.toString(), banglaDigits))
        }

        val roomText = entry.room?.takeIf { it.isNotBlank() }?.let { formatDigits(it, banglaDigits) }
        val classTitle = listOfNotNull(entry.subjectName, entry.subjectCode?.takeIf { it.isNotBlank() }).joinToString(" · ")
        val secondary = listOfNotNull(
            entry.teacher?.takeIf { it.isNotBlank() },
            entry.building?.takeIf { it.isNotBlank() },
            entry.section?.takeIf { it.isNotBlank() }
        ).joinToString(" • ")

        val collapsed = RemoteViews(context.packageName, R.layout.notification_class_collapsed).apply {
            if (roomText != null) {
                setViewVisibility(R.id.tv_room_pill, View.VISIBLE)
                setTextViewText(R.id.tv_room_pill, roomText)
            } else {
                setViewVisibility(R.id.tv_room_pill, View.GONE)
            }
            setTextViewText(R.id.tv_class_title, classTitle)
            setTextViewText(R.id.tv_time_chip, "$timeText • $startsInText")
        }

        val expanded = RemoteViews(context.packageName, R.layout.notification_class_expanded).apply {
            if (entry.kind == EntryKind.EXAM) {
                setViewVisibility(R.id.tv_exam_badge, View.VISIBLE)
            } else {
                setViewVisibility(R.id.tv_exam_badge, View.GONE)
            }
            if (roomText != null) {
                setViewVisibility(R.id.tv_room_pill, View.VISIBLE)
                setTextViewText(R.id.tv_room_pill, roomText)
            } else {
                setViewVisibility(R.id.tv_room_pill, View.GONE)
            }
            setTextViewText(R.id.tv_class_title, classTitle)
            setTextViewText(R.id.tv_time_range, timeText)
            setTextViewText(R.id.tv_starts_chip, startsInText)
            if (secondary.isNotBlank()) {
                setViewVisibility(R.id.tv_secondary, View.VISIBLE)
                setTextViewText(R.id.tv_secondary, secondary)
            } else {
                setViewVisibility(R.id.tv_secondary, View.GONE)
            }
        }

        val openPending = PendingIntent.getActivity(
            context,
            notifId + 1,
            Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val snoozePending = PendingIntent.getBroadcast(
            context,
            notifId + 2,
            Intent(context, AlarmBroadcastReceiver::class.java).apply {
                action = ACTION_SNOOZE
                putExtra(AlarmScheduler.EXTRA_ENTRY_ID, entry.id)
                putExtra(AlarmScheduler.EXTRA_DATE_ISO, dateIso)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val skipPending = PendingIntent.getBroadcast(
            context,
            notifId + 3,
            Intent(context, AlarmBroadcastReceiver::class.java).apply {
                action = ACTION_SKIP_TODAY
                putExtra(AlarmScheduler.EXTRA_ENTRY_ID, entry.id)
                putExtra(AlarmScheduler.EXTRA_DATE_ISO, dateIso)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val fullScreenPending = PendingIntent.getActivity(
            context,
            notifId + 4,
            Intent(context, ClassAlertActivity::class.java).apply {
                putExtra(AlarmScheduler.EXTRA_ENTRY_ID, entry.id)
                putExtra(AlarmScheduler.EXTRA_DATE_ISO, dateIso)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val builder = NotificationCompat.Builder(context, CHANNEL_CLASS_REMINDER)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(classTitle)
            .setContentText(listOfNotNull(roomText, timeText).joinToString(" • "))
            .setStyle(NotificationCompat.DecoratedCustomViewStyle())
            .setCustomContentView(collapsed)
            .setCustomBigContentView(expanded)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(openPending)
            .setFullScreenIntent(fullScreenPending, false)
            .addAction(0, context.getString(R.string.action_snooze, snoozeMinutes), snoozePending)
            .addAction(0, context.getString(R.string.action_skip_today), skipPending)
            .addAction(0, context.getString(R.string.action_open), openPending)
            .setAutoCancel(true)

        nm.notify(notifId, builder.build())
    }

    fun formatDigits(text: String, bangla: Boolean): String {
        if (!bangla) return text
        val map = charArrayOf('০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯')
        return text.map { if (it in '0'..'9') map[it - '0'] else it }.joinToString("")
    }

    fun formatRange(startMin: Int, endMin: Int, bangla: Boolean): String {
        fun fmt(m: Int): String {
            val h24 = (m / 60) % 24
            val min = m % 60
            val suffix = if (h24 >= 12) "PM" else "AM"
            val h12 = if (h24 % 12 == 0) 12 else h24 % 12
            return "%d:%02d %s".format(h12, min, suffix)
        }
        return formatDigits("${fmt(startMin)} – ${fmt(endMin)}", bangla)
    }

    const val ACTION_SNOOZE = "com.classbell.bd.ACTION_SNOOZE"
    const val ACTION_SKIP_TODAY = "com.classbell.bd.ACTION_SKIP_TODAY"
}
