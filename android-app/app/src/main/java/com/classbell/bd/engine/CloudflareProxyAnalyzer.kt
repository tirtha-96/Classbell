package com.classbell.bd.engine

import android.content.Context
import android.net.Uri
import android.util.Base64
import com.classbell.bd.BuildConfig
import com.classbell.bd.data.local.AnalysisCacheEntity
import com.classbell.bd.data.local.ClassBellDao
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.time.LocalDate
import java.util.concurrent.TimeUnit

@Serializable
private data class ProxyImagePayload(
    val mimeType: String,
    val base64: String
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
    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .build()

    override suspend fun analyze(
        context: Context,
        imageUris: List<Uri>,
        typeHint: RoutineTypeHint,
        defaultDurationMinutes: Int
    ): AnalysisOutcome = withContext(Dispatchers.IO) {
        val processed = imageUris.take(4).map { ImagePreprocessor.preprocess(context, it) }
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
        if (proxyUrl.isBlank() || proxyUrl.contains("example.workers.dev")) {
            return@withContext offlineFallback.analyze(context, imageUris, typeHint, defaultDurationMinutes)
        }

        val imagePayloads = processed.map {
            ProxyImagePayload(
                mimeType = it.mimeType,
                base64 = Base64.encodeToString(it.bytes, Base64.NO_WRAP)
            )
        }
        val today = LocalDate.now().toString()

        // Call 1: Extraction
        val firstResult = callProxyWithBackoff(
            endpoint = "$proxyUrl/v1/analyze-routine",
            payload = ProxyAnalyzeRequest(
                images = imagePayloads,
                today = today,
                routineTypeHint = typeHint.name.lowercase()
            )
        )

        if (firstResult == null) {
            return@withContext offlineFallback.analyze(context, imageUris, typeHint, defaultDurationMinutes)
        }

        var currentDto = firstResult
        var report = RoutineValidator.validate(currentDto, defaultDurationMinutes)

        // Call 2 (maximum 2 model calls per upload): Verification pass if validation found issues
        if (report.hasIssuesRequiringVerification && currentDto.entries.isNotEmpty()) {
            val verified = callProxyWithBackoff(
                endpoint = "$proxyUrl/v1/verify-routine",
                payload = ProxyAnalyzeRequest(
                    images = imagePayloads,
                    today = today,
                    routineTypeHint = typeHint.name.lowercase(),
                    previousJson = currentDto
                )
            )
            if (verified != null) {
                currentDto = verified
                report = RoutineValidator.validate(currentDto, defaultDurationMinutes)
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
                reason = "More than 25% of entries need checking or no routine table was found.",
                partialResult = currentDto,
                validationReport = report
            )
        } else {
            AnalysisOutcome.Success(currentDto, report)
        }
    }

    private suspend fun callProxyWithBackoff(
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
                .post(bodyStr.toRequestBody(mediaType))
                .build()

            val response = runCatching { client.newCall(request).execute() }.getOrNull() ?: return null
            response.use { res ->
                if (res.isSuccessful) {
                    val raw = res.body?.string() ?: return null
                    return runCatching { json.decodeFromString<ProxySuccessWrapper>(raw).result }.getOrNull()
                }
                if (res.code == 429) {
                    delay(700L * (1 shl attempt))
                } else {
                    return null
                }
            }
        }
        return null
    }
}
