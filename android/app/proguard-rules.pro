# Preserve Firebase Firestore data models for serialization/deserialization
-keepattributes Signature, InnerClasses, EnclosingMethod
-keep class com.smartdukaan.app.models.** { *; }

# Preserve Room entities
-keep class com.smartdukaan.app.database.** { *; }

# MPAndroidChart
-keep class com.github.mikephil.charting.** { *; }

# Keep Google ML Kit & CameraX
-keep class com.google.mlkit.** { *; }
