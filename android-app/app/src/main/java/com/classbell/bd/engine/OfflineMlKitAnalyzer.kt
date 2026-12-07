package com.classbell.bd.engine

import android.content.Context
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlin.coroutines.resume
import kotlin.math.abs

/**
 * On-device ML Kit Text Recognition fallback.
 * Clusters bounding boxes into rows/columns and parses times with Bangla-digit-aware regex.
 * Works for English/Latin-script routines; honestly informs the user when Bangla script needs internet.
 */
class OfflineMlKitAnalyzer : RoutineAnalyzer {
    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    private val timeRangeRegex = Regex("""([0-9০-৯]{1,2}[:.][0-9০-৯]{2})\s*[-–to]+\s*([0-9০-৯]{1,2}[:.][0-9০-৯]{2})""")
    private val dayTokens = mapOf(
        "sat" to "SAT", "sun" to "SUN", "mon" to "MON",
        "tue" to "TUE", "wed" to "WED", "thu" to "THU", "fri" to "FRI"
    )
    private val banglaUnicodeRegex = Regex("""[\u0980-\u09FF]""")

    override suspend fun analyze(
        context: Context,
        imageUris: List<Uri>,
        typeHint: RoutineTypeHint,
        defaultDurationMinutes: Int
    ): AnalysisOutcome = withContext(Dispatchers.Default) {
        val uri = imageUris.firstOrNull()
            ?: return@withContext AnalysisOutcome.PhotoNotClear("No image provided.")

        val visionText = runCatching {
            val image = InputImage.fromFilePath(context, uri)
            suspendCancellableCoroutine { cont ->
                recognizer.process(image)
                    .addOnSuccessListener { result -> cont.resume(result) }
                    .addOnFailureListener { cont.resume(null) }
            }
        }.getOrNull()

        if (visionText == null) {
            return@withContext AnalysisOutcome.PhotoNotClear("Could not read text offline. Check internet or enter classes manually.")
        }

        val fullText = visionText.text
        if (banglaUnicodeRegex.containsMatchIn(fullText)) {
            return@withContext AnalysisOutcome.OfflineBanglaNotice(
                "Bangla routines need internet for the first read. Please connect briefly or add classes manually below."
            )
        }

        // Cluster text lines by vertical center into horizontal rows
        val lines = visionText.textBlocks.flatMap { it.lines }.filter { it.boundingBox != null }
        val rows = mutableListOf<MutableList<com.google.mlkit.vision.text.Text.Line>>()
        for (line in lines.sortedBy { it.boundingBox!!.centerY() }) {
            val cy = line.boundingBox!!.centerY()
            val targetRow = rows.firstOrNull { abs(it.first().boundingBox!!.centerY() - cy) < 28 }
            if (targetRow != null) targetRow.add(line) else rows.add(mutableListOf(line))
        }

        val parsedEntries = mutableListOf<ExtractedEntryDto>()
        var currentDay: String? = null

        for (row in rows) {
            val rowText = row.sortedBy { it.boundingBox!!.left }.joinToString(" ") { it.text }
            val lower = rowText.lowercase()
            dayTokens.entries.firstOrNull { lower.contains(it.key) }?.let { currentDay = it.value }

            val timeMatch = timeRangeRegex.find(rowText)
            if (timeMatch != null) {
                val startNorm = RoutineValidator.normalizeDigits(timeMatch.groupValues[1]).replace(".", ":")
                val endNorm = RoutineValidator.normalizeDigits(timeMatch.groupValues[2]).replace(".", ":")
                val subject = rowText.replace(timeMatch.value, "").trim().ifBlank { "Class Session" }
                parsedEntries.add(
                    ExtractedEntryDto(
                        kind = "class",
                        dayOfWeek = currentDay,
                        startTime = startNorm,
                        endTime = endNorm,
                        subjectName = subject.take(40),
                        confidence = 0.65,
                        needsReview = true,
                        reviewReason = "Parsed offline — verify room and times",
                        sourceText = rowText
                    )
                )
            }
        }

        if (parsedEntries.isEmpty()) {
            return@withContext AnalysisOutcome.PhotoNotClear(
                "Offline scanner could not detect a clear English timetable. Try again online or add classes manually."
            )
        }

        val dto = ExtractedRoutineDto(
            documentType = "weekly_class_routine",
            title = "Offline Scanned Routine",
            warnings = listOf("Read offline via on-device text scanner. Please review every entry."),
            entries = parsedEntries
        )
        val report = RoutineValidator.validate(dto, defaultDurationMinutes)
        AnalysisOutcome.Success(
            extracted = dto,
            validationReport = report,
            usedOfflineFallback = true,
            offlineMessage = "Internet or AI quota unavailable right now — read offline on your phone. Please double-check each entry."
        )
    }
}
