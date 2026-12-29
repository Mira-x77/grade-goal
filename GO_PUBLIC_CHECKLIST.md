# GoStudy — Official Public Launch Checklist (24-Hour Build)

> **Created:** 26 Dec 2026 · **Deadline:** 27 Dec 2026 (24h)
> **Release:** GoStudy **1.3.10** (versionCode **22**) · `com.gostudy.student` · Android 7.0+ (minSdk 24)
> **Positioning:** APC grading + Tle D past papers & books · West Africa · **APC only** (JAMB/WAEC = "Coming soon")
> **Live website:** https://goostudy.vercel.app · **Support:** WhatsApp **+228 93 33 03 35** · **Email:** techmira77@gmail.com
> **Notation:** `[x]` already built · `[ ]` to do today · `[!]` decision/risk to settle

---

## 0. The 10 things that actually block "going public" today

- [ ] **Upload the release** — `releases/GoStudy-1.3.10-v22/` AAB + mapping zip → Play Console → send to **Production 100%** (internal test first, 15 min).
- [ ] **Play Store visual assets** — 1 feature graphic (1024×500, **missing**) + 4–8 fresh phone screenshots (1080×1920; 4 English frames at `presentations/playstore/screenshots/` + 4 French frames at `presentations/playstore/screenshots/fr/`). French app presentation deck ready at `presentations/app-book/GoStudy-guide-fr.pdf` (15 slides, FR).
- [ ] **New Play listing copy** — current doc (`PLAY_STORE_RELEASE_CHECKLIST.md`) is stale **v1.2.0** (French/AEFE/Nigerian/75+ papers). Replace with 1.3.10 APC-only copy below.
- [ ] **Store compliance forms** — Data safety, content rating, target audience **13+**, ads "No", app access, account deletion path + URL (app has sign-in accounts but **no in-app delete-account** — Play requires this).
- [ ] **Payment collection decision** — no online gateway exists today. Launch with: **cash at school registry/partners** + **WhatsApp order → mobile money → manual code**. Confirm price grid.
- [ ] **Code stock + end-to-end redemption test** — generate printable codes in admin panel, redeem ONE unused code on a signed-in non-anonymous account (never done live yet).
- [ ] **Country availability** — set Play Console countries. Recommendation for today: **Togo first** (see §4).
- [ ] **Standardize the WhatsApp number** — site/app/flyers all use `+228 93 33 03 35`. Keep it everywhere.
- [ ] **Redeploy the website** — prod currently serves an **old 14.4 MB APK**; current commit `e5c6e36` has 12.5 MB `1.3.10`. `vercel --prod` + verify.
- [ ] **Launch kit** — fresh flyers + QR + FR/EN student group-chat messages + partner/registry pitch (copy blocks below).

---

## 1. 24-hour schedule (work top to bottom)

| Slot | Focus | Output |
|---|---|---|
| T+0–1h | Lock decisions: prices, country = Togo, WhatsApp number, payment flow, free-trial (Christmas) end date | One note pinned in WhatsApp "Notes to self" |
| T+1–4h | Play Console: upload AAB + mapping, write listing, upload icon | Release in **Internal testing** |
| T+4–7h | Feature graphic + 4–6 screenshots (FR primary, EN optional) | PNG/JPG set in `releases/GoStudy-1.3.10-v22/store/` |
| T+7–9h | Compliance forms + privacy/terms alignment + account deletion path | All Play "App content" sections green |
| T+9–11h | Generate + print code sheets, test redemption, prepare WhatsApp order flow | Working money path |
| T+11–13h | Deploy website, verify APK, links, legal pages | Prod live = 1.3.10 |
| T+13–16h | Fresh flyers (A4 FR, square FR/EN, story, registry one-pager) + QR | Render files ready |
| T+16–18h | Student group-chat messages, DM scripts, partner outreach | Ready-to-paste texts |
| T+18–20h | Real-device QA on Play internal build (Android 7 / 10 / 14) | Bug list = zero blockers |
| T+20–21h | Promote to **Production 100%**, verify country + device catalog | App publicly live |
| T+21–24h | Announce in groups, send to partners, log first orders, monitor crash/vitals/WhatsApp | Day-1 report |

