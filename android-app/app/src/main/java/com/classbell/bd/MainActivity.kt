package com.classbell.bd

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import androidx.core.content.IntentCompat
import com.classbell.bd.alarm.AlarmScheduler
import com.classbell.bd.alarm.NotificationRenderer
import com.classbell.bd.alarm.OemReliabilityHelper
import com.classbell.bd.data.local.AppLanguage
import com.classbell.bd.data.local.AppTheme
import com.classbell.bd.data.local.ClassEntryEntity
import com.classbell.bd.data.local.DayCode
import com.classbell.bd.data.local.EntryKind
import com.classbell.bd.data.local.RoutineEntity
import com.classbell.bd.data.local.RoutineType
import com.classbell.bd.data.local.SkippedOccurrenceEntity
import com.classbell.bd.data.samples.SampleRoutines
import com.classbell.bd.data.share.BackupManager
import com.classbell.bd.data.share.QrCodeBitmapGenerator
import com.classbell.bd.data.share.RoutineShareCodec
import com.classbell.bd.data.update.ReleaseManifest
import com.classbell.bd.data.update.UpdateCheckResult
import com.classbell.bd.data.update.UpdateChecker
import com.classbell.bd.data.update.UpdateDownloadResult
import com.classbell.bd.engine.AnalysisOutcome
import com.classbell.bd.engine.ExtractedRoutineDto
import com.classbell.bd.engine.OfflineRoutineQueueWorker
import com.classbell.bd.engine.RoutineTypeHint
import com.classbell.bd.engine.ValidationReport
import com.classbell.bd.ui.review.ReviewRoutineDialog
import com.classbell.bd.ui.settings.AlarmAndRingtoneSettingsCard
import com.classbell.bd.ui.theme.ClassBellTheme
import com.classbell.bd.ui.theme.CobaltPrimary
import com.classbell.bd.ui.theme.EmeraldVerified
import com.classbell.bd.widget.NextClassesWidgetProvider
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import kotlinx.coroutines.launch
import java.io.File
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter

class MainActivity : ComponentActivity() {
    private var pendingSharedUris = mutableStateOf<List<Uri>>(emptyList())
    private var pendingImportPayload = mutableStateOf<String?>(null)
    private var pendingReviewData = mutableStateOf<Triple<ExtractedRoutineDto, ValidationReport, List<Uri>>?>(null)
    private var analysisErrorMessage = mutableStateOf<String?>(null)
    private var failedOnlineUris = mutableStateOf<List<Uri>>(emptyList())
    private var isAnalyzing = mutableStateOf(false)

    private val galleryPicker = registerForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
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
            val offlineJobs by app.database.dao().observePendingOfflineJobs().collectAsState(initial = emptyList())
            val scope = rememberCoroutineScope()

            // Reconcile alarms + refresh widget whenever active entries or settings change
            LaunchedEffect(activeEntries, settings) {
                AlarmScheduler.reconcile(this@MainActivity, app.database.dao(), settings)
                NextClassesWidgetProvider.requestRefresh(this@MainActivity)
            }

            val darkTheme = when (settings.theme) {
                AppTheme.LIGHT -> false
                AppTheme.DARK -> true
                AppTheme.SYSTEM -> isSystemInDarkTheme()
            }

