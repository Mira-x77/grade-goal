# GoStudy 1.3.11 (versionCode 23)

Built 2026-12-31 from `main`.

## What changed since 1.3.10 (v22)

- **Podcasts / audio lessons added to the Library.**
  - New Podcasts entry in the Library choice sheet, with a searchable and
    filterable podcast library and episode detail/player screens.
  - 18 starter audio lessons across Histoire, Géographie, ECM, Français,
    Philosophie, Anglais, Espagnol, Allemand, Mathématiques, SVT, PCT,
    Économie and Informatique.
  - Persistent audio player with mini-player above the task bar, playback
    speed, saved progress, Media Session metadata/controls and French/English
    labels.
  - Streaming is free; offline episode downloads reuse the existing download
    quota and premium logic and appear in My Downloads.
  - Admin panel: new Upload -> Podcasts tab to upload or add episodes and
    optionally publish a cover image.
- **App update delivery moved to Cloudflare R2.** New update APKs uploaded
  from the admin are stored in R2 and the app resolves both full R2 URLs and
  legacy relative keys.
- **Admin servers report.** New Servers page reports Supabase and R2 storage
  usage and health checks (deployed separately, not in the APK).

## Verified build facts

- Package: `com.gostudy.student`
- versionCode `23`, versionName `1.3.11`
- minSdk `24`, targetSdk `36`, compileSdk `36`
- APK signature: `CN=skydrake` SHA-256
  `ce9d5ca7a621451b9ecb8a17a719eccf21f2d248c36d25b17ed392f32049ab9f`
  (same key as earlier releases, installs as an update)
- APK size: 12,552,965 bytes
- AAB size: 12,290,232 bytes
- Both APK and AAB signatures verified.

## Install

- APK: sideload `GoStudy-1.3.11-v23.apk`.
- AAB: upload `GoStudy-1.3.11-v23.aab` and `GoStudy-1.3.11-v23-mapping.zip`
  in the Play Console.
