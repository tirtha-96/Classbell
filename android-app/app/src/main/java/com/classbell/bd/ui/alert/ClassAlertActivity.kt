package com.classbell.bd.ui.alert

import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.NotificationsActive
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.classbell.bd.ClassBellApp
import com.classbell.bd.R
import com.classbell.bd.alarm.AlarmBroadcastReceiver
import com.classbell.bd.alarm.AlarmForegroundService
import com.classbell.bd.alarm.AlarmScheduler
import com.classbell.bd.alarm.NotificationRenderer
import com.classbell.bd.data.local.ClassEntryEntity
import com.classbell.bd.data.local.EntryKind
import com.classbell.bd.data.settings.UserSettings
import com.classbell.bd.ui.theme.ClassBellTheme
import com.classbell.bd.ui.theme.CobaltPrimary
import kotlinx.coroutines.launch

class ClassAlertActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
            (getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager)
                ?.requestDismissKeyguard(this, null)
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        val app = application as ClassBellApp
        val entryId = intent.getStringExtra(AlarmScheduler.EXTRA_ENTRY_ID).orEmpty()
        val dateIso = intent.getStringExtra(AlarmScheduler.EXTRA_DATE_ISO).orEmpty()
        val isTest = intent.getBooleanExtra(AlarmScheduler.EXTRA_IS_TEST, false)

        setContent {
            var entry by remember { mutableStateOf<ClassEntryEntity?>(null) }
            val settings by app.settingsStore.settingsFlow.collectAsState(initial = UserSettings())
            val scope = rememberCoroutineScope()

            LaunchedEffect(entryId) {
                if (entryId.isNotBlank()) {
                    entry = app.database.dao().getEntryById(entryId)
                }
            }

            val isExam = entry?.kind == EntryKind.EXAM
            val accentColor = if (isExam) Color(0xFFDC2626) else CobaltPrimary
            val bgColor = if (isExam) Color(0xFF1F0A0F) else Color(0xFF0B1120)

            ClassBellTheme(darkTheme = true) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(bgColor)
                        .padding(24.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(18.dp)
                    ) {
                        if (isExam) {
                            Surface(color = Color(0xFFDC2626), shape = RoundedCornerShape(12.dp)) {
                                Text(
                                    text = "EXAM ALERT",
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 5.dp)
                                )
                            }
                        }

                        Icon(
                            imageVector = Icons.Default.NotificationsActive,
                            contentDescription = null,
                            tint = if (isExam) Color(0xFFFCA5A5) else Color(0xFF60A5FA)
                        )

                        val effectiveRoom = if (entry?.todayOverrideDateIso == dateIso && !entry?.todayOverrideRoom.isNullOrBlank()) {
                            entry?.todayOverrideRoom
                        } else {
                            entry?.room
                        }
                        val roomLabel = if (isTest) "Room 304 (Test)" else effectiveRoom
                        if (!roomLabel.isNullOrBlank()) {
                            Surface(
                                color = accentColor,
                                shape = RoundedCornerShape(24.dp)
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 24.dp, vertical = 14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Icon(Icons.Default.LocationOn, contentDescription = null, tint = Color.White)
                                    Text(
                                        text = NotificationRenderer.formatDigits(roomLabel, settings.showBanglaDigits),
                                        color = Color.White,
                                        fontSize = 26.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                        }

                        Text(
                            text = if (isTest) "Data Structures & Algorithms" else (entry?.subjectName ?: getString(R.string.app_name)),
                            style = MaterialTheme.typography.headlineMedium,
                            color = Color.White
                        )

                        val effStart = if (entry?.todayOverrideDateIso == dateIso && entry?.todayOverrideStartMinutes != null) {
                            entry!!.todayOverrideStartMinutes!!
                        } else {
                            entry?.startMinutes ?: 0
                        }
                        val effEnd = if (entry?.todayOverrideDateIso == dateIso && entry?.todayOverrideEndMinutes != null) {
                            entry!!.todayOverrideEndMinutes!!
                        } else {
                            entry?.endMinutes ?: 0
                        }

                        Text(
                            text = if (isTest) {
                                NotificationRenderer.formatDigits("10:00 AM – 11:20 AM", settings.showBanglaDigits)
                            } else if (entry != null) {
                                NotificationRenderer.formatRange(effStart, effEnd, settings.showBanglaDigits)
                            } else "",
                            fontSize = 20.sp,
                            color = if (isExam) Color(0xFFFECACA) else Color(0xFF93C5FD),
                            fontWeight = FontWeight.Medium
                        )

                        Spacer(Modifier.height(16.dp))

                        Button(
                            onClick = {
                                stopAlarmService()
                                finish()
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(56.dp),
                            shape = RoundedCornerShape(24.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = accentColor)
                        ) {
                            Text(stringResource(R.string.action_dismiss), fontSize = 17.sp)
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            OutlinedButton(
                                onClick = {
                                    stopAlarmService()
                                    sendBroadcast(Intent(this@ClassAlertActivity, AlarmBroadcastReceiver::class.java).apply {
                                        action = NotificationRenderer.ACTION_SNOOZE
                                        putExtra(AlarmScheduler.EXTRA_ENTRY_ID, entryId)
                                        putExtra(AlarmScheduler.EXTRA_DATE_ISO, dateIso)
                                    })
                                    finish()
                                },
                                modifier = Modifier
                                    .weight(1f)
                                    .height(52.dp),
                                shape = RoundedCornerShape(24.dp)
                            ) {
                                Text(stringResource(R.string.action_snooze, settings.snoozeMinutes), color = Color.White)
                            }

                            OutlinedButton(
                                onClick = {
                                    stopAlarmService()
                                    scope.launch {
                                        sendBroadcast(Intent(this@ClassAlertActivity, AlarmBroadcastReceiver::class.java).apply {
                                            action = NotificationRenderer.ACTION_SKIP_TODAY
                                            putExtra(AlarmScheduler.EXTRA_ENTRY_ID, entryId)
                                            putExtra(AlarmScheduler.EXTRA_DATE_ISO, dateIso)
                                        })
                                        finish()
                                    }
                                },
                                modifier = Modifier
                                    .weight(1f)
                                    .height(52.dp),
                                shape = RoundedCornerShape(24.dp)
                            ) {
                                Text(stringResource(R.string.action_skip_today), color = Color.White)
                            }
                        }
                    }
                }
            }
        }
    }

    private fun stopAlarmService() {
        startService(Intent(this, AlarmForegroundService::class.java).apply {
            action = AlarmForegroundService.ACTION_STOP
        })
    }
}
