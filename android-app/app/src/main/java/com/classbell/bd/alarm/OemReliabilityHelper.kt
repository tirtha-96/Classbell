package com.classbell.bd.alarm

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.content.ContextCompat

data class ReliabilityStatus(
    val notificationsGranted: Boolean,
    val exactAlarmsGranted: Boolean,
    val fullScreenIntentGranted: Boolean,
    val batteryOptimizationIgnored: Boolean,
    val oemName: String,
    val oemStepsBn: List<String>,
    val oemStepsEn: List<String>
) {
    val allCriticalReady: Boolean
        get() = notificationsGranted && exactAlarmsGranted
}

object OemReliabilityHelper {
    fun getStatus(context: Context): ReliabilityStatus {
        val notifOk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED
        } else true

        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val exactOk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) am.canScheduleExactAlarms() else true

        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val fullScreenOk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            nm.canUseFullScreenIntent()
        } else true

        val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        val batteryOk = pm.isIgnoringBatteryOptimizations(context.packageName)

        val rawMfg = Build.MANUFACTURER.orEmpty()
        val mfg = rawMfg.lowercase()
        val (stepsEn, stepsBn) = when {
            mfg.contains("xiaomi") || mfg.contains("redmi") || mfg.contains("poco") -> listOf(
                "Open Security -> Manage Apps -> ClassBell",
                "Turn ON Autostart",
                "Set Battery saver to No restrictions"
            ) to listOf(
                "Security -> Manage Apps -> ClassBell খুলুন",
                "Autostart চালু (ON) করুন",
                "Battery saver-এ No restrictions দিন"
            )
            mfg.contains("oppo") || mfg.contains("realme") -> listOf(
                "Open Settings -> Apps -> ClassBell",
                "Allow Auto-launch",
                "Battery usage -> Allow background activity"
            ) to listOf(
                "Settings -> Apps -> ClassBell খুলুন",
                "Auto-launch অনুমতি দিন",
                "Battery usage-এ Allow background activity চালু করুন"
            )
            mfg.contains("vivo") || mfg.contains("iqoo") -> listOf(
                "Open iManager / Settings -> Apps -> ClassBell",
                "Enable Autostart",
                "Background power consumption -> High background power usage"
            ) to listOf(
                "iManager / Settings -> Apps -> ClassBell খুলুন",
                "Autostart চালু করুন",
                "Background power consumption-এ High usage দিন"
            )
            mfg.contains("samsung") -> listOf(
                "Settings -> Apps -> ClassBell -> Battery",
                "Select Unrestricted",
                "Remove ClassBell from Sleeping apps"
            ) to listOf(
                "Settings -> Apps -> ClassBell -> Battery খুলুন",
                "Unrestricted নির্বাচন করুন",
                "Sleeping apps তালিকা থেকে ClassBell সরান"
            )
            else -> listOf(
                "Open Settings -> Apps -> ClassBell",
                "Allow Battery -> Unrestricted / Background running",
                "Lock ClassBell in Recent Apps if available"
            ) to listOf(
                "Settings -> Apps -> ClassBell খুলুন",
                "Battery-তে Unrestricted / Background চালু করুন",
                "সম্ভব হলে Recent Apps-এ ClassBell লক করুন"
            )
        }

        return ReliabilityStatus(
            notificationsGranted = notifOk,
            exactAlarmsGranted = exactOk,
            fullScreenIntentGranted = fullScreenOk,
            batteryOptimizationIgnored = batteryOk,
            oemName = rawMfg.ifBlank { "Android" },
            oemStepsBn = stepsBn,
            oemStepsEn = stepsEn
        )
    }

    fun openExactAlarmSettings(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            safeLaunch(context, Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
                data = Uri.parse("package:${context.packageName}")
            })
        } else {
            openAppInfo(context)
        }
    }

    fun openFullScreenIntentSettings(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            safeLaunch(context, Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT).apply {
                data = Uri.parse("package:${context.packageName}")
            })
        } else {
            openAppInfo(context)
        }
    }

    fun openBatteryOptimizationSettings(context: Context) {
        safeLaunch(context, Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
            data = Uri.parse("package:${context.packageName}")
        })
    }

    fun openOemAutoStartSettings(context: Context) {
        val mfg = Build.MANUFACTURER.lowercase()
        val candidates = when {
            mfg.contains("xiaomi") || mfg.contains("redmi") || mfg.contains("poco") -> listOf(
                ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")
            )
            mfg.contains("oppo") || mfg.contains("realme") -> listOf(
                ComponentName("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"),
                ComponentName("com.oplus.safecenter", "com.oplus.safecenter.permission.startup.StartupAppListActivity")
            )
            mfg.contains("vivo") || mfg.contains("iqoo") -> listOf(
                ComponentName("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"),
                ComponentName("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity")
            )
            mfg.contains("infinix") || mfg.contains("tecno") || mfg.contains("itel") -> listOf(
                ComponentName("com.transsion.phonemaster", "com.cyin.himgr.autostart.AutoStartActivity")
            )
            else -> emptyList()
        }

        for (comp in candidates) {
            val launched = runCatching {
                context.startActivity(Intent().setComponent(comp).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                true
            }.getOrDefault(false)
            if (launched) return
        }
        openAppInfo(context)
    }

    fun openAppInfo(context: Context) {
        safeLaunch(context, Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
            data = Uri.parse("package:${context.packageName}")
        })
    }

    private fun safeLaunch(context: Context, intent: Intent) {
        runCatching {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
        }.onFailure {
            runCatching {
                context.startActivity(
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                        data = Uri.parse("package:${context.packageName}")
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                )
            }
        }
    }
}
