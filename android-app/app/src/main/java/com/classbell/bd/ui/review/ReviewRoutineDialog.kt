package com.classbell.bd.ui.review

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.rememberTransformableState
import androidx.compose.foundation.gestures.transformable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.classbell.bd.alarm.NotificationRenderer
import com.classbell.bd.data.local.DayCode
import com.classbell.bd.engine.ExtractedEntryDto
import com.classbell.bd.engine.ExtractedRoutineDto
import com.classbell.bd.engine.RoutineValidator
import com.classbell.bd.engine.ValidatedEntry
import com.classbell.bd.engine.ValidationReport
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale
import kotlin.math.roundToInt

private fun rollMatchesRange(rollInput: String, rollRange: String?): Boolean {
    val cleanRoll = rollInput.trim().toLongOrNull() ?: return true
    val rangeStr = rollRange?.trim().orEmpty()
    if (rangeStr.isEmpty()) return true
    val parts = rangeStr.split(Regex("""\s*[-–to]+\s*""", RegexOption.IGNORE_CASE))
    if (parts.size == 2) {
        val start = parts[0].replace(Regex("""\D"""), "").toLongOrNull()
        val end = parts[1].replace(Regex("""\D"""), "").toLongOrNull()
        if (start != null && end != null) {
            return cleanRoll in minOf(start, end)..maxOf(start, end)
        }
    }
    return rangeStr.contains(rollInput.trim(), ignoreCase = true)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ReviewRoutineDialog(
    extracted: ExtractedRoutineDto,
    report: ValidationReport,
    sourceUris: List<Uri>,
    banglaDigits: Boolean,
    onDismiss: () -> Unit,
    onActivate: (title: String, selectedSectionsCsv: String, approvedEntries: List<ValidatedEntry>) -> Unit
) {
    val entries = remember(report) { mutableStateListOf<ValidatedEntry>().apply { addAll(report.entries) } }
    var routineTitle by remember { mutableStateOf(extracted.title?.ifBlank { null } ?: "Class Routine") }

    // Step 1 filters
    val sectionOptions = remember(extracted, report) {
        (extracted.sectionsDetected + entries.mapNotNull { it.dto.section })
            .map { it.trim() }.filter { it.isNotEmpty() }.distinct()
    }
    val groupOptions = remember(entries) {
        entries.mapNotNull { it.dto.groupTag?.trim()?.takeIf { g -> g.isNotEmpty() } }.distinct()
    }
    val shiftOptions = remember(extracted, entries) {
        (extracted.shiftsDetected + entries.mapNotNull { it.dto.shift })
            .map { it.trim() }.filter { it.isNotEmpty() }.distinct()
    }
    val batchOptions = remember(extracted, entries) {
        (extracted.batchesDetected + entries.mapNotNull { it.dto.batch })
            .map { it.trim() }.filter { it.isNotEmpty() }.distinct()
    }
    val streamOptions = remember(extracted, entries) {
        (extracted.streamsDetected + entries.mapNotNull { it.dto.stream })
            .map { it.trim() }.filter { it.isNotEmpty() }.distinct()
    }

    var selectedSection by remember { mutableStateOf<String?>(sectionOptions.singleOrNull()) }
    var selectedGroup by remember { mutableStateOf<String?>(null) }
    var selectedShift by remember { mutableStateOf<String?>(shiftOptions.singleOrNull()) }
    var selectedBatch by remember { mutableStateOf<String?>(batchOptions.singleOrNull()) }
    var selectedStream by remember { mutableStateOf<String?>(streamOptions.singleOrNull()) }
    var rollQuery by remember { mutableStateOf("") }
    var certainExpanded by remember { mutableStateOf(false) }
    var fullImagePreviewUri by remember { mutableStateOf<Uri?>(null) }
    var editingIndex by remember { mutableStateOf<Int?>(null) }
    var addingNewEntry by remember { mutableStateOf(false) }

    val filteredIndexed = entries.withIndex().filter { (_, item) ->
        val secOk = selectedSection == null || item.dto.section.isNullOrBlank() || item.dto.section.equals(selectedSection, true)
        val grpOk = selectedGroup == null || item.dto.groupTag.isNullOrBlank() ||
            item.dto.groupTag.equals(selectedGroup, true) ||
            item.dto.groupTag.split(Regex("""[/,&+]""")).any { it.trim().equals(selectedGroup, true) }
        val shiftOk = selectedShift == null || item.dto.shift.isNullOrBlank() || item.dto.shift.equals(selectedShift, true)
        val batchOk = selectedBatch == null || item.dto.batch.isNullOrBlank() || item.dto.batch.equals(selectedBatch, true)
        val streamOk = selectedStream == null || item.dto.stream.isNullOrBlank() || item.dto.stream.equals(selectedStream, true)
        val rollOk = rollQuery.isBlank() || rollMatchesRange(rollQuery, item.dto.rollRange)
        secOk && grpOk && shiftOk && batchOk && streamOk && rollOk
    }

    val blockingItems = filteredIndexed.filter { it.value.isBlocking }
    val amberItems = filteredIndexed.filter { !it.value.isBlocking && (it.value.needsReview || it.value.needsConfirmation) }
    val certainItems = filteredIndexed.filter { !it.value.isBlocking && !it.value.needsReview && !it.value.needsConfirmation }

    val totalWeeklyHours = filteredIndexed.sumOf { (_, e) ->
        if (e.timeMissing) 0.0 else ((e.endMinutes - e.startMinutes).coerceAtLeast(0) / 60.0)
    }

    if (fullImagePreviewUri != null) {
        ZoomableFullImageDialog(
            uri = fullImagePreviewUri!!,
            onDismiss = { fullImagePreviewUri = null }
        )
    }

    editingIndex?.let { idx ->
        if (idx in entries.indices) {
            QuickFixEntryDialog(
                entry = entries[idx],
                onDismiss = { editingIndex = null },
                onSave = { updated ->
                    entries[idx] = updated
                    editingIndex = null
                }
            )
        }
    }

    if (addingNewEntry) {
        val blankEntry = remember {
            ValidatedEntry(
                dto = ExtractedEntryDto(
                    kind = "class",
                    dayOfWeek = "SUN",
                    startTime = "09:00",
                    endTime = "10:00",
                    subjectName = ""
                ),
                resolvedDayCode = "SUN",
                startMinutes = 9 * 60,
                endMinutes = 10 * 60,
                timeMissing = false,
                isBlocking = false,
                blockingReasons = emptyList(),
                isBiweekly = false,
                hasAlternative = false,
                needsConfirmation = false,
                fieldDisagreements = emptyList(),
                needsReview = false,
                reviewReason = null
            )
        }
        QuickFixEntryDialog(
            entry = blankEntry,
            onDismiss = { addingNewEntry = false },
            onSave = { created ->
                entries.add(created)
                addingNewEntry = false
            }
        )
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Scaffold(
            bottomBar = {
                Surface(tonalElevation = 3.dp) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(14.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        OutlinedButton(onClick = onDismiss) { Text("Cancel") }
                        Button(
                            onClick = {
                                val approved = filteredIndexed.map { it.value }
                                val csv = listOfNotNull(selectedSection, selectedGroup, selectedShift, selectedBatch, selectedStream)
                                    .joinToString(", ")
                                onActivate(routineTitle.ifBlank { "Class Routine" }, csv, approved)
                            },
                            enabled = blockingItems.isEmpty() && filteredIndexed.isNotEmpty(),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text(
                                if (blockingItems.isNotEmpty()) {
                                    "Fix ${blockingItems.size} missing time/day"
                                } else {
                                    "Save & Activate (${filteredIndexed.size})"
                                }
                            )
                        }
                    }
                }
            }
        ) { padding ->
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                item {
                    Text("Review Extracted Routine", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(6.dp))
                    OutlinedTextField(
                        value = routineTitle,
                        onValueChange = { routineTitle = it },
                        label = { Text("Routine Title") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                // Step 1: Which part is yours?
                if (sectionOptions.isNotEmpty() || groupOptions.isNotEmpty() || shiftOptions.isNotEmpty() ||
                    batchOptions.isNotEmpty() || streamOptions.isNotEmpty() || extracted.documentType == "seat_plan"
                ) {
                    item {
                        Card(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text("Step 1 · Which part is yours?", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                if (sectionOptions.isNotEmpty()) {
                                    Text("Section", style = MaterialTheme.typography.labelMedium)
                                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        FilterChip(selected = selectedSection == null, onClick = { selectedSection = null }, label = { Text("All") })
                                        sectionOptions.forEach { sec ->
                                            FilterChip(selected = selectedSection == sec, onClick = { selectedSection = sec }, label = { Text(sec) })
                                        }
                                    }
                                }
                                if (groupOptions.isNotEmpty()) {
                                    Text("Lab Group", style = MaterialTheme.typography.labelMedium)
                                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        FilterChip(selected = selectedGroup == null, onClick = { selectedGroup = null }, label = { Text("All") })
                                        groupOptions.forEach { grp ->
                                            FilterChip(selected = selectedGroup == grp, onClick = { selectedGroup = grp }, label = { Text(grp) })
                                        }
                                    }
                                }
                                if (shiftOptions.isNotEmpty()) {
                                    Text("Shift", style = MaterialTheme.typography.labelMedium)
                                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        FilterChip(selected = selectedShift == null, onClick = { selectedShift = null }, label = { Text("All") })
                                        shiftOptions.forEach { sh ->
                                            FilterChip(selected = selectedShift == sh, onClick = { selectedShift = sh }, label = { Text(sh) })
                                        }
                                    }
                                }
                                if (batchOptions.isNotEmpty()) {
                                    Text("Batch", style = MaterialTheme.typography.labelMedium)
                                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        FilterChip(selected = selectedBatch == null, onClick = { selectedBatch = null }, label = { Text("All") })
                                        batchOptions.forEach { b ->
                                            FilterChip(selected = selectedBatch == b, onClick = { selectedBatch = b }, label = { Text(b) })
                                        }
                                    }
                                }
                                if (streamOptions.isNotEmpty()) {
                                    Text("Stream", style = MaterialTheme.typography.labelMedium)
                                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        FilterChip(selected = selectedStream == null, onClick = { selectedStream = null }, label = { Text("All") })
                                        streamOptions.forEach { st ->
                                            FilterChip(selected = selectedStream == st, onClick = { selectedStream = st }, label = { Text(st) })
                                        }
                                    }
                                }
                                if (extracted.documentType == "seat_plan" || entries.any { !it.dto.rollRange.isNullOrBlank() }) {
                                    OutlinedTextField(
                                        value = rollQuery,
                                        onValueChange = { rollQuery = it },
                                        label = { Text("Your Roll Number (for seat plan filter)") },
                                        singleLine = true,
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                }
                            }
                        }
                    }
                }

                // Weekly summary & sanity check
                item {
                    Card(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                "Summary · ${filteredIndexed.size} classes · ${"%.1f".format(totalWeeklyHours)} hrs/week",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold
                            )
                            val perDay = filteredIndexed.groupBy { it.value.resolvedDayCode ?: it.value.dto.date ?: "Unassigned" }
                                .entries.joinToString(" · ") { "${it.key}: ${it.value.size}" }
                            if (perDay.isNotBlank()) {
                                Text(perDay, style = MaterialTheme.typography.bodySmall)
                            }
                            if (report.warnings.isNotEmpty()) {
                                Text(report.warnings.joinToString("\n"), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                            }
                            OutlinedButton(
                                onClick = { addingNewEntry = true },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(if (banglaDigits) "+ ম্যানুয়ালি ক্লাস যোগ করুন" else "+ Add class manually")
                            }
                        }
                    }
                }

                // Tier 1: Red Blocking (open)
                if (blockingItems.isNotEmpty()) {
                    item {
                        Text(
                            "Missing Info (${blockingItems.size}) — Fix before activating",
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.error,
                            fontWeight = FontWeight.Bold
                        )
                    }
                    itemsIndexed(blockingItems, key = { _, iv -> "block-${iv.index}" }) { _, indexed ->
                        ReviewEntryCard(
                            entry = indexed.value,
                            sourceUris = sourceUris,
                            banglaDigits = banglaDigits,
                            tierColor = MaterialTheme.colorScheme.errorContainer,
                            onEdit = { editingIndex = indexed.index },
                            onDelete = { entries.removeAt(indexed.index) },
                            onPickCandidate = { updated -> entries[indexed.index] = updated },
                            onOpenFullPhoto = { uri -> fullImagePreviewUri = uri }
                        )
                    }
                }

                // Tier 2: Amber Needs Check (open)
                if (amberItems.isNotEmpty()) {
                    item {
                        Text(
                            "Needs Check (${amberItems.size})",
                            style = MaterialTheme.typography.titleMedium,
                            color = Color(0xFFB45309),
                            fontWeight = FontWeight.Bold
                        )
                    }
                    itemsIndexed(amberItems, key = { _, iv -> "amber-${iv.index}" }) { _, indexed ->
                        ReviewEntryCard(
                            entry = indexed.value,
                            sourceUris = sourceUris,
                            banglaDigits = banglaDigits,
                            tierColor = Color(0xFFFEF3C7),
                            onEdit = { editingIndex = indexed.index },
                            onDelete = { entries.removeAt(indexed.index) },
                            onPickCandidate = { updated -> entries[indexed.index] = updated },
                            onOpenFullPhoto = { uri -> fullImagePreviewUri = uri }
                        )
                    }
                }

                // Tier 3: Certain (collapsed + 1-tap Confirm all certain)
                if (certainItems.isNotEmpty()) {
                    item {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            TextButton(onClick = { certainExpanded = !certainExpanded }) {
                                Text("Certain (${certainItems.size}) ${if (certainExpanded) "▲" else "▼"}")
                            }
                            OutlinedButton(onClick = {
                                certainItems.forEach { iv ->
                                    entries[iv.index] = iv.value.copy(needsReview = false, needsConfirmation = false)
                                }
                                certainExpanded = false
                            }) {
                                Text("Confirm all certain")
                            }
                        }
                    }
                    if (certainExpanded) {
                        itemsIndexed(certainItems, key = { _, iv -> "cert-${iv.index}" }) { _, indexed ->
                            ReviewEntryCard(
                                entry = indexed.value,
                                sourceUris = sourceUris,
                                banglaDigits = banglaDigits,
                                tierColor = MaterialTheme.colorScheme.surfaceVariant,
                                onEdit = { editingIndex = indexed.index },
                                onDelete = { entries.removeAt(indexed.index) },
                                onPickCandidate = { updated -> entries[indexed.index] = updated },
                                onOpenFullPhoto = { uri -> fullImagePreviewUri = uri }
                            )
                        }
                    }
                }

                // 7-day reminder preview
                item {
                    SevenDayPreviewCard(entries = filteredIndexed.map { it.value }, banglaDigits = banglaDigits)
                }
            }
        }
    }
}

