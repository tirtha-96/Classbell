package com.classbell.bd.data.settings

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.security.KeyStore
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

sealed class KeyTestResult {
    data class Valid(val statusCode: Int) : KeyTestResult()
    data class InvalidKey(val statusCode: Int) : KeyTestResult()
    data class QuotaExhausted(val statusCode: Int) : KeyTestResult()
    data class NetworkError(val message: String) : KeyTestResult()
}

/**
 * Stores the optional user-provided Gemini API key on-device only,
 * encrypted using Android Keystore AES/GCM/NoPadding.
 * Completely excluded from cloud proxies, routine JSON shares, QR links, and backups.
 */
object SecureApiKeyStore {
    private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
    private const val KEY_ALIAS = "classbell_user_gemini_byok_alias"
    private const val PREFS_NAME = "classbell_byok_keystore_v1"
    private const val PREF_CIPHERTEXT = "enc_api_key"
    private const val PREF_IV = "enc_api_key_iv"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"

    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    private fun getOrCreateSecretKey(): SecretKey {
        val keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
        val existing = keyStore.getKey(KEY_ALIAS, null) as? SecretKey
        if (existing != null) return existing

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        generator.init(spec)
        return generator.generateKey()
    }

    fun saveApiKey(context: Context, rawKey: String) {
        val clean = rawKey.trim()
        require(clean.isNotEmpty()) { "API key must not be blank" }
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecretKey())
        val encrypted = cipher.doFinal(clean.toByteArray(Charsets.UTF_8))
        val iv = cipher.iv

        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
            .putString(PREF_CIPHERTEXT, Base64.encodeToString(encrypted, Base64.NO_WRAP))
            .putString(PREF_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
            .apply()
    }

    fun getApiKey(context: Context): String? {
        return runCatching {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val encB64 = prefs.getString(PREF_CIPHERTEXT, null) ?: return null
            val ivB64 = prefs.getString(PREF_IV, null) ?: return null
            val keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
            val secretKey = keyStore.getKey(KEY_ALIAS, null) as? SecretKey ?: return null
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(
                Cipher.DECRYPT_MODE,
                secretKey,
                GCMParameterSpec(128, Base64.decode(ivB64, Base64.NO_WRAP))
            )
            val plain = cipher.doFinal(Base64.decode(encB64, Base64.NO_WRAP))
            String(plain, Charsets.UTF_8).trim().ifEmpty { null }
        }.getOrNull()
    }

    fun getMaskedLast4(context: Context): String? {
        val raw = getApiKey(context) ?: return null
        return if (raw.length <= 4) "••••••••" else "••••••••••••${raw.takeLast(4)}"
    }

    fun hasApiKey(context: Context): Boolean = !getApiKey(context).isNullOrBlank()

    fun deleteApiKey(context: Context) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply()
        runCatching {
            val keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
            if (keyStore.containsAlias(KEY_ALIAS)) {
                keyStore.deleteEntry(KEY_ALIAS)
            }
        }
    }

    suspend fun testApiKey(rawKey: String): KeyTestResult = withContext(Dispatchers.IO) {
        val clean = rawKey.trim()
        if (clean.isEmpty()) return@withContext KeyTestResult.InvalidKey(401)
        val req = Request.Builder()
            .url("https://generativelanguage.googleapis.com/v1beta/models")
            .addHeader("x-goog-api-key", clean)
            .get()
            .build()
        try {
            httpClient.newCall(req).execute().use { res ->
                when {
                    res.isSuccessful -> KeyTestResult.Valid(res.code)
                    res.code == 401 || res.code == 403 -> KeyTestResult.InvalidKey(res.code)
                    res.code == 429 -> KeyTestResult.QuotaExhausted(res.code)
                    else -> KeyTestResult.NetworkError("HTTP ${res.code}")
                }
            }
        } catch (t: Throwable) {
            KeyTestResult.NetworkError(t.message ?: "Network error")
        }
    }
}
