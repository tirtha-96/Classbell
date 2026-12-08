package com.classbell.bd.engine

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.net.Uri
import androidx.exifinterface.media.ExifInterface
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.io.ByteArrayOutputStream
import java.security.MessageDigest

object AnalysisModelConfig {
    // Ordered free-tier multimodal model fallback list (matches shared/routine-config.ts)
    val MODEL_FALLBACK_ORDER = listOf(
        "gemini-4-hydrogen",
        "gemini-3.1-flash-lite"
    )
    const val COOLDOWN_SECONDS = 60L
    const val MAX_IMAGES = 4
    const val MAX_PAYLOAD_BYTES = 12 * 1024 * 1024
    const val MIN_IMAGE_LONG_SIDE_PX = 800
    const val MAX_IMAGE_LONG_SIDE_PX = 3072
    const val MAX_SINGLE_IMAGE_BYTES = 4_000_000
}

@Serializable
data class PeriodLegendDto(
    val periodNumber: Int,
    val startTime: String,
    val endTime: String
)

@Serializable
data class AvailableGroupDto(
    val section: String,
    val groups: List<String> = emptyList()
)

@Serializable
data class CourseCreditDto(
    val courseCode: String? = null,
    val courseTitle: String? = null,
    val creditHours: Double
)

@Serializable
data class RoutineLegendsDto(
    val timeSlots: List<String> = emptyList(),
    val periodMap: List<PeriodLegendDto> = emptyList(),
    val dayCodesUsed: Boolean = false
)

@Serializable
data class VerificationCorrectionDto(
    val entryIndex: Int? = null,
    val field: String? = null,
    val oldValue: String? = null,
    val newValue: String? = null,
    val reason: String = ""
)

@Serializable
data class MissedEntryDto(
    val kind: String = "class",
    val dayOfWeek: String? = null,
    val daysOfWeek: List<String> = emptyList(),
    val date: String? = null,
    val startTime: String? = null,
    val endTime: String? = null,
    val subjectCode: String? = null,
    val subjectName: String? = null,
    val room: String? = null,
    val building: String? = null,
    val section: String? = null,
    val groupTag: String? = null,
    val groupLabel: String? = null,
    val creditHours: Double? = null,
    val isBiweekly: Boolean = false,
    val weekParity: String? = null,
    val pageIndex: Int? = null,
    @SerialName("box_2d") val box2d: List<Int> = emptyList(),
    val sourceText: String? = null,
    val reason: String? = null
)

@Serializable
data class ExtractedEntryDto(
    val kind: String = "class",
    val examType: String? = null,
    val dayOfWeek: String? = null,
    val daysOfWeek: List<String> = emptyList(),
    val date: String? = null,
    val startTime: String? = null,
    val endTime: String? = null,
    val timeMissing: Boolean = false,
    val subjectName: String? = null,
    val subjectCode: String? = null,
    val teacher: String? = null,
    val room: String? = null,
    val building: String? = null,
    val section: String? = null,
    val batch: String? = null,
    val shift: String? = null,
    val stream: String? = null,
    val groupTag: String? = null,
    val groupLabel: String? = null,
    val rollRange: String? = null,
    val seatInfo: String? = null,
    val isAmbiguous: Boolean = false,
    val creditHours: Double? = null,
    val isBiweekly: Boolean = false,
    val weekParity: String? = null,
    val hasAlternative: Boolean = false,
    val alternativeGroup: String? = null,
    val alternativeLabel: String? = null,
    val alternatives: List<String> = emptyList(),
    val periodNumber: Int? = null,
    val pageIndex: Int? = null,
    @SerialName("box_2d") val box2d: List<Int> = emptyList(),
    val confidence: Double = 0.0,
    val needsReview: Boolean = false,
    val reviewReason: String? = null,
    val sourceText: String? = null,
    val verdict: String? = null
)

@Serializable
data class ExtractedRoutineDto(
    val documentType: String = "unknown",
    val institutionType: String? = null,
    val layout: String? = null,
    val perspective: String? = null,
    val title: String? = null,
    val institutionHint: String? = null,
    val workingDaysDetected: List<String> = emptyList(),
    val weekendDaysDetected: List<String> = emptyList(),
    val sectionsDetected: List<String> = emptyList(),
    val batchesDetected: List<String> = emptyList(),
    val shiftsDetected: List<String> = emptyList(),
    val streamsDetected: List<String> = emptyList(),
    val availableGroups: List<AvailableGroupDto> = emptyList(),
    val legends: RoutineLegendsDto? = null,
    val periodLegend: List<PeriodLegendDto> = emptyList(),
    val courseCredits: List<CourseCreditDto> = emptyList(),
    val documentIssues: List<String> = emptyList(),
    val warnings: List<String> = emptyList(),
    val verdict: String? = null,
    val corrections: List<VerificationCorrectionDto> = emptyList(),
    val missedEntries: List<MissedEntryDto> = emptyList(),
    val entries: List<ExtractedEntryDto> = emptyList()
)

