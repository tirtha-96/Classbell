package com.classbell.bd.ui.alert

import android.content.Intent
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
import com.classbell.bd.ui.theme.ClassBellTheme
import com.classbell.bd.ui.theme.CobaltPrimary
import kotlinx.coroutines.launch

class ClassAlertActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        )

        val app = application as ClassBellApp
        val entryId = intent.getStringExtra(AlarmScheduler.EXTRA_ENTRY_ID).orEmpty()
        val dateIso = intent.getStringExtra(AlarmScheduler.EXTRA_DATE_ISO).orEmpty()
        val isTest = intent.getBooleanExtra(AlarmScheduler.EXTRA_IS_TEST, false)

        setContent {
            var entry by remember { mutableStateOf<ClassEntryEntity?>(null) }
            val scope = rememberCoroutineScope()

            LaunchedEffect(entryId) {
                if (entryId.isNotBlank()) {
                    entry = app.database.dao().getEntryById(entryId)
                }
            }

            ClassBellTheme(darkTheme = true) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(Color(0xFF0B1120))
                        .padding(24.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(20.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Default.NotificationsActive,
                            contentDescription = null,
                            tint = Color(0xFF60A5FA)
                        )

                        val roomLabel = if (isTest) "Room 304 (Test)" else entry?.room
                        if (!roomLabel.isNullOrBlank()) {
                            Surface(
                                color = CobaltPrimary,
                                shape = RoundedCornerShape(24.dp)
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 24.dp, vertical = 14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Icon(Icons.Default.LocationOn, contentDescription = null, tint = Color.White)
                                    Text(
                                        text = roomLabel,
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

                        Text(
                            text = if (isTest) "10:00 AM – 11:20 AM" else entry?.let {
                                NotificationRenderer.formatRange(it.startMinutes, it.endMinutes, false)
                            }.orEmpty(),
                            fontSize = 20.sp,
                            color = Color(0xFF93C5FD),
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
                            colors = ButtonDefaults.buttonColors(containerColor = CobaltPrimary)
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
                                Text(stringResource(R.string.action_snooze, 5), color = Color.White)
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
