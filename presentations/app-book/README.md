# Go Study! — Guide de l'app (FR)

Présentation « mini-livre » en français : 15 diapositives 16:9 (1920×1080) dans le thème des captures Play Store (jaune surligneur `#F5C842`, encre `#161616`, crème `#EFEAE4`, bleu ciel `#A3DDF6`, Anton + DM Sans), avec captures réelles de l'app en français.

## Contenu

| # | Diapositive | Rôle |
|---|---|---|
| 01 | Couverture | « Suivez. Visez. Réussissez. » + écran d'accueil |
| 02 | Sommaire | Sommaire des 12 chapitres (pages 03 → 14) |
| 03 | Le constat | Pourquoi suivre sa moyenne APC est compliqué |
| 04 | La solution | Les 4 piliers : Calculer, Simuler, Viser, Réviser |
| 05 | La moyenne APC | Formule APC (interro/devoir → composition, option 40/60), sous-totaux, appréciations, S1+S2 |
| 06 | Simulateur | Stratégie de Notes : tester les notes avant l'examen |
| 07 | Objectif & conseiller | Statuts Objectif dépassé / Sur la bonne voie / En retard + 3 matières à plus fort impact |
| 08 | La bibliothèque | Filtres, lecteur PDF, hors ligne, import de PDF, 100+ anciens sujets et livres |
| 09 | Hors ligne & au quotidien | Télécharger une fois, réviser partout, cours & actus, 5 téléchargements gratuits/mois |
| 10 | En 6 étapes | De la création du profil à la révision avec la bibliothèque |
| 11 | Systèmes & compatibilité | APC disponible ; JAMB/WAEC bientôt ; Android 7.0+ ; hors ligne ; FR/EN |
| 12 | Gratuit & Premium | 5 téléchargements/mois, jusqu'à 3 matières, codes prépayés 1 500 / 4 500 / 9 000 / 18 000 FCFA, 2 appareils max |
| 13 | Confiance & partenaires | SkyDrake, Lomé (Togo), Miracle Chidera, 10 collèges partenaires, 1 université (LBS), 100+ ressources |
| 14 | Télécharger & contact | Google Play, APK direct v1.3.10, WhatsApp +228 93 33 03 35, techmira77@gmail.com, site officiel |
| 15 | Clôture | « Suivez. Visez. Réussissez. » |

Tous les faits viennent du site officiel (`cible-your-smart-grade-guide` : Index, Features, HowItWorks, Systems, About, Download) et de l'app (tarifs `code-pricing.ts`, limites `premium-constants.ts`). Aucune statistique inventée ; APC uniquement ; pas de numéro de téléphone autre que +228 93 33 03 35.

## Fichiers

- `book.html` — source unique des 15 diapositives (polices et captures réutilisent `../playstore/`).
- `slides/NN-nom.png` — rendu 1920×1080 de chaque diapositive.
- `preview/contact-sheet.png` — aperçu 4 colonnes des 15 diapositives.
- `GoStudy-guide-fr.pdf` — PDF fusionné 15 pages, 20 × 11,25 in (1440 × 810 pt), fonds imprimés. Généré à partir des PNG des diapositives (une page = une diapositive), pour que les captures restent visibles dans les cadres téléphone à l'impression.
- `assets/founder.jpg` — portrait du fondateur repris du site.
- `render.mjs` — rendu headless (CDP) : PNG par diapositive, PDF et planche contact.

## Re-rendu

Mêmes prérequis que `../playstore` (Node 22+, Chromium headless avec débogage distant sur le port 9225, `--allow-file-access-from-files`). Voir `../playstore/README.md` pour la commande de lancement de Chromium.

```powershell
node presentations/app-book/render.mjs
```

Options : `CDP_URL=http://127.0.0.1:<port>` pour changer de port. Le script vérifie pour chaque diapositive que les polices sont chargées, les images présentes, sans débordement horizontal ni texte hors cadre, puis régénère les PNG, le PDF (15 pages) et la planche contact.
