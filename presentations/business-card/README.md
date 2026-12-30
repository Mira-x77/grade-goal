# Go Study! — Business Card

Two-sided business card for GoStudy, built in the same layout language as the supplied reference:
a dark, doodle-covered brand front with an oversized wordmark and accent badge, paired with a
light, minimal contact back.

![Front and back mockup](render/mockup.png)

## Card copy

**Front:** `GO` + yellow badge `STUDY!`

**Back**

- Miracle Chidera
- Fondateur & PDG · SkyDrake
- +228 93 33 03 35
- techmira77@gmail.com
- gostudyapp.vercel.app

## Art direction

| Element | Value |
| --- | --- |
| Front ground | Ink `#161616` |
| Doodle field | Charcoal `#34312D` — study icons + maths/formula lettering |
| Front wordmark | Paper `#F7F0E4` |
| Accent badge / `!` block | Yellow `#F5C842` with Ink text |
| Back ground | Cream `#EFEAE4` |
| Back type / icons | Ink `#161616`, muted role line at 62% |
| Display type | Anton (self-hosted `assets/anton-latin.woff2`) |
| Body type | DM Sans variable (self-hosted `assets/dmsans-latin.woff2`) |
| Mascot | `assets/mascot.png`, extracted from the Go Study! app icon |

## Files

- `render/mockup.png` — presentation mockup, 2208 × 2750 px (front above back, rounded corners, soft shadows)
- `render/front.png`, `render/back.png` — flat card art, 2100 × 1200 px (3.5 × 2 in at 600 dpi)
- `GoStudy-business-card.pdf` — 2-page print PDF, 3.5 × 2 in (89 × 51 mm) trim, no bleed, vector text
- `GoStudy-business-card-bleed.pdf` — 2-page print PDF, 3.75 × 2.25 in with 0.125 in bleed on all sides
- `index.html` / `card.css` / `card.js` — editable source. Live views: `?view=mockup` (default), `?view=front`, `?view=back`, `?view=print` (add `&bleed=1` for bleed)
- `render.mjs` — headless Chrome render pipeline. Run `node presentations/business-card/render.mjs` to regenerate all PNGs and both PDFs.

## Print notes

- Standard 3.5 × 2 in landscape card; send a trim PDF for digital/online printing, or the bleed PDF to an offset printer.
- Backgrounds run edge to edge. Front pattern and back ground are fully extended in the bleed version.
- Palette remains flat; no gradients or shadows are baked into the card art (shadows exist only in the mockup sheet).
- Keep the text at least 60 px (≈ 0.2 in) from the trim edge; supplied artwork uses 60 px side margins.
