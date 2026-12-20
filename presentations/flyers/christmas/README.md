# Go Study! — Flyer de Noël

Campagne décembre 2026 : télécharger l'app sur Google Play, puis contacter WhatsApp pour recevoir un code de **1 mois d'essai premium offert**.

## Design

- Fond rouge de Noël (`assets/xmas-backdrop.jpg`) avec branches de sapin, boules et bokeh doré
- Grande couronne de Noël transparente autour de l'icône de l'app (`assets/gostudy-christmas-icon.png`, 318 px)
- Téléphone incliné avec la vraie capture de l'app à gauche, titre + badge Google Play + contact WhatsApp à droite
- Badge officiel **Get it on Google Play** (`assets/google-play-badge.svg`)
- Format carré 1080 × 1080 (post Instagram / Facebook / WhatsApp, comme la référence)

## Fichiers

- `flyer-christmas.html` — source 1080 × 1080 (police Nunito locale)
- `build_icon.py` — génère l'icône de Noël sur fond transparent (`assets/gostudy-christmas-icon.svg` + `xmas-icon.html`) ; le rendu PNG nécessite `omitBackground` dans `render.mjs`
- `render/flyer-christmas-1080x1080.png` — format réseaux sociaux
- `render/flyer-christmas-2160x2160.png` — master 2×
- `render/flyer-christmas.pdf` — PDF prêt à imprimer

## Copie

- Titre : **Un mois offert pour réviser tout décembre.**
- CTA : **Get it on Google Play**
- Contact : **Recevez votre code sur WhatsApp — +228 93 33 03 35**

## Re-rendu

```powershell
python presentations\flyers\christmas\build_icon.py

$env:FLYERS = '[{"name":"xmas-icon","url":"http://127.0.0.1:5175/presentations/flyers/christmas/xmas-icon.html","width":720,"height":720,"dsf":1,"settle":1200,"omitBackground":true}]'
node presentations\flyers\render.mjs
Copy-Item presentations\flyers\render\xmas-icon.png presentations\flyers\christmas\assets\gostudy-christmas-icon.png -Force

$env:FLYERS = '[{"name":"christmas-flyer","url":"http://127.0.0.1:5175/presentations/flyers/christmas/flyer-christmas.html","width":1080,"height":1080,"dsf":2,"settle":1200}]'
node presentations\flyers\render.mjs
```

Puis redimensionner le master 2160 × 2160 vers `render/flyer-christmas-1080x1080.png` et l'exporter en PDF (PIL, 300 dpi).
