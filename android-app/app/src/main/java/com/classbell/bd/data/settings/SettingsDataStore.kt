package com.classbell.bd.data.settings

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.classbell.bd.data.local.AlarmScope
import com.classbell.bd.data.local.AppLanguage
import com.classbell.bd.data.local.AppTheme
import com.classbell.bd.data.local.LockScreenPrivacy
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
    val privacyConsentAccepted: Boolean = false,
    val lockScreenPrivacy: LockScreenPrivacy = LockScreenPrivacy.SHOW_ALL,
    val notificationChannelVersion: Int = 1,
    val alarmEnabled: Boolean = false,
    val alarmScope: AlarmScope = AlarmScope.ALL_CLASSES,
    val alarmLeadTimeMinutes: Int = 10,
    val prepTravelMinutes: Int = 0,
    val alarmAutoStopSeconds: Int = 60,
    val alarmGradualVolume: Boolean = true,
    val alarmVibrate: Boolean = true,
    val alarmVolumePercent: Int = 85,
    val classRingtoneUri: String = "builtin:morning_bell",
    val examRingtoneUri: String = "builtin:exam_alert_tone",
    val selectedAlarmCourseKeysCsv: String = "",
    val biweeklyWeekAStartDateIso: String? = null,
    val weekStartDay: String = "SAT"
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
        val LOCKSCREEN_PRIVACY = stringPreferencesKey("lockscreen_privacy")
        val NOTIF_CHANNEL_VER = intPreferencesKey("notif_channel_ver")
        val ALARM_ENABLED = booleanPreferencesKey("alarm_enabled")
        val ALARM_SCOPE = stringPreferencesKey("alarm_scope")
        val ALARM_LEAD_TIME = intPreferencesKey("alarm_lead_time")
        val PREP_TRAVEL_MIN = intPreferencesKey("prep_travel_min")
        val ALARM_AUTO_STOP = intPreferencesKey("alarm_auto_stop_sec")
        val ALARM_GRADUAL_VOL = booleanPreferencesKey("alarm_gradual_vol")
        val ALARM_VIBRATE = booleanPreferencesKey("alarm_vibrate")
        val ALARM_VOLUME_PCT = intPreferencesKey("alarm_volume_pct")
        val CLASS_RINGTONE_URI = stringPreferencesKey("class_ringtone_uri")
        val EXAM_RINGTONE_URI = stringPreferencesKey("exam_ringtone_uri")
        val ALARM_COURSES_CSV = stringPreferencesKey("alarm_courses_csv")
        val BIWEEKLY_WEEK_A = stringPreferencesKey("biweekly_week_a_iso")
        val WEEK_START_DAY = stringPreferencesKey("week_start_day")
    }

    val settingsFlow: Flow<UserSettings> = context.dataStore.data.map { prefs ->
        val defaultLang = if (Locale.getDefault().language == "bn") AppLanguage.BN else AppLanguage.EN
        val lang = prefs[Keys.LANGUAGE]?.let { runCatching { AppLanguage.valueOf(it) }.getOrNull() } ?: defaultLang
        val mode = prefs[Keys.REMINDER_MODE]?.let { runCatching { ReminderMode.valueOf(it) }.getOrNull() }
            ?: ReminderMode.NOTIFICATION_ONLY
        UserSettings(
            language = lang,
            leadTimeMinutes = prefs[Keys.LEAD_TIME] ?: 10,
            reminderMode = mode,
            clockAppFirstClassEnabled = prefs[Keys.CLOCK_FIRST_CLASS] ?: false,
            snoozeMinutes = prefs[Keys.SNOOZE_MINUTES] ?: 5,
            vacationModeEnabled = prefs[Keys.VACATION_ENABLED] ?: false,
            vacationUntilEpochDay = prefs[Keys.VACATION_UNTIL],
            showBanglaDigits = prefs[Keys.BANGLA_DIGITS] ?: (lang == AppLanguage.BN),
            theme = prefs[Keys.THEME]?.let { runCatching { AppTheme.valueOf(it) }.getOrNull() } ?: AppTheme.SYSTEM,
            examLeadTimeMinutes = prefs[Keys.EXAM_LEAD_TIME] ?: 60,
            examNightBeforeEnabled = prefs[Keys.EXAM_NIGHT_BEFORE] ?: false,
            onboardingCompleted = prefs[Keys.ONBOARDING_DONE] ?: false,
            privacyConsentAccepted = prefs[Keys.PRIVACY_CONSENT] ?: false,
            lockScreenPrivacy = prefs[Keys.LOCKSCREEN_PRIVACY]?.let { runCatching { LockScreenPrivacy.valueOf(it) }.getOrNull() }
                ?: LockScreenPrivacy.SHOW_ALL,
            notificationChannelVersion = prefs[Keys.NOTIF_CHANNEL_VER] ?: 1,
            alarmEnabled = prefs[Keys.ALARM_ENABLED] ?: (mode == ReminderMode.NOTIFICATION_AND_ALARM),
            alarmScope = prefs[Keys.ALARM_SCOPE]?.let { runCatching { AlarmScope.valueOf(it) }.getOrNull() }
                ?: AlarmScope.ALL_CLASSES,
            alarmLeadTimeMinutes = prefs[Keys.ALARM_LEAD_TIME] ?: (prefs[Keys.LEAD_TIME] ?: 10),
            prepTravelMinutes = prefs[Keys.PREP_TRAVEL_MIN] ?: 0,
            alarmAutoStopSeconds = prefs[Keys.ALARM_AUTO_STOP] ?: 60,
            alarmGradualVolume = prefs[Keys.ALARM_GRADUAL_VOL] ?: true,
            alarmVibrate = prefs[Keys.ALARM_VIBRATE] ?: true,
            alarmVolumePercent = prefs[Keys.ALARM_VOLUME_PCT] ?: 85,
            classRingtoneUri = prefs[Keys.CLASS_RINGTONE_URI] ?: "builtin:morning_bell",
            examRingtoneUri = prefs[Keys.EXAM_RINGTONE_URI] ?: "builtin:exam_alert_tone",
            selectedAlarmCourseKeysCsv = prefs[Keys.ALARM_COURSES_CSV] ?: "",
            biweeklyWeekAStartDateIso = prefs[Keys.BIWEEKLY_WEEK_A],
            weekStartDay = prefs[Keys.WEEK_START_DAY]?.uppercase()?.takeIf { it == "SAT" || it == "SUN" } ?: "SAT"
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
            prefs[Keys.LOCKSCREEN_PRIVACY] = updated.lockScreenPrivacy.name
            prefs[Keys.NOTIF_CHANNEL_VER] = updated.notificationChannelVersion
            prefs[Keys.ALARM_ENABLED] = updated.alarmEnabled
            prefs[Keys.ALARM_SCOPE] = updated.alarmScope.name
            prefs[Keys.ALARM_LEAD_TIME] = updated.alarmLeadTimeMinutes
            prefs[Keys.PREP_TRAVEL_MIN] = updated.prepTravelMinutes
            prefs[Keys.ALARM_AUTO_STOP] = updated.alarmAutoStopSeconds
            prefs[Keys.ALARM_GRADUAL_VOL] = updated.alarmGradualVolume
            prefs[Keys.ALARM_VIBRATE] = updated.alarmVibrate
            prefs[Keys.ALARM_VOLUME_PCT] = updated.alarmVolumePercent
            prefs[Keys.CLASS_RINGTONE_URI] = updated.classRingtoneUri
            prefs[Keys.EXAM_RINGTONE_URI] = updated.examRingtoneUri
            prefs[Keys.ALARM_COURSES_CSV] = updated.selectedAlarmCourseKeysCsv
            if (!updated.biweeklyWeekAStartDateIso.isNullOrBlank()) {
                prefs[Keys.BIWEEKLY_WEEK_A] = updated.biweeklyWeekAStartDateIso
            } else {
                prefs.remove(Keys.BIWEEKLY_WEEK_A)
            }
            prefs[Keys.WEEK_START_DAY] = if (updated.weekStartDay.equals("SUN", ignoreCase = true)) "SUN" else "SAT"
        }
    }

    suspend fun clearAll() {
        context.dataStore.edit { it.clear() }
    }
}
