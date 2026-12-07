# GoStudy 1.3.7 (versionCode 19)

Built 2026-12-07 from `main`.

## What changed since 1.3.6 (v18)

- **PDF reader no longer goes black at page turns.** Page paints are now
  serialized, and a cancelled paint is awaited before the canvas is reused.
- **Automatic recovery.** If a page paint still fails, the reader repaints
  the page once instead of requiring the user to close and reopen the PDF.
- **No black flash on resize.** The canvas is filled white immediately after
  it is resized, and height-only changes (showing/hiding the toolbars) no
  longer cancel an in-flight render.
- **Touch swipe navigation.** Swiping left/right turns the page when the page
  is not wider than the screen; when zoomed in, the same drag pans the page.
  The new page slides in from the direction of travel.
- **Faster page turns.** Neighbouring pages are prefetched and the loading
  spinner only appears if a render takes longer than 160 ms.

## Install

- APK: sideload `GoStudy-1.3.7-v19.apk`.
- AAB: upload `GoStudy-1.3.7-v19.aab` and `GoStudy-1.3.7-v19-mapping.zip`
  in the Play Console.

Package: `com.gostudy.student` — signed with `scoretarget-release-key.jks`.
