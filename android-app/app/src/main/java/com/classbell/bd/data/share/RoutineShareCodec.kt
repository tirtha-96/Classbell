package com.classbell.bd.data.share

import android.util.Base64
import com.classbell.bd.data.local.ClassEntryEntity
import com.classbell.bd.data.local.DayCode
import com.classbell.bd.data.local.EntryKind
import com.classbell.bd.data.local.RoutineEntity
import com.classbell.bd.data.local.RoutineType
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.ByteArrayOutputStream
import java.util.UUID
import java.util.zip.Deflater
import java.util.zip.Inflater

@Serializable
data class SharedClassEntryPayload(
    val k: String,
    val n: String,
    val c: String? = null,
    val t: String? = null,
    val r: String? = null,
    val b: String? = null,
    val s: String? = null,
    val d: String? = null,
    val dt: String? = null,
    val st: Int,
    val en: Int,
    val cs: Int = 1
)

@Serializable
data class SharedRoutinePackage(
    val v: Int = 1,
    val title: String,
    val type: String,
    val sections: List<String> = emptyList(),
    val entries: List<SharedClassEntryPayload>
)

object RoutineShareCodec {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = false
    }

    fun exportJson(routine: RoutineEntity, entries: List<ClassEntryEntity>): String {
        val pkg = SharedRoutinePackage(
            title = routine.title,
            type = routine.type.name,
            sections = routine.selectedSectionsCsv.split(",").map { it.trim() }.filter { it.isNotEmpty() },
            entries = entries.map { e ->
                SharedClassEntryPayload(
                    k = e.kind.name,
                    n = e.subjectName,
                    c = e.subjectCode,
                    t = e.teacher,
                    r = e.room,
                    b = e.building,
                    s = e.section,
                    d = e.dayOfWeek?.name,
                    dt = e.dateIso,
                    st = e.startMinutes,
                    en = e.endMinutes,
                    cs = e.colorSeed
                )
            }
        )
        return json.encodeToString(pkg)
    }

    fun exportShareLink(routine: RoutineEntity, entries: List<ClassEntryEntity>): String {
        val raw = exportJson(routine, entries).toByteArray(Charsets.UTF_8)
        val deflater = Deflater(Deflater.BEST_COMPRESSION).apply {
            setInput(raw)
            finish()
        }
        val out = ByteArrayOutputStream()
        val buf = ByteArray(1024)
        while (!deflater.finished()) {
            val count = deflater.deflate(buf)
            out.write(buf, 0, count)
        }
        deflater.end()
        val encoded = Base64.encodeToString(out.toByteArray(), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
        return "classbell://import?data=$encoded"
    }

    private const val MAX_INPUT_CHARS = 128 * 1024
    private const val MAX_DECODED_BYTES = 256 * 1024
    private const val MAX_SHARED_ENTRIES = 300

    fun importFromTextOrLink(input: String): Pair<RoutineEntity, List<ClassEntryEntity>> {
        val trimmed = input.trim()
        require(trimmed.isNotEmpty()) { "Empty routine input." }
        require(trimmed.length <= MAX_INPUT_CHARS) { "Shared routine payload is too large." }

        val jsonText = if (trimmed.startsWith("classbell://")) {
            val dataParam = trimmed.substringAfter("data=").substringBefore("&")
            require(dataParam.isNotEmpty() && dataParam.length <= MAX_INPUT_CHARS) { "Invalid shared routine link." }
            val compressed = Base64.decode(dataParam, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
            val inflater = Inflater().apply { setInput(compressed) }
            try {
                val out = ByteArrayOutputStream()
                val buf = ByteArray(1024)
                var total = 0
                while (!inflater.finished()) {
                    val count = inflater.inflate(buf)
                    if (count == 0) break
                    total += count
                    require(total <= MAX_DECODED_BYTES) { "Shared routine link expands beyond safe size limit." }
                    out.write(buf, 0, count)
                }
                out.toString(Charsets.UTF_8.name())
            } finally {
                inflater.end()
            }
        } else {
            trimmed
        }

        require(jsonText.length <= MAX_DECODED_BYTES) { "Shared routine JSON is too large." }

        val pkg = json.decodeFromString<SharedRoutinePackage>(jsonText)
        require(pkg.entries.size <= MAX_SHARED_ENTRIES) { "Shared routine contains too many entries." }

        val routineId = "shared-${UUID.randomUUID().toString().take(8)}"
        val routine = RoutineEntity(
            id = routineId,
            title = pkg.title.trim().take(120).ifEmpty { "Shared Routine" },
            type = runCatching { RoutineType.valueOf(pkg.type) }.getOrDefault(RoutineType.WEEKLY),
            createdAt = System.currentTimeMillis(),
            selectedSectionsCsv = pkg.sections.map { it.trim().take(40) }.filter { it.isNotEmpty() }.take(30).joinToString(","),
            isActive = true
        )
        val entries = pkg.entries.mapIndexedNotNull { idx, p ->
            val name = p.n.trim().take(120)
            if (name.isEmpty()) return@mapIndexedNotNull null
            if (p.st !in 0..1440 || p.en !in 0..1440 || p.en <= p.st) return@mapIndexedNotNull null
            ClassEntryEntity(
                id = "$routineId-$idx",
                routineId = routineId,
                kind = runCatching { EntryKind.valueOf(p.k) }.getOrDefault(EntryKind.CLASS),
                subjectName = name,
                subjectCode = p.c?.trim()?.take(40)?.ifEmpty { null },
                teacher = p.t?.trim()?.take(80)?.ifEmpty { null },
                room = p.r?.trim()?.take(40)?.ifEmpty { null },
                building = p.b?.trim()?.take(80)?.ifEmpty { null },
                section = p.s?.trim()?.take(40)?.ifEmpty { null },
                dayOfWeek = p.d?.let { runCatching { DayCode.valueOf(it) }.getOrNull() },
                dateIso = p.dt?.trim()?.take(16)?.ifEmpty { null },
                startMinutes = p.st,
                endMinutes = p.en,
                colorSeed = p.cs,
                needsReview = false,
                confidence = 1.0
            )
        }
        return routine to entries
    }
}
