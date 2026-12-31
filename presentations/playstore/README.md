# GoStudy - Play Store screenshots (1080x1920)

Two 9:16 sets (English + French) of five screenshot flyers each, in the reference "pill chip + huge condensed uppercase headline + subtitle + phone mockup cropped at the bottom" style, using GoStudy's own palette and real GoStudy screens.

## Output

| Order | File | Chip | Headline | Screen |
|---|---|---|---|---|
| 1 | `screenshots/01-grades.png` | Grades | KNOW YOUR / AVERAGE | Home (`app-home.jpg`) |
| 2 | `screenshots/02-simulator.png` | Simulator | SIMULATE / YOUR EXAMS | Score Strategizer (`app-simulator.jpg`) |
| 3 | `screenshots/03-target.png` | Target goal | HIT YOUR / TARGET | Profile -> Target Average (`app-profile.jpg`) |
| 4 | `screenshots/04-library.png` | Library | YOUR WHOLE / LIBRARY | Library (`app-library.jpg`) |
| 5 | `screenshots/05-podcasts.png` | Podcasts | REVISE BY / LISTENING | Podcast player (`podcasts-player.jpg`) |

- Format: 1080x1920 PNG (9:16), RGB, no alpha, < 400 KB each (Play limit is 8 MB, 4-8 screenshots).
- Preview: `preview/contact-sheet.png` (English) and `preview/contact-sheet-fr.png` (French).
- Screens: current English captures copied from `cible-your-smart-grade-guide/src/assets/app/` into `assets/screens/`; French captures in `assets/screens-fr/`. Podcasts screens were captured from the live app with `capture-podcasts.mjs` (`podcasts-library.jpg` + `podcasts-player.jpg` in both folders; the flyers use the playing player screen).
- Palette: highlighter yellow `#F5C842`, ink `#161616`, warm cream `#EFEAE4`, sky blue `#A3DDF6`; per-slide overrides live in `SLIDES` in `slide.html`. The Podcasts slides use ink `#161616` background, yellow `#F5C842` headline, cream `#F4EFE7` subtitle and sky blue `#A3DDF6` chip.
- Type: **Anton** (display, self-hosted Latin subset) + **DM Sans** (body, self-hosted variable Latin subset). No network fonts at render time.

### French set (`--fr`)

Fully French set (flyer copy + French app UI) in `screenshots/fr/`, preview `preview/contact-sheet-fr.png`, real French captures from `assets/screens-fr/` (light theme, orange accent, APC, Ama / Tle / Série D / 1er Semestre):

| Order | File | Chip | Headline | Screen |
|---|---|---|---|---|
| 1 | `screenshots/fr/01-notes.png` | Moyenne APC | VOTRE MOYENNE APC | Home (`screens-fr/grades.jpg`) |
| 2 | `screenshots/fr/02-simulateur.png` | Simulateur | SIMULEZ VOS EXAMENS | Stratégie de Notes (`screens-fr/simulator.jpg`) |
| 3 | `screenshots/fr/03-cible.png` | Objectif | ATTEIGNEZ VOTRE CIBLE | Profil (`screens-fr/target.jpg`) |
| 4 | `screenshots/fr/04-bibliotheque.png` | Bibliothèque | TOUTE VOTRE / BIBLIOTHEQUE | Bibliothèque (`screens-fr/library.jpg`) |
| 5 | `screenshots/fr/05-podcasts.png` | Podcasts | RÉVISEZ / EN AUDIO | Lecteur de podcast (`screens-fr/podcasts-player.jpg`) |

## Editing

All copy, colors, screen paths and crop positions are in the `SLIDES` object in `slide.html` (English views: `?id=1` .. `?id=5`; French views: `?id=fr1` .. `?id=fr5`, which also set `lang="fr"`). The page auto-fits the headline to 980 px and the subtitle to 940 px. Keep captions truthful and APC-only, and re-copy `assets/screens/` or `assets/screens-fr/` if the app UI changes.

## Re-rendering

Requires Node 22+ (uses built-in `WebSocket`/`fetch`) and a local Chromium.

```powershell
# 1. Start headless Chromium with remote debugging on port 9225
& 'C:\Users\Admin\AppData\Local\ms-playwright\chromium-1228\chrome-win64\chrome.exe' `
  --headless=new --remote-debugging-port=9225 `
  --user-data-dir='C:\Users\Admin\AppData\Local\Temp\opencode\chrome-playstore-profile' `
  --no-first-run --no-default-browser-check --disable-gpu --hide-scrollbars `
  --allow-file-access-from-files about:blank

# 2. Render all five English slides + contact sheet
node presentations/playstore/render.mjs

# 3. Render all five French slides -> screenshots/fr/ + preview/contact-sheet-fr.png
node presentations/playstore/render.mjs --fr
```

`--fr` (or `SET=fr`) renders the French set; without it the English set is rendered. Set `CDP_URL=http://127.0.0.1:<port>` to target a different debug port. The script logs fonts status, fitted sizes, element boxes, overflow and image load state for each slide; verify `fonts: "loaded"`, `imgs: 0`, `overflowX: 0` and `titleSize`/`subSize` stay consistent (164 px / 46 px at the time of writing). The contact sheet is generated automatically at the width needed for all five slides.

### Re-capturing Podcasts screens

`capture-podcasts.mjs` drives the local dev server (`APP_URL`, default `http://127.0.0.1:5174`) with headless Chromium, seeds a light-theme returning guest in English and French, captures the library and the playing player screens, and writes `780x1688` JPGs to `assets/screens/` and `assets/screens-fr/`. Start `npm run dev` first, then:

```powershell
node presentations/playstore/capture-podcasts.mjs
```

## Layout reference

- Canvas 1080x1920. Brand mark top at y=58. Chip pill 88 px tall at y=180. Headline (Anton 164 px / 0.88) at y=320. Subtitle (DM Sans 500, 46 px / 1.24) at y=655. Phone 692 px wide starting at y=845, extending 65 px past the bottom edge.
- Phone: cream outer ring + ink bezel + rounded screen clipped at top; loose double hand-drawn strokes on the top corners. Screens use `object-fit: cover; object-position: top center` (slide 3 uses `center 30%` so the full Target Average card is visible).
