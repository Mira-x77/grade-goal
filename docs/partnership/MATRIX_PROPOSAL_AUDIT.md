# Matrix Industrie partnership proposal - fact check against the app

Audit of every product claim in the draft proposal, checked against the code
and the live R2 catalogue on 18 December 2026 (updated from 24 November 2026).
Nothing in this file changes the app; it lists what the proposal may say today,
what must be reworded, and what would have to be built for the rest to be true.

Verdict: **the app supports most of the "About GoStudy" section, but four
commercial claims are not backed by the product yet - "plus de 1 000 sujets"
(actually 450 papers + 416 books = 866 documents), advertising metrics, the
Courses menu, and one code = one device. The library is now R2-only end to end
(app and admin).**

---

## 1. Claims that are true today

| Proposal claim | Reality | Evidence |
|---|---|---|
| Grade calculator with the right coefficients per system | APC, French/AEFE and Nigerian University engines, each with its own coefficient rules | `src/lib/grading-{apc,french,nigerian}.ts`, `grading-engine-registry.ts` |
| Target tracker | "Surpassing / On track / Behind" analysis against the student's goal | `src/lib/target-advisor.ts`, `src/test/target-advisor.test.ts` |
| What-if simulator | Dedicated screen where marks are changed and the average recomputed | `src/pages/Simulator.tsx`, route `/simulator` |
| Study planner | Schedule screen (today/week tabs) plus local reminders | `src/pages/ScheduleManager.tsx`, `notification-scheduler.ts` |
| Exam library, downloadable offline | 450 papers, 416 books (2.09 GB, 2002-2027); served from the R2 static catalogue, cached in IndexedDB; downloads saved to the device and reopen offline | live `catalog/papers.json`, `books.json` on R2; `src/services/staticCatalog.ts`, `downloadService` |
| Book library | 416 books in the same R2 catalogue (every row has a cover and an R2 PDF) | live `catalog/books.json` |
| Feeds page | "Actus" tab with 5 published posts, images and external links | `src/pages/Courses.tsx`, `catalog/feed.json` |
| Free plan: 3 subjects, 5 downloads/month | Enforced in code | `FREE_SUBJECT_LIMIT = 3`, `FREE_DOWNLOAD_LIMIT = 5` |
| Premium by activation code, no card | Codes are redeemed in-app and bind to devices; once the success screen appears, no screen asks for a code again until expiry | `RedeemCodeSheet.tsx`, migrations `019`, `023`, `src/contexts/AppConfigContext.tsx` |
| Premium price 18,000 FCFA/year | Matches the pricing table (1,500 FCFA/month, 18,000 FCFA/12 months) | `src/lib/code-pricing.ts` |
| Android ~15 MB, plus web | APK 12.5 MB (1.3.8, versionCode 20), AAB 12.3 MB; web build shipped | `releases/GoStudy-1.3.8-v20/`, `dist/` |
| French and English | Two locales, French by default | `src/lib/i18n.ts` (`Language = "en" \| "fr"`) |
| Storage 1 GB exceeded, PDFs and feed now on R2, auth and code sync on hold | Library state today: all paper/book PDFs, previews and covers are on R2 (2.09 GB, free tier is 10 GB); app and admin no longer read Supabase for papers/books. Supabase is still used for auth/premium codes and APK update storage - verify the project status before sending | `scripts/r2/migrate_supabase.py`, `exam-library-admin/src/lib/r2-catalog.ts` |
| No phone number, location, contacts or payment details | Manifest asks only for internet, storage, notifications, vibration; guest mode needs no account | `AndroidManifest.xml`, `guest-auth.ts` |
| Offline-first | Library catalogue is cached in IndexedDB, filters work offline, and already-downloaded files reopen offline | R2 static catalogue + IndexedDB cache (`src/services/staticCatalog.ts`); `catalogue-services.test.ts` |

## 2. Claims that are wrong or overstated - reword

