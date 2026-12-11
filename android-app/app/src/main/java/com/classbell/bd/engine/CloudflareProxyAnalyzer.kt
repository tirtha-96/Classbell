package com.classbell.bd.engine

import android.content.Context
import android.net.Uri
import android.util.Base64
import com.classbell.bd.BuildConfig
import com.classbell.bd.R
import com.classbell.bd.data.local.AnalysisCacheEntity
import com.classbell.bd.data.local.ClassBellDao
import com.classbell.bd.data.settings.SecureApiKeyStore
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
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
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
    val verifyAllowed: Boolean = true,
    val result: ExtractedRoutineDto
)

private data class DirectCallResult(
    val dto: ExtractedRoutineDto? = null,
    val errorCode: String? = null,
    val errorStatus: Int = 0
)

private data class ProxyCallResult(
    val wrapper: ProxySuccessWrapper? = null,
    val errorCode: String? = null,
    val errorStatus: Int = 0
)

/**
 * Primary RoutineAnalyzer using the zero-key Cloudflare Worker Proxy,
 * or calling Google Gemini directly when the user has configured an optional BYOK API key.
 * User keys are never forwarded to the Cloudflare Worker proxy.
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

    internal fun localizedErrorForCode(context: Context, code: String?): String {
        return when (code?.uppercase()) {
            "DAILY_CAP_REACHED" -> context.getString(R.string.scan_error_daily_cap_reached)
            "QUOTA_EXHAUSTED" -> context.getString(R.string.scan_error_quota_exhausted)
            "AI_DISABLED" -> context.getString(R.string.scan_error_ai_disabled)
            "AI_UNAVAILABLE" -> context.getString(R.string.scan_error_ai_unavailable)
            "RATE_LIMITED" -> context.getString(R.string.scan_error_rate_limited)
            "INVALID_USER_KEY" -> context.getString(R.string.scan_error_invalid_user_key)
            "NETWORK_OFFLINE" -> context.getString(R.string.scan_error_network_offline)
            else -> context.getString(R.string.scan_error_ai_unavailable)
        }
    }

    override suspend fun analyze(
        context: Context,
        imageUris: List<Uri>,
        typeHint: RoutineTypeHint,
        defaultDurationMinutes: Int,
        allowSmallImages: Boolean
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
            } catch (t: Throwable) {
                return@withContext AnalysisOutcome.PhotoNotClear(
                    reason = t.message ?: "Could not open the selected file."
                )
            }

            if (!allowSmallImages) {
                val small = processed.firstOrNull { it.isSmall }
                if (small != null) {
                    return@withContext AnalysisOutcome.SmallImageWarning(
                        widthPx = small.widthPx,
                        heightPx = small.heightPx
                    )
                }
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

            val imagePayloads = processed.mapIndexed { idx, img ->
                ProxyImagePayload(
                    mimeType = img.mimeType,
                    base64 = Base64.encodeToString(img.bytes, Base64.NO_WRAP),
                    pageIndex = idx
                )
            }
            val today = LocalDate.now().toString()

            // Optional BYOK path: calls Google Gemini directly, never sending the user key to the Worker proxy
            val userApiKey = SecureApiKeyStore.getApiKey(context)
            if (!userApiKey.isNullOrBlank()) {
                return@withContext analyzeDirectlyWithUserKey(
                    context = context,
                    apiKey = userApiKey,
                    imagePayloads = imagePayloads,
                    typeHint = typeHint,
                    today = today,
                    combinedHash = combinedHash,
                    defaultDurationMinutes = defaultDurationMinutes
                )
            }

            val proxyUrl = BuildConfig.PROXY_BASE_URL.trimEnd('/')
            if (proxyUrl.isBlank() || proxyUrl.contains("example.workers.dev") || isInCooldown(context)) {
                return@withContext offlineFallback.analyze(context, limitedUris, typeHint, defaultDurationMinutes)
            }

            val installId = getOrCreateInstallId(context)

            // Call 1: Extraction
            val firstCall = callProxyWithBackoff(
                context = context,
                installId = installId,
                endpoint = "$proxyUrl/v1/analyze-routine",
                payload = ProxyAnalyzeRequest(
                    images = imagePayloads,
                    today = today,
                    routineTypeHint = typeHint.name.lowercase()
                )
            )
            val firstWrapper = firstCall.wrapper
            if (firstWrapper == null) {
                val errCode = firstCall.errorCode
                if (errCode == "DAILY_CAP_REACHED" ||
                    errCode == "QUOTA_EXHAUSTED" ||
                    errCode == "AI_DISABLED" ||
                    errCode == "RATE_LIMITED" ||
                    errCode == "INVALID_USER_KEY"
                ) {
                    return@withContext AnalysisOutcome.PhotoNotClear(
                        reason = localizedErrorForCode(context, errCode)
                    )
                }
                val fallback = offlineFallback.analyze(context, limitedUris, typeHint, defaultDurationMinutes)
                return@withContext if (fallback is AnalysisOutcome.Success) {
                    fallback
                } else {
                    AnalysisOutcome.PhotoNotClear(
                        reason = localizedErrorForCode(context, errCode ?: "AI_UNAVAILABLE")
                    )
                }
            }

            var currentDto = firstWrapper.result
            var report = RoutineValidator.validate(currentDto, defaultDurationMinutes)

            // Call 2 (maximum 2 model calls per upload): Verification pass on warning/exam/seat_plan/low-confidence/multi-page when quota policy permits
            if (firstWrapper.verifyAllowed && (report.hasIssuesRequiringVerification || limitedUris.size > 1)) {
                val verifiedCall = callProxyWithBackoff(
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
                val verified = verifiedCall.wrapper?.result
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

    private suspend fun analyzeDirectlyWithUserKey(
        context: Context,
        apiKey: String,
        imagePayloads: List<ProxyImagePayload>,
        typeHint: RoutineTypeHint,
        today: String,
        combinedHash: String,
        defaultDurationMinutes: Int
    ): AnalysisOutcome {
        val specJson = runCatching {
            context.assets.open("routine-config.json").bufferedReader().use { JSONObject(it.readText()) }
        }.getOrNull() ?: return AnalysisOutcome.PhotoNotClear("Could not read bundled routine configuration.")

        val modelConfig = specJson.optJSONObject("modelConfig")
        val roles = modelConfig?.optJSONObject("roles")
        val call1Model = roles?.optString("call1", AnalysisModelConfig.MODEL_FALLBACK_ORDER.first())
            ?: AnalysisModelConfig.MODEL_FALLBACK_ORDER.first()
        val call2Model = roles?.optString("call2", AnalysisModelConfig.MODEL_FALLBACK_ORDER.last())
            ?: AnalysisModelConfig.MODEL_FALLBACK_ORDER.last()
        val extractionPrompt = specJson.optString("extractionPrompt").replace("{TODAY}", today)
        val verificationPrompt = specJson.optString("verificationPrompt").replace("{TODAY}", today)
        val responseSchema = specJson.optJSONObject("responseSchema")

        val hintInstruction = if (typeHint != RoutineTypeHint.AUTO) {
            "Today is $today. User indicated this is a ${if (typeHint == RoutineTypeHint.EXAM) "exam routine" else "weekly class routine"}. Extract every entry following the schema."
        } else {
            "Today is $today. Extract every class, lab, exam, or seat-plan session from the attached routine page(s) following the schema."
        }

        val call1 = callGeminiDirect(
            apiKey = apiKey,
            modelId = call1Model,
            systemInstruction = extractionPrompt,
            imagePayloads = imagePayloads,
            trailingPrompt = hintInstruction,
            responseSchema = responseSchema,
            thinkingLow = true
        )
        if (call1.dto == null) {
            return AnalysisOutcome.PhotoNotClear(
                reason = localizedErrorForCode(context, call1.errorCode)
            )
        }

        var currentDto = call1.dto
        var report = RoutineValidator.validate(currentDto, defaultDurationMinutes)

        if (report.hasIssuesRequiringVerification || imagePayloads.size > 1) {
            val call2 = callGeminiDirect(
                apiKey = apiKey,
                modelId = call2Model,
                systemInstruction = verificationPrompt,
                imagePayloads = imagePayloads,
                trailingPrompt = "Today is $today. Call-1 extracted JSON to verify independently:\n${json.encodeToString(currentDto)}",
                responseSchema = responseSchema,
                thinkingLow = false
            )
            val verified = call2.dto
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

        return if (report.isPhotoUnclear) {
            AnalysisOutcome.PhotoNotClear(
                reason = "Most entries could not be read clearly or no routine table was found.",
                partialResult = currentDto,
                validationReport = report
            )
        } else {
            AnalysisOutcome.Success(currentDto, report)
        }
    }

    private fun callGeminiDirect(
        apiKey: String,
        modelId: String,
        systemInstruction: String,
        imagePayloads: List<ProxyImagePayload>,
        trailingPrompt: String,
        responseSchema: JSONObject?,
        thinkingLow: Boolean
    ): DirectCallResult {
        val parts = JSONArray()
        imagePayloads.forEachIndexed { idx, img ->
            if (imagePayloads.size > 1) {
                parts.put(JSONObject().put("text", "Page ${idx + 1} of ${imagePayloads.size} (pageIndex=$idx):"))
            }
            parts.put(
                JSONObject().put(
                    "inlineData",
                    JSONObject()
                        .put("mimeType", img.mimeType)
                        .put("data", img.base64)
                )
            )
        }
        parts.put(JSONObject().put("text", trailingPrompt))

        val generationConfig = JSONObject()
            .put("responseMimeType", "application/json")
            .put("maxOutputTokens", 8192)
        if (responseSchema != null) {
            generationConfig.put("responseSchema", responseSchema)
        }
        if (thinkingLow) {
            generationConfig.put("thinkingConfig", JSONObject().put("thinkingLevel", "LOW"))
        }

        val payload = JSONObject()
            .put("systemInstruction", JSONObject().put("parts", JSONArray().put(JSONObject().put("text", systemInstruction))))
            .put("contents", JSONArray().put(JSONObject().put("parts", parts)))
            .put("generationConfig", generationConfig)

        val request = Request.Builder()
            .url("https://generativelanguage.googleapis.com/v1beta/models/$modelId:generateContent")
            .addHeader("Content-Type", "application/json")
            .addHeader("x-goog-api-key", apiKey)
            .post(payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()

        val response = try {
            client.newCall(request).execute()
        } catch (_: IOException) {
            return DirectCallResult(errorCode = "NETWORK_OFFLINE", errorStatus = 0)
        } catch (_: Throwable) {
            return DirectCallResult(errorCode = "AI_UNAVAILABLE", errorStatus = 503)
        }

        return response.use { res ->
            if (!res.isSuccessful) {
                val mappedCode = when (res.code) {
                    401, 403 -> "INVALID_USER_KEY"
                    429 -> "QUOTA_EXHAUSTED"
                    else -> "AI_UNAVAILABLE"
                }
                return@use DirectCallResult(errorCode = mappedCode, errorStatus = res.code)
            }
            val raw = res.body?.string() ?: return@use DirectCallResult(errorCode = "AI_UNAVAILABLE", errorStatus = 502)
            val parsedDto = runCatching {
                val root = JSONObject(raw)
                val text = root.optJSONArray("candidates")
                    ?.optJSONObject(0)
                    ?.optJSONObject("content")
                    ?.optJSONArray("parts")
                    ?.optJSONObject(0)
                    ?.optString("text", "")
                    .orEmpty()
                val cleaned = text.trim()
                    .removePrefix("```json")
                    .removePrefix("```")
                    .removeSuffix("```")
                    .trim()
                json.decodeFromString<ExtractedRoutineDto>(cleaned)
            }.getOrNull()
            if (parsedDto != null) DirectCallResult(dto = parsedDto)
            else DirectCallResult(errorCode = "AI_UNAVAILABLE", errorStatus = 502)
        }
    }

    private fun extractErrorCode(rawBody: String?, statusCode: Int): String {
        val parsedCode = runCatching {
            if (rawBody.isNullOrBlank()) null
            else JSONObject(rawBody).optString("code", "").trim().takeIf { it.isNotEmpty() }
        }.getOrNull()
        if (parsedCode != null) return parsedCode
        return when (statusCode) {
            429 -> "RATE_LIMITED"
            503 -> "AI_UNAVAILABLE"
            401, 403 -> "AI_UNAVAILABLE"
            else -> "AI_UNAVAILABLE"
        }
    }

    private suspend fun callProxyWithBackoff(
        context: Context,
        installId: String,
        endpoint: String,
        payload: ProxyAnalyzeRequest
    ): ProxyCallResult {
        val mediaType = "application/json; charset=utf-8".toMediaType()
        val bodyStr = json.encodeToString(payload)
        var lastErrorCode = "AI_UNAVAILABLE"
        var lastStatus = 503

        for (attempt in 0 until 3) {
            val request = Request.Builder()
                .url(endpoint)
                .addHeader("Content-Type", "application/json")
                .addHeader("X-App-Secret", BuildConfig.APP_SECRET)
                .addHeader("X-Install-Id", installId)
                .post(bodyStr.toRequestBody(mediaType))
                .build()

            val response = try {
                client.newCall(request).execute()
            } catch (_: IOException) {
                return ProxyCallResult(errorCode = "NETWORK_OFFLINE", errorStatus = 0)
            } catch (_: Throwable) {
                return ProxyCallResult(errorCode = "AI_UNAVAILABLE", errorStatus = 503)
            }

            response.use { res ->
                val raw = res.body?.string()
                if (res.isSuccessful) {
                    if (raw.isNullOrBlank()) {
                        return ProxyCallResult(errorCode = "AI_UNAVAILABLE", errorStatus = 502)
                    }
                    val decoded = runCatching {
                        val parsed = json.decodeFromString<ProxySuccessWrapper>(raw)
                        if (!parsed.partialReview) parsed
                        else parsed.copy(
                            result = parsed.result.copy(
                                warnings = (parsed.result.warnings + "Partial extraction recovered by splitting the routine. Please review every entry and check for missed rows.").distinct()
                            )
                        )
                    }.getOrNull()
                    return if (decoded != null) {
                        ProxyCallResult(wrapper = decoded)
                    } else {
                        ProxyCallResult(errorCode = "AI_UNAVAILABLE", errorStatus = 502)
                    }
                }

                lastStatus = res.code
                lastErrorCode = extractErrorCode(raw, res.code)
                val nonRetryable = lastErrorCode == "DAILY_CAP_REACHED" ||
                    lastErrorCode == "QUOTA_EXHAUSTED" ||
                    lastErrorCode == "AI_DISABLED" ||
                    lastErrorCode == "INVALID_USER_KEY"
                if (nonRetryable) {
                    return ProxyCallResult(errorCode = lastErrorCode, errorStatus = lastStatus)
                }

                if (res.code == 429 || res.code in 502..504) {
                    val retryAfter = res.header("Retry-After")?.toLongOrNull()
                    if (attempt == 2) {
                        markCooldown(context, retryAfter ?: AnalysisModelConfig.COOLDOWN_SECONDS)
                        return ProxyCallResult(errorCode = lastErrorCode, errorStatus = lastStatus)
                    }
                    val jitter = Random.nextLong(90L, 360L)
                    val waitMs = ((retryAfter?.times(1000L)) ?: (750L * (1 shl attempt))) + jitter
                    delay(waitMs.coerceAtMost(8000L))
                } else {
                    return ProxyCallResult(errorCode = lastErrorCode, errorStatus = lastStatus)
                }
            }
        }
        return ProxyCallResult(errorCode = lastErrorCode, errorStatus = lastStatus)
    }
}
