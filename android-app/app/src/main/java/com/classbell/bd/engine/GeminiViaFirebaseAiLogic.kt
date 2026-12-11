package com.classbell.bd.engine

import android.content.Context
import android.net.Uri

/**
 * Alternative analyzer implementation for Firebase AI Logic + Play Integrity App Check.
 *
 * TODO (Before public Play Store release):
 * 1. Add Firebase BoM + firebase-vertexai / firebase-ai dependency in gradle/libs.versions.toml.
 * 2. Enable Firebase App Check with Play Integrity provider in ClassBellApp.
 * 3. Forward the exact VISION_PROMPT and responseSchema through Firebase.ai.generativeModel(...)
 *    so neither GEMINI_API_KEY nor a custom proxy secret is needed in the APK.
 */
class GeminiViaFirebaseAiLogic(
    private val fallback: RoutineAnalyzer
) : RoutineAnalyzer {
    override suspend fun analyze(
        context: Context,
        imageUris: List<Uri>,
        typeHint: RoutineTypeHint,
        defaultDurationMinutes: Int,
        allowSmallImages: Boolean
    ): AnalysisOutcome {
        return fallback.analyze(context, imageUris, typeHint, defaultDurationMinutes, allowSmallImages)
    }
}