@Composable
private fun ReviewEntryCard(
    entry: ValidatedEntry,
    sourceUris: List<Uri>,
    banglaDigits: Boolean,
    tierColor: Color,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
    onPickCandidate: (ValidatedEntry) -> Unit,
    onOpenFullPhoto: (Uri) -> Unit
) {
    val pageUri = sourceUris.getOrNull(entry.dto.pageIndex ?: 0) ?: sourceUris.firstOrNull()

    Card(
        colors = CardDefaults.cardColors(containerColor = tierColor),
        shape = RoundedCornerShape(18.dp),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Column(Modifier.weight(1f)) {
                    Text(
                        text = entry.dto.subjectName ?: "Untitled Class",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                    val whenLabel = listOfNotNull(
                        entry.resolvedDayCode ?: entry.dto.date,
                        if (entry.timeMissing) "Time missing" else NotificationRenderer.formatRange(entry.startMinutes, entry.endMinutes, banglaDigits)
                    ).joinToString(" • ")
                    Text(whenLabel, style = MaterialTheme.typography.bodySmall)
                    val meta = listOfNotNull(
                        entry.dto.room?.let { "Room $it" },
                        entry.dto.section,
                        entry.dto.groupTag,
                        entry.dto.rollRange?.let { "Roll $it" }
                    ).joinToString(" · ")
                    if (meta.isNotBlank()) Text(meta, style = MaterialTheme.typography.labelSmall)
                }
            }

            if (!entry.reviewReason.isNullOrBlank()) {
                Text(entry.reviewReason, style = MaterialTheme.typography.bodySmall, color = Color(0xFF92400E))
            }

            // Two-call disagreement quick resolution
            if (entry.fieldDisagreements.isNotEmpty()) {
                entry.fieldDisagreements.forEach { d ->
                    Text(
                        "${d.field}: Read 1 = ${d.read1 ?: "—"} | Read 2 = ${d.read2 ?: "—"}",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = {
                            onPickCandidate(applyDisagreementChoice(entry, d.field, d.read1))
                        }) { Text("Use Read 1 (${d.read1 ?: "—"})") }
                        OutlinedButton(onClick = {
                            onPickCandidate(applyDisagreementChoice(entry, d.field, d.read2))
                        }) { Text("Use Read 2 (${d.read2 ?: "—"})") }
                    }
                }
            }

            // Zoomable box_2d crop preview with full-photo fallback
            if (pageUri != null) {
                if (entry.dto.box2d.size == 4) {
                    Box2dCropBanner(uri = pageUri, box2d = entry.dto.box2d, onOpenFull = { onOpenFullPhoto(pageUri) })
                } else {
                    TextButton(onClick = { onOpenFullPhoto(pageUri) }) { Text("View full source photo") }
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = onEdit) { Text("Edit") }
                TextButton(onClick = onDelete) { Text("Remove") }
            }
        }
    }
}

