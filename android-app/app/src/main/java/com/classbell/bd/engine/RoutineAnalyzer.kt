package com.classbell.bd.engine

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.net.Uri
import androidx.exifinterface.media.ExifInterface
import kotlinx.serialization.Serializable
import java.io.ByteArrayOutputStream
import java.security.MessageDigest

object AnalysisModelConfig {
    // Ordered free-tier multimodal model fallback list (single source of truth)
    val MODEL_FALLBACK_ORDER = listOf(
        "gemini-4-hydrogen",
        "gemini-3.1-flash-lite"
    )
}

@Serializable
data class ExtractedEntryDto(
    val kind: String = "class",
    val dayOfWeek: String? = null,
    val date: String? = null,
    val startTime: String? = null,
    val endTime: String? = null,
    val subjectName: String? = null,
    val subjectCode: String? = null,
    val teacher: String? = null,
    val room: String? = null,
    val building: String? = null,
    val section: String? = null,
    val periodNumber: Int? = null,
    val confidence: Double = 0.0,
    val needsReview: Boolean = true,
    val reviewReason: String? = null,
    val sourceText: String? = null
)

@Serializable
data class ExtractedRoutineDto(
    val documentType: String = "unknown",
    val title: String? = null,
    val institutionHint: String? = null,
    val weekendDaysDetected: List<String> = emptyList(),
    val sectionsDetected: List<String> = emptyList(),
    val warnings: List<String> = emptyList(),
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

object ImagePreprocessor {
    fun preprocess(context: Context, uri: Uri, maxLongSide: Int = 2048, jpegQuality: Int = 85): PreprocessedImage {
        val rawBytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            ?: error("Could not read image URI")

        val orientation = context.contentResolver.openInputStream(uri)?.use { stream ->
            ExifInterface(stream).getAttributeInt(
                ExifInterface.TAG_ORIENTATION,
                ExifInterface.ORIENTATION_NORMAL
            )
        } ?: ExifInterface.ORIENTATION_NORMAL

        val original = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size)
            ?: error("Invalid bitmap data")

        val rotated = rotateBitmapIfNeeded(original, orientation)
        val scaled = downscaleIfNeeded(rotated, maxLongSide)

        val out = ByteArrayOutputStream()
        scaled.compress(Bitmap.CompressFormat.JPEG, jpegQuality, out)
        val finalBytes = out.toByteArray()

        if (scaled != rotated) scaled.recycle()
        if (rotated != original) rotated.recycle()
        original.recycle()

        val digest = MessageDigest.getInstance("SHA-256").digest(finalBytes)
        val hashHex = digest.joinToString("") { "%02x".format(it) }
        return PreprocessedImage(bytes = finalBytes, sha256 = hashHex)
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
