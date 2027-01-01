# Go Study! - Happy New Year 2027 flyer

New Year greeting for Go Study students: **Happy New Year 2027** with a faded Togo flag in the backdrop, following the typography and layout of the reference poster (`THE MEDIA EXPERIENCE` / media-team retreat design).

## Typography (matching the reference)

- **Display / headlines:** Archivo variable, expanded to 125% width (`font-stretch: 125%`) at weight 900; italic 125% 900 in the teal bar. All caps, tight leading.
  - Small striped word (like "THE"): `HAPPY` with a holographic `A` and a horizontally striped `Y`.
  - Two big lines (like "MEDIA EXPERIENCE"): `NEW YEAR` and `2027`, dark brown with narrow holographic teal/gold reflections inside the letters; the `0` of 2027 is drawn as the thick orange rounded-outline pill (like the reference's outlined `D`).
- **Body / labels:** Poppins (400 / 500 / 600 / 700) - brand lockup, bullet list, `For more Info` contact block, matching the reference's rounded geometric sans.
- Local webfonts in `assets/fonts/` (Archivo variable normal + italic, Poppins 400/500/600/700).

## Layout and copy

- Cream graph-paper background (`#FAF4DE`) with soft bokeh glows and a tilted **Togo flag** (`assets/togo-flag.svg`) fading transparently behind the headline (top-right, 20% opacity, masked edges)
- Top-left brand lockup: Go Study mascot badge + "Go Study" (medium) / "Students" (bold)
- Headline block: `HAPPY` (small, striped) / `NEW YEAR` / `2027` (pill `0`)
- Left stacked date block: `FRI.` (teal-to-gold) / `01` / `JAN` (gold), like `SAT. / 18TH / JULY`
- Full-bleed teal bar on the right with white italic `JAN 01` (like `2026`)
- Right block under the bar: `WISH` / `YOU` / `SUCCESS` (teal / teal / gold, right aligned - like `TIME / 12-04 / PM`)
- Centered phone mockup with the real Go Study grades screen rising from the bottom over a warm glow (like the reference camera hero)
- Section: teal expanded title `BEST WISHES` + dark Poppins list:
  - `- Happy New Year 2027`
  - `- Success in every exam`
  - `- A bright year ahead`
- Contact: `For more Info` + `+228 93 33 03 35` (official Google Play badge bottom-right)
- Square 1080 x 1080 (Instagram, Facebook, WhatsApp), 2x master and 300 dpi PDF

## Files

- `flyer-new-year.html` - source 1080 x 1080
- `render.mjs` - renders the 1080 and 2160 PNGs with headless Chrome (built-in static server)
- `assets/togo-flag.svg` - Togo flag vector (square red canton, white star)
- `assets/mascot.png` - Go Study mascot line art
- `assets/app-home.jpg` - real Go Study app screen (grades view)
- `assets/google-play-badge.svg` - official Google Play badge
- `assets/fonts/` - Archivo (variable, normal + italic) and Poppins webfonts
- `render/flyer-new-year-1080x1080.png` - social format
- `render/flyer-new-year-2160x2160.png` - 2x master
- `render/flyer-new-year.pdf` - print-ready PDF (7.2 x 7.2 in at 300 dpi)

## Re-rendering

```powershell
node presentations\flyers\new-year\render.mjs

python -c "from PIL import Image; p=r'presentations/flyers/new-year/render/'; m=Image.open(p+'flyer-new-year-2160x2160.png').convert('RGB'); m.save(p+'flyer-new-year.pdf','PDF',resolution=300.0)"
```

Rendering requires Node 22+ and Chrome/Edge (path overridable with `CHROME_PATH`). The script logs `fonts: "loaded"`, `brokenImages: 0`, page size 1080x1080 and element boxes; check that the headline stays within the canvas and the date block, bar, wish block, list, contact and badge do not collide with the phone.
