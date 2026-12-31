# Go Study! - Flyer Podcasts

Campagne de lancement de la fonctionnalité **Podcasts** de Go Study (version 1.3.11, versionCode 23).

## Design

- Fond jaune signature Go Study (`#F5C842`) avec trame de points et disque ciel (`#8FD3F4`) derrière les téléphones
- Accroche noire en gras avec surligneur blanc : **« Tes cours, en audio. »**
- Deux vraies captures de l'app dans des cadres téléphone inclinés : la bibliothèque Podcasts (18 épisodes, filtres par matière et par classe) et le lecteur d'épisode avec lecteur persistant
- Carte blanche **« 18 leçons audio à écouter - Toutes les matières »**, pastille **« 100% GRATUIT »** et badge officiel **Get it on Google Play**
- Format carré 1080 x 1080 (Instagram, Facebook, WhatsApp), master 2x et PDF 300 dpi

## Fichiers

- `flyer-podcasts.html` - source 1080 x 1080 (police Nunito locale)
- `capture.mjs` - capture les écrans réels de l'app depuis le serveur de dev local
- `render.mjs` - rend les PNG 1080 et 2160 avec Chrome headless (serveur statique intégré)
- `assets/podcasts-library.png` - capture réelle de `/library/podcasts` (390 x 844 @3x)
- `assets/podcasts-player-compact.png` - capture réelle du lecteur d'épisode en lecture (390 x 844 @3x)
- `assets/google-play-badge.svg` - badge officiel Google Play
- `render/flyer-podcasts-1080x1080.png` - format réseaux sociaux
- `render/flyer-podcasts-2160x2160.png` - master 2x
- `render/flyer-podcasts.pdf` - PDF prêt à imprimer (7,2 x 7,2 pouces à 300 dpi)

## Copie

- Titre : **Tes cours, en audio.**
- Pastille : **Podcasts - Nouveau**
- Sous-titre : **À écouter partout, même hors connexion.**
- Carte : **18 leçons audio à écouter - Toutes les matières**
- Sticker : **100% gratuit**
- CTA : **Get it on Google Play**

## Re-rendu

Les captures sont déjà fournies. Pour les régénérer, lancer l'app locale puis :

```powershell
npm run dev
node presentations\flyers\podcasts\capture.mjs
```

Puis rendre le flyer et exporter le PDF :

```powershell
node presentations\flyers\podcasts\render.mjs

python -c "from PIL import Image; p=r'presentations/flyers/podcasts/render/'; m=Image.open(p+'flyer-podcasts-2160x2160.png').convert('RGB'); m.resize((1080,1080), Image.Resampling.LANCZOS).save(p+'flyer-podcasts-1080x1080.png', optimize=True); m.save(p+'flyer-podcasts.pdf','PDF',resolution=300.0)"
```

Le rendu nécessite Chrome ou Edge (chemin personnalisable avec la variable `CHROME_PATH`).