| Proposal says | Actual | Fix |
|---|---|---|
| "plus de 1 000 sujets" / "60+ papers (BAC, BEPC, Probatoire, 2015-2024)" | **450 exam papers + 416 books = 866 documents** (2.09 GB), 2002-2027 (282 papers from 2026); exam types include Composition, Practice, Devoir, BEPC, Baccalauréat, CEPD, Probatoire, Annales, Concours, Revision, CAP, Exercices | Say "450 sujets d'examens et 416 livres (866 documents), 2002-2027, couvrant BEPC, BAC, Probatoire, CEPD, CAP et concours" - never "plus de 1 000" |
| "Built around APC, WAEC and French education systems" | Content and grading are APC/French. **Zero WAEC/NECO papers** in the catalogue; the "Nigerian" engine is **university GPA/CGPA**, not WAEC A1-F9 | Say "APC, French and Nigerian university grading"; move WAEC to the roadmap |
| "Study strategizer ... splits study hours accordingly" | It ranks subjects by coefficient-weighted impact on the average (true), but **no automatic hour allocation** exists | Say "ranks subjects by coefficient and distance from target"; hour splitting is a future update |
| "Free ... 1 device" | 3 subjects and 5 downloads are enforced; **free devices are not capped** (only premium codes bind 2 devices) | Drop "1 device" from the free plan |
| "Each code is tied to one device" | One premium code works on **up to 2 devices** | Say "up to 2 devices per code" - or change the app (see 4) |
| "Windows version in development" | Built and tested on 24 Nov 2026: installer 168.5 MB, portable 137 MB, offline catalogue + PDF cache | Say "Windows app built and ready for pilot devices" |
| "Advertising available now ... seen by every student" | A post can be published to Actus, but there is **no ad slot, no sponsor label and no impression/click counting**; editing Actus still reads Supabase, while library CRUD is now R2-only | Move to "pilot campaign, manually published" until the ad slot ships |
| "I will report impressions and clicks every month" | Analytics tracks sessions, page views and events, but **not ad impressions or clicks**; the analytics table is also on the restricted Supabase project | Needs the ad counter in 3 before promising numbers |
| "Reach is the real number of active users: 50" | Active-user numbers come from Supabase analytics, which may still be restricted; the "50" figure is installs, not measured MAU | Present 50 as "installs to date", not measured MAU |

## 3. Missing capabilities - build or defer

| Capability | Needed for | State | Effort | Recommendation |
|---|---|---|---|---|
| Ad slot with sponsor label, impression + click counters, monthly export | "Advertising in GoStudy" | Not started | 2-4 days (needs a working backend - Supabase restored, or a Cloudflare Worker + D1/KV free tier) | **Build before signing** if Matrix money depends on it |
| Courses menu: lesson catalogue, paid access, admin CMS | "Courses menu", Matrix training offer | Not started - `/courses` is only the Actus feed, and there are no lesson or purchase tables | 1-2 weeks | Defer, as the draft already says "upcoming" |
| Automatic study-hour allocation by coefficient gap | "Study strategizer" wording | Not started | 2-3 days | Defer or reword |
| School/class tag + per-school usage report (uptime, papers opened) | 3-school pilot review | Not started; no school field in onboarding | 2-3 days | Build if the pilot review is contractual |
| WAEC/NECO secondary grading (A1-F9, 9-point) and WAEC papers | "WAEC" in the systems line | Not started | 1 day for the engine, content work for the papers | Defer; keep the claim out of the draft |
| One-device premium binding | "Each code is tied to one device" | App allows 2 devices per code | 0.5 day to change, but it removes the second-device feature | Change the proposal, not the app |
| Self-service Actus editing on R2 | "I will publish Matrix ads" | Admin Actus reads Supabase only; R2 feed is script-published | 1-2 days | Build, otherwise every ad change is a developer task |
| Partner credit inside the app | "Founding hardware partner" | No partner/About slot | 1 day (a pinned feed post is the cheap version) | Optional |

## 4. Sections that need no change

- **The problem**: storage at 1.63 GB of 1 GB, database 7%, services returning
  402 until 2 December 2026 - matched the live project at audit time. **Update
  18 Dec 2026:** all paper/book PDFs, previews and covers now live on R2
  (2.09 GB catalogue, 10 GB free tier), and the app/admin library no longer
  depends on Supabase. Auth/premium codes and APK update storage still use
  Supabase - check its status before repeating the 402 sentence in the final
  proposal.
- **Advice I am seeking**: the five questions are answerable and the current
  plan (free Supabase for auth only, delete the old storage objects, export
  users/codes, upgrade only past 50k MAU) is sound for the app's architecture.
- **Data protection**: grades stay on the device (local state + IndexedDB),
  permissions ask for no location/contacts/camera, and the privacy text states
  data is not sold. One caveat: the current privacy copy says "we do NOT use it
  for targeted advertising", so Matrix ads must be described as **contextual,
  shown to everyone**, never targeted - otherwise the policy needs rewriting.
- **Pilot structure** (prepare / run / review): feasible with what exists,
  provided the school tag and the ad metrics above are added before the review.

## 5. Suggested minimal edit list for the draft

1. Library numbers: drop "plus de 1 000 sujets" / "60+" -> **450 papers + 416
   books (866 documents), 2.09 GB, 2002-2027**.
2. Systems: drop **WAEC**, say **APC, French and Nigerian university**.
3. Free plan: keep 3 subjects + 5 downloads, remove **1 device**.
4. Premium codes: **up to 2 devices**, not one.
5. Windows: **built and pilot-ready**, not "in development".
6. Advertising: **one manually published campaign now**, measured reporting
   after the ad counter ships.
7. Study strategizer: ranking only, **no hour splitting yet**.
8. Courses menu: keep as **planned**, and say plainly that it does not exist.

---

## 6. Matrix Industrie - what GoStudy can offer and ask for

