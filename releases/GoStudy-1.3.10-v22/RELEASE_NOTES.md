# GoStudy 1.3.10 (versionCode 22)

Built 2026-12-20 from `main`.

## What changed since 1.3.9 (v21)

- **Manifest / device-targeting cleanup.**
  - Added explicit `supports-screens` for small/normal/large/xlarge and all
    densities.
  - Removed the invalid `minSdkVersion` attribute on the `POST_NOTIFICATIONS`
    permission.
  - All optional hardware features (`touchscreen`, `camera`, `autofocus`,
    `location`, `GPS`, `telephony`, `wifi`) remain `required="false"`.
  - No native libraries are packaged, so Play applies no ABI/CPU filters.
- **minSdk stays at 24 (Android 7.0).** An earlier v22 build with minSdk 23
  was rejected by Google Play automatic protection ("requires a minimum SDK
  version of 24 or higher"). That is a hard Play upload floor, so 24 is the
  lowest uploadable value. Devices on Android 6.0 or older can only install
  the sideloaded APK, not a Play Store build.
- **Unchanged functionality** from 1.3.9 (streak removed, R2-only PDFs,
  content-addressed previews, premium/onboarding/APC behavior).

## Verified build facts

- Package: `com.gostudy.student`
- versionCode `22`, versionName `1.3.10`
- minSdk `24`, targetSdk `36`, compileSdk `36`
- APK signature: `CN=skydrake` SHA-256
  `ce9d5ca7a621451b9ecb8a17a719eccf21f2d248c36d25b17ed392f32049ab9f`
  (same key as earlier releases, installs as an update)
- AAB validated with bundletool 1.18.1; no `lib/` entries, no ABI splits.

## Install

- APK: sideload `GoStudy-1.3.10-v22.apk`.
- AAB: upload `GoStudy-1.3.10-v22.aab` and `GoStudy-1.3.10-v22-mapping.zip`
  in the Play Console.

## Still requires Play Console access (not in the build)

If phones on Android 7.0+ still cannot find the app, the exclusion is
account-side: `Reach and devices → Device catalog` (any "Manually excluded"
devices), country/region availability, or a staged/closed release track still
at less than 100% rollout. Uncertified ("unlicensed") devices never see
Google Play apps at all; no AAB setting can change that.
