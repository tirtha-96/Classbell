package com.classbell.bd

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import com.classbell.bd.alarm.AlarmScheduler
import com.classbell.bd.alarm.NotificationRenderer
import com.classbell.bd.alarm.OemReliabilityHelper
import com.classbell.bd.data.local.AppLanguage
import com.classbell.bd.data.local.AppTheme
import com.classbell.bd.data.local.ClassEntryEntity
import com.classbell.bd.data.local.DayCode
import com.classbell.bd.data.local.RoutineEntity
import com.classbell.bd.data.local.SkippedOccurrenceEntity
import com.classbell.bd.data.samples.SampleRoutines
import com.classbell.bd.data.share.RoutineShareCodec
import com.classbell.bd.engine.AnalysisOutcome
import com.classbell.bd.engine.RoutineTypeHint
import com.classbell.bd.ui.theme.ClassBellTheme
import com.classbell.bd.ui.theme.CobaltPrimary
import com.classbell.bd.ui.theme.EmeraldVerified
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import kotlinx.coroutines.launch
import java.io.File
import java.time.LocalDate
import java.time.LocalTime

class MainActivity : ComponentActivity() {
    private var pendingSharedUris = mutableStateOf<List<Uri>>(emptyList())
    private var pendingImportPayload = mutableStateOf<String?>(null)

    private val galleryPicker = registerForActivityResult(
        ActivityResultContracts.GetMultipleContents()
    ) { uris ->
        if (uris.isNotEmpty()) pendingSharedUris.value = uris.take(4)
    }

