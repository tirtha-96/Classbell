package com.classbell.bd.data.settings

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.classbell.bd.data.local.AppLanguage
import com.classbell.bd.data.local.AppTheme
import com.classbell.bd.data.local.ReminderMode
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import java.util.Locale

private val Context.dataStore by preferencesDataStore(name = "classbell_settings")

data class UserSettings(
    val language: AppLanguage = AppLanguage.EN,
    val leadTimeMinutes: Int = 10,
    val reminderMode: ReminderMode = ReminderMode.NOTIFICATION_ONLY,
    val clockAppFirstClassEnabled: Boolean = false,
    val snoozeMinutes: Int = 5,
    val vacationModeEnabled: Boolean = false,
    val vacationUntilEpochDay: Long? = null,
    val showBanglaDigits: Boolean = false,
    val theme: AppTheme = AppTheme.SYSTEM,
    val examLeadTimeMinutes: Int = 60,
    val examNightBeforeEnabled: Boolean = false,
    val onboardingCompleted: Boolean = false,
    val privacyConsentAccepted: Boolean = false
)

class SettingsDataStore(private val context: Context) {
    private object Keys {
        val LANGUAGE = stringPreferencesKey("language")
        val LEAD_TIME = intPreferencesKey("lead_time_minutes")
        val REMINDER_MODE = stringPreferencesKey("reminder_mode")
        val CLOCK_FIRST_CLASS = booleanPreferencesKey("clock_app_first_class")
        val SNOOZE_MINUTES = intPreferencesKey("snooze_minutes")
        val VACATION_ENABLED = booleanPreferencesKey("vacation_enabled")
        val VACATION_UNTIL = longPreferencesKey("vacation_until_epoch_day")
        val BANGLA_DIGITS = booleanPreferencesKey("show_bangla_digits")
        val THEME = stringPreferencesKey("theme")
        val EXAM_LEAD_TIME = intPreferencesKey("exam_lead_time")
        val EXAM_NIGHT_BEFORE = booleanPreferencesKey("exam_night_before")
        val ONBOARDING_DONE = booleanPreferencesKey("onboarding_done")
        val PRIVACY_CONSENT = booleanPreferencesKey("privacy_consent")
    }

    val settingsFlow: Flow<UserSettings> = context.dataStore.data.map { prefs ->
        val defaultLang = if (Locale.getDefault().language == "bn") AppLanguage.BN else AppLanguage.EN
        val lang = prefs[Keys.LANGUAGE]?.let { runCatching { AppLanguage.valueOf(it) }.getOrNull() } ?: defaultLang
        UserSettings(
            language = lang,
            leadTimeMinutes = prefs[Keys.LEAD_TIME] ?: 10,
            reminderMode = prefs[Keys.REMINDER_MODE]?.let { runCatching { ReminderMode.valueOf(it) }.getOrNull() }
                ?: ReminderMode.NOTIFICATION_ONLY,
            clockAppFirstClassEnabled = prefs[Keys.CLOCK_FIRST_CLASS] ?: false,
            snoozeMinutes = prefs[Keys.SNOOZE_MINUTES] ?: 5,
            vacationModeEnabled = prefs[Keys.VACATION_ENABLED] ?: false,
            vacationUntilEpochDay = prefs[Keys.VACATION_UNTIL],
            showBanglaDigits = prefs[Keys.BANGLA_DIGITS] ?: (lang == AppLanguage.BN),
            theme = prefs[Keys.THEME]?.let { runCatching { AppTheme.valueOf(it) }.getOrNull() } ?: AppTheme.SYSTEM,
            examLeadTimeMinutes = prefs[Keys.EXAM_LEAD_TIME] ?: 60,
            examNightBeforeEnabled = prefs[Keys.EXAM_NIGHT_BEFORE] ?: false,
            onboardingCompleted = prefs[Keys.ONBOARDING_DONE] ?: false,
            privacyConsentAccepted = prefs[Keys.PRIVACY_CONSENT] ?: false
        )
    }

    suspend fun getSnapshot(): UserSettings = settingsFlow.first()

    suspend fun update(transform: (UserSettings) -> UserSettings) {
        val updated = transform(getSnapshot())
        context.dataStore.edit { prefs ->
            prefs[Keys.LANGUAGE] = updated.language.name
            prefs[Keys.LEAD_TIME] = updated.leadTimeMinutes
            prefs[Keys.REMINDER_MODE] = updated.reminderMode.name
            prefs[Keys.CLOCK_FIRST_CLASS] = updated.clockAppFirstClassEnabled
            prefs[Keys.SNOOZE_MINUTES] = updated.snoozeMinutes
            prefs[Keys.VACATION_ENABLED] = updated.vacationModeEnabled
            if (updated.vacationUntilEpochDay != null) {
                prefs[Keys.VACATION_UNTIL] = updated.vacationUntilEpochDay
            } else {
                prefs.remove(Keys.VACATION_UNTIL)
            }
            prefs[Keys.BANGLA_DIGITS] = updated.showBanglaDigits
            prefs[Keys.THEME] = updated.theme.name
            prefs[Keys.EXAM_LEAD_TIME] = updated.examLeadTimeMinutes
            prefs[Keys.EXAM_NIGHT_BEFORE] = updated.examNightBeforeEnabled
            prefs[Keys.ONBOARDING_DONE] = updated.onboardingCompleted
            prefs[Keys.PRIVACY_CONSENT] = updated.privacyConsentAccepted
        }
    }
}