private fun applyDisagreementChoice(entry: ValidatedEntry, field: String, value: String?): ValidatedEntry {
    val updatedDto = when (field) {
        "dayOfWeek" -> entry.dto.copy(dayOfWeek = value)
        "date" -> entry.dto.copy(date = value)
        "room" -> entry.dto.copy(room = value)
        "subjectCode" -> entry.dto.copy(subjectCode = value)
        "section" -> entry.dto.copy(section = value)
        "groupTag" -> entry.dto.copy(groupTag = value)
        else -> entry.dto
    }
    val nextStart = if (field == "startTime") value?.toIntOrNull() ?: entry.startMinutes else entry.startMinutes
    val nextEnd = if (field == "endTime") value?.toIntOrNull() ?: entry.endMinutes else entry.endMinutes
    val remaining = entry.fieldDisagreements.filterNot { it.field == field }
    return entry.copy(
        dto = updatedDto,
        resolvedDayCode = updatedDto.dayOfWeek,
        startMinutes = nextStart,
        endMinutes = nextEnd,
        fieldDisagreements = remaining,
        needsConfirmation = remaining.isNotEmpty(),
        needsReview = remaining.isNotEmpty() || entry.isBlocking
    )
}

@Composable
private fun Box2dCropBanner(uri: Uri, box2d: List<Int>, onOpenFull: () -> Unit) {
    val context = LocalContext.current
    val cropped by produceState<Bitmap?>(initialValue = null, uri, box2d) {
        value = withContext(Dispatchers.IO) {
            runCatching {
                context.contentResolver.openInputStream(uri)?.use { stream ->
                    val full = BitmapFactory.decodeStream(stream) ?: return@use null
                    val yMin = ((box2d[0] - 25).coerceIn(0, 990) / 1000f * full.height).roundToInt()
                    val xMin = ((box2d[1] - 25).coerceIn(0, 990) / 1000f * full.width).roundToInt()
                    val yMax = ((box2d[2] + 25).coerceIn(10, 1000) / 1000f * full.height).roundToInt()
                    val xMax = ((box2d[3] + 25).coerceIn(10, 1000) / 1000f * full.width).roundToInt()
                    val w = (xMax - xMin).coerceAtLeast(16)
                    val h = (yMax - yMin).coerceAtLeast(16)
                    Bitmap.createBitmap(full, xMin, yMin, w.coerceAtMost(full.width - xMin), h.coerceAtMost(full.height - yMin))
                }
            }.getOrNull()
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        if (cropped != null) {
            Image(
                bitmap = cropped!!.asImageBitmap(),
                contentDescription = "Cropped routine cell from photo",
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 64.dp, max = 140.dp)
                    .clip(RoundedCornerShape(10.dp)),
                contentScale = ContentScale.Fit
            )
        }
        TextButton(onClick = onOpenFull) { Text("View full photo") }
    }
}

