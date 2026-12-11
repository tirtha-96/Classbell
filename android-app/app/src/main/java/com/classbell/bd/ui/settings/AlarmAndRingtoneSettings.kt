package com.classbell.bd.ui.settings

import android.app.Activity
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.classbell.bd.alarm.AlarmScheduler
import com.classbell.bd.alarm.NotificationRenderer
import com.classbell.bd.alarm.RingtoneCatalogAndPlayer
import com.classbell.bd.data.local.AlarmScope
import com.classbell.bd.data.local.ClassEntryEntity
import com.classbell.bd.data.local.LockScreenPrivacy
import com.classbell.bd.data.settings.UserSettings
import java.time.LocalDate
import kotlin.math.roundToInt

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AlarmAndRingtoneSettingsCard(
    settings: UserSettings,
    activeEntries: List<ClassEntryEntity>,
    onUpdateSettings: ((UserSettings) -> UserSettings) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val bn = settings.showBanglaDigits

    var previewingId by remember { mutableStateOf<String?>(null) }
    var tonePickerTarget by remember { mutableStateOf<String?>(null) } // "class" | "exam" | null
    var showCoursePicker by remember { mutableStateOf(false) }
    var customAudioError by remember { mutableStateOf<String?>(null) }

    DisposableEffect(Unit) {
        onDispose {
            RingtoneCatalogAndPlayer.stopPlayback(context)
        }
    }

    val systemToneLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { res ->
        if (res.resultCode == Activity.RESULT_OK) {
            val uri = res.data?.getParcelableExtra<Uri>(RingtoneManager.EXTRA_RINGTONE_PICKED_URI)
            if (uri != null) {
                val uriStr = uri.toString()
                if (tonePickerTarget == "exam") {
                    onUpdateSettings { it.copy(examRingtoneUri = uriStr) }
                } else {
                    onUpdateSettings { it.copy(classRingtoneUri = uriStr) }
                }
            }
        }
    }

    val audioFileLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            val slot = if (tonePickerTarget == "exam") "exam" else "class"
            RingtoneCatalogAndPlayer.copyPickedAudioToPrivateStorage(context, uri, slot)
                .onSuccess { localUri ->
                    if (slot == "exam") {
                        onUpdateSettings { it.copy(examRingtoneUri = localUri) }
                    } else {
                        onUpdateSettings { it.copy(classRingtoneUri = localUri) }
                    }
                }
                .onFailure { err ->
                    customAudioError = err.message ?: "Could not import audio file."
                }
        }
    }

    Card(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        if (bn) "অ্যালার্ম চালু (ক্লাস ও পরীক্ষা)" else "Alarm (Class & Exam)",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        if (bn) "নোটিফিকেশনের পাশাপাশি রিং ও লক-স্ক্রিন অ্যালার্ট"
                        else "Rings via Android Alarm stream with full-screen wake",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                Switch(
                    checked = settings.alarmEnabled,
                    onCheckedChange = { enabled ->
                        onUpdateSettings { it.copy(alarmEnabled = enabled) }
                    }
                )
            }

            Text(
                if (bn) "কোন ক্লাসে অ্যালার্ম বাজবে" else "Alarm scope",
                style = MaterialTheme.typography.labelLarge
            )
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                listOf(
                    AlarmScope.ALL_CLASSES to if (bn) "সব ক্লাস" else "All classes",
                    AlarmScope.FIRST_CLASS_ONLY to if (bn) "দিনের প্রথম ক্লাস" else "First class/day",
                    AlarmScope.SELECTED_COURSES to if (bn) "বাছাই করা কোর্স" else "Selected courses",
                    AlarmScope.EXAMS_ONLY to if (bn) "শুধু পরীক্ষা" else "Exams only"
                ).forEach { (scopeOpt, label) ->
                    FilterChip(
                        selected = settings.alarmScope == scopeOpt,
                        onClick = {
                            onUpdateSettings { it.copy(alarmScope = scopeOpt) }
                            if (scopeOpt == AlarmScope.SELECTED_COURSES) showCoursePicker = true
                        },
                        label = { Text(label) }
                    )
                }
            }

            if (settings.alarmScope == AlarmScope.SELECTED_COURSES) {
                OutlinedButton(
                    onClick = { showCoursePicker = true },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    val count = settings.selectedAlarmCourseKeysCsv
                        .split(",")
                        .count { it.isNotBlank() }
                    Text(
                        if (bn) "কোর্স নির্বাচন করুন ($count টি)"
                        else "Choose alarm courses ($count selected)"
                    )
                }
            }

            HorizontalDivider()

            Text(
                if (bn) "নোটিফিকেশন ও অ্যালার্মের সময়" else "Lead times & travel prep",
                style = MaterialTheme.typography.labelLarge
            )
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(5, 10, 15, 30).forEach { min ->
                    FilterChip(
                        selected = settings.leadTimeMinutes == min,
                        onClick = { onUpdateSettings { it.copy(leadTimeMinutes = min) } },
                        label = { Text("Notif ${min}m") }
                    )
                }
            }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(5, 10, 15, 30).forEach { min ->
                    FilterChip(
                        selected = settings.alarmLeadTimeMinutes == min,
                        onClick = { onUpdateSettings { it.copy(alarmLeadTimeMinutes = min) } },
                        label = { Text("Alarm ${min}m") }
                    )
                }
            }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(0, 15, 30, 45).forEach { min ->
                    FilterChip(
                        selected = settings.prepTravelMinutes == min,
                        onClick = { onUpdateSettings { it.copy(prepTravelMinutes = min) } },
                        label = { Text(if (min == 0) "Travel: 0m" else "+${min}m prep") }
                    )
                }
            }

            HorizontalDivider()

            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(if (bn) "ধীরে শব্দ বাড়বে" else "Gradual volume fade-in")
                Switch(
                    checked = settings.alarmGradualVolume,
                    onCheckedChange = { v -> onUpdateSettings { it.copy(alarmGradualVolume = v) } }
                )
            }
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(if (bn) "ভাইব্রেশন" else "Vibrate while ringing")
                Switch(
                    checked = settings.alarmVibrate,
                    onCheckedChange = { v -> onUpdateSettings { it.copy(alarmVibrate = v) } }
                )
            }

            Column {
                Text(
                    if (bn) "ভলিউম: ${settings.alarmVolumePercent}%"
                    else "Alarm volume: ${settings.alarmVolumePercent}%",
                    style = MaterialTheme.typography.bodyMedium
                )
                Slider(
                    value = settings.alarmVolumePercent.toFloat(),
                    onValueChange = { v ->
                        onUpdateSettings { it.copy(alarmVolumePercent = v.roundToInt().coerceIn(10, 100)) }
                    },
                    valueRange = 10f..100f
                )
            }

            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(30, 60, 120).forEach { sec ->
                    FilterChip(
                        selected = settings.alarmAutoStopSeconds == sec,
                        onClick = { onUpdateSettings { it.copy(alarmAutoStopSeconds = sec) } },
                        label = { Text("Auto-stop ${sec}s") }
                    )
                }
            }

            HorizontalDivider()

            Text(
                if (bn) "ক্লাস ও পরীক্ষার রিংটোন" else "Ringtone chooser",
                style = MaterialTheme.typography.labelLarge
            )
            OutlinedButton(
                onClick = { tonePickerTarget = "class" },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Class tone: ${RingtoneCatalogAndPlayer.displayLabel(settings.classRingtoneUri, bn)}")
            }
            OutlinedButton(
                onClick = { tonePickerTarget = "exam" },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Exam tone: ${RingtoneCatalogAndPlayer.displayLabel(settings.examRingtoneUri, bn)}")
            }

            HorizontalDivider()

            Text(
                if (bn) "লক-স্ক্রিন গোপনীয়তা" else "Lock-screen notification privacy",
                style = MaterialTheme.typography.labelLarge
            )
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(
                    LockScreenPrivacy.SHOW_ALL to if (bn) "সব দেখান" else "Show details",
                    LockScreenPrivacy.HIDE_DETAILS to if (bn) "কক্ষ লুকান" else "Hide room/course",
                    LockScreenPrivacy.HIDE_ON_LOCKSCREEN to if (bn) "লক-স্ক্রিনে লুকান" else "Hide on lock screen"
                ).forEach { (priv, label) ->
                    FilterChip(
                        selected = settings.lockScreenPrivacy == priv,
                        onClick = { onUpdateSettings { it.copy(lockScreenPrivacy = priv) } },
                        label = { Text(label) }
                    )
                }
            }

            OutlinedButton(
                onClick = {
                    val nextVer = settings.notificationChannelVersion + 1
                    NotificationRenderer.ensureChannels(context, nextVer)
                    onUpdateSettings { it.copy(notificationChannelVersion = nextVer) }
                },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    if (bn) "নোটিফিকেশন চ্যানেল রিসেট (v${settings.notificationChannelVersion})"
                    else "Re-create notification channel (v${settings.notificationChannelVersion})"
                )
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                TextButton(
                    onClick = {
                        runCatching {
                            val i = android.content.Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).apply {
                                putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                                putExtra(
                                    Settings.EXTRA_CHANNEL_ID,
                                    NotificationRenderer.getReminderChannelId(settings.notificationChannelVersion)
                                )
                            }
                            context.startActivity(i)
                        }
                    }
                ) {
                    Text(if (bn) "Android চ্যানেল সেটিংস খুলুন" else "Open Android notification channel settings")
                }
            }

            HorizontalDivider()

            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        if (bn) "দিনের প্রথম ক্লাসে ফোনের Clock অ্যালার্ম"
                        else "Also set Clock-app alarm for first class/day"
                    )
                    Text(
                        if (bn) "Clock অ্যাপের অ্যালার্ম স্বয়ংক্রিয়ভাবে মোছা যায় না।"
                        else "Note: Phone Clock-app alarms cannot always be auto-deleted later.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                Switch(
                    checked = settings.clockAppFirstClassEnabled,
                    onCheckedChange = { checked ->
                        onUpdateSettings { it.copy(clockAppFirstClassEnabled = checked) }
                        if (checked) {
                            activeEntries.minByOrNull { it.startMinutes }?.let { first ->
                                AlarmScheduler.launchClockAppAlarmForFirstClass(
                                    context,
                                    first,
                                    settings.alarmLeadTimeMinutes
                                )
                            }
                        }
                    }
                )
            }

            // Week starts on (Saturday / Sunday) for bi-weekly parity
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(if (bn) "সপ্তাহ শুরু" else "Week starts on")
                    Text(
                        if (settings.weekStartDay.equals("SUN", ignoreCase = true)) {
                            if (bn) "রবিবার (বিশ্ববিদ্যালয়)" else "Sunday (University)"
                        } else {
                            if (bn) "শনিবার (স্কুল/কলেজ/মাদ্রাসা)" else "Saturday (School/College)"
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                TextButton(
                    onClick = {
                        val next = if (settings.weekStartDay.equals("SUN", ignoreCase = true)) "SAT" else "SUN"
                        onUpdateSettings { it.copy(weekStartDay = next) }
                    }
                ) {
                    Text(
                        if (settings.weekStartDay.equals("SUN", ignoreCase = true)) {
                            if (bn) "শনিবার করুন" else "Use Saturday"
                        } else {
                            if (bn) "রবিবার করুন" else "Use Sunday"
                        }
                    )
                }
            }

            // Biweekly Week A start date quick setter
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(if (bn) "পাক্ষিক ল্যাব (Week A শুরু)" else "Biweekly anchor (Week A start)")
                    Text(
                        settings.biweeklyWeekAStartDateIso ?: "Not set (all biweekly slots ring)",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                TextButton(
                    onClick = {
                        val next = if (settings.biweeklyWeekAStartDateIso == null) {
                            LocalDate.now().toString()
                        } else null
                        onUpdateSettings { it.copy(biweeklyWeekAStartDateIso = next) }
                    }
                ) {
                    Text(if (settings.biweeklyWeekAStartDateIso == null) "Set Today" else "Clear")
                }
            }
        }
    }

    if (tonePickerTarget != null) {
        val isExam = tonePickerTarget == "exam"
        val currentId = if (isExam) settings.examRingtoneUri else settings.classRingtoneUri
        AlertDialog(
            onDismissRequest = {
                RingtoneCatalogAndPlayer.stopPlayback(context)
                previewingId = null
                tonePickerTarget = null
            },
            title = {
                Text(if (isExam) "Exam Ringtone" else "Class Ringtone")
            },
            text = {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(RingtoneCatalogAndPlayer.BUILTINS) { opt ->
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            TextButton(
                                onClick = {
                                    if (isExam) onUpdateSettings { it.copy(examRingtoneUri = opt.id) }
                                    else onUpdateSettings { it.copy(classRingtoneUri = opt.id) }
                                },
                                modifier = Modifier.weight(1f)
                            ) {
                                Text(
                                    text = (if (currentId == opt.id) "✓ " else "") + if (bn) opt.labelBn else opt.labelEn,
                                    fontWeight = if (currentId == opt.id) FontWeight.Bold else FontWeight.Normal
                                )
                            }
                            TextButton(
                                onClick = {
                                    if (previewingId == opt.id) {
                                        RingtoneCatalogAndPlayer.stopPlayback(context)
                                        previewingId = null
                                    } else {
                                        RingtoneCatalogAndPlayer.startPlayback(
                                            context = context,
                                            toneId = opt.id,
                                            volumePercent = settings.alarmVolumePercent,
                                            gradual = false,
                                            looping = false,
                                            scope = scope
                                        )
                                        previewingId = opt.id
                                    }
                                }
                            ) {
                                Text(if (previewingId == opt.id) "Stop" else "Preview")
                            }
                        }
                    }
                    item {
                        Spacer(Modifier.height(4.dp))
                        OutlinedButton(
                            onClick = {
                                val pickIntent = android.content.Intent(RingtoneManager.ACTION_RINGTONE_PICKER).apply {
                                    putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALARM)
                                    putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "Choose Alarm Tone")
                                }
                                systemToneLauncher.launch(pickIntent)
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Choose Phone System Tone")
                        }
                    }
                    item {
                        OutlinedButton(
                            onClick = { audioFileLauncher.launch(arrayOf("audio/*")) },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Pick Audio File (<= 5 MB)")
                        }
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        RingtoneCatalogAndPlayer.stopPlayback(context)
                        previewingId = null
                        tonePickerTarget = null
                    }
                ) {
                    Text("Done")
                }
            }
        )
    }

    if (showCoursePicker) {
        val uniqueCourses = activeEntries
            .map { (it.subjectCode?.takeIf { c -> c.isNotBlank() } ?: it.subjectName) to it.subjectName }
            .distinctBy { it.first.lowercase() }
        val selectedSet = settings.selectedAlarmCourseKeysCsv
            .split(",")
            .map { it.trim().lowercase() }
            .filter { it.isNotBlank() }
            .toMutableSet()

        AlertDialog(
            onDismissRequest = { showCoursePicker = false },
            title = { Text(if (bn) "অ্যালার্মের কোর্স বাছাই" else "Select courses for alarm") },
            text = {
                LazyColumn {
                    items(uniqueCourses) { (key, title) ->
                        val checked = selectedSet.contains(key.lowercase())
                        Row(
                            Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Checkbox(
                                checked = checked,
                                onCheckedChange = { isChecked ->
                                    if (isChecked) selectedSet.add(key.lowercase())
                                    else selectedSet.remove(key.lowercase())
                                    onUpdateSettings {
                                        it.copy(selectedAlarmCourseKeysCsv = selectedSet.joinToString(","))
                                    }
                                }
                            )
                            Text("$key · $title")
                        }
                    }
                }
            },
            confirmButton = {
                Button(onClick = { showCoursePicker = false }) { Text("Done") }
            }
        )
    }

    customAudioError?.let { msg ->
        AlertDialog(
            onDismissRequest = { customAudioError = null },
            title = { Text("Audio file error") },
            text = { Text(msg) },
            confirmButton = { TextButton(onClick = { customAudioError = null }) { Text("OK") } }
        )
    }
}