---

## 2. Google Play Console — submission (P0)

### 2.1 Release upload
- [ ] Play Console → app `com.gostudy.student` → **Release → Testing → Internal testing** (or Production if no blockers).
- [ ] Upload `releases/GoStudy-1.3.10-v22/GoStudy-1.3.10-v22.aab` (12,273,407 bytes).
- [ ] Upload `releases/GoStudy-1.3.10-v22/GoStudy-1.3.10-v22-mapping.zip` (R8 mapping).
- [ ] Release notes EN + FR (use blocks in §7; put FR on the French listing).
- [ ] **Production → Countries/regions** = target list (§4). **Rollout = 100%.**
- [ ] Check **Reach and devices → Device catalog**: no accidental manual exclusions (previous issue: phones couldn't find the app). Also check **App bundle explorer** for device support.
- [ ] `PLAY_STORE_RELEASE_CHECKLIST.md` is outdated — do not copy from it; use §7 below.

### 2.2 Store listing — graphics
| Asset | Play requirement | Status |
|---|---|---|
| App icon | 512×512, 32-bit PNG | `[x]` `resources/icon.png` is 512×512 ARGB — upload/verify |
| Feature graphic | 1024×500 PNG/JPG (24-bit, no alpha) | `[ ]` **MISSING — build** |
| Phone screenshots | 4–8, 1080×1920 (9:16), PNG/JPG, max 8 MB each | `[x]` 4 English frames at `presentations/playstore/screenshots/` + 4 French frames at `presentations/playstore/screenshots/fr/` |
| 7"/10" tablet screenshots | up to 8 each | `[ ]` optional — skip today; target phones only |
| Promo video | YouTube URL | skip |

**Feature graphic brief (build in HTML/CSS or image generator):**
- 1024×500 canvas, brand navy `#0B2545` / blue, snow optional (season).
- Left: **GoStudy** wordmark + FR tagline: « Votre moyenne APC, votre cible, vos sujets Tle D. »
- Right: tilted phone mockup with current Home screen (`app-home.jpg`), safe-zone margins ~60px.
- No Play badges, no "best app" claims, no fake stats, no French/AEFE/Nigerian mentions.

**Screenshots to ship (built from real current app — light theme, APC, English/French):**
- [x] **French set (primary for Togo)** — 4 frames built at 1080×1920 in `presentations/playstore/screenshots/fr/` (`01-notes`, `02-simulateur`, `03-cible`, `04-bibliotheque`), from fresh French UI captures in `presentations/playstore/assets/screens-fr/` (real French app UI; source strings localized in `i18n.ts` + `target-advisor.ts`). Preview: `presentations/playstore/preview/contact-sheet-fr.png`.
- [x] **English set** — 4 frames built at 1080×1920 in `presentations/playstore/screenshots/` (`01-grades`, `02-simulator`, `03-target`, `04-library`); French default listing + English translation covers both.
- [x] Recomposed into branded 1080×1920 framed flyers (EN + FR); captions are real features: « Moyenne APC en direct », « Simulez vos notes », « Objectif 14–20 », « Toute votre bibliothèque ».
- [x] Keep captions legible at thumbnail (~230 px tall); headline 164 px, subtitle 46 px.
- [ ] Upload the final sets in Play Console (FR default listing + EN translation) in order 01 → 04. Re-render with `node presentations/playstore/render.mjs` (EN) / `--fr` (FR). (Checklist previously targeted `releases/GoStudy-1.3.10-v22/store/`.)
- [x] **French app presentation deck** — 15-slide 16:9 FR mini-book (`presentations/app-book/GoStudy-guide-fr.pdf`, slides + contact sheet in `presentations/app-book/`), all-French, bold screenshot theme, Sommaire included; facts from the live site and app source.

### 2.3 App content / compliance (Play Console → Policy → App content)
- [ ] **Privacy policy:** `https://goostudy.vercel.app/privacy` (currently 200 OK).
- [ ] **App access:** core features work as guest; premium code redemption requires sign-in → choose "Some functionality is restricted" and give reviewer steps (guest → Profile → sign in → enter test code) OR make sure reviewer can proceed. Have 1 test code ready.
- [ ] **Ads:** No.
- [ ] **Content rating (IARC):** category Education; no violence/sex/language/drugs → Everyone.
- [ ] **Target audience:** **13+** (secondary school + university). Do **NOT** select under-13: it triggers Families policy. Fix privacy policy line "intended for students of all ages including those under 13" → align to 13+ (or complete Families compliance; not feasible in 24h).
- [ ] **Data safety:** declare honestly — name, email (Google/Apple/email sign-in), user ID, premium/download status, download history, device ID, session analytics (~90 days); cloud sync via Supabase; files downloaded. No ads, no data sale.
- [ ] **Financial features:** No (not a financial service). See payment-policy warning in §3.
- [ ] **Account deletion (blocker if accounts exist):** app supports Google/Apple/email sign-in but has **no "Delete account"** in-app and no public deletion URL. Play requires both a web link and in-app path. Minimum for today: add public deletion page (site route/Google Form/mailto with subject "Delete my account") + link it in Settings/Profile; then add in-app request. Fill Play "Data deletion" URL with that page.
- [ ] **Government / news / health:** No.

---

## 3. Payment collection — what exists now + 24h plan

**Current state (verified in code):**
- No online gateway (no CinetPay, PayDunya, Flutterwave, Stripe, etc.). No Play Billing.
- **Prepaid access codes:** format `XXXX-XXXX-XXXX`, one-time use, durations **1 / 3 / 6 / 12 months**; default prices **1,500 / 4,500 / 9,000 / 18,000 FCFA** (editable in admin `app_config`).
- Codes are generated in **admin panel** (`exam-library-admin` → subscription → generate/print codes) and stored in Supabase `subscription_codes`; printed as tear-off sheets.
- App instructions (`How to get code`) tell students: **go to school registry/secretary**, say you use GoStudy, give your profile name, **pay the registry**, receive code, enter it in app.
- Redemption needs a **signed-in (non-guest) account**; premium is server-enforced, **2-device limit**; expiry preserved.
- Premium page also has a **"WhatsApp order" button** → `wa.me/22893330335`.

**Decide today (pick one primary, keep it simple):**
- [ ] **Option A (recommended for 24h, 0 setup cost):** codes sold **for cash at school registry/partners** (printed sheets) + **WhatsApp direct order** → student pays **T-Money / Flooz (Togo mobile money)** to your merchant number → you verify → generate code in admin → send code. Track in a ledger.
- [ ] **Option B (post-launch):** automated checkout (PayDunya / CinetPay / Semoa / Flutterwave) on website → webhook auto-sends code. Needs merchant KYC (days, not today).
- [ ] **Option C (post-launch):** Google Play Billing subscriptions for in-app purchase (15% fee) if you want Play-native payments.
- [ ] Confirm final price grid (1/3/6/12 months) and set it in admin → App Settings (matches `DEFAULT_CODE_PRICING`).
- [ ] Confirm **who collects cash** (your number/agent), **receipt template**, refund/duplicate policy, and write it in Terms (currently Terms have **no payment/refund clause** — add one for paid codes, expiry, 2-device limit, no-sharing, lost code).
- [ ] Prepare WhatsApp Business profile (name "GoStudy", number +228 93 33 03 35, FR/EN greeting + away message, order flow message in §7).
- [ ] Stock: generate and print code sheets in admin **only from your own login**; record serial ranges per partner/registry; keep a simple sheet: date · name · phone · plan · amount · payment ref · code · sent (yes/no) · redeemed (yes/no).
- [ ] **Live redemption test (P0):** signed-in non-guest test account + 1 unused code → Premium active + expiry correct + second phone blocked by 2-device limit + invalid code error. Use a test code; mark it as used/test in ledger.
- [ ] [!] **Play policy risk:** a "buy a code on WhatsApp / mobile money" CTA inside the Play build can be read as steering to an external payment method for digital goods. Safe today: keep the in-app flow as **"I have a code / Enter code"** and sell the **prepaid code** as a voucher from schools/partners; if Play flags the WhatsApp purchase button, submit an update hiding purchase CTAs (redeem only). Do not link to a mobile-money checkout page inside the Play app until using Play Billing.

---

## 4. Target countries (as of now)

**What the product actually is today:** French/English UI · **APC only** · Togolese content (87 Tle D papers: BAC Togo, UEMOA, séries A4/C/D/E/F/G) · prices in **FCFA (XOF)** · Togo flag & Togo governing law · partner schools in Togo · Togo WhatsApp numbers.

| Wave | Countries | Ready? | Notes |
|---|---|---|---|
| **Launch (today)** | **Togo** | Yes | Home market · Lomé schools/registries · BAC/BEPC Togo papers · T-Money/Flooz · French primary listing |
| **30–60 days** | **Bénin, Burkina Faso** | Needs work | Same APC/French/XOF/mobile-money model; need local series/exam papers + local partner/registry + payment numbers |
| **Later** | Côte d'Ivoire, Sénégal, Mali, Niger, Guinée | Needs work | Add local content, payment & school partners before listing |
| **Only after JAMB/WAEC ship** | Nigeria, Ghana | No | App shows JAMB/WAEC "Coming soon" — do not market there yet |

- [ ] Play Console countries: **Togo** today. Add Benin/Burkina only when local papers + payment + support exist (avoid worldwide listing → bad reviews from unsupported curricula).
- [ ] Play listing translations: **French (default for Togo)** + English. Store listing languages = French + English.
- [ ] Website copy keeps "West Africa / APC" positioning (fine), but do not promise country-specific exams you don't carry.
- [ ] Decide later (not today): Benin/Burkina code pricing in FCFA stays valid; mobile money numbers differ per country (T-Money/Flooz = Togo; MTN MoMo/Moov Money = Benin; Orange Money/Moov = Burkina).

---

## 5. Current partners & claims (verify before public)

**Listed on the website today (`cible-your-smart-grade-guide/src/pages/Index.tsx`):**
- Academic partners: **Ecole Internationale Mariam**, **Génération NDA**, **Collège St Joseph**, **SIGMA**, **"Partner School"** (⚠ placeholder — logo file `oip1.webp`), **Lomé Business School (LBS)**, **ESCSI – English Speaking Catholic Schools International**.
- Course partners: **EdoMatch**, **Brain Tech**.
- Stats bar claims: **10 Partner Colleges in Togo** · **1 University Partner: LBS** · **100s Past Exam Papers & Books**.

**Do today:**
- [ ] Replace/remove the **"Partner School"** placeholder logo + label (looks unfinished on a public page).
- [ ] Verify each partner is **actually current**; remove any logo you don't have permission/relationship for. Confirm the "10 Partner Colleges" count is true or soften it.
- [ ] Pick **2–3 anchor launch partners** (ideally Togo schools/registries with student reach): confirm a contact person + WhatsApp, logo usage OK, how they will sell codes (consignment printed sheets vs WhatsApp orders), and share the A4 poster + registry one-pager.
- [ ] Give each partner: printed code sheets (with serial range recorded), poster, student group-chat message to forward, your direct WhatsApp.
- [ ] Ask 1–2 partners/students for a 1-line testimonial/photo permission (optional, post-launch — do not invent).
- [ ] Add partner/registry pitch message (§7.5) — ready to send.

---

## 6. Assets inventory (what you already have vs missing)

| Asset | Where | Status |
|---|---|---|
| AAB v22 (1.3.10) + mapping zip + APK + notes | `releases/GoStudy-1.3.10-v22/` | `[x]` built & signed |
| App icon 512×512 32-bit PNG | `resources/icon.png` | `[x]` ready for Play upload |
| Current real app screenshots (780×1688) | `cible-your-smart-grade-guide/src/assets/app/app-{home,simulator,library,profile}.jpg` + FR captures `presentations/playstore/assets/screens-fr/*.jpg` | `[x]` raw; 4 branded 1080×1920 EN frames at `presentations/playstore/screenshots/` + 4 FR frames at `presentations/playstore/screenshots/fr/` |
| French app guide (15 slides + PDF) | `presentations/app-book/` | `[x]` `GoStudy-guide-fr.pdf` + per-slide PNG + contact sheet |
| Feature graphic 1024×500 | — | `[ ]` **missing** |
| Play listing copy 1.3.10 | — | `[ ]` **missing** (old doc is v1.2.0) |
| Old 5-format flyer set | `presentations/flyers/` + `render/1x/` | `[!]` **stale**: shows streak 7 days, French + Nigerian GPA, "Android & Web", "60+ papers", old name/claims |
| Christmas flyer (1080², 2160², PDF) | `presentations/flyers/christmas/render/` | `[!]` Dec-only offer, number **93 33 03 35** now correct, "1 mois offert" promise; valid until **31 Dec** or retire |
| Website (live) | https://goostudy.vercel.app | `[!]` prod serves **old APK 14,461,749 B**; latest commit `1.3.10` APK = **12,536,141 B** (SHA-256 `721B7F36…62C846`) |
| Access-code admin panel | `exam-library-admin/` (localhost 3001) | `[x]` generate/print 1/3/6/12-month codes |
| Premium pricing default | 1,500 / 4,500 / 9,000 / 18,000 FCFA | `[x]` editable in admin |
| QR code | `public/QR Code 72909206.png` (app repo) | `[!]` 1 KB, destination unknown — regenerate for Play URL |
| Sitemap.xml | website | `[ ]` missing (robots OK) |

---

## 7. Ready-to-paste copy (build these into Play / WhatsApp / flyers)

### 7.1 Play Store listing — English
**App name (≤30):** `GoStudy: APC Grades & Papers`
**Short description (≤80):** `APC average calculator, target tracker and Tle D past papers.`
**Full description:**
```
GoStudy is the study companion for West African students on the APC system.

📊 APC GRADE TRACKER
Enter your classwork and exam marks and see your moyenne update live (20-point scale, coefficients, 40/60 weighting, subject-group subtotals, teacher appreciations).

🎯 TARGET ADVISOR
Set your target range at onboarding (e.g. 14–20). See instantly if you're Surpassing, On Track or Behind, and which subjects will move your average the most.

🧪 SCORE STRATEGIZER
Simulate upcoming composition marks before exam day and know the score you need.

📚 PAPER LIBRARY
Search Tle D past exam papers and books with real first-page previews. Read in-app or download for offline study. Free plan: 5 downloads every month. Unlock unlimited downloads with a prepaid access code from your school registry or partner.

🔒 OFFLINE-FIRST
Your data, downloaded papers and books work offline, and sync when connected.

🌍 ENGLISH & FRENCH
Switch language anytime.

APC (West Africa) is available now. JAMB and WAEC support is coming soon.

GoStudy is free to start. GoStudy is a product of SkyDrake. Past papers are publicly available or used with permission; GoStudy is not affiliated with any examination board.
```

### 7.2 Play Store listing — Français
**Nom de l'application (≤30) :** `GoStudy : Notes APC & Sujets`
**Description courte (≤80) :** `Moyenne APC, objectif et sujets d'examen Tle D pour réussir.`
**Description complète :**
```
GoStudy accompagne les élèves de l'Afrique de l'Ouest dans le système APC.

📊 SUIVI DES NOTES APC
Saisissez vos notes de classe et de composition : votre moyenne /20 se met à jour en direct (coefficients, pondération 40/60, sous-totaux par groupe de matières, appréciations).

🎯 CONSEILLER D'OBJECTIF
Fixez votre fourchette cible dès l'inscription (ex. 14–20). Voyez si vous êtes en avance, sur la bonne voie ou en retard, et les matières qui feront progresser votre moyenne.

🧪 STRATÉGISTE DES NOTES
Simulez vos notes de composition avant l'examen et découvrez la note nécessaire pour atteindre votre cible.

📚 BIBLIOTHÈQUE DE SUJETS
Recherchez des sujets d'examen et livres Tle D avec un vrai aperçu de la première page PDF. Lisez dans l'application ou téléchargez pour réviser hors ligne. Offre gratuite : 5 téléchargements par mois. Débloquez les téléchargements illimités avec un code d'accès prépayé vendu au secrétariat de votre établissement ou chez nos partenaires.

🔒 FONCTIONNE HORS LIGNE
Vos données, sujets et livres téléchargés fonctionnent hors ligne et se synchronisent dès que vous êtes connecté.

🌍 FRANÇAIS & ANGLAIS
Changez de langue à tout moment.

APC (Afrique de l'Ouest) est disponible. JAMB et WAEC arrivent bientôt.

GoStudy est gratuit pour commencer. GoStudy est un produit de SkyDrake. Les sujets sont publics ou utilisés avec autorisation ; GoStudy n'est affilié à aucun office d'examen.
```

### 7.3 Release notes 1.3.10 (≤500 chars)
**EN:**
```
GoStudy 1.3.10 — ready for the new school term:
• APC-only onboarding (JAMB / WAEC coming soon)
• Paper Library with real PDF first-page previews
• 5 free downloads per month; unlock unlimited with a prepaid access code
• Score Strategizer & Target Advisor improvements
• Faster in-app PDF reader and offline downloads
• Bug fixes and performance improvements
```
**FR:**
```
GoStudy 1.3.10 — prêt pour la rentrée :
• Parcours APC uniquement (JAMB / WAEC bientôt)
• Bibliothèque avec aperçus réels des sujets PDF
• 5 téléchargements gratuits par mois ; illimité avec un code prépayé
• Améliorations du Stratégiste et du Conseiller d'objectif
• Lecteur PDF et téléchargements hors ligne plus rapides
• Corrections et performances
```

### 7.4 Student group-chat messages (forwardable)

**FR — WhatsApp / Telegram groups (short, ≤400 chars):**
```
📚 GoStudy — l'app pour suivre ta moyenne APC et réviser avec les sujets Tle D.

✅ Moyenne /20 en direct · objectif 14–20
✅ Simulateur de notes avant compo
✅ Sujets & livres Tle D avec aperçus PDF
✅ 5 téléchargements gratuits/mois · marche hors ligne

👉 Google Play : https://play.google.com/store/apps/details?id=com.gostudy.student
👉 APK direct : https://goostudy.vercel.app/download
```

**FR — follow-up (premium / code):**
```
💡 Besoin de télécharger plus de 5 sujets par mois ?
Code prépayé GoStudy : 1 mois = 1 500 FCFA (3/6/12 mois dispo).
Disponible au secrétariat de ton école ou sur WhatsApp : https://wa.me/22893330335
```

**EN — WhatsApp / Telegram groups:**
```
📚 GoStudy — track your APC moyenne and revise with Tle D past papers.

✅ Live /20 average · target 14–20
✅ Simulate marks before exams
✅ Tle D papers & books with PDF previews
✅ 5 free downloads/month · works offline

👉 Google Play: https://play.google.com/store/apps/details?id=com.gostudy.student
👉 Direct APK: https://goostudy.vercel.app/download
```

**EN — follow-up:**
```
💡 Need more than 5 downloads a month?
GoStudy prepaid code: 1 month = 1,500 FCFA (3/6/12 months available).
Ask at your school registry or on WhatsApp: https://wa.me/22893330335
```

**Status / Story caption (FR):**
```
Moyenne APC en direct + sujets Tle D dans une seule app 📚
Gratuit sur Google Play → GoStudy
```
**Status / Story caption (EN):**
```
Live APC average + Tle D past papers in one app 📚
Free on Google Play → GoStudy
```

**Class rep / teacher / group-admin (FR):**
```
Bonjour 👋 Voici GoStudy, une app gratuite pour les élèves de la zone APC : suivi de la moyenne /20 (coefficients, 40/60), objectif personnalisé, simulateur de notes et bibliothèque de sujets Tle D avec aperçus PDF. 5 téléchargements gratuits par mois, puis code prépayé au secrétariat. Android 7+ : https://play.google.com/store/apps/details?id=com.gostudy.student — Merci de partager dans le groupe de la classe 🙏
```

**DM to a student (first contact):**
```
Salut [Prénom] 👋 J'ai vu que tu prépares le BAC. GoStudy calcule ta moyenne APC en direct et donne les sujets Tle D. C'est gratuit à télécharger : https://play.google.com/store/apps/details?id=com.gostudy.student — dis-moi ce que tu en penses 🙏
```
**DM follow-up:**
```
Tu as pu essayer GoStudy ? Si tu veux plus de 5 téléchargements par mois, un code 1 mois est à 1 500 FCFA — je peux t'aider ici : https://wa.me/22893330335
```

### 7.5 Partner / school-registry outreach

**School registry / partner pitch (FR, WhatsApp):**
```
Bonjour [Nom], GoStudy est l'application APC utilisée par les élèves pour suivre leur moyenne et télécharger les sujets Tle D (5 téléchargements gratuits/mois). Nous proposons à votre établissement de vendre des codes prépayés à vos élèves (1 500 FCFA/mois, 3/6/12 mois), avec fiches de codes imprimées et affiche pour le secrétariat. Puis-je vous envoyer le document partenaire et passer 10 minutes cette semaine ? — [Votre nom], SkyDrake / GoStudy, WhatsApp +228 93 33 03 35.
```
**Partner follow-up / launch share:**
```
GoStudy est maintenant sur Google Play 🎉 Merci de partager ce message aux élèves : [insérer message groupe FR]. Les fiches de codes et l'affiche sont prêtes — je passe les déposer ou je vous les envoie ?
```

### 7.6 WhatsApp order auto-reply (if using mobile money)
```
Bonjour 👋 Merci pour votre intérêt pour GoStudy.
Tarifs : 1 mois 1 500 FCFA · 3 mois 4 500 · 6 mois 9 000 · 12 mois 18 000.
Pour commander : envoyez le montant au [NUMÉRO T-MONEY / FLOOZ — nom du bénéficiaire], puis envoyez ici : capture de paiement + nom complet + durée choisie.
Nous vous envoyons votre code d'accès GoStudy dès vérification. (Le code s'active dans Profil → Premium → J'ai un code.)
```

---

## 8. Flyers / graphics to build today

**Rules:** brand "Go Study! / GoStudy · a SkyDrake product" · APC only · Android 7+ · correct WhatsApp **+228 93 33 03 35** · current screenshots only (no streak, no French/AEFE/Nigerian systems, no "web version", no fake stats) · QR + Play link.

- [ ] **A4 FR poster** (2480×3508 → PDF 300 dpi) — school noticeboards / registry counters. Headline: « Ta moyenne APC. Ton objectif. Tes sujets Tle D. » · 3 bullets (suivi moyenne / simulateur / bibliothèque) · phone mockup with Home screen · QR Play Store + `play.google.com/store/apps/...` + "Gratuit · Android 7+" · WhatsApp +228 93 33 03 35 · SkyDrake footer.
- [ ] **Square 1080×1080 FR + EN** — WhatsApp status/feed, Instagram, Facebook. Headline FR: « Ton BAC commence par ta moyenne. » + Play badge/QR.
- [ ] **Story 1080×1920 FR** — WhatsApp/Instagram/TikTok story. Short 3-line hook + link sticker/QR.
- [ ] **School / registry one-pager A4** — what GoStudy is, pricing tiers (1/3/6/12 months), how code sales work (printed sheets, record serials), what the school gets, 3 steps to start, contact WhatsApp/email.
- [ ] **Christmas flyer:** decide today — either (a) keep 1-month free trial until **31 Dec** with the current number `+228 93 33 03 35`, or (b) retire it and post the new evergreen square/story. Do not advertise if you can't fulfill free codes.
- [ ] **New QR code** → `https://play.google.com/store/apps/details?id=com.gostudy.student` (test scan from a phone). Keep a small "ou goostudy.vercel.app" text fallback; mention Android 7+.
- [ ] Social profile kit (if accounts are created/reactivated): profile = app icon, bio FR/EN: « GoStudy — moyenne APC, objectif et sujets Tle D. Gratuit sur Google Play. Appli de SkyDrake. », same link, same WhatsApp.
- [ ] Export platform sizes: `flyer-*-fr-1080.png`, `story-fr-1080x1920.png`, `poster-a4-fr.pdf`, `registry-onepager.pdf` into a single `launch/` folder for easy sharing.

---

## 9. Website, legal & support (quick passes)

- [ ] **Deploy prod:** `cd cible-your-smart-grade-guide && npx vercel --prod` (or push → Vercel auto-deploy). Verify `https://goostudy.vercel.app/GoStudy.apk` = **12,536,141 bytes** (current prod = 14,461,749 B old build) and SHA-256 `721B7F366B72B52CEA1CE63E2BB4993F20DCF2E1E407DB8915FD16E8D262C846`.
- [ ] Check prod pages: `/`, `/features`, `/systems`, `/how-it-works`, `/about`, `/download`, `/privacy`, `/terms` — no console errors, no calculator section, no dead links. Confirm Play link opens the live listing and `/download` APK downloads `GoStudy-1.3.10.apk`.
- [ ] Add **account deletion page** on site (or dedicated URL) and link it from app Settings/Profile + Play Console data deletion field.
- [ ] **Privacy policy:** change "all ages including under 13" → 13+ (or complete Families). Ensure it mentions Supabase/local storage, code redemption, downloads.
- [ ] **Terms:** add paid access codes section — prices, duration, 1-time use, 2-device limit, no sharing, expiry, refund/duplicate policy, lost-code policy, contact.
- [ ] Add optional `public/sitemap.xml` and update `WEBSITE-UPDATES-SUMMARY.md`/README only if time (not blocking).
- [ ] Support readiness: WhatsApp Business auto-reply (§7.6), email `techmira77@gmail.com` monitored, response template for "code doesn't work / payment sent / app won't install".
- [ ] Confirm **One WhatsApp number** everywhere: site, app, flyers, WhatsApp Business = **+228 93 33 03 35**.

---

## 10. Pre-launch QA (real device, ~30 min per phone)

- [ ] Install from **Play internal testing link** on a real phone (ideally Android 7-ish/10/14): fresh install → Welcome → "Continue without signing" → onboarding (Name → APC → Lycée → Tle → Série D → semester → target → subjects) → Home dashboard shows average.
- [ ] Sign in with Google → add marks → Strategizer → switch FR/EN → download a Tle D paper → open PDF preview (first page correct) → turn on airplane mode and open downloaded paper.
- [ ] Redeem test code on signed-in account → premium active, expiry right; try same code again → rejected; try on 2nd device beyond limit → blocked.
- [ ] Direct APK from site installs over/alongside Play build (same signature `CN=skydrake`), version shows 1.3.10.
- [ ] Check Play pre-launch report (if available) for crashes/accessibility; fix only blockers.
- [ ] Verify snow / animations on website don't block buttons on mobile; site loads fast.
- [ ] Final Play Console: countries = Togo (or chosen list), production 100%, release notes in both languages, screenshots order (best screen first).

---

## 11. After publishing — first 72h

- [ ] Pin group-chat message in your main student groups (FR primary, EN secondary).
- [ ] Ask 2–3 anchor partners to post/forward same day; give them the square flyer + message.
- [ ] Log every order/redemption in the ledger; reconcile mobile money received vs codes sent.
- [ ] Watch Play Console: crashes/vitals, ANRs, reviews; reply to reviews in FR/EN within 24h.
- [ ] Track: installs, day-1 active, code redemptions, free download quota hits, WhatsApp questions, top crash.
- [ ] Collect 5 testimonials/feedback (ask in DM) → use in next flyer/site update.
- [ ] Next week: Benin/Burkina content + payment research, automated checkout (PayDunya/CinetPay/Semoa), Play Billing decision, localized papers, iOS/desktop later.

---

## 12. Explicitly NOT for today (avoid scope creep)

- Bulk upload of 11k unpublished PDFs (R2 10 GB cap) — keep current library.
- New grading systems (JAMB/WAEC/French), streak (deleted on purpose), web app version.
- Automated payment gateway / KYC, Play Billing migration, custom domain, iOS build.
- Rebuilding v22 AAB unless Play rejects it; if rejected, fix only the reported issue.