@Composable
private fun ZoomableFullImageDialog(uri: Uri, onDismiss: () -> Unit) {
    val context = LocalContext.current
    val bitmap by produceState<Bitmap?>(initialValue = null, uri) {
        value = withContext(Dispatchers.IO) {
            runCatching { context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) } }.getOrNull()
        }
    }
    var scale by remember { mutableFloatStateOf(1f) }
    var offset by remember { mutableStateOf(Offset.Zero) }
    val transformState = rememberTransformableState { zoomChange, panChange, _ ->
        scale = (scale * zoomChange).coerceIn(1f, 4f)
        offset += panChange
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Original Routine Photo (Pinch to zoom)") },
        text = {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(340.dp)
                    .background(Color.Black, RoundedCornerShape(12.dp)),
                contentAlignment = Alignment.Center
            ) {
                if (bitmap != null) {
                    Image(
                        bitmap = bitmap!!.asImageBitmap(),
                        contentDescription = "Full routine image",
                        modifier = Modifier
                            .fillMaxSize()
                            .transformable(state = transformState)
                            .graphicsLayer(
                                scaleX = scale,
                                scaleY = scale,
                                translationX = offset.x,
                                translationY = offset.y
                            ),
                        contentScale = ContentScale.Fit
                    )
                } else {
                    Text("Preview unavailable for PDF/file", color = Color.White)
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("Close") } }
    )
}

