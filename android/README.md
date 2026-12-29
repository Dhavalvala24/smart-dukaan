# Smart Dukaan — Native Android App (Kotlin + XML)

Native Android Studio project for **Smart Dukaan** (*Your Store. Your Business. Your Control.*), built strictly with **Kotlin**, **Native Android XML + ViewBinding** (zero Jetpack Compose), **Firebase (Google Sign-In + Phone OTP Auth, Firestore, Storage, FCM)**, **Room**, **Hilt**, **Navigation Component**, **WorkManager**, **Google ML Kit Barcode Scanning**, **MPAndroidChart**, **Glide**, and **Android PdfDocument API**.

## Quick Setup in Android Studio
1. Open the `/android` folder in **Android Studio** (Ladybug or newer, JDK 17).
2. In Firebase Console for project **`tic-tac-toa-7d9fd`**, register Android app package **`com.smartdukaan.app`**, add your **Debug SHA-1 fingerprint** (from Android Studio Gradle `signingReport`), enable **Google Sign-In** (and optionally **Phone**) under **Authentication → Sign-in method**, and download **`google-services.json`**.
3. Place `google-services.json` inside `/android/app/google-services.json`.
4. Sync Gradle and run on any Android device or emulator (Min SDK 26 / Android 8.0+).
5. New shops start **100% clean with zero default/sample products or categories**.
