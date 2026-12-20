# GoStudy 1.3.9 (versionCode 21)

Built 2026-12-20 from `main`.

## What changed since 1.3.8 (v20)

- **Streak feature removed completely.**
  - Home no longer shows the streak counter, flame button or streak popover.
  - Deleted the streak helpers (`src/lib/streak.ts`) and the unused
    motivation card (`src/components/MotivationCard.tsx`).
  - Removed the `scoretarget_streak` local key, its native Preferences mirror
    and its cleanup on sign-out / reset.
  - Cloud sync no longer reads, writes or merges `user_streak`.
  - Removed all streak strings in English and French.
- **Library previews corrected.** Mismatched PDF first-page previews and book
  covers were re-pointed to content-addressed `_v2` R2 objects (140 papers and
  62 books), so thumbnails match the document that opens.

## Admin panel (deployed separately, not in the APK)

- Unchanged in this release.

## Install

- APK: sideload `GoStudy-1.3.9-v21.apk`.
- AAB: upload `GoStudy-1.3.9-v21.aab` and `GoStudy-1.3.9-v21-mapping.zip`
  in the Play Console.

Package: `com.gostudy.student` - signed with `scoretarget-release-key.jks`
(same key as earlier releases, so it installs as an update).
