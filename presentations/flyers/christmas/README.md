# Go Study! — Flyer de Noël

Campagne décembre 2026 : télécharger l'app, puis contacter WhatsApp pour recevoir un code de **1 mois d'essai premium offert**.

## Fichiers

- `flyer-christmas.html` — source 1080 × 1620 (police Nunito locale, icône de Noël, capture réelle de l'app)
- `build_icon.py` — génère l'icône de l'app entourée d'une couronne de Noël (`assets/gostudy-christmas-icon.svg` + `xmas-icon.html`)
- `assets/gostudy-christmas-icon.png` — icône de Noël rendue (720 × 720)
- `render/flyer-christmas-1080x1620.png` — format WhatsApp / Instagram
- `render/flyer-christmas-2160x3240.png` — master 2×
- `render/flyer-christmas.pdf` — PDF prêt à imprimer

## Copie

- Accroche : **Un mois offert pour réviser tout décembre.**
- Sous-titre : Téléchargez l'application, puis écrivez-nous sur WhatsApp pour recevoir votre code : 1 mois d'essai premium offert pour les fêtes.
- Contact : **+228 93 33 03 35**
- Mention : Offre de Noël · Décembre uniquement

## Re-rendu

```powershell
python presentations\flyers\christmas\build_icon.py
$env:FLYERS = '[{"name":"christmas-flyer","url":"http://127.0.0.1:5175/presentations/flyers/christmas/flyer-christmas.html","width":1080,"height":1620,"dsf":2,"settle":1200}]'
node presentations\flyers\render.mjs
```

Puis redimensionner le master 2160 × 3240 vers `render/flyer-christmas-1080x1620.png` et l'exporter en PDF (PIL, 300 dpi).