@Composable
private fun QuickFixEntryDialog(
    entry: ValidatedEntry,
    onDismiss: () -> Unit,
    onSave: (ValidatedEntry) -> Unit
) {
    var subject by remember { mutableStateOf(entry.dto.subjectName ?: "") }
    var day by remember { mutableStateOf(entry.resolvedDayCode ?: "") }
    var startStr by remember { mutableStateOf(if (entry.timeMissing) "" else "%02d:%02d".format(entry.startMinutes / 60, entry.startMinutes % 60)) }
    var endStr by remember { mutableStateOf(if (entry.timeMissing) "" else "%02d:%02d".format(entry.endMinutes / 60, entry.endMinutes % 60)) }
    var room by remember { mutableStateOf(entry.dto.room ?: "") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Edit Class Details") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = subject, onValueChange = { subject = it }, label = { Text("Course / Subject") }, singleLine = true)
                OutlinedTextField(value = day, onValueChange = { day = it }, label = { Text("Day (SAT/SUN/MON/TUE/WED/THU/FRI)") }, singleLine = true)
                OutlinedTextField(value = startStr, onValueChange = { startStr = it }, label = { Text("Start (e.g. 09:30)") }, singleLine = true)
                OutlinedTextField(value = endStr, onValueChange = { endStr = it }, label = { Text("End (e.g. 10:45)") }, singleLine = true)
                OutlinedTextField(value = room, onValueChange = { room = it }, label = { Text("Room (optional)") }, singleLine = true)
            }
        },
        confirmButton = {
            Button(onClick = {
                val parsedStart = RoutineValidator.parseTimeMinutes(startStr)
                val parsedEnd = RoutineValidator.parseTimeMinutes(endStr) ?: parsedStart?.plus(50)
                val normalizedDay = RoutineValidator.expandDayCodes(day).firstOrNull()
                val timeMissing = parsedStart == null
                val blocking = mutableListOf<String>().apply {
                    if (timeMissing) add("Missing start time")
                    if (normalizedDay == null && entry.dto.date.isNullOrBlank()) add("Missing day or date")
                }
                onSave(
                    entry.copy(
                        dto = entry.dto.copy(
                            subjectName = subject.trim().ifBlank { "Class" },
                            dayOfWeek = normalizedDay,
                            startTime = startStr,
                            endTime = endStr,
                            room = room.trim().ifBlank { null }
                        ),
                        resolvedDayCode = normalizedDay,
                        startMinutes = parsedStart ?: entry.startMinutes,
                        endMinutes = (parsedEnd ?: entry.endMinutes).coerceAtLeast((parsedStart ?: entry.startMinutes) + 20),
                        timeMissing = timeMissing,
                        isBlocking = blocking.isNotEmpty(),
                        blockingReasons = blocking,
                        needsReview = blocking.isNotEmpty(),
                        needsConfirmation = false,
                        reviewReason = blocking.joinToString("; ").ifBlank { null }
                    )
                )
            }) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

@Composable
private fun SevenDayPreviewCard(entries: List<ValidatedEntry>, banglaDigits: Boolean) {
    val today = LocalDate.now()
    Card(shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("Next 7 Days Reminder Preview", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
            for (offset in 0 until 7) {
                val d = today.plusDays(offset.toLong())
                val code = DayCode.fromIsoDay(d.dayOfWeek.value).name
                val iso = d.toString()
                val dayItems = entries.filter {
                    !it.timeMissing && (it.resolvedDayCode == code || it.dto.date == iso)
                }.sortedBy { it.startMinutes }
                if (dayItems.isNotEmpty()) {
                    val dayName = d.dayOfWeek.getDisplayName(TextStyle.SHORT, Locale.getDefault())
                    val line = dayItems.joinToString(", ") {
                        "${it.dto.subjectName ?: "Class"} (${NotificationRenderer.formatRange(it.startMinutes, it.endMinutes, banglaDigits)}${it.dto.room?.let { r -> " · $r" } ?: ""})"
                    }
                    Text("$dayName ($iso): $line", style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
}