    private val scannerLauncher = registerForActivityResult(
        ActivityResultContracts.StartIntentSenderForResult()
    ) { result ->
        if (result.resultCode == RESULT_OK) {
            val scanResult = GmsDocumentScanningResult.fromActivityResultIntent(result.data)
            val pages = scanResult?.pages?.map { it.imageUri }.orEmpty()
            if (pages.isNotEmpty()) pendingSharedUris.value = pages.take(4)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        handleIncomingIntent(intent)

        val app = application as ClassBellApp

        setContent {
            val settings by app.settingsStore.settingsFlow.collectAsState(
                initial = com.classbell.bd.data.settings.UserSettings()
            )
            val routines by app.database.dao().observeRoutines().collectAsState(initial = emptyList())
            val activeEntries by app.database.dao().observeAllActiveEntries().collectAsState(initial = emptyList())
            val scope = rememberCoroutineScope()

            val darkTheme = when (settings.theme) {
                AppTheme.LIGHT -> false
                AppTheme.DARK -> true
                AppTheme.SYSTEM -> isSystemInDarkTheme()
            }

            ClassBellTheme(darkTheme = darkTheme) {
                ClassBellRootScreen(
                    routines = routines,
                    activeEntries = activeEntries,
                    banglaDigits = settings.showBanglaDigits,
                    vacationEnabled = settings.vacationModeEnabled,
                    onLoadSample = { sampleIndex ->
                        scope.launch {
                            val (r, entries) = when (sampleIndex) {
                                0 -> SampleRoutines.buildUniversityWeekly()
                                1 -> SampleRoutines.buildBanglaSchoolRoutine()
                                else -> SampleRoutines.buildExamSchedule()
                            }
                            app.database.dao().saveRoutineWithEntries(r, entries)
                            AlarmScheduler.rescheduleAll(this@MainActivity, app.database.dao(), settings)
                        }
                    },
                    onScanCamera = { launchDocumentScanner() },
                    onPickGallery = { galleryPicker.launch("image/*") },
                    onShareRoutineWithClassmates = { routine ->
                        scope.launch {
                            val list = activeEntries.filter { it.routineId == routine.id }
                            shareRoutineJsonAndLink(routine, list)
                        }
                    },
                    onSkipToday = { entry ->
                        scope.launch {
                            app.database.dao().skipOccurrence(
                                SkippedOccurrenceEntity(entry.id, LocalDate.now().toString())
                            )
                            AlarmScheduler.rescheduleAll(this@MainActivity, app.database.dao(), settings)
                        }
                    },
                    onToggleLanguage = {
                        scope.launch {
                            val next = if (settings.language == AppLanguage.EN) AppLanguage.BN else AppLanguage.EN
                            app.settingsStore.update {
                                it.copy(language = next, showBanglaDigits = next == AppLanguage.BN)
                            }
                        }
                    },
                    onToggleVacation = { enabled ->
                        scope.launch {
                            app.settingsStore.update { it.copy(vacationModeEnabled = enabled) }
                            AlarmScheduler.rescheduleAll(this@MainActivity, app.database.dao(), settings.copy(vacationModeEnabled = enabled))
                        }
                    },
                    onTestReminder = {
                        AlarmScheduler.scheduleTestReminderInOneMinute(this@MainActivity, useAlarm = true)
                    },
                    pendingUris = pendingSharedUris.value,
                    onConsumePendingUris = {
                        val uris = pendingSharedUris.value
                        pendingSharedUris.value = emptyList()
                        scope.launch {
                            val outcome = app.routineAnalyzer.analyze(
                                context = this@MainActivity,
                                imageUris = uris,
                                typeHint = RoutineTypeHint.AUTO,
                                defaultDurationMinutes = 50
                            )
                            if (outcome is AnalysisOutcome.Success) {
                                val routineId = "scan-${System.currentTimeMillis()}"
                                val r = RoutineEntity(
                                    id = routineId,
                                    title = outcome.extracted.title ?: "Scanned Routine",
                                    type = if (outcome.extracted.documentType == "exam_schedule") {
                                        com.classbell.bd.data.local.RoutineType.EXAM
                                    } else {
                                        com.classbell.bd.data.local.RoutineType.WEEKLY
                                    },
                                    createdAt = System.currentTimeMillis()
                                )
                                val entities = outcome.validationReport.entries.mapIndexed { idx, v ->
                                    ClassEntryEntity(
                                        id = "$routineId-$idx",
                                        routineId = routineId,
                                        subjectName = v.dto.subjectName ?: "Class",
                                        subjectCode = v.dto.subjectCode,
                                        teacher = v.dto.teacher,
                                        room = v.dto.room,
                                        building = v.dto.building,
                                        section = v.dto.section,
                                        dayOfWeek = v.dto.dayOfWeek?.let { runCatching { DayCode.valueOf(it) }.getOrNull() },
                                        dateIso = v.dto.date,
                                        startMinutes = v.startMinutes,
                                        endMinutes = v.endMinutes,
                                        colorSeed = idx % 6,
                                        needsReview = v.needsReview,
                                        reviewReason = v.reviewReason,
                                        confidence = v.dto.confidence,
                                        sourceText = v.dto.sourceText
                                    )
                                }
                                app.database.dao().saveRoutineWithEntries(r, entities)
                                AlarmScheduler.rescheduleAll(this@MainActivity, app.database.dao(), settings)
                            }
                        }
                    },
                    pendingImportPayload = pendingImportPayload.value,
                    onConsumeImportPayload = { payload ->
                        pendingImportPayload.value = null
                        scope.launch {
                            runCatching {
                                val (r, entries) = RoutineShareCodec.importFromTextOrLink(payload)
                                app.database.dao().saveRoutineWithEntries(r, entries)
                                AlarmScheduler.rescheduleAll(this@MainActivity, app.database.dao(), settings)
                            }
                        }
                    }
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(intent: Intent?) {
        intent ?: return
        when (intent.action) {
            Intent.ACTION_SEND -> {
                val uri = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
                if (uri != null) {
                    if (intent.type == "application/json") {
                        pendingImportPayload.value = contentResolver.openInputStream(uri)?.bufferedReader()?.readText()
                    } else {
                        pendingSharedUris.value = listOf(uri)
                    }
                }
            }
            Intent.ACTION_SEND_MULTIPLE -> {
                val uris = intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM).orEmpty()
                if (uris.isNotEmpty()) pendingSharedUris.value = uris.take(4)
            }
            Intent.ACTION_VIEW -> {
                val data = intent.data ?: return
                if (data.scheme == "classbell") {
                    pendingImportPayload.value = data.toString()
                } else {
                    pendingImportPayload.value = contentResolver.openInputStream(data)?.bufferedReader()?.readText()
                }
            }
        }
    }

    private fun launchDocumentScanner() {
        val options = GmsDocumentScannerOptions.Builder()
            .setGalleryImportAllowed(true)
            .setPageLimit(4)
            .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
            .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
            .build()
        GmsDocumentScanning.getClient(options).getStartScanIntent(this)
            .addOnSuccessListener { sender ->
                scannerLauncher.launch(IntentSenderRequest.Builder(sender).build())
            }
    }

    private fun shareRoutineJsonAndLink(routine: RoutineEntity, entries: List<ClassEntryEntity>) {
        val jsonContent = RoutineShareCodec.exportJson(routine, entries)
        val link = RoutineShareCodec.exportShareLink(routine, entries)
        val file = File(cacheDir, "${routine.title.replace(" ", "_").take(24)}.json")
        file.writeText(jsonContent)
        val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", file)

        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = "application/json"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_TEXT, "ClassBell Routine (${routine.title})\nTap to import offline:\n$link")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        startActivity(Intent.createChooser(shareIntent, getString(R.string.share_routine_classmates)))
    }
}

@Composable
private fun ClassBellRootScreen(
    routines: List<RoutineEntity>,
    activeEntries: List<ClassEntryEntity>,
    banglaDigits: Boolean,
    vacationEnabled: Boolean,
    onLoadSample: (Int) -> Unit,
    onScanCamera: () -> Unit,
    onPickGallery: () -> Unit,
    onShareRoutineWithClassmates: (RoutineEntity) -> Unit,
    onSkipToday: (ClassEntryEntity) -> Unit,
    onToggleLanguage: () -> Unit,
    onToggleVacation: (Boolean) -> Unit,
    onTestReminder: () -> Unit,
    pendingUris: List<Uri>,
    onConsumePendingUris: () -> Unit,
    pendingImportPayload: String?,
    onConsumeImportPayload: (String) -> Unit
) {
    var tab by remember { mutableStateOf(0) }
    var showAddDialog by remember { mutableStateOf(false) }
    var showConsentDialog by remember { mutableStateOf(false) }
    val context = LocalContext.current
    val reliability = remember(tab) { OemReliabilityHelper.getStatus(context) }

    if (pendingImportPayload != null) {
        AlertDialog(
            onDismissRequest = {},
            title = { Text(stringResource(R.string.import_shared_title)) },
            text = { Text(stringResource(R.string.import_shared_desc)) },
            confirmButton = {
                Button(onClick = { onConsumeImportPayload(pendingImportPayload) }) {
                    Text(stringResource(R.string.action_import_offline))
                }
            }
        )
    }

    if (pendingUris.isNotEmpty()) {
        AlertDialog(
            onDismissRequest = {},
            title = { Text(stringResource(R.string.privacy_consent_title)) },
            text = { Text(stringResource(R.string.privacy_consent_body)) },
            confirmButton = {
                Button(onClick = onConsumePendingUris) { Text(stringResource(R.string.action_analyze_now)) }
            }
        )
    }

    if (showConsentDialog) {
        AlertDialog(
            onDismissRequest = { showConsentDialog = false },
            title = { Text(stringResource(R.string.privacy_consent_title)) },
            text = { Text(stringResource(R.string.privacy_consent_body)) },
            confirmButton = {
                Button(onClick = { showConsentDialog = false; onScanCamera() }) {
                    Text(stringResource(R.string.action_scan_camera))
                }
            },
            dismissButton = {
                TextButton(onClick = { showConsentDialog = false; onPickGallery() }) {
                    Text(stringResource(R.string.action_pick_gallery))
                }
            }
        )
    }

    if (showAddDialog) {
        AlertDialog(
            onDismissRequest = { showAddDialog = false },
            title = { Text(stringResource(R.string.add_routine)) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { showAddDialog = false; showConsentDialog = true }, modifier = Modifier.fillMaxWidth()) {
                        Text(stringResource(R.string.action_scan_camera))
                    }
                    OutlinedButton(onClick = { showAddDialog = false; onPickGallery() }, modifier = Modifier.fillMaxWidth()) {
                        Text(stringResource(R.string.action_pick_gallery))
                    }
                    OutlinedButton(onClick = { showAddDialog = false; onLoadSample(0) }, modifier = Modifier.fillMaxWidth()) {
                        Text("Load Sample: CSE Weekly (EN)")
                    }
                    OutlinedButton(onClick = { showAddDialog = false; onLoadSample(1) }, modifier = Modifier.fillMaxWidth()) {
                        Text("Load Sample: স্কুল রুটিন (বাংলা)")
                    }
                    OutlinedButton(onClick = { showAddDialog = false; onLoadSample(2) }, modifier = Modifier.fillMaxWidth()) {
                        Text("Load Sample: Exam Schedule")
                    }
                }
            },
            confirmButton = { TextButton(onClick = { showAddDialog = false }) { Text("Close") } }
        )
    }

    Scaffold(
        floatingActionButton = {
            FloatingActionButton(onClick = { showAddDialog = true }, containerColor = CobaltPrimary) {
                Icon(Icons.Default.Add, contentDescription = stringResource(R.string.add_routine))
            }
        },
        bottomBar = {
            NavigationBar {
                NavigationBarItem(selected = tab == 0, onClick = { tab = 0 }, icon = { Icon(Icons.Default.Home, null) }, label = { Text("Today") })
                NavigationBarItem(selected = tab == 1, onClick = { tab = 1 }, icon = { Icon(Icons.Default.List, null) }, label = { Text("Routines") })
                NavigationBarItem(selected = tab == 2, onClick = { tab = 2 }, icon = { Icon(Icons.Default.CheckCircle, null) }, label = { Text("Reliable") })
                NavigationBarItem(selected = tab == 3, onClick = { tab = 3 }, icon = { Icon(Icons.Default.Settings, null) }, label = { Text("Settings") })
            }
        }
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            if (!reliability.allCriticalReady) {
                item {
                    Surface(color = MaterialTheme.colorScheme.errorContainer, shape = RoundedCornerShape(16.dp)) {
                        Text(
                            text = stringResource(R.string.banner_reminders_warning),
                            modifier = Modifier.padding(14.dp),
                            color = MaterialTheme.colorScheme.onErrorContainer
                        )
                    }
                }
            }

            when (tab) {
                0 -> {
                    val todayCode = DayCode.fromIsoDay(LocalDate.now().dayOfWeek.value)
                    val nowMin = LocalTime.now().hour * 60 + LocalTime.now().minute
                    val nextClass = activeEntries.firstOrNull { it.dayOfWeek == todayCode && it.startMinutes >= nowMin }
                        ?: activeEntries.firstOrNull()

                    item {
                        Card(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(stringResource(R.string.next_class_label), style = MaterialTheme.typography.labelLarge)
                                if (nextClass != null) {
                                    Surface(color = CobaltPrimary, shape = RoundedCornerShape(16.dp)) {
                                        Text(
                                            text = nextClass.room ?: "Room TBA",
                                            color = MaterialTheme.colorScheme.onPrimary,
                                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
                                            fontWeight = FontWeight.Bold
                                        )
                                    }
                                    Text(nextClass.subjectName, style = MaterialTheme.typography.titleLarge)
                                    Text(NotificationRenderer.formatRange(nextClass.startMinutes, nextClass.endMinutes, banglaDigits))
                                    TextButton(onClick = { onSkipToday(nextClass) }) {
                                        Text(stringResource(R.string.action_skip_today))
                                    }
                                } else {
                                    Text(stringResource(R.string.empty_routine_hint))
                                    Button(onClick = { showAddDialog = true }) {
                                        Text(stringResource(R.string.add_routine))
                                    }
                                }
                            }
                        }
                    }

                    items(activeEntries.filter { it.dayOfWeek == todayCode || it.dayOfWeek == null }) { entry ->
                        Card(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
                            Row(
                                modifier = Modifier.padding(16.dp).fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(entry.subjectName, fontWeight = FontWeight.SemiBold)
                                    Text(NotificationRenderer.formatRange(entry.startMinutes, entry.endMinutes, banglaDigits))
                                }
                                Text(entry.room ?: "", fontWeight = FontWeight.Bold, color = CobaltPrimary)
                            }
                        }
                    }
                }
                1 -> {
                    items(routines) { routine ->
                        Card(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(routine.title, style = MaterialTheme.typography.titleLarge)
                                Button(onClick = { onShareRoutineWithClassmates(routine) }) {
                                    Icon(Icons.Default.Share, null)
                                    Spacer(Modifier.height(0.dp))
                                    Text(" ${stringResource(R.string.share_routine_classmates)}")
                                }
                            }
                        }
                    }
                }
                2 -> {
                    item {
                        Card(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text("OEM: ${reliability.oemName}", style = MaterialTheme.typography.titleLarge)
                                reliability.oemStepsEn.forEachIndexed { idx, step ->
                                    Text("${idx + 1}. $step", color = if (reliability.allCriticalReady) EmeraldVerified else MaterialTheme.colorScheme.onSurface)
                                }
                                Button(onClick = { OemReliabilityHelper.openOemAutoStartSettings(context) }) {
                                    Text("Open Auto-Start Settings")
                                }
                                OutlinedButton(onClick = onTestReminder) {
                                    Text(stringResource(R.string.test_reminder_1_min))
                                }
                            }
                        }
                    }
                }
                3 -> {
                    item {
                        Card(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Text("Vacation Mode")
                                    Switch(checked = vacationEnabled, onCheckedChange = onToggleVacation)
                                }
                                Button(onClick = onToggleLanguage) {
                                    Text("Switch English / বাংলা")
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
