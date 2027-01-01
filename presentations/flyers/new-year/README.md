# Go Study! - Happy New Year 2027 flyer

New Year greeting for Go Study students: **Happy New Year 2027** with a faded Togo flag in the backdrop, modeled on the media-team retreat reference design.

## Design

- Warm paper `#F3EDDA` backdrop with a subtle graph-paper grid and a soft gold wash
- **Togo flag** (`assets/togo-flag.svg`, official green `#006A4E`, yellow `#FFCE00`, red `#D21034`, white star on red canton) top-right at 23% opacity, tilted and edge-masked so it fades transparently into the backdrop
- Go Study mascot badge + wordmark + "Learn • Practice • Succeed" tagline top-left
- Stacked headline: striped **HAPPY**, **NEW YEAR** with teal `E` and gold `E`, and **2027** with teal `0` and gold `7`
- Teal date block **FRI. 01 / JANUARY 2027** on the right, with an accent bar on the left edge
- Real Go Study grades screenshot in a phone mockup emerging over a warm gold glow
- Wish block: **WISHING ALL STUDENTS — Happy New Year 2027 / Success in every exam / A bright year ahead**
- Footer: website contact (`goostudy.vercel.app`, "Made in Lomé, Togo") and official **Get it on Google Play** badge
- Square 1080 x 1080 (Instagram, Facebook, WhatsApp), 2x master and 300 dpi PDF

## Files

- `flyer-new-year.html` - source 1080 x 1080 (local Nunito fonts)
- `render.mjs` - renders the 1080 and 2160 PNGs with headless Chrome (built-in static server)
- `assets/togo-flag.svg` - Togo flag drawn as vector (square red canton, white star)
- `assets/mascot.png` - Go Study mascot line art
- `assets/app-home.jpg` - real Go Study app screen (grades view)
- `assets/google-play-badge.svg` - official Google Play badge
- `render/flyer-new-year-1080x1080.png` - social format
- `render/flyer-new-year-2160x2160.png` - 2x master
- `render/flyer-new-year.pdf` - print-ready PDF (7.2 x 7.2 in at 300 dpi)

## Copy

- Headline: **HAPPY NEW YEAR 2027**
- Date: **FRI. 01 JANUARY 2027**
- Message: **Wishing all students — Happy New Year 2027 · Success in every exam · A bright year ahead**
- CTA: **Get it on Google Play**
- Footer: **goostudy.vercel.app · Made in Lomé, Togo**

## Re-rendering

```powershell
node presentations\flyers\new-year\render.mjs

python -c "from PIL import Image; p=r'presentations/flyers/new-year/render/'; m=Image.open(p+'flyer-new-year-2160x2160.png').convert('RGB'); m.save(p+'flyer-new-year.pdf','PDF',resolution=300.0)"
```

Rendering requires Node 22+ and Chrome/Edge (path overridable with `CHROME_PATH`). The script logs `fonts: "loaded"`, `brokenImages: 0`, page size 1080x1080 and element boxes; check that the headline stays within the canvas and the info/contact/badge do not collide.
