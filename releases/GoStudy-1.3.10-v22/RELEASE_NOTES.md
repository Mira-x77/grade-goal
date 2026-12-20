# GoStudy 1.3.10 (versionCode 22)

Built 2026-12-20 from `main`.

## What changed since 1.3.9 (v21)

- **Older Android support: minSdk lowered 24 → 23 (Android 6.0 Marshmallow).**
  - Capacitor 8's default floor is API 24, but its bridge only pins that via
    `org.apache.cordova:framework:14.0.1` (minSdk 24). The project has no
    Cordova plugins, so the framework was pinned to **11.0.0** (minSdk 22),
    which still provides every Cordova class Capacitor imports. This opens
    the app to Android 6.0 devices that were previously filtered out by Play.
- **No hardware, screen, or CPU restrictions.**
  - All optional hardware features (`touchscreen`, `camera`, `autofocus`,
    `location`, `GPS`, `telephony`, `wifi`) remain `required="false"`.
  - Added explicit `supports-screens` for small/normal/large/xlarge and all
    densities.
  - The APK/AAB contain **no native libraries**, so Play applies no ABI
    filters; every CPU architecture is supported.
- **Manifest cleanup.** Removed the invalid `minSdkVersion` attribute on the
  `POST_NOTIFICATIONS` permission.
- **Unchanged functionality** from 1.3.9 (streak removed, R2-only PDFs,
  content-addressed previews, premium/onboarding/APC behavior).

## Verified build facts

- Package: `com.gostudy.student`
- versionCode `22`, versionName `1.3.10`
- minSdk `23`, targetSdk `36`, compileSdk `36`
- APK signature: `CN=skydrake` SHA-256
  `ce9d5ca7a621451b9ecb8a17a719eccf21f2d248c36d25b17ed392f32049ab9f`
  (same key as earlier releases, installs as an update)
- AAB validated with bundletool 1.18.1; no `lib/` entries, no ABI splits.

## Install

- APK: sideload `GoStudy-1.3.10-v22.apk`.
- AAB: upload `GoStudy-1.3.10-v22.aab` and `GoStudy-1.3.10-v22-mapping.zip`
  in the Play Console.

## Still requires Play Console access (not in the build)

The build itself no longer restricts devices beyond Android 6.0. If phones on
Android 6.0+ still cannot find the app, the exclusion is account-side:
`Reach and devices → Device catalog` (any "Manually excluded" devices),
country/region availability, or a staged/closed release track still at less
than 100% rollout. Uncertified ("unlicensed") devices never see Google Play
apps at all; no AAB setting can change that.
