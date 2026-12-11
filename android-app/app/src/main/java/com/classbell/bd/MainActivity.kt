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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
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
import com.classbell.bd.data.settings.KeyTestResult
import com.classbell.bd.data.settings.SecureApiKeyStore
import com.classbell.bd.data.share.BackupManager
import com.classbell.bd.data.share.QrCodeBitmapGenerator
import com.classbell.bd.data.share.RoutineShareCodec
import com.classbell.bd.data.update.ReleaseManifest
import com.classbell.bd.data.update.UpdateCheckResult
import com.classbell.bd.data.update.UpdateChecker
import com.classbell.bd.data.update.UpdateDownloadResult
import com.classbell.bd.engine.AnalysisOutcome
import com.classbell.bd.engine.ExtractedRoutineDto
import com.classbell.bd.engine.ImagePreprocessor
import com.classbell.bd.engine.OfflineRoutineQueueWorker
import com.classbell.bd.engine.RoutineTypeHint
import com.classbell.bd.engine.RoutineValidator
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter

class MainActivity : ComponentActivity() {
    private data class FailedOnlineScan(
        val uris: List<Uri>,
        val smallImageConfirmed: Boolean
    )

    private var pendingSharedUris = mutableStateOf<List<Uri>>(emptyList())
    private var pendingImportPayload = mutableStateOf<String?>(null)
    private var pendingReviewData = mutableStateOf<Triple<ExtractedRoutineDto, ValidationReport, List<Uri>>?>(null)
    private var analysisErrorMessage = mutableStateOf<String?>(null)
    private var smallImageWarningState = mutableStateOf<Pair<List<Uri>, String>?>(null)
    private var failedOnlineScan = mutableStateOf<FailedOnlineScan?>(null)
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
                            SecureApiKeyStore.deleteApiKey(this@MainActivity)
                            NextClassesWidgetProvider.requestRefresh(this@MainActivity)
                        }
                    },
                    pendingUris = pendingSharedUris.value,
                    onCancelPendingUris = { pendingSharedUris.value = emptyList() },
                    onConsumePendingUris = {
                        val uris = pendingSharedUris.value
                        pendingSharedUris.value = emptyList()
                        failedOnlineScan.value = null
                        scope.launch {
                            val smallInfo = withContext(Dispatchers.IO) {
                                ImagePreprocessor.findSmallImage(this@MainActivity, uris)
                            }
                            if (smallInfo != null) {
                                smallImageWarningState.value = uris to "${smallInfo.widthPx}×${smallInfo.heightPx}"
                            } else {
                                runRoutineAnalysis(
                                    app = app,
                                    uris = uris,
                                    smallImageConfirmed = false
                                )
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

                smallImageWarningState.value?.let { (smallUris, dims) ->
                    AlertDialog(
                        onDismissRequest = { smallImageWarningState.value = null },
                        title = { Text(stringResource(R.string.small_image_warning_body)) },
                        text = {
                            Text(stringResource(R.string.small_image_warning_dims, dims))
                        },
                        confirmButton = {
                            Button(
                                onClick = {
                                    smallImageWarningState.value = null
                                    scope.launch {
                                        runRoutineAnalysis(
                                            app = app,
                                            uris = smallUris,
                                            smallImageConfirmed = true
                                        )
                                    }
                                }
                            ) {
                                Text(stringResource(R.string.action_continue_anyway))
                            }
                        },
                        dismissButton = {
                            TextButton(onClick = { smallImageWarningState.value = null }) {
                                Text(stringResource(R.string.action_choose_another_photo))
                            }
                        }
                    )
                }

                analysisErrorMessage.value?.let { errMsg ->
                    AlertDialog(
                        onDismissRequest = {
                            analysisErrorMessage.value = null
                            failedOnlineScan.value = null
                        },
                        title = { Text("Routine Notice") },
                        text = {
                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text(errMsg)
                                OutlinedButton(
                                    onClick = {
                                        analysisErrorMessage.value = null
                                        failedOnlineScan.value = null
                                        val blankDto = ExtractedRoutineDto(
                                            documentType = "weekly_class_routine",
                                            title = if (settings.showBanglaDigits) "আমার ক্লাস রুটিন" else "My Class Routine",
                                            entries = emptyList()
                                        )
                                        pendingReviewData.value = Triple(
                                            blankDto,
                                            RoutineValidator.validate(blankDto, 50),
                                            emptyList()
                                        )
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text(stringResource(R.string.action_enter_manually))
                                }
                            }
                        },
                        confirmButton = {
                            TextButton(
                                onClick = {
                                    analysisErrorMessage.value = null
                                    failedOnlineScan.value = null
                                }
                            ) { Text("OK") }
                        },
                        dismissButton = {
                            failedOnlineScan.value?.let { queued ->
                                TextButton(
                                    onClick = {
                                        failedOnlineScan.value = null
                                        analysisErrorMessage.value = null
                                        scope.launch {
                                            OfflineRoutineQueueWorker.enqueueScanWhenOnline(
                                                context = this@MainActivity,
                                                uris = queued.uris,
                                                typeHint = RoutineTypeHint.AUTO,
                                                smallImageConfirmed = queued.smallImageConfirmed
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

    private suspend fun runRoutineAnalysis(
        app: ClassBellApp,
        uris: List<Uri>,
        smallImageConfirmed: Boolean
    ) {
        isAnalyzing.value = true
        failedOnlineScan.value = null
        try {
            when (val outcome = app.routineAnalyzer.analyze(
                context = this@MainActivity,
                imageUris = uris,
                typeHint = RoutineTypeHint.AUTO,
                defaultDurationMinutes = 50,
                allowSmallImages = smallImageConfirmed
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
                    failedOnlineScan.value = FailedOnlineScan(
                        uris = uris,
                        smallImageConfirmed = smallImageConfirmed
                    )
                    analysisErrorMessage.value = outcome.message
                }
                is AnalysisOutcome.SmallImageWarning -> {
                    smallImageWarningState.value = uris to "${outcome.widthPx}×${outcome.heightPx}"
                }
            }
        } finally {
            isAnalyzing.value = false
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
    var showPrivacyPolicyDialog by remember { mutableStateOf(false) }
    var pendingConsentAction by remember { mutableStateOf<(() -> Unit)?>(null) }
    var todayEditEntry by remember { mutableStateOf<ClassEntryEntity?>(null) }
    var todayEditRoom by remember { mutableStateOf("") }
    var shareModalRoutine by remember { mutableStateOf<RoutineEntity?>(null) }
    var showDeleteAllConfirm by remember { mutableStateOf(false) }
    var updateCheckState by remember { mutableStateOf<UpdateCheckResult?>(null) }
    var updateDownloadState by remember { mutableStateOf<UpdateDownloadResult?>(null) }
    var isCheckingUpdate by remember { mutableStateOf(false) }
    var isDownloadingUpdate by remember { mutableStateOf(false) }

    val context = LocalContext.current
    var byokMasked by remember(tab) { mutableStateOf(SecureApiKeyStore.getMaskedLast4(context)) }
    var byokInput by remember { mutableStateOf("") }
    var byokTesting by remember { mutableStateOf(false) }
    var byokTestStatus by remember { mutableStateOf<String?>(null) }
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

    if (pendingUris.isNotEmpty() && !showPrivacyPolicyDialog) {
        if (!settings.privacyConsentAccepted) {
            AlertDialog(
                onDismissRequest = onCancelPendingUris,
                title = { Text(stringResource(R.string.privacy_consent_title)) },
                text = { Text(stringResource(R.string.privacy_consent_body)) },
                confirmButton = {
                    Button(
                        onClick = {
                            onUpdateSettings { it.copy(privacyConsentAccepted = true) }
                            onConsumePendingUris()
                        }
                    ) { Text(stringResource(R.string.action_got_it_scan)) }
                },
                dismissButton = {
                    TextButton(onClick = { showPrivacyPolicyDialog = true }) {
                        Text(stringResource(R.string.action_read_privacy_policy))
                    }
                }
            )
        } else {
            AlertDialog(
                onDismissRequest = onCancelPendingUris,
                title = { Text(if (bn) "শেয়ার করা ছবি স্ক্যান করবেন?" else "Scan shared photo?") },
                text = {
                    Text(
                        if (bn) "শেয়ার করা ${pendingUris.size}টি ছবি থেকে রুটিন বের করা হবে।"
                        else "Extract the routine from ${pendingUris.size} shared photo(s)."
                    )
                },
                confirmButton = {
                    Button(onClick = onConsumePendingUris) { Text(stringResource(R.string.action_analyze_now)) }
                },
                dismissButton = {
                    TextButton(onClick = onCancelPendingUris) { Text(if (bn) "বাতিল" else "Cancel") }
                }
            )
        }
    }

    if (pendingConsentAction != null && !showPrivacyPolicyDialog) {
        val actionToRun = pendingConsentAction
        AlertDialog(
            onDismissRequest = { pendingConsentAction = null },
            title = { Text(stringResource(R.string.privacy_consent_title)) },
            text = { Text(stringResource(R.string.privacy_consent_body)) },
            confirmButton = {
                Button(
                    onClick = {
                        pendingConsentAction = null
                        onUpdateSettings { it.copy(privacyConsentAccepted = true) }
                        actionToRun?.invoke()
                    }
                ) {
                    Text(stringResource(R.string.action_got_it_scan))
                }
            },
            dismissButton = {
                TextButton(onClick = { showPrivacyPolicyDialog = true }) {
                    Text(stringResource(R.string.action_read_privacy_policy))
                }
            }
        )
    }

    if (showPrivacyPolicyDialog) {
        AlertDialog(
            onDismissRequest = { showPrivacyPolicyDialog = false },
            title = { Text(if (bn) "প্রাইভেসি পলিসি (Privacy Policy)" else "Privacy Policy") },
            text = {
                Column(
                    modifier = Modifier
                        .heightIn(max = 420.dp)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = if (bn) "১. রুটিন ডেটা শুধু আপনার ফোনেই থাকে" else "1. Routine data stays on your device",
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = if (bn) "আপনার রুটিন, ক্লাস, পরীক্ষার সময়সূচি, আজকের পরিবর্তন এবং সেটিংস শুধু আপনার ফোনেই (Room ও DataStore) সেভ থাকে। ব্যবহারের জন্য কোনো অ্যাকাউন্ট বা লগইন লাগে না।"
                        else "Your routines, classes, exam schedules, daily overrides, and settings are stored only on your device (Room and DataStore). No account or sign-in is required.",
                        style = MaterialTheme.typography.bodySmall
                    )

                    Text(
                        text = if (bn) "২. স্ক্যান করলে ছবি কোথায় যায়" else "2. When photos leave your device",
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = if (bn) "ছবি শুধু তখনই ফোন থেকে বাইরে যায় যখন আপনি স্ক্যান করেন। সাধারণ স্ক্যানে ছবি আমাদের Cloudflare Worker-এ যায় এবং সেখান থেকে Google Gemini API-তে পাঠানো হয়। আপনি Settings-এ নিজের Gemini API key সেভ করলে ছবি সরাসরি আপনার ফোন থেকে Google-এ যায়, আমাদের Worker-এ যায় না। আপনি চাইলে অফলাইন OCR বা ম্যানুয়ালি রুটিন যোগ করতে পারেন।"
                        else "Photos leave your device only when you tap scan. By default, they are sent to our Cloudflare Worker, which forwards them to the Google Gemini API. If you save your own Gemini API key in Settings, photos go directly from your device to Google and bypass our Worker.",
                        style = MaterialTheme.typography.bodySmall
                    )

                    Text(
                        text = if (bn) "৩. এক্সট্র্যাক্ট করা রুটিন টেক্সটের ক্যাশ (সর্বোচ্চ ৬০ দিন)" else "3. Extracted routine text cache (up to 60 days)",
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = if (bn) "একই ছবি বারবার AI দিয়ে পড়া এড়াতে আমরা কেবল এক্সট্র্যাক্ট করা রুটিন JSON টেক্সট সর্বোচ্চ ৬০ দিন পর্যন্ত ক্যাশ করে রাখি। ক্যাশ কী হিসেবে ছবির ফিঙ্গারপ্রিন্ট (SHA-256 হ্যাশ) ব্যবহৃত হয়। কোনো ছবি কখনো ক্যাশে রাখা হয় না।"
                        else "To avoid repeat AI calls for the same photo, we cache only the extracted routine JSON text (never images) for up to 60 days, keyed by an image SHA-256 fingerprint.",
                        style = MaterialTheme.typography.bodySmall
                    )

                    Text(
                        text = if (bn) "৪. Google Gemini API (ফ্রি/আনপেইড টিয়ার) ডেটা ব্যবহারের শর্তাবলি" else "4. Google Gemini API unpaid/free-tier terms",
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = "[DEVELOPER: verify the current Gemini API Additional Terms regarding how Google may use data sent through unpaid/free-tier services, then write this section accordingly.]",
                        style = MaterialTheme.typography.bodySmall
                    )

                    Text(
                        text = if (bn) "৫. Cloudflare D1-এ কোন ব্যবহারের পরিসংখ্যান থাকে" else "5. Usage statistics stored in Cloudflare D1",
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = if (bn) "আমাদের Cloudflare Worker-এর D1 ডেটাবেসে daily_stats টেবিলে কেবল দৈনিক মোট সংখ্যা (date, metric, count) রাখা হয়: analyses, success, failures, call1, call2, flagged, max_tokens, rate_429, এবং model_fail:<modelId>। এখানে কোনো ছবি, রুটিনের তথ্য, নাম, রোল নম্বর বা ব্যক্তিগত ডেটা রাখা হয় না।"
                        else "Our Cloudflare Worker D1 database stores only aggregate daily counters in daily_stats (date, metric, count): analyses, success, failures, call1, call2, flagged, max_tokens, rate_429, and model_fail:<modelId>. No images, routine contents, names, roll numbers, or personal data are stored there.",
                        style = MaterialTheme.typography.bodySmall
                    )

                    Text(
                        text = if (bn) "৬. সব ডেটা যেভাবে মুছবেন" else "6. How to delete all your data",
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = if (bn) "Settings -> সব ডেটা মুছে ফেলুন (Delete all my data)-এ ট্যাপ করলে ফোনের সব রুটিন, সেটিংস, অ্যালার্ম এবং সেভ করা API key মুছে যাবে।"
                        else "Go to Settings -> Delete all my data to clear all routines, settings, alarms, and any saved API key from this device.",
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = { showPrivacyPolicyDialog = false }) {
                    Text(if (bn) "বন্ধ করুন" else "Close")
                }
            }
        )
    }

    if (showAddDialog) {
        val runWithFirstScanNotice: (() -> Unit) -> Unit = { action ->
            showAddDialog = false
            if (settings.privacyConsentAccepted) {
                action()
            } else {
                pendingConsentAction = action
            }
        }
        AlertDialog(
            onDismissRequest = { showAddDialog = false },
            title = { Text(stringResource(R.string.add_routine)) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { runWithFirstScanNotice(onScanCamera) }, modifier = Modifier.fillMaxWidth()) {
                        Text(stringResource(R.string.action_scan_camera))
                    }
                    OutlinedButton(onClick = { runWithFirstScanNotice(onPickGallery) }, modifier = Modifier.fillMaxWidth()) {
                        Text(stringResource(R.string.action_pick_gallery))
                    }
                    Text(
                        text = stringResource(R.string.offline_scan_english_only),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    OutlinedButton(
                        onClick = {
                            showAddDialog = false
                            val blankDto = ExtractedRoutineDto(
                                documentType = "weekly_class_routine",
                                title = if (bn) "আমার ক্লাস রুটিন" else "My Class Routine",
                                entries = emptyList()
                            )
                            pendingReviewData.value = Triple(
                                blankDto,
                                RoutineValidator.validate(blankDto, 50),
                                emptyList()
                            )
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(stringResource(R.string.action_enter_manually))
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
                    TextButton(
                        onClick = {
                            showAddDialog = false
                            showPrivacyPolicyDialog = true
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(stringResource(R.string.action_read_privacy_policy))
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
                                OutlinedButton(
                                    onClick = { showPrivacyPolicyDialog = true },
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text(stringResource(R.string.action_read_privacy_policy))
                                }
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
                    item {
                        Card(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text(
                                    if (bn) "নিজের Gemini API key (ঐচ্ছিক)" else "Your own Gemini API key (optional)",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    if (bn) "এই key শুধু আপনার ফোনে থাকে। কাউকে শেয়ার করবেন না। key ব্যবহার করলে আপনার নিজের Google অ্যাকাউন্টের ফ্রি লিমিট আর শর্ত প্রযোজ্য।"
                                    else "This key stays on your phone only. Never share it with anyone. Your own Google account free-tier limits and terms apply.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                if (byokMasked != null) {
                                    Text(
                                        text = if (bn) "সেভ করা key: $byokMasked" else "Saved key: $byokMasked",
                                        fontWeight = FontWeight.SemiBold
                                    )
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                        OutlinedButton(
                                            enabled = !byokTesting,
                                            onClick = {
                                                val raw = SecureApiKeyStore.getApiKey(context) ?: return@OutlinedButton
                                                byokTesting = true
                                                byokTestStatus = null
                                                uiScope.launch {
                                                    byokTestStatus = when (SecureApiKeyStore.testApiKey(raw)) {
                                                        is KeyTestResult.Valid -> if (bn) "Key কাজ করছে।" else "Key works."
                                                        is KeyTestResult.QuotaExhausted -> if (bn) "আজকের ফ্রি স্ক্যান শেষ। কাল আবার চেষ্টা করুন।" else "Quota exhausted for this key."
                                                        else -> if (bn) "আপনার দেওয়া API key কাজ করছে না। Settings থেকে key ঠিক করুন অথবা মুছে ফেলুন।" else "Your API key is not working."
                                                    }
                                                    byokTesting = false
                                                }
                                            },
                                            modifier = Modifier.weight(1f)
                                        ) { Text("Test key") }
                                        OutlinedButton(
                                            onClick = {
                                                SecureApiKeyStore.deleteApiKey(context)
                                                byokMasked = null
                                                byokTestStatus = null
                                            },
                                            modifier = Modifier.weight(1f)
                                        ) { Text("Delete key") }
                                    }
                                }
                                OutlinedTextField(
                                    value = byokInput,
                                    onValueChange = { byokInput = it; byokTestStatus = null },
                                    label = { Text(if (bn) "AIza... API key দিন" else "Paste AIza... Gemini API key") },
                                    singleLine = true,
                                    visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation(),
                                    modifier = Modifier.fillMaxWidth()
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                    if (byokMasked == null) {
                                        OutlinedButton(
                                            enabled = !byokTesting && byokInput.isNotBlank(),
                                            onClick = {
                                                val candidate = byokInput.trim()
                                                byokTesting = true
                                                byokTestStatus = null
                                                uiScope.launch {
                                                    byokTestStatus = when (SecureApiKeyStore.testApiKey(candidate)) {
                                                        is KeyTestResult.Valid -> if (bn) "Key কাজ করছে।" else "Key works."
                                                        is KeyTestResult.QuotaExhausted -> if (bn) "আজকের ফ্রি স্ক্যান শেষ। কাল আবার চেষ্টা করুন।" else "Quota exhausted for this key."
                                                        else -> if (bn) "আপনার দেওয়া API key কাজ করছে না।" else "Your API key is not working."
                                                    }
                                                    byokTesting = false
                                                }
                                            },
                                            modifier = Modifier.weight(1f)
                                        ) { Text("Test key") }
                                    }
                                    Button(
                                        enabled = byokInput.isNotBlank(),
                                        onClick = {
                                            SecureApiKeyStore.saveApiKey(context, byokInput.trim())
                                            byokMasked = SecureApiKeyStore.getMaskedLast4(context)
                                            byokInput = ""
                                            byokTestStatus = null
                                        },
                                        modifier = Modifier.weight(1f)
                                    ) { Text(if (bn) "Key সেভ করুন" else "Save key") }
                                }
                                byokTestStatus?.let { statusText ->
                                    Text(statusText, style = MaterialTheme.typography.bodySmall)
                                }
                                HorizontalDivider()
                                Text(
                                    if (bn) "৩ ধাপে ফ্রি key তৈরির নিয়ম:\n১. aistudio.google.com খুলুন এবং Google দিয়ে সাইন ইন করুন।\n২. 'Get API key' → 'Create API key' চাপুন।\n৩. AIza দিয়ে শুরু হওয়া key কপি করে ওপরে সেভ করুন।"
                                    else "How to get a free key in 3 steps:\n1. Open aistudio.google.com and sign in with Google.\n2. Tap 'Get API key' → 'Create API key'.\n3. Copy the AIza... key and save it above.",
                                    style = MaterialTheme.typography.bodySmall
                                )
                                OutlinedButton(
                                    onClick = {
                                        runCatching {
                                            context.startActivity(
                                                Intent(Intent.ACTION_VIEW, Uri.parse("https://aistudio.google.com"))
                                            )
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text("aistudio.google.com")
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
