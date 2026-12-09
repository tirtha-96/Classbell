package com.classbell.bd.data.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import com.classbell.bd.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

@Serializable
data class ReleaseManifest(
    val versionCode: Int,
    val versionName: String,
    val changelog: String = "",
    val apkUrl: String,
    val sha256: String
)

sealed interface UpdateCheckResult {
    data class UpdateAvailable(val manifest: ReleaseManifest) : UpdateCheckResult
    data class UpToDate(val currentVersionName: String, val currentVersionCode: Int) : UpdateCheckResult
    data class Error(val message: String) : UpdateCheckResult
}

sealed interface UpdateDownloadResult {
    data class ReadyToInstall(val apkFile: File, val verifiedSha256: String) : UpdateDownloadResult
    data class VerificationFailed(val expected: String, val actual: String) : UpdateDownloadResult
    data class Error(val message: String) : UpdateDownloadResult
}

object UpdateChecker {
    private val json = Json { ignoreUnknownKeys = true }
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .build()

    fun isUpdateNewer(manifest: ReleaseManifest, currentVersionCode: Int = BuildConfig.VERSION_CODE): Boolean {
        return manifest.versionCode > currentVersionCode
    }

    fun sha256Hex(bytes: ByteArray): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
        return digest.joinToString("") { "%02x".format(it) }
    }

    fun verifySha256(file: File, expectedHex: String): Pair<Boolean, String> {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buf = ByteArray(8192)
            while (true) {
                val read = input.read(buf)
                if (read <= 0) break
                digest.update(buf, 0, read)
            }
        }
        val actual = digest.digest().joinToString("") { "%02x".format(it) }
        return actual.equals(expectedHex.trim(), ignoreCase = true) to actual
    }

    suspend fun checkForUpdate(
        manifestUrl: String = BuildConfig.LATEST_RELEASE_JSON_URL
    ): UpdateCheckResult = withContext(Dispatchers.IO) {
        if (manifestUrl.isBlank() || manifestUrl.contains("<your-username>")) {
            return@withContext UpdateCheckResult.Error("Update feed URL is not configured in this build.")
        }
        runCatching {
            val req = Request.Builder().url(manifestUrl).get().build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    return@withContext UpdateCheckResult.Error("Update server returned HTTP ${resp.code}.")
                }
                val raw = resp.body?.string().orEmpty()
                val manifest = json.decodeFromString(ReleaseManifest.serializer(), raw)
                if (isUpdateNewer(manifest)) {
                    UpdateCheckResult.UpdateAvailable(manifest)
                } else {
                    UpdateCheckResult.UpToDate(BuildConfig.VERSION_NAME, BuildConfig.VERSION_CODE)
                }
            }
        }.getOrElse { err ->
            UpdateCheckResult.Error(err.message ?: "Could not check for updates.")
        }
    }

    suspend fun downloadAndVerifyApk(
        context: Context,
        manifest: ReleaseManifest
    ): UpdateDownloadResult = withContext(Dispatchers.IO) {
        if (!manifest.apkUrl.startsWith("https://")) {
            return@withContext UpdateDownloadResult.Error("Refusing non-HTTPS APK download URL.")
        }
        if (manifest.sha256.trim().length != 64) {
            return@withContext UpdateDownloadResult.Error("Release manifest is missing a valid SHA-256 checksum.")
        }
        runCatching {
            val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
            val outFile = File(updatesDir, "ClassBell-${manifest.versionName}.apk")
            val req = Request.Builder().url(manifest.apkUrl).get().build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    return@withContext UpdateDownloadResult.Error("APK download failed (HTTP ${resp.code}).")
                }
                val body = resp.body ?: return@withContext UpdateDownloadResult.Error("Empty download body.")
                outFile.outputStream().use { out ->
                    body.byteStream().copyTo(out)
                }
            }
            val (ok, actual) = verifySha256(outFile, manifest.sha256)
            if (!ok) {
                outFile.delete()
                UpdateDownloadResult.VerificationFailed(manifest.sha256.trim().lowercase(), actual)
            } else {
                UpdateDownloadResult.ReadyToInstall(outFile, actual)
            }
        }.getOrElse { err ->
            UpdateDownloadResult.Error(err.message ?: "APK download failed.")
        }
    }

    fun launchVerifiedApkOrBrowser(context: Context, apkFile: File, fallbackUrl: String) {
        runCatching {
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", apkFile)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
        }.onFailure {
            val browserIntent = Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUrl)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(browserIntent)
        }
    }
}
