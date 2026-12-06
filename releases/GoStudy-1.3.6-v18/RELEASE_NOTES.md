# GoStudy 1.3.6 (versionCode 18)

Built 2026-12-06 from `main`.

## What changed since 1.3.5 (v17)

- **R8 / ProGuard enabled** for release builds (`minifyEnabled true`,
  `shrinkResources true`, `proguard-android-optimize.txt`).
  - APK: 14.1 MB -> 12.0 MB (about 15% smaller)
  - AAB: 13.1 MB -> 11.7 MB
- **Native bridge protected**: Capacitor's consumer rules are kept, the
  whole `com.getcapacitor` runtime is pinned, `@JavascriptInterface`
  methods stay intact, and annotations plus line numbers are retained for
  readable crash reports.
- **Timetable alarm survives shrinking**: `res/raw/timetable_alarm.mp3` is
  played by file name at runtime, so `res/raw/keep.xml` explicitly pins it.
- **Deobfuscation file**: `mapping.txt` is generated and included. Upload
  `GoStudy-1.3.6-v18-mapping.zip` in Play Console when you upload the AAB.

## Install

- APK: sideload `GoStudy-1.3.6-v18.apk`.
- AAB: upload `GoStudy-1.3.6-v18.aab` and the mapping zip to the Play Console.

Package: `com.gostudy.student` — signed with `scoretarget-release-key.jks`.
