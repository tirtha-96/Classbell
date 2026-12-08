package com.classbell.bd.alarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import com.classbell.bd.MainActivity
import com.classbell.bd.R
import com.classbell.bd.data.local.ClassEntryEntity
import com.classbell.bd.data.local.EntryKind
import com.classbell.bd.data.local.LockScreenPrivacy
import com.classbell.bd.ui.alert.ClassAlertActivity

object NotificationRenderer {
    const val CHANNEL_ALARM_SERVICE = "classbell_alarm_fg_v1"
    const val GROUP_KEY_CLASSES = "com.classbell.bd.CLASS_ALERTS"
    private const val SUMMARY_NOTIFICATION_ID = 77001

    fun getReminderChannelId(version: Int = 1): String = "class_reminders_v${version.coerceAtLeast(1)}"

    fun ensureChannels(context: Context, channelVersion: Int = 1) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val reminderChannelId = getReminderChannelId(channelVersion)
        val reminderChannel = NotificationChannel(
            reminderChannelId,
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
            enableVibration(false)
        }
        nm.createNotificationChannel(reminderChannel)
        nm.createNotificationChannel(alarmChannel)
    }

    fun showClassNotification(
        context: Context,
        entry: ClassEntryEntity,
        dateIso: String,
        leadMinutes: Int,
        classStartMillis: Long,
        isNightBefore: Boolean,
        banglaDigits: Boolean,
        snoozeMinutes: Int,
        lockScreenPrivacy: LockScreenPrivacy = LockScreenPrivacy.SHOW_ALL,
        channelVersion: Int = 1,
        useFullScreenIntent: Boolean = false
    ) {
        ensureChannels(context, channelVersion)
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val notifId = entry.id.hashCode()
        val isExam = entry.kind == EntryKind.EXAM

        val effectiveStartMin = if (entry.todayOverrideDateIso == dateIso && entry.todayOverrideStartMinutes != null) {
            entry.todayOverrideStartMinutes
        } else {
            entry.startMinutes
        }
        val effectiveEndMin = if (entry.todayOverrideDateIso == dateIso && entry.todayOverrideEndMinutes != null) {
            entry.todayOverrideEndMinutes
        } else {
            entry.endMinutes
        }
        val effectiveRoom = if (entry.todayOverrideDateIso == dateIso && !entry.todayOverrideRoom.isNullOrBlank()) {
            entry.todayOverrideRoom
        } else {
            entry.room
        }

        val timeText = formatRange(effectiveStartMin, effectiveEndMin, banglaDigits)
        val startsInText = if (isNightBefore) {
            context.getString(R.string.notif_tomorrow_exam)
        } else {
            context.getString(R.string.notif_starts_in, formatDigits(leadMinutes.toString(), banglaDigits))
        }

        val roomText = effectiveRoom?.takeIf { it.isNotBlank() }?.let { formatDigits(it, banglaDigits) }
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
            setViewVisibility(R.id.tv_exam_badge_collapsed, if (isExam) View.VISIBLE else View.GONE)
            setTextViewText(R.id.tv_class_title, classTitle)
            setTextViewText(R.id.tv_time_chip, "$timeText • $startsInText")
        }

        val remainingMs = (classStartMillis - System.currentTimeMillis()).coerceAtLeast(0L)
        val expanded = RemoteViews(context.packageName, R.layout.notification_class_expanded).apply {
            setViewVisibility(R.id.ll_exam_banner, if (isExam) View.VISIBLE else View.GONE)
            if (roomText != null) {
                setViewVisibility(R.id.tv_room_pill, View.VISIBLE)
                setTextViewText(R.id.tv_room_pill, roomText)
            } else {
                setViewVisibility(R.id.tv_room_pill, View.GONE)
            }
            if (!isNightBefore && remainingMs > 0L) {
                setViewVisibility(R.id.chronometer_countdown, View.VISIBLE)
                setChronometer(
                    R.id.chronometer_countdown,
                    SystemClock.elapsedRealtime() + remainingMs,
                    null,
                    true
                )
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    setChronometerCountDown(R.id.chronometer_countdown, true)
                }
            } else {
                setViewVisibility(R.id.chronometer_countdown, View.GONE)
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

        val channelId = getReminderChannelId(channelVersion)
        val visibilityConst = when (lockScreenPrivacy) {
            LockScreenPrivacy.SHOW_ALL -> NotificationCompat.VISIBILITY_PUBLIC
            LockScreenPrivacy.HIDE_DETAILS -> NotificationCompat.VISIBILITY_PRIVATE
            LockScreenPrivacy.HIDE_ON_LOCKSCREEN -> NotificationCompat.VISIBILITY_SECRET
        }

        val publicFallback = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(context.getString(R.string.app_name))
            .setContentText(context.getString(R.string.notif_private_placeholder))
            .build()

        // Auto-cancel 5 minutes after class start time
        val timeoutMs = if (isNightBefore) {
            10 * 60 * 60_000L
        } else {
            (classStartMillis + 5 * 60_000L - System.currentTimeMillis()).coerceAtLeast(60_000L)
        }

        val canFullScreen = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            nm.canUseFullScreenIntent()
        } else {
            true
        }

        val standardTitle = listOfNotNull(timeText, classTitle).joinToString(" · ")
        val standardText = listOfNotNull(roomText, startsInText, secondary.ifBlank { null }).joinToString(" • ")

        val builder = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(standardTitle)
            .setContentText(standardText)
            .setStyle(NotificationCompat.DecoratedCustomViewStyle())
            .setCustomContentView(collapsed)
            .setCustomBigContentView(expanded)
            .setWhen(if (!isNightBefore) classStartMillis else System.currentTimeMillis())
            .setUsesChronometer(!isNightBefore && classStartMillis > System.currentTimeMillis())
            .setChronometerCountDown(!isNightBefore && classStartMillis > System.currentTimeMillis())
            .setTimeoutAfter(timeoutMs)
            .setColor(if (isExam) 0xFFDC2626.toInt() else 0xFF1D4ED8.toInt())
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(if (isExam || useFullScreenIntent) NotificationCompat.CATEGORY_ALARM else NotificationCompat.CATEGORY_EVENT)
            .setVisibility(visibilityConst)
            .setPublicVersion(publicFallback)
            .setGroup(GROUP_KEY_CLASSES)
            .setContentIntent(openPending)
            .setFullScreenIntent(fullScreenPending, useFullScreenIntent && canFullScreen)
            .addAction(0, context.getString(R.string.action_snooze, snoozeMinutes), snoozePending)
            .addAction(0, context.getString(R.string.action_skip_today), skipPending)
            .addAction(0, context.getString(R.string.action_open), openPending)
            .setAutoCancel(true)

        nm.notify(notifId, builder.build())

        // Group summary when 2+ active class reminders are visible
        val activeNonSummary = nm.activeNotifications.count {
            it.id != SUMMARY_NOTIFICATION_ID && it.notification.group == GROUP_KEY_CLASSES
        }
        if (activeNonSummary >= 2) {
            val summary = NotificationCompat.Builder(context, channelId)
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle(context.getString(R.string.notif_summary_title, activeNonSummary))
                .setContentText(standardTitle)
                .setStyle(NotificationCompat.InboxStyle().addLine(standardTitle))
                .setGroup(GROUP_KEY_CLASSES)
                .setGroupSummary(true)
                .setVisibility(visibilityConst)
                .setAutoCancel(true)
                .build()
            nm.notify(SUMMARY_NOTIFICATION_ID, summary)
        }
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