Company facts supplied (founded year unknown - omit it):
**"Entreprise togolaise de Lomé, spécialisée dans l'assemblage d'ordinateurs
et d'équipements médicaux."**

### 6.1 What GoStudy can offer today (no new development)

| Offer | What it includes | Limits / conditions |
|---|---|---|
| **Preloaded on Matrix devices** (best fit) | Windows desktop build is already pilot-ready (installer + portable, offline R2 catalogue and PDF cache); Android APK 1.3.8 is also available. GoStudy supplies the preconfigured app and Premium activation codes bundled per device (e.g. 12 months; list price 18,000 FCFA/year as reference) | Matrix owns hardware warranty, OS image, delivery and support. No deep white-label build is promised. One code binds up to 2 devices. |
| **Partner visibility** | "Avec le soutien de Matrix Industrie" / partner credit in onboarding/About and flyer, plus one contextual Actus post (shown to all users, not targeted) | Manual publication for now; no sponsor label slot, no impression/click counters yet. Privacy copy forbids targeted advertising. |
| **3-school pilot in Lomé** | Bounded free pilot access for agreed classes/students, onboarding support, and a usage report (devices preloaded, installs, papers opened, uptime) | School/class tag and report need ~2-3 days of work after school list is fixed. Schools must consent; no personal data in the report. |
| **Content priority** | Prioritise APC papers for the classes used by pilot schools and add school-tagged collections | Catalogue is APC/French (450 papers, 416 books); Togolese exam alignment must be confirmed with the schools before promising specific coverage. |
| **Co-branding** | Joint flyer/QR code pointing to the app, partner mention on the web/desktop download page | Logo and wording subject to written approval. |

**Do not put in the offer yet:** guaranteed impressions/clicks per month,
targeted advertising, paid Courses/lessons, WAEC/NECO, real-time per-school
dashboard, dedicated account manager, or exclusivity for free.

### 6.2 What to ask Matrix Industrie

1. **Pilot scope:** how many schools, classes/levels (e.g. 3ème, BAC/CEPD),
   students, and the start/end dates.
2. **Devices:** model(s) and quantity (dual-screen laptops, tablets?), Windows
   or Android, minimum specs (Windows 10/11 64-bit, RAM, disk), whether the
   dual-screen setup works with the Windows app, who images/preloads the
   devices, delivery/loan vs donation, and who handles warranty/support.
3. **Commercial model - ask them to choose or state their budget:**
   - **A - Pilot sponsorship (recommended):** Matrix provides N devices for
     the pilot plus a fixed sponsorship **[X FCFA]**; GoStudy provides Premium
     licences and pilot support.
   - **B - Device bundle:** each Matrix device ships with GoStudy preloaded
     and a 12-month Premium code; Matrix pays **[X FCFA]/device** or a
     **[X %]** revenue share (use 18,000 FCFA/year list price as the anchor).
   - **C - Visibility only:** fixed **[X FCFA]/month** for partner placement
     and a contextual Actus post, with manual reporting only.
   Tariffs **[X]** are intentionally blank until the owner sets them; do not
   invent ad rates or promise click metrics.
4. **Budget and tariffs:** ask for Matrix's budget or standard sponsorship
   package, and their device price list / quantities.
5. **Brand and legal:** exact legal entity name, logo files, approval of the
   company description line above, contract signatory, currency (FCFA),
   invoice/tax details, and payment schedule (e.g. 50% at start, 50% at
   review).
6. **Exclusivity and reporting:** propose **non-exclusive** terms by default;
   ask whether they want a "founding hardware partner" title and what metrics
   they need in the pilot report (installs, papers opened, uptime); agree that
   no personal data is shared.
7. **In writing:** ask for a short brief/LOI covering quantities, dates,
   budget, logo/partner wording, and the school introductions.

**Still missing before the proposal is final:** Matrix tariffs/budget,
school and device quantities, device models, pilot dates, and Matrix's
founding year (omit if not supplied).

> **Short French version to reuse:**
> GoStudy peut aujourd'hui (1) préinstaller l'application Windows/Android sur
> les ordinateurs assemblés par Matrix Industrie avec des codes Premium
> inclus, (2) afficher Matrix Industrie comme partenaire dans l'application
> et publier une annonce Actus contextuelle (non ciblée), et (3) mener un
> pilote dans 3 écoles à Lomé avec un rapport d'usage (appareils préchargés,
> installations, sujets ouverts, disponibilité). Nous demandons à Matrix
> Industrie le nombre d'écoles et d'élèves, les modèles et quantités
> d'appareils, les dates du pilote, leur budget ou contrepartie (sponsoring,
> dotation d'appareils ou licence par appareil), ainsi que leurs attentes en
> matière de rapport et de visibilité. Le catalogue actuel compte 450 sujets
> d'examens et 416 livres (866 documents), sans sujets WAEC.
