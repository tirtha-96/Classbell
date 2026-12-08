package com.classbell.bd.alarm

import android.content.ContentResolver
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import com.classbell.bd.R
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.File

data class BuiltinRingtoneOption(
    val id: String,
    val labelEn: String,
    val labelBn: String,
    val rawResId: Int
)

object RingtoneCatalogAndPlayer {
    const val MAX_CUSTOM_AUDIO_BYTES = 5 * 1024 * 1024

    val BUILTINS = listOf(
        BuiltinRingtoneOption("builtin:morning_bell", "Morning Bell (Default)", "মর্নিং বেল (ডিফল্ট)", R.raw.morning_bell),
        BuiltinRingtoneOption("builtin:soft_chime", "Soft Marimba Chime", "সফট মারিম্বা", R.raw.soft_chime),
        BuiltinRingtoneOption("builtin:campus_pulse", "Campus Pulse", "ক্যাম্পাস পালস", R.raw.campus_pulse),
        BuiltinRingtoneOption("builtin:calm_marimba", "Calm Arpeggio", "শান্ত আর্পেজিও", R.raw.calm_marimba),
        BuiltinRingtoneOption("builtin:dawn_breeze", "Dawn Breeze", "ভোরের সুর", R.raw.dawn_breeze),
        BuiltinRingtoneOption("builtin:exam_alert_tone", "Exam Priority Bell", "পরীক্ষার সতর্ক বেল", R.raw.exam_alert_tone)
    )

    private var activePlayer: MediaPlayer? = null
    private var focusRequest: AudioFocusRequest? = null
    private var fadeJob: Job? = null

    fun resolvePlayableUri(context: Context, storedId: String): Uri? {
        if (storedId.isBlank()) return builtinUri(context, R.raw.morning_bell)
        val builtin = BUILTINS.firstOrNull { it.id == storedId }
        if (builtin != null) {
            return builtinUri(context, builtin.rawResId)
        }
        return runCatching { Uri.parse(storedId) }.getOrNull()
    }

    private fun builtinUri(context: Context, resId: Int): Uri =
        Uri.parse("${ContentResolver.SCHEME_ANDROID_RESOURCE}://${context.packageName}/$resId")

    fun displayLabel(storedId: String, bangla: Boolean): String {
        BUILTINS.firstOrNull { it.id == storedId }?.let {
            return if (bangla) it.labelBn else it.labelEn
        }
        if (storedId.startsWith("file:")) {
            return File(Uri.parse(storedId).path ?: "Custom audio").name.take(28)
        }
        if (storedId.isNotBlank()) return "System / Custom Tone"
        return if (bangla) "মর্নিং বেল (ডিফল্ট)" else "Morning Bell (Default)"
    }

    fun copyPickedAudioToPrivateStorage(context: Context, sourceUri: Uri, slotTag: String): Result<String> {
        return runCatching {
            val resolver = context.contentResolver
            val size = resolver.query(sourceUri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { c ->
                val idx = c.getColumnIndex(OpenableColumns.SIZE)
                if (idx >= 0 && c.moveToFirst()) c.getLong(idx) else -1L
            } ?: -1L

            if (size > MAX_CUSTOM_AUDIO_BYTES) {
                error("Selected audio exceeds 5 MB limit.")
            }

            val bytes = resolver.openInputStream(sourceUri)?.use { it.readBytes() }
                ?: error("Could not read selected audio file.")
            if (bytes.size > MAX_CUSTOM_AUDIO_BYTES) {
                error("Selected audio exceeds 5 MB limit.")
            }

            val dir = File(context.filesDir, "ringtones").apply { mkdirs() }
            val outFile = File(dir, "tone_$slotTag.bin")
            outFile.writeBytes(bytes)
            Uri.fromFile(outFile).toString()
        }
    }

    fun startPlayback(
        context: Context,
        toneId: String,
        volumePercent: Int = 85,
        gradual: Boolean = true,
        looping: Boolean = true,
        scope: CoroutineScope = CoroutineScope(Dispatchers.Main)
    ) {
        stopPlayback(context)
        val uri = resolvePlayableUri(context, toneId) ?: return
        val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val attrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                .setAudioAttributes(attrs)
                .setWillPauseWhenDucked(false)
                .build()
            focusRequest = req
            audioManager.requestAudioFocus(req)
        }

        val targetGain = (volumePercent.coerceIn(10, 100) / 100f)
        val initialGain = if (gradual && looping) (targetGain * 0.25f) else targetGain

        runCatching {
            val player = MediaPlayer().apply {
                setAudioAttributes(attrs)
                setDataSource(context, uri)
                isLooping = looping
                setVolume(initialGain, initialGain)
                prepare()
                start()
            }
            activePlayer = player

            if (gradual && looping) {
                fadeJob = scope.launch {
                    val steps = 8
                    for (step in 1..steps) {
                        if (!isActive) break
                        delay(1200L)
                        val g = initialGain + (targetGain - initialGain) * (step.toFloat() / steps)
                        runCatching { activePlayer?.setVolume(g, g) }
                    }
                }
            }
        }
    }

    fun stopPlayback(context: Context) {
        fadeJob?.cancel()
        fadeJob = null
        runCatching {
            activePlayer?.let {
                if (it.isPlaying) it.stop()
                it.release()
            }
        }
        activePlayer = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            focusRequest?.let { req ->
                val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                runCatching { am.abandonAudioFocusRequest(req) }
            }
            focusRequest = null
        }
    }
}