            ClassBellTheme(darkTheme = darkTheme) {
                ClassBellRootScreen(
                    routines = routines,
                    activeEntries = activeEntries,
                    offlineQueueCount = offlineJobs.size,
                    settings = settings,
                    onUpdateSettings = { transform ->
                        scope.launch {
                            app.settingsStore.update(transform)
                        }
                    },
                    onLoadSample = { sampleIndex ->
                        scope.launch {
                            val (r, entries) = when (sampleIndex) {
                                0 -> SampleRoutines.buildUniversityWeekly()
                                1 -> SampleRoutines.buildBanglaSchoolRoutine()
                                else -> SampleRoutines.buildExamSchedule()
                            }
                            app.database.dao().saveRoutineWithEntries(r, entries)
                        }
                    },
                    onScanCamera = { launchDocumentScanner() },
                    onPickGallery = { galleryPicker.launch(arrayOf("image/*", "application/pdf")) },
                    onToggleRoutineActive = { routine ->
                        scope.launch {
                            app.database.dao().updateRoutine(routine.copy(isActive = !routine.isActive))
                        }
                    },
                    onChangeRoutineColor = { routine, hex ->
                        scope.launch {
                            app.database.dao().updateRoutine(routine.copy(colorTagHex = hex))
                        }
                    },
                    onDeleteRoutine = { routine ->
                        scope.launch {
                            app.database.dao().deleteRoutine(routine.id)
                        }
                    },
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
                            AlarmScheduler.reconcile(this@MainActivity, app.database.dao(), settings)
                            NextClassesWidgetProvider.requestRefresh(this@MainActivity)
                        }
                    },
                    onSetTodayOverride = { entry, room, startMin, endMin ->
                        scope.launch {
                            app.database.dao().setTodayOverride(
                                entryId = entry.id,
                                dateIso = LocalDate.now().toString(),
                                room = room?.ifBlank { null },
                                startMin = startMin,
                                endMin = endMin
                            )
                        }
                    },
                    onTestReminder = {
                        AlarmScheduler.scheduleTestReminderInTenSeconds(
                            this@MainActivity,
                            useAlarm = settings.alarmEnabled
                        )
                    },
                    onExportBackup = { targetUri ->
                        scope.launch {
                            val json = BackupManager.exportJson(app.database.dao(), app.settingsStore)
                            contentResolver.openOutputStream(targetUri)?.use { os ->
                                os.write(json.toByteArray(Charsets.UTF_8))
                            }
                        }
                    },
                    onRestoreBackup = { sourceUri ->
                        scope.launch {
                            val text = contentResolver.openInputStream(sourceUri)?.bufferedReader()?.readText()
                            if (!text.isNullOrBlank()) {
                                BackupManager.restoreJson(text, app.database.dao(), app.settingsStore)
                            }
                        }
                    },
                    onDeleteAllData = {
                        scope.launch {
                            AlarmScheduler.cancelAllAlarms(this@MainActivity)
                            app.database.dao().wipeAllData()
                            app.settingsStore.clearAll()
                            NextClassesWidgetProvider.requestRefresh(this@MainActivity)
                        }
                    },
                    pendingUris = pendingSharedUris.value,
                    onCancelPendingUris = { pendingSharedUris.value = emptyList() },
                    onConsumePendingUris = {
                        val uris = pendingSharedUris.value
                        pendingSharedUris.value = emptyList()
                        isAnalyzing.value = true
                        failedOnlineUris.value = emptyList()
                        scope.launch {
                            try {
                                when (val outcome = app.routineAnalyzer.analyze(
                                    context = this@MainActivity,
                                    imageUris = uris,
                                    typeHint = RoutineTypeHint.AUTO,
                                    defaultDurationMinutes = 50
                                )) {
                                    is AnalysisOutcome.Success -> {
                                        pendingReviewData.value = Triple(outcome.extracted, outcome.validationReport, uris)
                                        if (!outcome.offlineMessage.isNullOrBlank()) {
                                            analysisErrorMessage.value = outcome.offlineMessage
                                        }
                                    }
                                    is AnalysisOutcome.PhotoNotClear -> {
                                        val partial = outcome.partialResult
                                        val partialReport = outcome.validationReport
                                        if (partial != null && partialReport != null && partialReport.entries.isNotEmpty()) {
                                            pendingReviewData.value = Triple(partial, partialReport, uris)
                                        }
                                        analysisErrorMessage.value = outcome.reason
                                    }
                                    is AnalysisOutcome.OfflineBanglaNotice -> {
                                        failedOnlineUris.value = uris
                                        analysisErrorMessage.value = outcome.message
                                    }
                                }
                            } finally {
                                isAnalyzing.value = false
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
                            }
                        }
                    }
                )

                if (isAnalyzing.value) {
                    AlertDialog(
                        onDismissRequest = {},
                        title = { Text("Analyzing Routine…") },
                        text = {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(14.dp)
                            ) {
                                CircularProgressIndicator()
                                Text("Reading timetable cells and checking times…")
                            }
                        },
                        confirmButton = {}
                    )
                }

                analysisErrorMessage.value?.let { errMsg ->
                    AlertDialog(
                        onDismissRequest = {
                            analysisErrorMessage.value = null
                            failedOnlineUris.value = emptyList()
                        },
                        title = { Text("Routine Notice") },
                        text = { Text(errMsg) },
                        confirmButton = {
                            TextButton(
                                onClick = {
                                    analysisErrorMessage.value = null
                                    failedOnlineUris.value = emptyList()
                                }
                            ) { Text("OK") }
                        },
                        dismissButton = {
                            if (failedOnlineUris.value.isNotEmpty()) {
                                TextButton(
                                    onClick = {
                                        val queued = failedOnlineUris.value
                                        failedOnlineUris.value = emptyList()
                                        analysisErrorMessage.value = null
                                        scope.launch {
                                            OfflineRoutineQueueWorker.enqueueScanWhenOnline(
                                                this@MainActivity,
                                                queued,
                                                RoutineTypeHint.AUTO
                                            )
                                        }
                                    }
                                ) {
                                    Text("Queue until online")
                                }
                            }
                        }
                    )
                }

                pendingReviewData.value?.let { (extracted, report, sourceUris) ->
                    ReviewRoutineDialog(
                        extracted = extracted,
                        report = report,
                        sourceUris = sourceUris,
                        banglaDigits = settings.showBanglaDigits,
                        onDismiss = { pendingReviewData.value = null },
                        onActivate = { title, selectedSectionsCsv, approvedEntries ->
                            pendingReviewData.value = null
                            scope.launch {
                                val routineId = "scan-${System.currentTimeMillis()}"
                                val r = RoutineEntity(
                                    id = routineId,
                                    title = title,
                                    type = if (extracted.documentType in listOf("exam_routine", "exam_schedule", "seat_plan")) {
                                        RoutineType.EXAM
                                    } else {
                                        RoutineType.WEEKLY
                                    },
                                    createdAt = System.currentTimeMillis(),
                                    selectedSectionsCsv = selectedSectionsCsv,
                                    savedPhotoUri = sourceUris.firstOrNull()?.toString()
                                )
                                val entities = approvedEntries.mapIndexed { idx, v ->
                                    ClassEntryEntity(
                                        id = "$routineId-$idx",
                                        routineId = routineId,
                                        kind = when (v.dto.kind.lowercase()) {
                                            "lab" -> EntryKind.LAB
                                            "exam" -> EntryKind.EXAM
                                            else -> EntryKind.CLASS
                                        },
                                        subjectName = v.dto.subjectName ?: "Class",
                                        subjectCode = v.dto.subjectCode,
                                        teacher = v.dto.teacher,
                                        room = v.dto.room,
                                        building = v.dto.building,
                                        section = listOfNotNull(v.dto.section, v.dto.groupTag).joinToString(" · ").ifBlank { null },
                                        dayOfWeek = v.resolvedDayCode?.let { runCatching { DayCode.valueOf(it) }.getOrNull() },
                                        dateIso = v.dto.date,
                                        startMinutes = v.startMinutes,
                                        endMinutes = v.endMinutes,
                                        colorSeed = idx % 6,
                                        needsReview = v.needsReview,
                                        reviewReason = v.reviewReason,
                                        confidence = v.dto.confidence,
                                        sourceText = v.dto.sourceText,
                                        isBiweekly = v.dto.isBiweekly
                                    )
                                }
                                app.database.dao().saveRoutineWithEntries(r, entities)
                            }
                        }
                    )
                }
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
                val uri = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)
                if (uri != null) {
                    if (intent.type == "application/json") {
                        pendingImportPayload.value = contentResolver.openInputStream(uri)?.bufferedReader()?.readText()
                    } else {
                        pendingSharedUris.value = listOf(uri)
                    }
                }
            }
            Intent.ACTION_SEND_MULTIPLE -> {
                val uris = IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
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
    offlineQueueCount: Int,
    settings: com.classbell.bd.data.settings.UserSettings,
    onUpdateSettings: ((com.classbell.bd.data.settings.UserSettings) -> com.classbell.bd.data.settings.UserSettings) -> Unit,
    onLoadSample: (Int) -> Unit,
    onScanCamera: () -> Unit,
    onPickGallery: () -> Unit,
    onToggleRoutineActive: (RoutineEntity) -> Unit,
    onChangeRoutineColor: (RoutineEntity, String) -> Unit,
    onDeleteRoutine: (RoutineEntity) -> Unit,
    onShareRoutineWithClassmates: (RoutineEntity) -> Unit,
    onSkipToday: (ClassEntryEntity) -> Unit,
    onSetTodayOverride: (ClassEntryEntity, String?, Int?, Int?) -> Unit,
    onTestReminder: () -> Unit,
    onExportBackup: (Uri) -> Unit,
    onRestoreBackup: (Uri) -> Unit,
    onDeleteAllData: () -> Unit,
    pendingUris: List<Uri>,
    onCancelPendingUris: () -> Unit,
    onConsumePendingUris: () -> Unit,
    pendingImportPayload: String?,
    onConsumeImportPayload: (String) -> Unit
) {
    var tab by remember { mutableStateOf(0) }
    var showAddDialog by remember { mutableStateOf(false) }
    var showConsentDialog by remember { mutableStateOf(false) }
    var todayEditEntry by remember { mutableStateOf<ClassEntryEntity?>(null) }
    var todayEditRoom by remember { mutableStateOf("") }
    var shareModalRoutine by remember { mutableStateOf<RoutineEntity?>(null) }
    var showDeleteAllConfirm by remember { mutableStateOf(false) }
    var updateCheckState by remember { mutableStateOf<UpdateCheckResult?>(null) }
    var updateDownloadState by remember { mutableStateOf<UpdateDownloadResult?>(null) }
    var isCheckingUpdate by remember { mutableStateOf(false) }
    var isDownloadingUpdate by remember { mutableStateOf(false) }

    val context = LocalContext.current
    val uiScope = rememberCoroutineScope()
    val reliability = remember(tab) { OemReliabilityHelper.getStatus(context) }
    val bn = settings.showBanglaDigits

    val notifPermLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) {}
    val backupExportLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.CreateDocument("application/json")
    ) { uri -> if (uri != null) onExportBackup(uri) }
    val backupRestoreLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri -> if (uri != null) onRestoreBackup(uri) }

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
            onDismissRequest = onCancelPendingUris,
            title = { Text(stringResource(R.string.privacy_consent_title)) },
            text = { Text(stringResource(R.string.privacy_consent_body)) },
            confirmButton = {
                Button(onClick = onConsumePendingUris) { Text(stringResource(R.string.action_analyze_now)) }
            },
            dismissButton = {
                TextButton(onClick = onCancelPendingUris) { Text("Cancel") }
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

    todayEditEntry?.let { target ->
        AlertDialog(
            onDismissRequest = { todayEditEntry = null },
            title = { Text(if (bn) "শুধুমাত্র আজকের রুম বদল" else "Today room change") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("${target.subjectName} (${LocalDate.now()})")
                    OutlinedTextField(
                        value = todayEditRoom,
                        onValueChange = { todayEditRoom = it },
                        label = { Text(if (bn) "আজকের রুম নম্বর" else "Room for today") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        onSetTodayOverride(target, todayEditRoom, target.startMinutes, target.endMinutes)
                        todayEditEntry = null
                    }
                ) { Text(if (bn) "সেভ" else "Apply today") }
            },
            dismissButton = {
                TextButton(onClick = { todayEditEntry = null }) { Text("Cancel") }
            }
        )
    }

    shareModalRoutine?.let { r ->
        val rEntries = activeEntries.filter { it.routineId == r.id }
        val link = remember(r.id, rEntries.size) { RoutineShareCodec.exportShareLink(r, rEntries) }
        val qrBitmap = remember(link) { QrCodeBitmapGenerator.generate(link, 440) }
        AlertDialog(
            onDismissRequest = { shareModalRoutine = null },
            title = { Text(r.title) },
            text = {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        if (bn) "অফলাইন QR কোড (কোনো ইন্টারনেট লাগবে না)"
                        else "Offline QR code (scan without internet)",
                        style = MaterialTheme.typography.bodySmall
                    )
                    qrBitmap?.let { bmp ->
                        Image(
                            bitmap = bmp.asImageBitmap(),
                            contentDescription = "Offline QR code for ${r.title}",
                            modifier = Modifier.size(200.dp)
                        )
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        shareModalRoutine = null
                        onShareRoutineWithClassmates(r)
                    }
                ) {
                    Text(if (bn) "ফাইল/লিংক শেয়ার" else "Share link / JSON")
                }
            },
            dismissButton = {
                TextButton(onClick = { shareModalRoutine = null }) { Text("Close") }
            }
        )
    }

    if (showDeleteAllConfirm) {
        AlertDialog(
            onDismissRequest = { showDeleteAllConfirm = false },
            title = { Text(if (bn) "সব ডেটা মুছে ফেলবেন?" else "Delete all data?") },
            text = {
                Text(
                    if (bn) "সব রুটিন, অ্যালার্ম এবং সেটিংস স্থায়ীভাবে মুছে যাবে।"
                    else "All routines, alerts, skipped dates, and preferences on this device will be permanently removed."
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        showDeleteAllConfirm = false
                        onDeleteAllData()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error)
                ) { Text(if (bn) "হ্যাঁ, মুছুন" else "Delete all") }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteAllConfirm = false }) { Text("Cancel") }
            }
        )
    }

    updateCheckState?.let { result ->
        AlertDialog(
            onDismissRequest = { if (!isDownloadingUpdate) updateCheckState = null },
            title = {
                Text(
                    when (result) {
                        is UpdateCheckResult.UpdateAvailable -> if (bn) "নতুন ভার্সন পাওয়া গেছে" else "Update available (${result.manifest.versionName})"
                        is UpdateCheckResult.UpToDate -> if (bn) "সর্বশেষ ভার্সন চলছে" else "You are up to date"
                        is UpdateCheckResult.Error -> if (bn) "আপডেট পরীক্ষা ব্যর্থ" else "Update check notice"
                    }
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    when (result) {
                        is UpdateCheckResult.UpdateAvailable -> {
                            Text(result.manifest.changelog.ifBlank { "A newer ClassBell release is ready." })
                            Text("SHA-256: ${result.manifest.sha256.take(16)}…", style = MaterialTheme.typography.bodySmall)
                            if (isDownloadingUpdate) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    CircularProgressIndicator(modifier = Modifier.size(20.dp))
                                    Text(if (bn) "ডাউনলোড ও যাচাই হচ্ছে…" else "Downloading & verifying SHA-256…")
                                }
                            }
                            when (val dl = updateDownloadState) {
                                is UpdateDownloadResult.VerificationFailed ->
                                    Text("Checksum mismatch! Refusing install (expected ${dl.expected.take(12)}, got ${dl.actual.take(12)}).", color = MaterialTheme.colorScheme.error)
                                is UpdateDownloadResult.Error ->
                                    Text(dl.message, color = MaterialTheme.colorScheme.error)
                                is UpdateDownloadResult.ReadyToInstall ->
                                    Text("SHA-256 verified (${dl.verifiedSha256.take(12)}…).", color = EmeraldVerified)
                                null -> Unit
                            }
                        }
                        is UpdateCheckResult.UpToDate ->
                            Text("ClassBell ${result.currentVersionName} (${result.currentVersionCode}) is already the latest version.")
                        is UpdateCheckResult.Error ->
                            Text(result.message)
                    }
                }
            },
            confirmButton = {
                if (result is UpdateCheckResult.UpdateAvailable) {
                    Button(
                        enabled = !isDownloadingUpdate,
                        onClick = {
                            isDownloadingUpdate = true
                            updateDownloadState = null
                            uiScope.launch {
                                val dl = UpdateChecker.downloadAndVerifyApk(context, result.manifest)
                                updateDownloadState = dl
                                isDownloadingUpdate = false
                                if (dl is UpdateDownloadResult.ReadyToInstall) {
                                    updateCheckState = null
                                    UpdateChecker.launchVerifiedApkOrBrowser(context, dl.apkFile, result.manifest.apkUrl)
                                }
                            }
                        }
                    ) { Text(if (bn) "ডাউনলোড ও ইনস্টল" else "Download & Install") }
                } else {
                    TextButton(onClick = { updateCheckState = null }) { Text("OK") }
                }
            },
            dismissButton = {
                if (result is UpdateCheckResult.UpdateAvailable && !isDownloadingUpdate) {
                    TextButton(onClick = { updateCheckState = null }) { Text("Close") }
                }
            }
        )
    }

    Scaffold(
        floatingActionButton = {
            FloatingActionButton(
                onClick = { showAddDialog = true },
                containerColor = CobaltPrimary,
                modifier = Modifier.semantics { contentDescription = "Add routine" }
            ) {
                Icon(Icons.Default.Add, contentDescription = stringResource(R.string.add_routine))
            }
        },
        bottomBar = {
            NavigationBar {
                NavigationBarItem(selected = tab == 0, onClick = { tab = 0 }, icon = { Icon(Icons.Default.Home, null) }, label = { Text(if (bn) "আজ" else "Today") })
                NavigationBarItem(selected = tab == 1, onClick = { tab = 1 }, icon = { Icon(Icons.Default.List, null) }, label = { Text(if (bn) "রুটিন" else "Routines") })
                NavigationBarItem(selected = tab == 2, onClick = { tab = 2 }, icon = { Icon(Icons.Default.CheckCircle, null) }, label = { Text(if (bn) "নির্ভরতা" else "Reliable") })
                NavigationBarItem(selected = tab == 3, onClick = { tab = 3 }, icon = { Icon(Icons.Default.Settings, null) }, label = { Text(if (bn) "সেটিংস" else "Settings") })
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
                    Surface(
                        color = MaterialTheme.colorScheme.errorContainer,
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.fillMaxWidth().clickable { tab = 2 }
                    ) {
                        Text(
                            text = stringResource(R.string.banner_reminders_warning),
                            modifier = Modifier.padding(14.dp),
                            color = MaterialTheme.colorScheme.onErrorContainer
                        )
                    }
                }
            }

            if (offlineQueueCount > 0) {
                item {
                    Surface(
                        color = MaterialTheme.colorScheme.secondaryContainer,
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = if (bn) "$offlineQueueCount টি অফলাইন স্ক্যান কিউয়ে আছে" else "$offlineQueueCount offline scan(s) queued — will process when online",
                            modifier = Modifier.padding(14.dp)
                        )
                    }
                }
            }

            when (tab) {
                0 -> {
                    val todayIso = LocalDate.now().toString()
                    val todayCode = DayCode.fromIsoDay(LocalDate.now().dayOfWeek.value)
                    val nowMin = LocalTime.now().hour * 60 + LocalTime.now().minute
                    val nextClass = activeEntries.firstOrNull { entry ->
                        val effStart = if (entry.todayOverrideDateIso == todayIso && entry.todayOverrideStartMinutes != null) {
                            entry.todayOverrideStartMinutes
                        } else entry.startMinutes
                        (entry.dayOfWeek == todayCode || entry.dateIso == todayIso) && effStart >= nowMin
                    } ?: activeEntries.firstOrNull()

                    item {
                        Card(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(stringResource(R.string.next_class_label), style = MaterialTheme.typography.labelLarge)
                                if (nextClass != null) {
                                    val effRoom = if (nextClass.todayOverrideDateIso == todayIso && !nextClass.todayOverrideRoom.isNullOrBlank()) {
                                        nextClass.todayOverrideRoom
                                    } else nextClass.room
                                    val effStart = if (nextClass.todayOverrideDateIso == todayIso && nextClass.todayOverrideStartMinutes != null) {
                                        nextClass.todayOverrideStartMinutes
                                    } else nextClass.startMinutes
                                    val effEnd = if (nextClass.todayOverrideDateIso == todayIso && nextClass.todayOverrideEndMinutes != null) {
                                        nextClass.todayOverrideEndMinutes
                                    } else nextClass.endMinutes

                                    Surface(color = CobaltPrimary, shape = RoundedCornerShape(16.dp)) {
                                        Text(
                                            text = NotificationRenderer.formatDigits(effRoom ?: "Room TBA", bn),
                                            color = MaterialTheme.colorScheme.onPrimary,
                                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
                                            fontWeight = FontWeight.Bold
                                        )
                                    }
                                    Text(nextClass.subjectName, style = MaterialTheme.typography.titleLarge)
                                    Text(NotificationRenderer.formatRange(effStart, effEnd, bn))
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        TextButton(onClick = { onSkipToday(nextClass) }) {
                                            Text(stringResource(R.string.action_skip_today))
                                        }
                                        TextButton(
                                            onClick = {
                                                todayEditEntry = nextClass
                                                todayEditRoom = effRoom.orEmpty()
                                            }
                                        ) {
                                            Text(if (bn) "আজ রুম বদল" else "Moved today")
                                        }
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

                    items(activeEntries.filter { it.dayOfWeek == todayCode || it.dateIso == todayIso || it.dayOfWeek == null }) { entry ->
                        val effRoom = if (entry.todayOverrideDateIso == todayIso && !entry.todayOverrideRoom.isNullOrBlank()) {
                            entry.todayOverrideRoom
                        } else entry.room
                        val effStart = if (entry.todayOverrideDateIso == todayIso && entry.todayOverrideStartMinutes != null) {
                            entry.todayOverrideStartMinutes
                        } else entry.startMinutes
                        val effEnd = if (entry.todayOverrideDateIso == todayIso && entry.todayOverrideEndMinutes != null) {
                            entry.todayOverrideEndMinutes
                        } else entry.endMinutes

                        Card(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
                            Row(
                                modifier = Modifier.padding(16.dp).fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(entry.subjectName, fontWeight = FontWeight.SemiBold)
                                    Text(NotificationRenderer.formatRange(effStart, effEnd, bn))
                                }
                                if (!effRoom.isNullOrBlank()) {
                                    Text(
                                        NotificationRenderer.formatDigits(effRoom, bn),
                                        fontWeight = FontWeight.Bold,
                                        color = CobaltPrimary
                                    )
                                }
                                IconButton(
                                    onClick = {
                                        todayEditEntry = entry
                                        todayEditRoom = effRoom.orEmpty()
                                    }
                                ) {
                                    Icon(Icons.Default.Edit, contentDescription = "Today edit")
                                }
                            }
                        }
                    }
                }
                1 -> {
                    items(routines) { routine ->
                        val colors = listOf("#1D4ED8", "#059669", "#D97706", "#7C3AED", "#DC2626")
                        Card(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(
                                    Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(routine.title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                                    Switch(
                                        checked = routine.isActive,
                                        onCheckedChange = { onToggleRoutineActive(routine) }
                                    )
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    colors.forEach { hex ->
                                        Box(
                                            modifier = Modifier
                                                .size(24.dp)
                                                .clip(CircleShape)
                                                .background(Color(android.graphics.Color.parseColor(hex)))
                                                .clickable { onChangeRoutineColor(routine, hex) }
                                        )
                                    }
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                    Button(onClick = { shareModalRoutine = routine }, modifier = Modifier.weight(1f)) {
                                        Icon(Icons.Default.Share, null)
                                        Spacer(Modifier.height(0.dp))
                                        Text(" QR / Share")
                                    }
                                    IconButton(onClick = { onDeleteRoutine(routine) }) {
                                        Icon(Icons.Default.Delete, contentDescription = "Delete routine")
                                    }
                                }
                            }
                        }
                    }
                }
                2 -> {
                    item {
                        Card(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text("Permission checklist", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                Text(
                                    "${if (reliability.notificationsGranted) "OK" else "MISSING"} · Notifications",
                                    color = if (reliability.notificationsGranted) EmeraldVerified else MaterialTheme.colorScheme.error
                                )
                                if (!reliability.notificationsGranted && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                    OutlinedButton(onClick = { notifPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS) }) {
                                        Text("Grant notification permission")
                                    }
                                }
                                Text(
                                    "${if (reliability.exactAlarmsGranted) "OK" else "MISSING"} · Exact alarms",
                                    color = if (reliability.exactAlarmsGranted) EmeraldVerified else MaterialTheme.colorScheme.error
                                )
                                if (!reliability.exactAlarmsGranted) {
                                    OutlinedButton(onClick = { OemReliabilityHelper.openExactAlarmSettings(context) }) {
                                        Text("Allow exact alarms")
                                    }
                                }
                                Text(
                                    "${if (reliability.fullScreenIntentGranted) "OK" else "MISSING"} · Full-screen lock alert",
                                    color = if (reliability.fullScreenIntentGranted) EmeraldVerified else MaterialTheme.colorScheme.error
                                )
                                if (!reliability.fullScreenIntentGranted) {
                                    OutlinedButton(onClick = { OemReliabilityHelper.openFullScreenIntentSettings(context) }) {
                                        Text("Allow full-screen alerts")
                                    }
                                }
                                Text(
                                    "${if (reliability.batteryOptimizationIgnored) "OK" else "MISSING"} · Unrestricted battery",
                                    color = if (reliability.batteryOptimizationIgnored) EmeraldVerified else MaterialTheme.colorScheme.error
                                )
                                if (!reliability.batteryOptimizationIgnored) {
                                    OutlinedButton(onClick = { OemReliabilityHelper.openBatteryOptimizationSettings(context) }) {
                                        Text("Disable battery optimization")
                                    }
                                }

                                val nextAlarmMs = remember(activeEntries, settings) {
                                    AlarmScheduler.getNextAlarmClockTriggerMillis(context)
                                }
                                nextAlarmMs?.let { ms ->
                                    val fmt = Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault())
                                        .format(DateTimeFormatter.ofPattern("EEE, h:mm a"))
                                    Text("Next registered system alarm: $fmt", fontWeight = FontWeight.SemiBold)
                                }

                                HorizontalDivider()
                                Text("OEM: ${reliability.oemName}", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                (if (bn) reliability.oemStepsBn else reliability.oemStepsEn).forEachIndexed { idx, step ->
                                    Text("${idx + 1}. $step")
                                }
                                Button(onClick = { OemReliabilityHelper.openOemAutoStartSettings(context) }, modifier = Modifier.fillMaxWidth()) {
                                    Text("Open Auto-Start Settings")
                                }
                                OutlinedButton(onClick = onTestReminder, modifier = Modifier.fillMaxWidth()) {
                                    Text(if (bn) "১০ সেকেন্ডে টেস্ট অ্যালার্ট পাঠান" else "Send a 10-second test alert")
                                }

                                HorizontalDivider()
                                Text(if (bn) "সম্পূর্ণ ব্যাকআপ" else "Full backup & restore", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                    OutlinedButton(
                                        onClick = { backupExportLauncher.launch("classbell-backup-${LocalDate.now()}.json") },
                                        modifier = Modifier.weight(1f)
                                    ) { Text(if (bn) "এক্সপোর্ট" else "Export JSON") }
                                    OutlinedButton(
                                        onClick = { backupRestoreLauncher.launch(arrayOf("application/json")) },
                                        modifier = Modifier.weight(1f)
                                    ) { Text(if (bn) "রিস্টোর" else "Restore JSON") }
                                }
                            }
                        }
                    }
                }
                3 -> {
                    item {
                        AlarmAndRingtoneSettingsCard(
                            settings = settings,
                            activeEntries = activeEntries,
                            onUpdateSettings = onUpdateSettings
                        )
                    }
                    item {
                        Card(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Text(if (bn) "ছুটির মোড" else "Vacation Mode")
                                    Switch(
                                        checked = settings.vacationModeEnabled,
                                        onCheckedChange = { v -> onUpdateSettings { it.copy(vacationModeEnabled = v) } }
                                    )
                                }
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Text(if (bn) "পরীক্ষার আগের রাত ৮টা" else "Exam night-before (8 PM)")
                                    Switch(
                                        checked = settings.examNightBeforeEnabled,
                                        onCheckedChange = { v -> onUpdateSettings { it.copy(examNightBeforeEnabled = v) } }
                                    )
                                }
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Text(if (bn) "বাংলা সংখ্যা (১২৩)" else "Show Bangla digits (১২৩)")
                                    Switch(
                                        checked = settings.showBanglaDigits,
                                        onCheckedChange = { v -> onUpdateSettings { it.copy(showBanglaDigits = v) } }
                                    )
                                }
                                Button(
                                    onClick = {
                                        onUpdateSettings {
                                            val next = if (it.language == AppLanguage.EN) AppLanguage.BN else AppLanguage.EN
                                            it.copy(language = next, showBanglaDigits = next == AppLanguage.BN)
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text("Switch English / বাংলা")
                                }
                                OutlinedButton(
                                    enabled = !isCheckingUpdate,
                                    onClick = {
                                        isCheckingUpdate = true
                                        updateDownloadState = null
                                        uiScope.launch {
                                            updateCheckState = UpdateChecker.checkForUpdate()
                                            isCheckingUpdate = false
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text(
                                        if (isCheckingUpdate) (if (bn) "আপডেট খুঁজছে…" else "Checking for updates…")
                                        else (if (bn) "অ্যাপ আপডেট দেখুন (v${BuildConfig.VERSION_NAME})" else "Check for updates (v${BuildConfig.VERSION_NAME})")
                                    )
                                }
                                HorizontalDivider()
                                Text(
                                    stringResource(R.string.privacy_consent_body),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                Button(
                                    onClick = { showDeleteAllConfirm = true },
                                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text(if (bn) "সব ডেটা মুছে ফেলুন" else "Delete all my data")
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