sealed class AnalysisOutcome {
    data class Success(
        val extracted: ExtractedRoutineDto,
        val validationReport: ValidationReport,
        val usedOfflineFallback: Boolean = false,
        val offlineMessage: String? = null
    ) : AnalysisOutcome()

    data class PhotoNotClear(
        val reason: String,
        val partialResult: ExtractedRoutineDto? = null,
        val validationReport: ValidationReport? = null
    ) : AnalysisOutcome()

    data class OfflineBanglaNotice(val message: String) : AnalysisOutcome()
}

enum class RoutineTypeHint { AUTO, WEEKLY, EXAM }

interface RoutineAnalyzer {
    suspend fun analyze(
        context: Context,
        imageUris: List<Uri>,
        typeHint: RoutineTypeHint,
        defaultDurationMinutes: Int
    ): AnalysisOutcome
}

data class PreprocessedImage(
    val bytes: ByteArray,
    val mimeType: String = "image/jpeg",
    val sha256: String
)

class ImageTooSmallException(message: String) : IllegalArgumentException(message)

object ImagePreprocessor {
    fun preprocess(
        context: Context,
        uri: Uri,
        maxLongSide: Int = AnalysisModelConfig.MAX_IMAGE_LONG_SIDE_PX,
        jpegQuality: Int = 85
    ): PreprocessedImage {
        val detectedMime = context.contentResolver.getType(uri)?.lowercase()
        val rawBytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            ?: error("Could not read image URI")

        if (detectedMime == "application/pdf") {
            val digest = MessageDigest.getInstance("SHA-256").digest(rawBytes)
            val hashHex = digest.joinToString("") { "%02x".format(it) }
            return PreprocessedImage(bytes = rawBytes, mimeType = "application/pdf", sha256 = hashHex)
        }

        val orientation = context.contentResolver.openInputStream(uri)?.use { stream ->
            ExifInterface(stream).getAttributeInt(
                ExifInterface.TAG_ORIENTATION,
                ExifInterface.ORIENTATION_NORMAL
            )
        } ?: ExifInterface.ORIENTATION_NORMAL

        val original = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size)
            ?: error("Invalid bitmap data")

        val rotated = rotateBitmapIfNeeded(original, orientation)
        val longSide = maxOf(rotated.width, rotated.height)
        if (longSide < AnalysisModelConfig.MIN_IMAGE_LONG_SIDE_PX) {
            if (rotated != original) rotated.recycle()
            original.recycle()
            throw ImageTooSmallException(
                "This image is too small (${rotated.width}x${rotated.height}px). Please upload a clearer photo or full-size screenshot (at least 800px wide)."
            )
        }

        var current = downscaleIfNeeded(rotated, maxLongSide)
        var finalBytes = encodeJpeg(current, jpegQuality)

        if (finalBytes.size > AnalysisModelConfig.MAX_SINGLE_IMAGE_BYTES) {
            finalBytes = encodeJpeg(current, 74)
        }
        if (finalBytes.size > AnalysisModelConfig.MAX_SINGLE_IMAGE_BYTES) {
            val smaller = downscaleIfNeeded(current, 2400)
            if (smaller != current) {
                if (current != rotated) current.recycle()
                current = smaller
            }
            finalBytes = encodeJpeg(current, 68)
        }

        if (current != rotated) current.recycle()
        if (rotated != original) rotated.recycle()
        original.recycle()

        val digest = MessageDigest.getInstance("SHA-256").digest(finalBytes)
        val hashHex = digest.joinToString("") { "%02x".format(it) }
        return PreprocessedImage(bytes = finalBytes, sha256 = hashHex)
    }

    private fun encodeJpeg(bitmap: Bitmap, quality: Int): ByteArray {
        val out = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)
        return out.toByteArray()
    }

    private fun rotateBitmapIfNeeded(bitmap: Bitmap, orientation: Int): Bitmap {
        val degrees = when (orientation) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
            else -> 0f
        }
        if (degrees == 0f) return bitmap
        val matrix = Matrix().apply { postRotate(degrees) }
        return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
    }

    private fun downscaleIfNeeded(bitmap: Bitmap, maxLongSide: Int): Bitmap {
        val longSide = maxOf(bitmap.width, bitmap.height)
        if (longSide <= maxLongSide) return bitmap
        val scale = maxLongSide.toFloat() / longSide.toFloat()
        val w = (bitmap.width * scale).toInt().coerceAtLeast(1)
        val h = (bitmap.height * scale).toInt().coerceAtLeast(1)
        return Bitmap.createScaledBitmap(bitmap, w, h, true)
    }
}
