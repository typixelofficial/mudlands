# MUDLANDS — Android & Windows Release Build Guide (v0.13.0)

This repository includes complete native wrapper configurations for **Android (Capacitor)** and **Windows 10/11 (Tauri v2)**. Because cloud web sandboxes do not include the Android SDK/Gradle or Rust/MSVC Windows compilers, compile the final signed binaries on your local Windows/macOS/Linux build machine using the exact commands below.

---

## 1. Android Build (Debug APK, Release APK, Google Play AAB)

### Prerequisites
- Node.js 20+
- JDK 17
- Android Studio (Android SDK Platform 35, Build-Tools 35)

### Install Capacitor Packages & Sync Web Build
```bash
npm install @capacitor/core @capacitor/android
npm install -D @capacitor/cli
npm run build
npx cap sync android
```

### Build Debug APK (for direct USB / phone sideload testing)
```bash
cd android
./gradlew assembleDebug
```
Output path:
- `android/app/build/outputs/apk/debug/app-debug.apk`

### Configure Release Signing Keystore (Required for Release APK & Play Store AAB)
1. Generate a private upload keystore (keep it strictly outside git):
```bash
keytool -genkey -v -keystore mudlands-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias mudlands
```
2. Create `android/keystore.properties` (never commit this file):
```properties
storeFile=/absolute/path/to/mudlands-release.jks
storePassword=YOUR_KEYSTORE_PASSWORD
keyAlias=mudlands
keyPassword=YOUR_KEY_PASSWORD
```

### Build Signed Release APK
```bash
cd android
./gradlew assembleRelease
```
Output path:
- `android/app/build/outputs/apk/release/app-release.apk`

### Build Signed Google Play App Bundle (AAB)
```bash
cd android
./gradlew bundleRelease
```
Output path:
- `android/app/build/outputs/bundle/release/app-release.aab`

---

## 2. Windows 10/11 Build (NSIS .exe, MSI .msi & Portable)

### Prerequisites (on Windows 10/11 x64)
- Node.js 20+
- Rust (`rustup` stable MSVC toolchain)
- Microsoft C++ Build Tools (Desktop development with C++)
- Microsoft Edge WebView2 Runtime (pre-installed on Windows 11)

### Generate Full Windows `.ico` / `.png` Icon Set from MUDLANDS Artwork
```bash
npm install -D @tauri-apps/cli
npx tauri icon src/assets/images/mudlands_app_icon_1796810797125.jpg
```

### Build Windows Installers (`.exe` & `.msi`)
```bash
npm run build
npx tauri build
```
Output paths:
- NSIS Installer (`.exe`): `src-tauri/target/release/bundle/nsis/MUDLANDS_0.13.0_x64-setup.exe`
- WiX Installer (`.msi`): `src-tauri/target/release/bundle/msi/MUDLANDS_0.13.0_x64_en-US.msi`
- Portable Executable: `src-tauri/target/release/mudlands-desktop.exe`

---

## 3. Publishing Verified Downloads to the Official Website
1. Upload your compiled `.apk` and `.exe`/`.msi` files to HTTPS release storage (e.g., GitHub Releases, Cloudflare R2, or Firebase Hosting).
2. Open `/admin` on your hosted MUDLANDS website and sign in with your owner passcode.
3. Add or edit the Android/Windows release record, paste the public `https://` download URL, enter the file size and changelog, and toggle **Verified Public**.
4. Public download buttons on the Official Website (`/`) and the Windows update checker (`/api/updates/windows/latest`) activate automatically once a verified HTTPS release exists.
