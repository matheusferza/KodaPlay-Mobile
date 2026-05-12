# KodaPlay Mobile

KodaPlay Mobile is an offline local media player built with React, Vite, Capacitor and Android.

## What is included

- Mobile-first KodaPlay UI.
- Android project ready to open in Android Studio.
- Native Android MediaStore scanner for local music and compatible media.
- Runtime permission request for media library access.
- Album artwork support through Android album art URIs when available.
- KodaPlay launcher icons and adaptive icon resources.
- Debug APK snapshot in `releases/`.

## Requirements

- Node.js 22 or newer.
- Android Studio.
- Android SDK installed locally.
- USB debugging enabled on the Android phone for direct install/run.

## Web development

```powershell
npm install
npm run dev
```

## Sync Android after web changes

```powershell
npm run cap:sync
```

## Build debug APK

```powershell
npm run android:debug
```

The APK is generated at:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

## Open in Android Studio

Open this folder:

```text
android
```

Or run:

```powershell
npm run android:open
```

## Install with ADB

```powershell
C:\Users\mfgm5\AppData\Local\Android\Sdk\platform-tools\adb.exe install -r "android\app\build\outputs\apk\debug\app-debug.apk"
```

## Notes

The app stores imported library metadata locally in IndexedDB. Android media files are referenced through `content://` URIs returned by MediaStore.
