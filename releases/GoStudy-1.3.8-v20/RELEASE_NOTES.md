# GoStudy 1.3.8 (versionCode 20)

Built 2026-12-18 from `main`.

## What changed since 1.3.7 (v19)

- **Library runs on the R2 catalogue only.** Exam papers and books load from
  `catalog/papers.json` and `catalog/books.json` on Cloudflare R2; all
  Supabase paper/book/Storage code removed from the app. Previously cached
  copies in IndexedDB are still used offline, with sample fallback if no cache
  exists yet.
- **Accurate class and subject filters.** Class levels, subjects and tags are
  canonicalized and covered by regression tests (multi-class papers, "All"
  rows, `cls:`/`subj:` tags).
- **Premium stays unlocked after a code is redeemed.** Once the success screen
  appears, no window or screen asks for an activation code again until the
  subscription expires (including after refresh or reopening the app).
- **PDF reader hardening.** Swipe page turns ignore a `touchend` without
  changed touches, so a cancelled gesture cannot turn two pages or leave the
  reader blank.
- **Faster images and smaller uploads.** Feed and library thumbnails use
  `SmartImage`; uploads are compressed; PDF preview generation resumes from
  its saved state.

## Admin panel (deployed separately, not in the APK)

- Library and storage are R2-only; the Supabase storage picker is gone.
- Papers and books can be created, edited and deleted directly against the R2
  catalogues (signed read-modify-write, cache reset, object cleanup).
- Analytics and storage usage read R2; course and notification images upload
  to R2.
- 450 exam papers and 416 books live in the catalogue.

## Install

- APK: sideload `GoStudy-1.3.8-v20.apk`.
- AAB: upload `GoStudy-1.3.8-v20.aab` and `GoStudy-1.3.8-v20-mapping.zip`
  in the Play Console.

Package: `com.gostudy.student` - signed with `scoretarget-release-key.jks`
(same key as earlier releases, so it installs as an update).
