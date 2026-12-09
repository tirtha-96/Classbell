# ClassBell R8 / ProGuard release rules

-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod
-renamesourcefileattribute SourceFile

# Entry points declared in AndroidManifest.xml
-keep class com.classbell.bd.ClassBellApp { *; }
-keep class com.classbell.bd.MainActivity { *; }
-keep class com.classbell.bd.ui.alert.ClassAlertActivity { *; }
-keep class com.classbell.bd.alarm.AlarmForegroundService { *; }
-keep class com.classbell.bd.alarm.AlarmBroadcastReceiver { *; }
-keep class com.classbell.bd.alarm.BootAndTimeChangeReceiver { *; }
-keep class com.classbell.bd.widget.NextClassesWidgetProvider { *; }
-keep class com.classbell.bd.engine.OfflineRoutineQueueWorker { *; }

# Room entities, DAOs, and generated database classes
-keep class * extends androidx.room.RoomDatabase { *; }
-keep @androidx.room.Entity class * { *; }
-keep @androidx.room.Dao interface * { *; }
-keepclassmembers class com.classbell.bd.data.local.** { *; }

# WorkManager workers
-keep class * extends androidx.work.CoroutineWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
-keep class * extends androidx.work.ListenableWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}

# kotlinx.serialization DTOs
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.SerializationKt
-keep,includedescriptorclasses class com.classbell.bd.engine.**$$serializer { *; }
-keep,includedescriptorclasses class com.classbell.bd.data.**$$serializer { *; }
-keepclassmembers class com.classbell.bd.engine.** {
    *** Companion;
}
-keepclassmembers class com.classbell.bd.data.** {
    *** Companion;
}
-keepclasseswithmembers class * {
    @kotlinx.serialization.Serializable <methods>;
}

# OkHttp / ML Kit / ZXing / Coil
-dontwarn okhttp3.**
-dontwarn okio.**
-keep class com.google.mlkit.** { *; }
-dontwarn com.google.mlkit.**
-keep class com.google.zxing.** { *; }
