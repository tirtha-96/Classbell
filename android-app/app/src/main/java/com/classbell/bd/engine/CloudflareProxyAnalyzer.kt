package com.classbell.bd.engine

import android.content.Context
import android.net.Uri
import android.util.Base64
import com.classbell.bd.BuildConfig
import com.classbell.bd.data.local.AnalysisCacheEntity
import com.classbell.bd.data.local.ClassBellDao
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlin.random.Random

@Serializable
private data class ProxyImagePayload(
    val mimeType: String,
    val base64: String,
    val pageIndex: Int = 0
)

@Serializable
private data class ProxyAnalyzeRequest(
    val images: List<ProxyImagePayload>,
    val today: String,
    val routineTypeHint: String,
    val previousJson: ExtractedRoutineDto? = null
)

@Serializable
private data class ProxySuccessWrapper(
    val modelUsed: String? = null,
    val partialReview: Boolean = false,
    val result: ExtractedRoutineDto
)

/**
 * Primary RoutineAnalyzer using the zero-key Cloudflare Worker Proxy.
 * Students never configure an API key, and the raw GEMINI_API_KEY never ships in the APK.
 */
class CloudflareProxyAnalyzer(
    private val dao: ClassBellDao,
    private val offlineFallback: OfflineMlKitAnalyzer
) : RoutineAnalyzer {

    private val json = Json { ignoreUnknownKeys = true }
    private val inFlightMutex = Mutex()
    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(120, TimeUnit.SECONDS)
        .build()

    private fun getOrCreateInstallId(context: Context): String {
        val prefs = context.getSharedPreferences("classbell_proxy_prefs", Context.MODE_PRIVATE)
        val existing = prefs.getString("install_id", null)
        if (!existing.isNullOrBlank()) return existing
        val created = UUID.randomUUID().toString()
        prefs.edit().putString("install_id", created).apply()
        return created
    }

    private fun isInCooldown(context: Context): Boolean {
        val prefs = context.getSharedPreferences("classbell_proxy_prefs", Context.MODE_PRIVATE)
        val until = prefs.getLong("proxy_cooldown_until_ms", 0L)
        return System.currentTimeMillis() < until
    }

    private fun markCooldown(context: Context, seconds: Long = AnalysisModelConfig.COOLDOWN_SECONDS) {
        val prefs = context.getSharedPreferences("classbell_proxy_prefs", Context.MODE_PRIVATE)
        val until = System.currentTimeMillis() + seconds.coerceAtLeast(10L) * 1000L
        prefs.edit().putLong("proxy_cooldown_until_ms", until).apply()
    }

    override suspend fun analyze(
        context: Context,
        imageUris: List<Uri>,
        typeHint: RoutineTypeHint,
        defaultDurationMinutes: Int
    ): AnalysisOutcome = withContext(Dispatchers.IO) {
        if (!inFlightMutex.tryLock()) {
            return@withContext AnalysisOutcome.PhotoNotClear(
                reason = "Another routine analysis is already running. Please wait a few seconds."
            )
        }
        try {
            val limitedUris = imageUris.take(AnalysisModelConfig.MAX_IMAGES)
            if (limitedUris.isEmpty()) {
                return@withContext AnalysisOutcome.PhotoNotClear("No routine image or PDF selected.")
            }

            val processed = try {
                limitedUris.map { ImagePreprocessor.preprocess(context, it) }
            } catch (tooSmall: ImageTooSmallException) {
                return@withContext AnalysisOutcome.PhotoNotClear(
                    reason = tooSmall.message ?: "This image is too small or blurry. Please upload a clearer photo."
                )
            } catch (t: Throwable) {
                return@withContext AnalysisOutcome.PhotoNotClear(
                    reason = t.message ?: "Could not open the selected file."
                )
            }

            val totalBytes = processed.sumOf { it.bytes.size }
            if (totalBytes > AnalysisModelConfig.MAX_PAYLOAD_BYTES) {
                return@withContext AnalysisOutcome.PhotoNotClear(
                    reason = "Selected files exceed the 12 MB total limit. Try fewer pages or a smaller PDF."
                )
            }

            val combinedHash = processed.joinToString("-") { it.sha256 } + "|${typeHint.name}"

            // Return cached extraction immediately so retries never waste quota
            dao.getCachedAnalysis(combinedHash)?.let { cached ->
                runCatching {
                    val dto = json.decodeFromString<ExtractedRoutineDto>(cached.responseJson)
                    val report = RoutineValidator.validate(dto, defaultDurationMinutes)
                    if (report.isPhotoUnclear) {
                        return@withContext AnalysisOutcome.PhotoNotClear(
                            reason = "Some fields could not be read clearly.",
                            partialResult = dto,
                            validationReport = report
                        )
                    }
                    return@withContext AnalysisOutcome.Success(dto, report)
                }
            }

            val proxyUrl = BuildConfig.PROXY_BASE_URL.trimEnd('/')
            if (proxyUrl.isBlank() || proxyUrl.contains("example.workers.dev") || isInCooldown(context)) {
                return@withContext offlineFallback.analyze(context, limitedUris, typeHint, defaultDurationMinutes)
            }

            val installId = getOrCreateInstallId(context)
            val imagePayloads = processed.mapIndexed { idx, img ->
                ProxyImagePayload(
                    mimeType = img.mimeType,
                    base64 = Base64.encodeToString(img.bytes, Base64.NO_WRAP),
                    pageIndex = idx
                )
            }
            val today = LocalDate.now().toString()

            // Call 1: Extraction
            val firstResult = callProxyWithBackoff(
                context = context,
                installId = installId,
                endpoint = "$proxyUrl/v1/analyze-routine",
                payload = ProxyAnalyzeRequest(
                    images = imagePayloads,
                    today = today,
                    routineTypeHint = typeHint.name.lowercase()
                )
            ) ?: return@withContext offlineFallback.analyze(context, limitedUris, typeHint, defaultDurationMinutes)

            var currentDto = firstResult
            var report = RoutineValidator.validate(currentDto, defaultDurationMinutes)

            // Call 2 (maximum 2 model calls per upload): Verification pass on warning/exam/seat_plan/15+/low-confidence/multi-page
            if (report.hasIssuesRequiringVerification || limitedUris.size > 1) {
                val verified = callProxyWithBackoff(
                    context = context,
                    installId = installId,
                    endpoint = "$proxyUrl/v1/verify-routine",
                    payload = ProxyAnalyzeRequest(
                        images = imagePayloads,
                        today = today,
                        routineTypeHint = typeHint.name.lowercase(),
                        previousJson = currentDto
                    )
                )
                if (verified != null && (verified.entries.isNotEmpty() || verified.missedEntries.isNotEmpty())) {
                    val correctedVerified = RoutineValidator.applyVerificationCorrections(verified)
                    val report2 = RoutineValidator.validate(correctedVerified, defaultDurationMinutes)
                    val diffed = RoutineValidator.diffExtractionCalls(report.entries, report2.entries, correctedVerified.missedEntries)
                    currentDto = correctedVerified.copy(
                        institutionType = correctedVerified.institutionType ?: currentDto.institutionType,
                        layout = correctedVerified.layout ?: currentDto.layout,
                        perspective = correctedVerified.perspective ?: currentDto.perspective,
                        sectionsDetected = if (correctedVerified.sectionsDetected.isNotEmpty()) correctedVerified.sectionsDetected else currentDto.sectionsDetected
                    )
                    report = report.copy(
                        entries = diffed,
                        flaggedCount = diffed.count { it.needsReview || it.needsConfirmation },
                        blockingCount = diffed.count { it.isBlocking }
                    )
                }
            }

            dao.putCachedAnalysis(
                AnalysisCacheEntity(
                    imageHash = combinedHash,
                    responseJson = json.encodeToString(currentDto),
                    cachedAt = System.currentTimeMillis()
                )
            )

            if (report.isPhotoUnclear) {
                AnalysisOutcome.PhotoNotClear(
                    reason = "Most entries could not be read clearly or no routine table was found.",
                    partialResult = currentDto,
                    validationReport = report
                )
            } else {
                AnalysisOutcome.Success(currentDto, report)
            }
        } finally {
            inFlightMutex.unlock()
        }
    }

    private suspend fun callProxyWithBackoff(
        context: Context,
        installId: String,
        endpoint: String,
        payload: ProxyAnalyzeRequest
    ): ExtractedRoutineDto? {
        val mediaType = "application/json; charset=utf-8".toMediaType()
        val bodyStr = json.encodeToString(payload)

        for (attempt in 0 until 3) {
            val request = Request.Builder()
                .url(endpoint)
                .addHeader("Content-Type", "application/json")
                .addHeader("X-App-Secret", BuildConfig.APP_SECRET)
                .addHeader("X-Install-Id", installId)
                .post(bodyStr.toRequestBody(mediaType))
                .build()

            val response = runCatching { client.newCall(request).execute() }.getOrNull() ?: return null
            response.use { res ->
                if (res.isSuccessful) {
                    val raw = res.body?.string() ?: return null
                    return runCatching {
                        val decoded = json.decodeFromString<ProxySuccessWrapper>(raw)
                        if (!decoded.partialReview) decoded.result
                        else decoded.result.copy(
                            warnings = (decoded.result.warnings + "Partial extraction recovered by splitting the routine. Please review every entry and check for missed rows.").distinct()
                        )
                    }.getOrNull()
                }
                if (res.code == 429 || res.code in 502..504) {
                    val retryAfter = res.header("Retry-After")?.toLongOrNull()
                    if (attempt == 2) {
                        markCooldown(context, retryAfter ?: AnalysisModelConfig.COOLDOWN_SECONDS)
                        return null
                    }
                    val jitter = Random.nextLong(90L, 360L)
                    val waitMs = ((retryAfter?.times(1000L)) ?: (750L * (1 shl attempt))) + jitter
                    delay(waitMs.coerceAtMost(8000L))
                } else {
                    return null
                }
            }
        }
        return null
    }
}
