# CLAUDE.md — Nova Compagnie

> Context file for AI agents working on this codebase. Read this first.
> Keep it updated when architecture, commands, or conventions change.

## What this is

**Nova Compagnie** (domain www.novacompagnie.com) est un **annuaire** de
chauffeurs privés vérifiés, à Paris. Les clients parcourent les fiches,
comparent les tarifs que les chauffeurs annoncent eux-mêmes, et **contactent
celui qu'ils ont choisi** : la prestation et son paiement se règlent
directement avec lui. Interface sombre et premium, glassmorphism, Framer Motion.

⚠️ **Ce n'est plus une place de marché.** Le site ne prend aucune réservation et
n'encaisse aucune course — voir § STATUT D'ANNUAIRE, qui passe avant toute
considération technique.

Il tourne **sans aucune clé** (carte stylisée, auth simulée) et **monte en
charge** vers Supabase et Mapbox dès que les variables d'environnement
correspondantes existent.

## Tech stack

- **Next.js 14.2.35** (App Router, RSC) · **React 18** · **TypeScript** (strict)
- **TailwindCSS** 3 (custom theme) · **Framer Motion** · **lucide-react** icons
- **Supabase** (`@supabase/ssr`, `@supabase/supabase-js`) — auth, Postgres, realtime
- **Mapbox** (`mapbox-gl`, `react-map-gl`) — live map
- `server-only` guards privileged server modules
- Node installed via Homebrew. Package manager: **npm**.

## Commands

```bash
npm run dev      # next dev -H 0.0.0.0 → http://localhost:3000 (also LAN)
npm run build    # production build; MUST pass. ~17 routes + middleware
npm start        # next start -H 0.0.0.0
npm run lint
npm run check:auth  # diagnose why real auth is off: keys → connectivity → schema
./deploy.sh      # build locally, start VM if off, ship + build + restart on Azure, verify HTTPS
```

### Appliquer le schéma Supabase

⚠️ **`supabase/schema.sql` ne s'exécute pas tel quel** — son ordre de lecture
n'est pas un ordre d'exécution valide, et il ne l'a jamais été (le projet a
vécu en mode démo, donc personne ne l'avait lancé sur une base vierge) :

1. `reviews.booking_id` référence `public.bookings`, déclaré **plus bas** ;
2. `booking_chat_is_open()` emploie la valeur d'enum `'paid'` ajoutée dans le
   même fichier — Postgres refuse d'utiliser une valeur d'enum dans la
   transaction qui l'ajoute ;
3. les `create policy` et `alter publication` ne sont pas rejouables.

`scripts/compose-schema.ps1` régénère donc `supabase/setup/` en trois blocs
ordonnés — `1-tables.sql`, `2-enums.sql` (**seul dans sa transaction**),
`3-policies-rgpd.sql` (idempotent) — en repérant les sections par leurs
commentaires-marqueurs, pas par numéro de ligne. `scripts/apply-schema.ps1` les
envoie dans l'ordre à l'API Management (`POST /v1/projects/{ref}/database/query`,
une transaction par appel, jeton lu depuis `SUPABASE_ACCESS_TOKEN`, jamais
affiché). **`schema.sql` reste la source de vérité du contenu** : on l'édite,
puis on relance `compose-schema.ps1`.

`npm run check:auth` vérifie dans l'ordre fichier → clés → connexion → schéma,
et n'affiche jamais une clé en entier.

### Créer un administrateur

`scripts/promote-admin.ps1 -Email <adresse>` promeut un compte **existant**
(inscrivez-vous d'abord sur `/auth/register`). La promotion ne peut pas venir du
site : `profiles_update_own` laisse un utilisateur écrire sur sa propre ligne, et
le trigger `profiles_protect_privileged` verrouille donc `role`/`status` dès que
`auth.uid() = profiles.id` — personne ne s'auto-promeut. Le script passe par
l'API Management, qui s'exécute sans `auth.uid()`. Effet immédiat :
`requireAdmin()` relit `profiles.role` à chaque requête, aucune reconnexion.
`-Role client` rétrograde.

**Le back-office a sa propre porte : `/admin/login`.** Écran dédié (hors du
groupe `(site)` : ni navbar ni footer), atteint par un bouton discret dans la
barre légale du footer **et par un lien « Accès administration » sous le
formulaire de connexion** (`AuthForm`, mode connexion seulement — le proposer à
qui crée un compte n'aurait aucun sens). ⚠️ C'est un **lien**, jamais un onglet
dans ce formulaire : fusionner les deux écrans ferait disparaître la fermeture
de session décrite juste après, et personne ne s'en apercevrait avant qu'un
admin ne se retrouve connecté côté client. Il poste sur la même route
`/api/auth/login` que la connexion publique — il n'y a qu'un système d'authentification — mais refuse un
compte sans le rôle `admin` **et referme la session ouverte à l'instant** :
franchir cette porte ne doit pas connecter au site par effet de bord. Le
middleware envoie `/admin/*` anonyme vers `/admin/login` (jamais vers la
connexion publique), `/admin/login` étant explicitement exclu de la protection
pour ne pas boucler sur lui-même. Une session valide sans le rôle est renvoyée
vers `/admin/login?error=forbidden`, qui l'explique, au lieu du retour muet à
l'accueil d'avant. Un admin déjà identifié qui ouvre `/admin/login` repart
sur `/admin`.

⚠️ **`useAuth()` ne connaît pas le rôle `admin`** — il ne lit que le rôle
marketplace dans `user_metadata`. Le privilège vit dans `profiles.role` et n'est
lu que côté serveur (`requireAdmin`). C'est délibéré : le navigateur n'autorise
rien, et un `isAdmin` côté client n'aurait servi qu'à afficher un lien.

- Dev binds `0.0.0.0` so other devices on the LAN can connect.
  iPhone Safari on the same Wi-Fi: `http://<IP LAN du poste>:3000` (192.168.1.192 était l'ancien Mac ; le poste actuel est un PC Windows).
- ⚠️ **Do not run `npm run build` while `npm run dev` is running** — they share
  `.next/` and corrupt each other (causes `Cannot find module './vendor-chunks/*'`
  and 500s). Kill dev first, or `rm -rf .next` then restart dev.
- Free a stuck port: `lsof -ti :3000 | xargs kill -9`.
- Workflow: code locally with `npm run dev` → when OK, `./deploy.sh` pushes to the VM.

## Directory map

```
app/
  layout.tsx                  Root: <html>/<body>, Inter font, PWA/Safari meta, viewportFit cover
  globals.css                 Design system: glass, btn-*, chip, input, iOS fixes, prose-legal, mapbox overrides
  not-found.tsx               404
  (site)/                     Route group WITH Navbar + Footer + CookieConsent
    layout.tsx
    page.tsx                  Accueil : Hero (carte de recherche + globe), teaser transfert, how-it-works, features, CTA
    drivers/page.tsx          Listing + filters (Suspense → DriversExplorer)
    drivers/[id]/page.tsx     Fiche chauffeur (force-dynamic, plus SSG — voir le commentaire du fichier) : galerie, faits, vehicule, badge CNAPS + bloc de contact. Plus de section avis, plus de reservation.
    transfert-aeroport/page.tsx  Composant SERVEUR : lit l'annuaire (listDirectory, service role) et le passe a TransferAirport. force-dynamic.
    vol-prive/page.tsx      Vol privé : page « bientôt disponible » + liste d'attente (clé i18n `jet.*`). ⚠️ **Plus aucun lien n'y mène** — retirée de la Navbar, elle ne répond qu'à l'URL directe. Le fichier et les clés `nav.privateJet` sont conservés (restaurer = une ligne dans `links`). ⚠️ L'inscription est SIMULÉE — aucun backend ne recueille l'adresse, elle est perdue à la soumission.
    contact/page.tsx          Contact page (SectionHeader + ContactForm): info panel + professional contact form
    compte/page.tsx           Personal dashboard (AccountDashboard) — client & driver views; redirects to login if no session
    legal/layout.tsx          Legal shell with sidebar nav
    legal/confidentialite     Privacy policy (RGPD)
    legal/conditions          Terms of use
    legal/cookies             Cookie policy
    legal/mentions-legales    Legal notice (FR/EU required)
    legal/mes-donnees         Data-rights centre (DataRights): consent, export, delete
  auth/                       Full-screen, NO navbar (centered form only, no photo/marketing panel; Nova Compagnie logo on top)
    layout.tsx
    login/page.tsx            Suspense → AuthForm mode="login"
    register/page.tsx         Suspense → AuthForm mode="register"
    callback/route.ts         Lien Supabase à usage unique : exchangeCodeForSession + sync `profiles`. Ne sert plus à OAuth, mais reste requis par le mot de passe oublié.
  api/
    account/route.ts          DELETE → RGPD account erasure (service role)
    account/export/route.ts   GET → RGPD data export (JSON)

components/                   All client components unless noted
  Navbar                      Front bar = logo (Nova Compagnie) + "Annuaire" (→ /drivers, clé `nav.booking`) + "Transfert Aéroport" + "Contact" links + CitySwitcher + LanguageSwitcher + account dropdown/login. Account dropdown has a **WhatsApp contact** link (messaging feature removed).
  CitySwitcher                City dropdown (front bar, next to LanguageSwitcher) — cities from lib/cities.ts (Paris only for now); selecting routes to /drivers?city=<id>, persisted in localStorage `nova_city`.
  LanguageSwitcher            FR/EN dropdown (globe icon). Persists choice; default = browser language.
  Footer, SectionHeader, Reveal (anim wrapper)
  Hero                        Uber-inspired homepage hero: tagline ("Trouvez votre chauffeur" / "Find your driver") + Uber-style booking card on the left, Globe focal point on the right. Left scrim keeps text legible. Sous le titre, `hero.pitch` (formulation exacte du propriétaire, 2026-10-14) : « Annuaire direct des chauffeurs VTC. Transmettez votre demande en 1 clic et réglez la course directement avec le chauffeur — 100 % gratuit pour le client, sans commission. » ⚠️ Pas « contactez-le en direct » : le contact passe par Nova, seul le règlement est direct (un test le vérifie). Sous la carte, `hero.freeAccess`. ⚠️ Plus de « Connectez-vous pour retrouver vos trajets » (aucun trajet n'est gardé) ni de témoignages. `tests/clientPromises.test.ts` interdit le retour des promesses retirées le 2026-10-14 : NDA, « pour accéder à l'annuaire », « avant toute mise en relation », « 5 minutes ». No stats row.
  SearchBar                   Carte de recherche de l'accueil : Ville + Date et heure, sur un jour ou **plusieurs** (`DatePicker` en `mode="range"`) + CTA → /drivers?city=&date=&dateEnd=&time=. ⚠️ Le créneau est un CRITÈRE DE RECHERCHE, pas une réservation : il filtre sur le planning déclaré, il ne bloque rien. Il voyage par l'URL (filtre partageable), plus par `sessionStorage`. Le bouton reste « Voir les chauffeurs » — ne pas le retitrer « Réserver ».
  DatePicker                  Sélecteur date + heure premium, par portail. **Deux enveloppes, un seul contenu** (2026-10-31) : sous 640 px, **feuille fixée en bas** (fond assombri, défilement de la page bloqué, « Valider » toujours visible en pied, la feuille défile d'elle-même jusqu'aux heures quand un jour est choisi) ; au-delà, popover ancré avec les heures **en colonne à droite** du calendrier (empilées, elles faisaient sortir « Valider » de l'écran). Chips rapides (aujourd'hui / demain / ce week-end — en plage, le week-end couvre samedi→dimanche), calendrier lundi-first, cibles 44 px au doigt (`coarse:`), navigation clavier, `prefers-reduced-motion`, i18n. ⚠️ **L'heure se choisit dans une grille de boutons** (demi-heures, `timeSlots` dans lib/calendar.ts), plus au `<input type="time">` natif (roue iOS) ; la grille n'apparaît **qu'une fois le jour choisi**, ce qui permet de griser les heures passées et hors planning au lieu de les corriger après coup. Une heure passée sur le nouveau jour retenu est effacée, avec une note. ⚠️ Le `mode="range"` est celui utilisé par `SearchBar` : un clic ouvre la plage, le second la ferme, un troisième repart — un seul clic suffit donc toujours pour un jour unique. Sur une plage, l'heure s'affiche à la FIN et une seule fois (elle vaut pour chaque jour, pas comme un départ suivi d'un retour).
  Globe                       Animated WebGL globe (cobe) — Google-Earth "blue marble" hero backdrop, slow auto-rotation. NOTE: pin cobe to 0.6.3; v2 has a WebGL regression that renders only markers (no sphere).
  InteractiveMap              Stylised fallback map (no token needed)
  MapboxMap                   Real Mapbox map (token required)
  LiveMap                     Picks Mapbox vs InteractiveMap based on token
  DriverCard, DriversExplorer, Gallery   ⚠️ Plus de `Reviews` ni de `StarRating` : sans course, aucun avis n'est certifiable (voir § STATUT D'ANNUAIRE).
  DriverVehicles              Liste des véhicules sur la fiche (composant serveur, principal en tête, jamais de plaque). Remplace `DriverVehicle`.
  VehicleFleetEditor          Éditeur de flotte de `ProfileEditor` (1 à 5 véhicules, un principal). Voir § Véhicules et tarifs.
  DriverContactCard           Colonne de droite de la fiche chauffeur, en remplacement de `BookingWidget`. Composant SERVEUR. Trois choses : les tarifs tels que le chauffeur les annonce, ses disponibilités s'il en a déclaré, et un lien de mise en relation (WhatsApp Nova). Plus la mention qui dit avec qui le contrat se noue. ⚠️ Aucun sélecteur d'unité, aucun créneau, aucun total client.
  ContactForm                 Professional contact form (nom/prénom, e-mail, téléphone, type de demande, message) with client-side validation + animated success confirmation. Envoi RÉEL depuis le 2026-10-14 : `POST /api/contact` → e-mail à `CONTACT_EMAIL` (reply-to = le visiteur), règles dans `lib/contactMessage.ts`, champ piège, 5/min et 20/h par IP. Le message est **enregistré** dans `contact_messages` puis notifié. ⚠️ La table a été **créée hors du dépôt** par le propriétaire (relue le 2026-10-14) : `name` (prénom + nom), `email`, `subject` (libellé du type), `message`, `handled_at`, `created_at` — `phone` ajoutée ensuite par `2026-10-14-contact-messages.sql` (**appliquée le 2026-10-14**) ; la route garde un repli sans `phone` (`PGRST204`). RLS activée sans policy, insertion anonyme refusée (42501, vérifié). Testé de bout en bout : ligne écrite, e-mail parti ; succès si l'un des deux a réussi, **502** si aucun — jamais un succès simulé. Conservation `CONTACT_RETENTION_MONTHS` = 12 (annoncée sur `/legal/confidentialite`, purgée avec les devis par `POST /api/admin/quotes/purge`). ⚠️ Types sans « Réservation » (statut d'annuaire ; « Demande d'information » à la place), plus de « 24h/24 », et plus d'adresse postale sur la page Contact (retirée le 2026-10-14 à la demande du propriétaire ; l'ancienne adresse Champs-Élysées était fausse). Elle reste sur `/legal/mentions-legales`, où la LCEN l'exige. **Suivi dans la console** (2026-10-14) : section « Messages de contact » de `/admin` (tous les non traités, plus anciens d'abord, + les 30 derniers traités), KPI « Messages non traités ». `QuoteActions kind="contact"` → `PATCH`/`DELETE /api/admin/contact-messages/[messageId]` (trace `contact_message_deleted` sans nom, e-mail ni texte). La console affiche `phone` quand il est renseigné. Textes de la page sans aucun délai promis (« dans les meilleurs délais »).
  TransferEstimate            Recherche « qui dessert ce trajet ? » : aeroport + zone + classe → la LISTE des chauffeurs concernes, chacun avec le tarif qu'IL a annonce, plus un « a partir de » qui est le MINIMUM de ces tarifs (jamais une moyenne, jamais une valeur plateforme ; un 0 est exclu, aucun tarif ⇒ aucun montant). Etat vide qui nomme sa cause et propose une suite. Recoit les chauffeurs en prop depuis la page serveur.
  TransferAirport             Corps client de la page transfert (i18n) : hero QUI CONTIENT la recherche (`TransferEstimate`, plus de photo — 2026-10-12), gages de confiance + une phrase courte et un `<details>` « Ce que nous contrôlons » (le détail reste un clic plus loin, pas supprimé), 5 services « selon le chauffeur », « Comment ça marche » en 3 étapes, la carte des zones (CDG, Orly, Le Bourget), et la mention légale d'annuaire en bas de page.
  TransferPickupMap           Stylised pickup-zones map (airport pins + animated rings), same aesthetic as InteractiveMap.
  CityShowcase
  AuthForm                    Client/driver toggle, Supabase auth + demo fallback. Props `embedded`/`onSuccess`/`onSwitchMode` when rendered inside AuthModal.
  AuthModal                   Login/register dialog opened from the Navbar (portal, z-40 under the navbar): X, outside click, Escape, body scroll lock, mobile bottom-sheet. No redirect.
  CookieConsent               GDPR consent banner (mounted in (site)/layout)
  DataRights                  RGPD self-service (export/delete/consent)

lib/
  types.ts                    Domain types: Driver, City. ⚠️ Plus de `Review`, et plus de `rating` / `reviewsCount` / `trips` sur `Driver` — rien ne pouvait les renseigner honnêtement (voir § STATUT D'ANNUAIRE).
  siren.ts                    `isValidSiren` (SIREN 9 / SIRET 14, clé de Luhn). Extrait de `bookingVoucher.ts` : le bon de réservation a disparu, le numéro reste une pièce du dossier d'un professionnel référencé.
  identity.ts                 Pure helpers normalising provider metadata (Google given_name/family_name/name/picture → firstName/lastName/avatarUrl). Unit-tested.
  i18n.tsx                    I18nProvider + useI18n() — bilingual FR/EN. Default = browser lang, persisted in localStorage `lumecar_lang`. t("a.b") with FR fallback.
  dictionaries.ts             FR + EN translation dictionaries (typed; EN must match FR shape).
  calendar.ts                 Aides de calendrier pures (monthGrid, shiftMonth, isBefore, addDays, nextWeekendISO) **et de créneau** (todayISODate, composeSlot, isFutureSlot, rollPastTimeToNextDay, formatSlot). ⚠️ Ces cinq dernières viennent de `lib/bookings.ts` : renommées depuis `isFutureBooking` / `formatWhen`, parce qu'elles décrivent un créneau RECHERCHÉ, pas réservé. Testées (35).
  motion.ts                   Shared Apple-grade motion tokens (ease [0.22,1,0.36,1], springSoft/Snappy, reveal, popover, stagger).
  schedule.ts                 Planning hebdomadaire (pur) : DaySchedule/WeeklySchedule (7 entrées, lundi-first), DEFAULT_SCHEDULE (= aucune contrainte, donc un chauffeur sans planning reste visible partout), PRESET_WEEKDAYS (lun–ven 07:00–19:00), isWithinSchedule / isDayOpen / dayScheduleFor, sanitizeSchedule (répare une heure invalide et une fin avant son début), et **isWithinScheduleRange** pour une recherche sur plusieurs jours — TOUS les jours doivent être ouverts, borné par MAX_SLOT_RANGE_DAYS. Testé (22).
  transfer.ts                 Aéroports parisiens, zones desservies, classes de véhicule, et `transferDestinations` = trajets DIRECTIONNELS (`{id, from, to}`) : 3 Paris→aéroport, 3 aéroport→Paris, plus le fourre-tout historique `paris`. Les chauffeurs adhèrent par UN interrupteur global (`ProfileEditor`), donc une fiche porte tous les trajets ou aucun — `acceptsAirportTransfers` / `transferDestinationsForOptIn` / `ALL_TRANSFER_DESTINATION_IDS` font la conversion. Stocké en `text[]` pour que `transfer_destinations @> array['cdg']` et son index GIN répondent sans migration. ⚠️ AUCUN PRIX : plus de forfait par classe, plus de `estimateTransfer`, plus de `transferFareForDriver`, plus de `baseFare`. `transferVehicleForCategories` ne sert plus qu'à CLASSER un chauffeur.
  cities.ts                   Villes (Paris seule pour l'instant) + accesseurs.
  drivers.ts                  ⚠️ VIDE, et doit le rester (§ Mock data). La vraie source est `public.drivers`, lue par `driverDirectory.ts`.
  utils.ts                    cn(), formatPrice(), initials()
  config.ts                   env, serverEnv, feature flags (isSupabaseConfigured, isMapboxConfigured, isSupabaseAdminConfigured)
  auth.tsx                    AuthProvider + useAuth() — global session (demo localStorage or Supabase). setDemoSession/clearDemoSession
  demoAccounts.ts             Comptes de démonstration (test/test client, driver/driver). ⚠️ Le lien vers la fiche `jeremy-driver` a été retiré avec les faux chauffeurs.
  driverOverrides.ts          Driver self-edits (demo): bio, available, **avatar** + **car** (make/model/year/colour, typed by the driver) + **carPhotos** (uploaded, compressed to data-URLs). `applyDriverOverrides` merges, `mergeCar` handles the car (a blank field falls back to the original — never a nameless car). ⚠️ Le tarif est fixé par le CHAUFFEUR (voir § Véhicules et tarifs) : un 0 y reste un 0 — « non communiqué » — et ne repart pas sur le tarif d'origine de la fiche. The public profile is SSG, so `Gallery`, `DriverAvatar` and `DriverVehicle` re-read the overrides client-side to reflect edits without a rebuild.
  whatsapp.ts                 WHATSAPP_NUMBER + whatsappUrl() — central WhatsApp contact link (messaging feature removed)
  geo.ts                      City coords + driverCoords() for Mapbox
  consent.ts                  Consent get/save/clear (localStorage, versioned)
  validation.ts               `sanitizeText`, `rateLimit`, `safeReturnPath`, `RECOVERY_PATH`. ⚠️ `ROOM_RE` / `isValidRoom` / `MAX_MESSAGE_LEN` ont été retirés avec la messagerie : un validateur orphelin finit réemployé pour ce qu'il ne valide pas.
  supabase/client.ts          Browser client (null if unconfigured)
  supabase/server.ts          Server client bound to cookies
  supabase/admin.ts           server-only service-role client (privileged)

middleware.ts                 Refreshes Supabase session (no-op in demo mode)
next.config.js                Security headers, image hosts, poweredByHeader:false, allowedDevOrigins
deploy.sh                     One-command deploy to the Azure VM (build → ship → restart → verify)
supabase/schema.sql           Full schema: tables, enums, RLS, triggers, realtime, RGPD (consents/audit/delete_my_account RPC)
.env.local / .env.local.example   Env placeholders
```

## ⚠️ STATUT D'ANNUAIRE — les quatre règles absolues

**Posées par le propriétaire le 2026-09-28. Elles passent avant toute
considération technique.** Le site ne doit **jamais** :

1. **prendre de réservation** — aucun formulaire de réservation, aucun panier ;
2. **encaisser l'argent des courses**, ni prélever une commission par course ;
3. **imposer un prix commun aux chauffeurs** — chacun fixe ses propres tarifs ;
4. **choisir un chauffeur à la place du client**.

C'est un choix de **statut**, donc juridique et fiscal, pas une préférence
d'interface : encaisser pour le compte de tiers et éditer la facture fait de la
plateforme une centrale de réservation, avec les obligations correspondantes.

⚠️ **Toute proposition qui réintroduit un tunnel de réservation, un paiement en
ligne, une commission, un barème imposé ou une attribution automatique est à
refuser**, même présentée comme une commodité d'interface. Ne pas « remettre
juste un bouton Payer ».

### Ce qui a été retiré le 2026-09-28, et ne doit pas revenir

Environ **12 000 lignes**, dont l'essentiel de la logique métier d'alors.

| Domaine | Fichiers retirés |
|---|---|
| Réservation | `BookingWidget`, `/api/bookings/[driverId]`, `lib/bookingBroker`, `lib/bookings`, `lib/clientBookings`, `lib/actions/booking` (la seule Server Action du dépôt), `/compte/reservations`, `/compte/courses`, `/compte/reservation`, `ClientBookings`, `DriverRequests`, `DriverCourses`, `MarkPaid` |
| Paiement | `/api/checkout`, `PaymentDialog`, `lib/stripe`, `lib/paymentIntents`, `lib/payments`, la dépendance `stripe`, les autorisations Stripe de la CSP |
| Barème | commission 15 %, frais client 5 %, `priceBreakdown` et ses six montants, le décompte « revenu net » du profil chauffeur, `pricing_rules` |
| Messagerie de course | `lib/chat`, `chatBroker`, `chatMasking`, `chatQuickReplies`, `useBookingChat`, `BookingChat`, `/api/chat/[bookingId]` |
| Avis certifiés | `reviewBroker`, `ReviewForm`, `Reviews`, `StarRating`. ⚠️ `lib/reviews` et `/api/reviews/[driverId]` ont été **réécrits** le 2026-10-02 pour des avis NON vérifiés de titulaires de compte (§ Avis de compte) — la preuve par la course, elle, ne revient pas |
| Bon de réservation | `lib/bookingVoucher`, `lib/pdf/bookingVoucher`, `lib/voucherSource`, `/api/booking/[id]/pdf`, la dépendance `@react-pdf/renderer` |
| Créneaux | les clés `sessionStorage` `jw_booking_*`, et la date/heure de la **page transfert**. ⚠️ `DatePicker` et la date/heure de la carte d'accueil ont été **remis** le 2026-09-28, comme CRITÈRE DE RECHERCHE — voir § Disponibilité |
| Adresses | `AddressAutocomplete`, `lib/places`, `/api/places` — orphelins dès que les champs d'adresse ont disparu. Une route publique que rien n'appelle reste une surface d'attaque |
| Persistance | `lib/persistence`, `lib/dbRows` (les tables `bookings` / `messages` / `reviews` n'ont plus d'écrivain) |

### Les conséquences qu'il faut assumer, pas contourner

- **Plus d'avis CERTIFIÉS.** Un avis n'était certifié que par la course
  terminée qui l'avait produit ; sans réservation, plus rien ne le certifie.
  ⚠️ **Des avis sont revenus le 2026-10-02**, mais explicitement **non
  vérifiés** et réservés aux titulaires d'un compte — voir § Avis de compte.
  Le mot « certifié » reste interdit sur un avis.
  ⚠️ `drivers.rating` vaut **5.0 par défaut** en base : l'afficher publiait
  « 5,0 ★ · 0 avis » sur chaque fiche neuve, une note inventée sur un
  professionnel réel. `rating`, `reviewsCount` et `trips` ont donc quitté le
  type `Driver`, et le filtre « note minimum » comme le tri par note ont quitté
  `DriversExplorer` — **ne pas les y remettre en lisant ces colonnes** : la
  moyenne se calcule sur les avis réellement présents (`ratingSummary`).
- **Un tarif est obligatoire pour paraître** (`isListable`, § Tarifs).
- **L'espace personnel est presque vide, et c'est exact** : la plateforme ne
  garde pas trace de prestations qu'elle n'organise pas. ⚠️ Ne pas le remplir de
  compteurs de remplissage — l'ancienne version affichait « Réservations 3 ·
  Note donnée 4.9 » et une « prochaine course » fictive, en lisant `drivers[0]`
  d'un annuaire vide : elle **plantait**.
- **Le bon de réservation préalable reste obligatoire**, mais c'est l'obligation
  du **chauffeur transporteur**, pas celle d'un annuaire. `isValidSiren` est
  conservé (`lib/siren.ts`) : le SIREN reste une pièce du dossier.
- **La mise en relation passe par la ligne WhatsApp Nova**, pas par le téléphone
  du chauffeur : `profiles.phone` n'est lisible que par son propriétaire (RLS),
  et le publier demanderait son consentement explicite. C'est une décision, pas
  un `select` de plus.

### Ce que le pivot a rendu inutile

Plus besoin de clé Stripe, de Stripe Connect, de rail de reversement au
chauffeur, de CGV de vente ni de statut pour l'encaissement pour compte de
tiers. Le raisonnement CNAPS (§ Une seule prestation) s'appuyait sur « la
plateforme encaisse la totalité du montant et édite la facture » : **sa prémisse
a changé**. La conclusion reste une question juridique, à ne pas trancher dans
le code.

### État du SQL

⚠️ Des pans entiers de `supabase/schema.sql` sont **obsolètes** et son en-tête
le dit maintenant : `bookings`, `messages`, `reviews`, `payments`,
`pricing_rules`, `calculate_booking_price()`, `refresh_driver_rating()`, le bloc
9 (messagerie) et les enums `booking_status` / `payment_status`. Le retrait est
écrit dans `supabase/migrations/2026-09-28-annuaire-retire-reservation.sql`,
**volontairement hors du chemin** de `compose-schema.ps1` / `apply-schema.ps1` :
il contient des `drop table`, et un script qui rejoue automatiquement une
suppression de table finit par la rejouer sur une base qui avait des données.
Il n'a **pas encore été appliqué**. ⚠️ Corrigé le 2026-10-12 : il supprimait
aussi `reviews`, revenue entre-temps (§ Avis de compte) — il n'en retire plus
que `booking_id`. Ordre : 09-28, puis 09-29 (bloc A seul, puis B), puis 10-02, puis 10-14 (`contact_messages`).

## Auth & accounts (current = demo mode)

- Global session via `lib/auth.tsx` (`AuthProvider` in root layout, `useAuth()`).
- Demo accounts (`lib/demoAccounts.ts`): **client `test`/`test`**, **driver `driver`/`driver`**
  (linked to driver profile `jeremy-driver`). Login accepts username OR email.
- On login → session saved to localStorage `lumecar_demo_session`, `lumecar:auth`
  event fires → Navbar swaps to the account dropdown, user redirected to `/compte`.
- `/compte` renders a client dashboard or a driver dashboard based on the role.
- When Supabase is configured, `useAuth` derives the session from the real auth user
  instead, and login/registration go through Supabase.
- **Login is a modal, not a page**: the Navbar "Connexion"/"S'inscrire" buttons open
  `AuthModal` over the current page (no navigation). `/auth/login` and
  `/auth/register` still work as standalone pages (deep links, OAuth error returns).

### Real authentication (with Supabase keys)

- **Sign-up and sign-in go through our own API routes, not the browser client.**
  `POST /api/auth/register` / `/api/auth/login` / `/api/auth/logout` /
  `/api/auth/reset` / `/api/auth/password`. The browser *could* call
  `supabase.auth.*` directly, but then our business rules would live only in the
  form — one `fetch` away from being skipped. Signing up server-side makes the
  validation authoritative, allows rate limiting, and keeps raw English Supabase
  messages off the screen. `@supabase/ssr` writes the session cookie on the
  response, so the caller is signed in as soon as the JSON lands.
- **`lib/authValidation.ts` is the single rule set** (pure, unit-tested in
  `tests/authValidation.test.ts`, 26 tests). The exact same module runs in the
  form (live per-field errors) and in the route handlers (the real check), so the
  client can never be more permissive than the server. Password policy: ≥ 8 chars,
  one letter + one digit, ≤ 72 **bytes** (bcrypt truncates past that, which would
  silently make two passwords equivalent). Errors are returned as **i18n keys**
  (`auth.errors.*`), never sentences, so responses stay language-agnostic.
  `mapAuthError` collapses anything unrecognised to `auth.errorGeneric` rather
  than echoing internals back.
- **Rate limits** (`rateLimit`, in-memory): register 5/min/IP; login 10/min/IP
  **and** 8/5 min per address — one bucket alone stops neither a single host
  hammering many accounts nor a botnet hammering one; reset 3/10 min; password
  5/10 min.
- ⚠️ **Plus de cloisonnement par rôle dans le middleware** : il gardait
  `/compte/courses` et `/compte/reservations`, supprimés avec la réservation.
  Les pages restantes sont communes aux deux rôles, et la lecture de
  `profiles.role` à chaque passage n'a plus d'objet. Si un espace réservé
  réapparaît : relire le rôle dans **`profiles`**, jamais dans `user_metadata`
  — un utilisateur peut réécrire ses propres métadonnées avec
  `supabase.auth.updateUser()`, alors que la colonne est verrouillée par
  `profiles_protect_privileged`.
- **Route protection is server-side** (`middleware.ts`): `/compte/*` and `/admin`
  require a session, anonymous visitors are sent to
  `/auth/login?next=<path>`; a signed-in visitor bounced off `/auth/login`
  `/auth/register`. Redirects re-attach the refreshed auth cookies — a bare
  `NextResponse.redirect` would drop them and log the user out exactly when their
  token was renewed. `lib/session.ts` (`getServerUser` / `requireUser`) is the
  same guard for Server Components, and every `/compte/*` page calls it as a
  second lock so a matcher change cannot quietly expose a page.
  ⚠️ **Both are no-ops in demo mode** — the demo session lives in localStorage,
  invisible to the server; guarding would lock the no-keys demo out of its own
  account space, so `AccountDashboard`'s client-side redirect stays in charge.
- **E-mail confirmation is handled explicitly.** When the Supabase project
  requires it, `signUp` returns no session; the form then shows "vérifiez votre
  boîte mail" instead of claiming the visitor is logged in. An address that
  already exists gets that *same* answer (Supabase returns a decoy user with an
  empty `identities` array) — keeping the endpoint from becoming an
  account-enumeration oracle. `/api/auth/reset` answers identically for known and
  unknown addresses for the same reason.
- **Password recovery**: `/auth/mot-de-passe-oublie` (ask) →
  Supabase e-mail → `/auth/callback` exchanges the code →
  `/auth/nouveau-mot-de-passe` (set). `RECOVERY_PATH` in `lib/validation.ts` is
  the sole exception to `safeReturnPath`'s "never return to `/auth/*`" rule.
- **Sign-out** clears the browser copy *and* `POST`s to `/api/auth/logout` so the
  refresh token is revoked server-side; otherwise a cookie captured earlier could
  still be redeemed. POST-only, so a prefetched link can never log anyone out.
- Roles come from `profiles.role` **read on the server**, never from the signup
  payload: `validateRegistration` forces anything that is not `driver` to
  `client`, and the `profiles_protect_privileged` trigger blocks self-promotion.

## Fournisseurs externes : retirés (Google, Apple)

**Il n'y a plus qu'une seule façon de créer un compte et de se connecter :
l'adresse e-mail et le mot de passe, via nos routes `/api/auth/*`.** Les boutons
Google et Apple ont été retirés du formulaire (connexion **et** inscription :
c'est le même composant), et `components/GoogleButton.tsx` supprimé.

Ce qui reste en place, volontairement :

- **`/auth/callback` est conservé.** Il ne sert plus à OAuth mais il reste
  indispensable au **mot de passe oublié** : c'est là que le code de
  récupération est échangé contre une session avant `/auth/nouveau-mot-de-passe`
  (`RECOVERY_PATH`). ⚠️ Le supprimer casserait la réinitialisation en silence.
- **`lib/identity.ts` est conservé** : il normalise les métadonnées d'un compte
  (prénom/nom/avatar) quelle qu'en soit l'origine, y compris nos propres
  inscriptions. Ses tests couvrent encore les formes Google.
- **`*.googleusercontent.com` reste autorisé** dans la CSP `img-src` et les
  hôtes d'images : des comptes créés avant ce retrait portent encore un
  `avatar_url` Google, et le retirer afficherait une image cassée sur leur
  profil.
- Le provider Google peut rester activé côté Supabase — plus rien ne l'appelle.
  Le désactiver dans le dashboard est propre mais facultatif.

Pour le réactiver un jour : recréer un bouton appelant
`supabase.auth.signInWithOAuth({ provider })`, le callback fait déjà le reste.


## ⚠️ Vérification des pièces avant validation d'un chauffeur

> ### ⛔ 2026-12-17 — LA VÉRIFICATION DES PIÈCES EST FACULTATIVE
>
> **Décision du propriétaire, risque juridique explicitement assumé** après
> rappel de l’art. L3141-2 du Code des transports.
> - L’inscription (`/compte/onboarding`) ne demande **aucune** pièce : elle
>   s’arrête aux photos des véhicules.
> - Un chauffeur qui le **souhaite** dépose ses pièces depuis son espace :
>   tuile « Badge « Pièces vérifiées » » → `/compte/verification`
>   (`DriverVerification`, même route `/api/driver/documents`). Quand un
>   admin a coché « Conforme » sur les 5 pièces obligatoires, la fiche porte
>   le badge **« Pièces vérifiées »** (ex-« Habilitations vérifiées »,
>   `drivers.docsVerified`). Rien d’autre n’en dépend.
> - Console : la liste « Chauffeurs référencés » affiche « N pièces à
>   contrôler » (pièces `pending` d’un chauffeur validé) → fiche admin, où
>   les cases restent cochables après validation.
> - **« Valider » suffit toujours** (2026-12-17) : la route d’approbation ne
>   bloque plus sur les pièces et la dérogation écrite a disparu de l’écran.
>   La trace `driver_approved` porte `documents_verified` et, sinon, la
>   liste `missing`. `overrideError` / `canApproveDossier` restent dans
>   `lib/driverDocuments.ts` (testés) mais plus rien ne les appelle.
> - Position du propriétaire : Nova est un **simple annuaire** (pas de
>   réservation, de prix, de contrat, de paiement ni de dispatch), donc hors
>   statut de centrale de réservation et sans obligation de contrôle préalable.
> - **Textes publics réécrits** (accueil, annuaire, transfert, fiche, CGU §6,
>   métadonnées, e-mail de bienvenue) : la vérification est présentée comme
>   **facultative**, signalée par le badge. ⚠️ Ne jamais promettre un contrôle
>   pour tous : seules les fiches badgées ont été contrôlées.
>
> Le reste de cette section décrit le dispositif tel qu’il fonctionnait.

**La page publique affiche « habilitations vérifiées ».** Jusqu'au 2026-09-29
c'était faux : `/admin` offrait un bouton « Valider » sans qu'aucun écran ne
permette de **regarder** le permis, la carte VTC ou l'assurance. Un badge de
vérification qu'on ne peut pas honorer est une publicité trompeuse, et en cas
d'incident avec un faux chauffeur, c'est la plateforme qui répond.

### Le chemin, et le seul

`/admin` → **« Vérifier le dossier »** → `/admin/chauffeurs/[id]` → cocher chaque
pièce → **Valider** ou **Refuser**.

⚠️ **`ApproveDriverButton` a été supprimé.** Valider en un clic depuis la liste
est exactement ce que cette fonctionnalité rend impossible. Ne pas le remettre
« pour aller plus vite ».

### URL signées (`lib/adminDocuments.ts`, `server-only`)

- Le bucket `driver-docs` est **privé**. Une URL publique reste accessible à
  quiconque l'obtient — journal serveur, partage d'écran, en-tête `Referer`.
  Une URL **signée** est un lien temporaire qui cesse de fonctionner.
- **`SIGNED_URL_TTL_SECONDS = 300`** (5 min), fabriquées **à l'ouverture de la
  fiche**, côté serveur. Recharger la page les renouvelle : après cinq minutes
  les images ne s'affichent plus, et c'est le comportement attendu — l'écran le
  dit.
- ⚠️ Ce module ne contrôle **aucune identité** : l'appelant doit avoir appelé
  `requireAdmin()` avant, comme `voucherSource` avant lui. L'exposer sans garde
  publierait les pièces d'identité de tous les chauffeurs.
- ⚠️ Un échec de signature rend `url: null` et la pièce s'affiche « illisible » :
  perdre l'accès au dossier entier parce qu'un fichier a disparu du bucket
  serait pire que de le signaler.

### Le verrou de validation

- **Cinq pièces obligatoires (2026-11-19)** : permis, carte VTC, **inscription
  au registre VTC**, assurance (RC pro **et** véhicule), carte grise —
  exactement ce que l'**art. L3141-2 du Code des transports** impose au
  professionnel qui met en relation de vérifier. ⚠️ Ne pas descendre en
  dessous. Le **Kbis** est **retiré** des pièces (la loi ne l'exige pas ; le SIREN
  se vérifie sur annuaire-entreprises.data.gouv.fr). ⚠️ Question ouverte, à
  faire trancher par un avocat : L3141-1 ne pose **aucune condition de
  rémunération**, Nova pourrait donc être une **centrale de réservation**
  (L3142-1 : déclaration annuelle, 15 000 € d'amende sinon ; responsabilité
  de plein droit ; RC pro). ⚠️ La carte atteste du
  **chauffeur**, le registre atteste de l'**exploitant** — un chauffeur peut
  détenir une carte valide alors que son entreprise n'est plus inscrite. Ne pas
  fusionner ces deux pièces.
- **`checked_ok` n'est pas `status`.** `status` décrit le cycle du fichier ;
  `checked_ok` est la case « Conforme » qu'un humain coche **après avoir
  regardé**. C'est elle que `blockingDocuments` consulte. Sans cette
  distinction, déposer un fichier vide suffirait à passer.
- `blockingDocuments` / `canApproveDossier` (purs, testés) rendent **trois**
  motifs de blocage — absente, non contrôlée, périmée — pour que l'écran dise
  *laquelle* et *pourquoi*, pas seulement « non ».
- ⚠️ **Le contrôle est refait côté serveur** dans la route d'approbation, qui
  répond **409** avec la liste des pièces bloquantes. Un bouton grisé n'est pas
  une règle, c'est une politesse.

### ⚠️ Validation par dérogation (2026-10-02)

**Demandée explicitement par le propriétaire** : un administrateur doit pouvoir
valider un chauffeur **même s'il manque des pièces**. Le verrou ci-dessus reste
le chemin normal ; la dérogation est une sortie de route, et trois choses
l'encadrent — les retirer la viderait de son sens.

1. **Une justification écrite est exigée** (`OVERRIDE_MIN_JUSTIFICATION = 20`).
   C'est la seule pièce qui expliquera, six mois plus tard, pourquoi un dossier
   incomplet a été accepté. En dessous de vingt caractères, on écrit « ok » ou
   « vu avec lui », ce qui ne répond à aucune question.
2. **La trace est une action distincte** : `driver_approved_override`, avec la
   justification et la liste de ce qui manquait. Journaliser une dérogation
   comme une validation ordinaire reviendrait à l'effacer — chercher
   `driver_approved` ne doit pas les noyer dans la masse.
3. ⚠️ **« Référencé » et « pièces vérifiées » ne sont plus la même chose.**
   C'est la contrepartie, et c'est elle qui protège la plateforme.

### ⚠️ `Driver.documentsVerified` — la mention est PAR CHAUFFEUR

- Calculée **à la lecture** par `allRequiredChecked`, jamais stockée : une
  colonne figée mentirait dès qu'une pièce expire.
- **Faux par défaut**, y compris quand les colonnes de contrôle n'existent pas
  encore. Une mention de contrôle accordée par défaut ne vaut rien, et c'est
  précisément elle qui engage la responsabilité.
- Affichage : badge vert « Habilitations vérifiées » sur `DriverCard` et encart
  détaillé sur `/drivers/[id]`. ⚠️ Quand elle est fausse, la fiche **dit** que
  les pièces n'ont pas toutes été contrôlées et invite le client à demander les
  justificatifs — le silence laisserait supposer le contrôle.
- ⚠️ **La page transfert ne promet plus le contrôle pour tout le monde.** Son
  texte renvoie à la mention portée par chaque fiche (« vérifiez sa présence
  sur la fiche du chauffeur que vous retenez »), et le badge de confiance dit
  « Pièces contrôlées sur dossier », pas « Habilitations vérifiées » —
  promettre pour tous ce qui ne vaut que pour certains était la publicité
  trompeuse à éviter.
- ⚠️ **Redéposer une pièce annule son contrôle** (trigger
  `driver_documents_reset_review`) : sans lui, faire valider une assurance
  propre puis la remplacer laisserait un dossier « conforme » portant un autre
  document.

### Échéances

- `expires_at` par pièce, saisi par l'administrateur. `daysUntilExpiry` compare
  deux **minuits locaux** : comparer une date nue à un instant ferait basculer
  l'échéance d'un jour selon l'heure qu'il est. Le **jour de l'échéance compte
  encore**.
- **Retrait automatique** : `expiredDriverIds` (`lib/driverDirectory.ts`) écarte
  de l'annuaire — liste **et** page directe — toute fiche dont une pièce
  obligatoire est périmée. ⚠️ C'est un retrait, pas un refus : le chauffeur
  redépose et reparaît. ⚠️ Si la requête d'échéances échoue, **on ne retire
  personne** — vider l'annuaire sur un incident de base serait pire que le
  risque couvert, et la colonne peut simplement ne pas exister encore.
- **Rappel à 30 jours** : `POST /api/admin/documents/expiring`, idempotent via
  `expiry_notified_at`. ⚠️ Le `GET` **ne notifie pas** : une consultation qui
  envoie des e-mails est un piège, ouvrir la page deux fois ne doit pas écrire
  deux fois aux chauffeurs. ⚠️ La trace s'écrit **même si l'envoi échoue**,
  sinon une adresse invalide ferait retenter le même rappel indéfiniment.

### Refus

`POST /api/admin/drivers/[id]/reject` — cinq motifs fermés, « Autre » exige une
précision (sans texte, le chauffeur redépose la même pièce). Le compte passe en
`rejected`, l'e-mail porte le motif, **le dossier n'est pas supprimé** : le
chauffeur corrige et redépose. ⚠️ Un chauffeur **déjà validé** ne se refuse pas
par cette route — sa fiche est publique et des clients l'ont peut-être contacté,
c'est une suspension, une autre décision.

### La console : deux listes, et la suppression

- **« Chauffeurs en attente »** (`status = 'pending'`) → « Vérifier le dossier ».
  Un dossier validé ou refusé quitte la liste tout seul, son statut ayant changé.
- **« Chauffeurs référencés »** (`status = 'approved'`) : nom, e-mail, lien vers
  la fiche publique, date de validation. ⚠️ Elle **remplace** l'ancienne section
  « Dernières réservations », vide de sens depuis le statut d'annuaire — la table
  `bookings` n'a plus ni écrivain ni lecteur. Un compteur à zéro accompagné d'une
  explication sur un broker supprimé n'aidait plus personne.
- Un « slug manquant » sur une fiche validée signale un état que `approve_driver`
  est censé rendre impossible (les deux écritures sont dans une transaction) :
  rejouer la validation le répare.

### ⚠️ `DELETE /api/admin/drivers/[id]` — les fichiers ne cascadent PAS

C'est la raison d'être de cette route, et le piège qu'elle ferme. Supprimer le
compte `auth.users` efface en cascade `profiles`, `drivers`, `vehicles` et
`driver_documents` — **mais pas les fichiers du bucket**. Sans la boucle de
suppression, les permis de conduire et les pièces d'identité d'un chauffeur
supprimé resteraient indéfiniment dans le stockage, sans plus aucune ligne pour
les désigner : une conservation de données personnelles que plus rien ne
justifie, et que personne ne retrouverait pour la nettoyer.

- ⚠️ **Les fichiers partent AVANT le compte.** L'ordre inverse perdrait la liste
  des chemins à supprimer avec la cascade.
- ⚠️ **Un échec de suppression des fichiers interrompt tout** (502) et conserve
  le dossier. Mieux vaut un dossier encore présent, qu'on peut supprimer à
  nouveau, qu'un fichier d'identité que personne ne sait plus localiser.
- ⚠️ **La trace s'écrit avant** la suppression : après, `profiles` n'existe plus
  et la clé étrangère d'`audit_log` passerait à null.
- **Deux comptes inviolables** : un `admin`, et soi-même. Supprimer le seul
  compte administrateur fermerait le back-office à clé de l'intérieur — la
  promotion ne peut venir que d'un script hors application.
- Interface : `DeleteDriverButton`, **deux clics**, et la confirmation répète le
  **nom et l'e-mail**. Un clic unique sur une ligne de tableau se donne par
  erreur ; répéter la personne concernée est la seule façon de s'apercevoir
  qu'on s'est trompé de ligne avant que ce ne soit irréversible.
- Vérifié en conditions réelles : compte de test + pièce déposée → séquence de
  la route → bucket **vide**, `profiles` et `driver_documents` vides.

### Traçabilité (`audit_log`)

`driver_documents_viewed` (à l'ouverture de la fiche — le moment où les pièces
deviennent consultables), `driver_document_checked`, `driver_approved` (avec les
pièces et leurs échéances), `driver_rejected`, `driver_approved_override`, `driver_deleted` (avec le nombre
de pièces retirées du stockage), `documents_expiry_notified`, `review_removed`
(motif, texte et note de l'avis retiré), `quote_deleted` et `quotes_purged`
(⚠️ **sans** nom, e-mail ni téléphone du client — garder les coordonnées
d'une demande effacée dans le journal viderait l'effacement).
⚠️ `user_id` porte l'**administrateur** qui agit, le chauffeur étant dans
`detail.driver_id` : la question à laquelle ce journal doit répondre est « qui a
validé, et sur quelles pièces ».

### Tests

`tests/driverDocuments.test.ts` (43) pour les règles pures.
`tests/adminSecurity.test.ts` (16) ⚠️ **lit le code source** des routes
d'administration : la propriété à garantir n'est pas le résultat d'une fonction,
c'est qu'aucune route — y compris une route neuve — n'oublie `requireAdmin()`
avant `adminDb()`. Un test unitaire sur la garde ne l'attraperait pas.
`scripts/check-admin-security.mjs` fait le pendant en conditions réelles.

### ⚠️ Migration non appliquée

`supabase/migrations/2026-09-29-verification-pieces.sql`, **en deux temps**
(bloc A = valeurs d'enum, à valider seul ; puis bloc B). Hors du chemin de
`apply-schema.ps1`. **Tant qu'elle n'est pas passée, l'écran de vérification ne
fonctionne pas** : `checked_ok` et `expires_at` n'existent pas. Le jeton
`SUPABASE_ACCESS_TOKEN` répondant 401, elle doit être lancée depuis l'éditeur
SQL du dashboard.

## Libre accès, compte optionnel (2026-10-02)

**L'annuaire se consulte et se sollicite sans compte. Le compte ne sert qu'aux
avis.** Décision du propriétaire.

- `/drivers` et `/drivers/[id]` **n'ont jamais été protégés** : le middleware ne
  garde que `/compte` et `/admin`. ⚠️ La route ne s'appelle pas
  `/chauffeur/[slug]` — c'est `/drivers/[id]`, où `id` **est** le slug
  (`Driver.id` porte le slug, pas l'uuid).
- `drivers_select` est déjà `using (true)`, tarifs compris (ce sont des colonnes
  de la même table). ⚠️ **Ce n'est pas ce qui rend l'annuaire public côté
  site** : le statut de validation vit dans `profiles`, réservé à son
  propriétaire par la RLS, donc `lib/driverDirectory.ts` lit avec le service
  role et filtre sur `status = 'approved'`. Basculer le site sur la clé anon
  « pour simplifier » publierait les dossiers **en attente de validation**.

### Demande de devis (`QuoteRequestForm` → `POST /api/quotes`)

Formulaire **public**, sur la fiche chauffeur : nom, e-mail, téléphone, trajet,
précisions. Règles pures dans `lib/quoteRequest.ts` (testé, 14).

- ⚠️ **Ce n'est pas une réservation, et le vocabulaire en dépend** :
  « Demander un devis » jamais « Réserver » ; **aucun créneau** à choisir (une
  date imposée ici se lirait comme un créneau retenu). ⚠️ Depuis le 2026-10-14,
  à la demande du propriétaire, un champ **« Date et heure souhaitées »** existe :
  **texte libre, facultatif**, jamais parsé ni proposé par un calendrier, écrit
  en tête de `details` (`quoteDetailsForStorage`, pas de colonne dédiée). Ne
  pas le transformer en sélecteur de date ni le rendre obligatoire — un test
  le vérifie ; **aucun montant** ni
  avant ni après l'envoi ; la confirmation annonce une *mise en relation*, pas
  une course confirmée.
- ⚠️ **Aucune colonne de prix dans `quote_requests`**, et il ne faut pas en
  ajouter : un devis chiffré par Nova serait un prix imposé au chauffeur
  (règle 3) et ferait de la plateforme le vendeur de la prestation. Le chauffeur
  chiffre et facture ; `tests/quoteRequest.test.ts` échoue si un champ de prix
  apparaît.
- ⚠️ **La demande est PERSISTÉE avant l'e-mail.** `sendEmail` répond `false`
  tant que le domaine n'est pas vérifié chez Resend : si la demande ne vivait
  que dans cet e-mail, elle serait perdue en silence — le défaut exact de
  `ContactForm`, dont l'envoi est simulé. L'écriture en base fait foi, l'e-mail
  n'est qu'une notification, et son échec ne fait pas échouer la demande.
- ⚠️ **Sans service role, la route REFUSE en 503** au lieu de simuler un
  succès : afficher « demande envoyée » sans rien enregistrer fait attendre un
  rappel qui ne viendra jamais, après avoir collecté nom, e-mail et téléphone
  pour rien. Le message renvoie vers WhatsApp, qui marche sans aucune clé.
- La notification part vers `CONTACT_EMAIL`, **pas vers le chauffeur** : ses
  coordonnées ne sont pas publiées (`profiles` en lecture propriétaire), et un
  envoi vers une adresse tierce est de toute façon refusé par Resend.
- **Suivi dans la console** (2026-10-13) : section « Demandes de devis » de
  `/admin` (toutes les non traitées, plus anciennes d'abord, + les 30
  dernières traitées), KPI « Devis non traités ». `QuoteActions` →
  `PATCH /api/admin/quotes/[id]` `{handled}` (pose/retire `handled_at`) et
  `DELETE` (deux clics). ⚠️ C'est **le seul endroit** où une demande se lit
  si l'e-mail de notification n'est pas parti.
- **Conservation : `QUOTE_RETENTION_MONTHS` = 12**, annoncée sur
  `/legal/confidentialite` depuis la même constante (un test le vérifie).
  Purge par bouton → `POST /api/admin/quotes/purge`. ⚠️ Jamais à l'ouverture
  de la console : une consultation qui supprime est un piège.
- Cadence : **5/min et 20/h par IP**.
- **Champ piège** (`QUOTE_HONEYPOT_FIELD` = `nova_hp_check`, 2026-10-13) :
  hors écran, hors tabulation, `aria-hidden`. Rempli ⇒ la route répond
  **200 `{ok:true}` sans rien écrire ni envoyer** (un refus apprendrait au
  robot quel champ éviter). ⚠️ Ne pas le renommer `website`/`company`… :
  l'autoremplissage d'un vrai visiteur ferait perdre sa demande (testé).
- **Étiquettes fixes** au-dessus de chaque champ ; le texte gris n'est plus
  qu'un exemple. Mention RGPD (art. 13) sous le bouton.
- **« Mes demandes » côté chauffeur** (`/compte/demandes`, tuile dans
  `AccountDashboard`) : lecture seule des demandes où `driver_id` = l'uuid
  de **session** (`requireUser`), en service role côté serveur, sur
  `QUOTE_RETENTION_MONTHS`. ⚠️ **Toujours aucune policy RLS** sur
  `quote_requests` : en ajouter une « pour le chauffeur » ouvrirait une seconde
  porte PostgREST. Client ⇒ renvoyé vers `/compte`. Pas de bouton
  « accepter », pas de montant : le chauffeur répond hors plateforme. Une route ouverte qui écrit en base et
  déclenche un e-mail est exactement ce qu'un robot cherche ; une seule fenêtre
  laisse passer le remplissage lent.

### Avis de compte (`DriverReviews` → `/api/reviews/[driverId]`)

Règles pures dans `lib/reviews.ts` (testé, 22). Lecture **publique**, écriture
réservée au rôle `client`.

- ⚠️ **CES AVIS NE SONT PAS VÉRIFIÉS, ET LE SITE DOIT LE DIRE.** Nova
  n'organise pas les courses : elle ne peut pas savoir qu'une prestation a eu
  lieu. `REVIEW_DISCLOSURE` est affichée **au-dessus de la liste**, pas repliée
  en bas de page — publier des avis de consommateurs oblige à indiquer s'ils
  sont vérifiés et comment (art. L111-7-2 du Code de la consommation, directive
  Omnibus) ; **ne rien dire est l'infraction**. Deux tests verrouillent le
  libellé : il doit contenir « ne sont pas vérifiés » et ne jamais contenir
  « certifié ».
- ⚠️ **Le compte n'est pas une vérification.** Il ne prouve rien ; il rend
  l'auteur traçable et empêche le dépôt en masse. Ne pas le présenter autrement.
- **L'auteur vient de la session**, jamais du corps de la requête : un
  `authorId` envoyé par le navigateur permettrait de signer l'avis de n'importe
  qui, y compris « Support Nova ». Le rôle est lu dans **`profiles`**
  (`getServerUser`), jamais dans `user_metadata`.
- **Un avis par auteur et par chauffeur.** Vérifié par la route **et** par
  l'index unique `reviews_one_per_author_driver` : la lecture laisse une fenêtre
  avant l'insertion, que deux soumissions simultanées franchiraient. Le code
  Postgres `23505` est traduit en refus métier (409), pas en panne.
- **Chauffeur et admin refusés** (403) : un chauffeur n'évalue pas un confrère
  ni lui-même, et un avis signé par la plateforme sur un professionnel qu'elle
  référence n'est pas un avis client.
- `ratingSummary` rend `average: null` — **et pas 0** — quand il n'y a aucun
  avis : 0 s'afficherait comme la plus mauvaise note possible. La moyenne se
  calcule **sur les avis listés**, jamais depuis `drivers.rating`.
- `reviewSignature` : prénom + initiale du nom, jamais le nom complet (signature
  publique et indexable), et « Client Nova » pour un compte supprimé — retirer
  l'avis réécrirait la moyenne du chauffeur à chaque suppression de compte.
- **Écriture en service role, policies d'insertion RETIRÉES.**
  `reviews_insert_after_completed_ride` exigeait une course terminée : elle
  bloquait 100 % des insertions depuis le retrait de la réservation.
  `reviews_insert` autorisait, elle, tout porteur de jeton à écrire sans
  contrôle de rôle ni de cadence. ⚠️ Ne pas les remplacer par une policy
  permissive : ce serait une **seconde porte** sur PostgREST contournant la
  route.
- **Modifier et supprimer son avis** : `PATCH` / `DELETE` sur la même route.
  ⚠️ **Pas de policy RLS d'`update` ni de `delete`**, bien que ce soit une
  fonctionnalité du site : une policy `using (auth.uid() = author_id)` paraît
  équivalente et laisserait un auteur réécrire son `rating` par PostgREST
  **sans aucune validation** (commentaire d'un caractère, note fractionnaire,
  aucune cadence) et toucher `author_name` ou `created_at` — Postgres ne sait
  pas restreindre un UPDATE à certaines colonnes dans une policy.
  L'avis est retrouvé **par son auteur**, jamais par un id envoyé par le
  navigateur ; l'avis d'autrui répond **404 comme un slug inconnu** (dire « pas
  le vôtre » révélerait qu'un avis existe). Suppression **réelle**, pas un
  drapeau « masqué » : un avis conservé mais invisible reste une donnée
  personnelle dont le retrait vient d'être demandé.
  `wasEdited()` affiche « modifié » — sans quoi un auteur peut retourner son
  texte sans que rien ne l'indique.
- ⚠️ **Deux codes d'erreur pour une colonne absente**, vérifié sur ce projet :
  `42703` quand elle est nommée dans le `select`, **`PGRST204`** quand elle est
  dans le **corps** d'un insert/update (cache de schéma PostgREST). Ne tester
  que `42703` laissait passer exactement le cas de l'écriture, et `PATCH`
  répondait 500. `isMissingColumn` couvre les deux, et les quatre requêtes de
  la route se replient sur un select sans `updated_at` tant que la migration
  n'est pas appliquée.
- **Modération par l'admin** (2026-10-12) : section « Avis publiés » de
  `/admin` (100 plus récents) → `DeleteReviewButton` (deux clics, nomme auteur
  et chauffeur) → `DELETE /api/admin/reviews/[reviewId]`. ⚠️ **Motif obligatoire
  dans une liste fermée** (`REVIEW_REMOVAL_REASONS`, « Autre » exige une
  précision), et **aucun motif ne porte sur la note** : les mentions légales
  promettent qu'aucun avis n'est supprimé en fonction de la note — retirer les
  avis négatifs fausserait la moyenne publiée (pratique trompeuse). Un test
  l'interdit. La liste est publiée sur `/legal/mentions-legales` depuis la même
  constante. Trace `review_removed` écrite **avant** la suppression, avec le
  texte et la note : après, c'est la seule pièce qui reste.
- `AuthModal` prend un `reason` : un formulaire de connexion qui surgit sans
  explication se lit comme un mur. ⚠️ Il **ne navigue pas** — il se referme sur
  la fiche —, donc la « redirection après connexion » n'a pas lieu d'être : le
  visiteur n'a jamais quitté la page.
- `DriverReviews` est un composant **client** : il recharge la liste après un
  dépôt, une modification ou une suppression sans recharger la fiche.

### ⚠️ Migration à lancer

`supabase/migrations/2026-10-02-avis-libre-acces-devis.sql`, **en un bloc**,
après celle du 2026-09-29. Elle crée `quote_requests`, pose l'index unique des
avis et retire les policies d'écriture. **Tant qu'elle n'est pas passée**, les
avis fonctionnent (les colonnes existaient déjà) mais la demande de devis
répond 500 avec un message propre — pas un crash.
⚠️ `quote_requests` a la RLS **activée sans aucune policy** : c'est la
protection. Seul le service role passe. Ne pas ajouter de policy d'insertion
publique — la table porte nom, e-mail et téléphone de particuliers.

## Contact (WhatsApp)

- The **general-purpose** messaging feature (and the `/live` cross-device chat
  demo) was removed. Generic "contact" actions open the WhatsApp Business line via
  `lib/whatsapp.ts` (`whatsappUrl(message?)`, `WHATSAPP_NUMBER`, `WHATSAPP_DISPLAY`).
  Une messagerie de course l'avait remplacé pour les courses payées ; elle a
  disparu avec la réservation, et **WhatsApp est redevenu le seul canal**.
- Points d'entrée : menu du compte (Navbar), `DriverContactCard` sur une fiche
  chauffeur (« Être mis en relation », avec le nom du chauffeur prérempli),
  `TransferEstimate` quand personne ne dessert un trajet, et le panneau
  d'information de `ContactForm` (`/contact`).
- ⚠️ **C'est aujourd'hui le seul moyen pour un client de joindre un chauffeur.**
  Publier le téléphone du chauffeur serait plus direct, mais `profiles.phone`
  n'est lisible que par son propriétaire (RLS) et cela demande son consentement
  explicite : une décision, pas un `select` de plus.
- Deleted: `app/(site)/messages`, `app/(site)/live`, `app/api/live`,
  `RealMessages`, `LiveChat`, `ChatInterface`, `lib/liveBroker.ts`,
  `lib/realtime.ts`, `lib/conversations.ts`, `lib/contacts.ts` + its test, and the
  `conversations` table in `supabase/schema.sql`. (A booking-scoped `messages`
  table was reintroduced later for the course chat.)
- ⚠️ **Les coordonnées vivent dans `lib/contact.ts`, et nulle part ailleurs.**
  `CONTACT_EMAIL` (**ContactFrance@novacompagnie.com**), `CONTACT_PHONE_DIGITS`
  (format `wa.me` : international, sans `+`, sans espace, sans le `0`) et
  `CONTACT_PHONE_DISPLAY` (**07 44 78 49 91**, tel qu'on l'écrit en France).
  `lib/whatsapp.ts` en **dérive** son numéro : la ligne WhatsApp et le numéro
  affiché ne peuvent donc pas diverger.
- ⚠️ **Aucun lien `tel:`, nulle part — et pas de canal « Téléphone ».** Ce
  numéro est une ligne **WhatsApp**, pas un standard : un lien d'appel
  lancerait une sonnerie que personne ne décroche, et le visiteur en
  conclurait que la société ne répond pas alors qu'il lui suffisait d'écrire.
  Le numéro ne s'affiche donc **jamais seul** : toujours précédé de
  « WhatsApp » et lié par `whatsappUrl()`. ⚠️ La clé i18n
  `contact.infoPhoneLabel` existe en FR et EN mais **n'a aucun utilisateur** :
  s'en servir ferait réapparaître le canal téléphonique.
  L'adresse était recopiée en clair dans trois fichiers et le numéro dans deux
  autres ; une coordonnée recopiée finit par n'être changée qu'à moitié, et sur
  `/legal/confidentialite` ce n'est pas un détail d'affichage — c'est le canal
  d'exercice des droits RGPD.
- Points d'affichage : `ContactForm` (e-mail · WhatsApp · disponibilité),
  **le pied de page de chaque page**, `/legal/mentions-legales`,
  `/legal/confidentialite` et le pied des e-mails transactionnels
  (`lib/email.ts`).
- ⚠️ `EMAIL_FROM` est l'**expéditeur**, pas une coordonnée de contact : il vit
  dans `.env.local` et exige un domaine vérifié chez Resend. Il a été aligné
  sur la même adresse (il portait `reservations@`, qui ne veut plus rien dire
  depuis le statut d'annuaire), mais le changer n'a aucun effet sur les pages.

## Fiche chauffeur : rien d'affiché qui n'ait été déclaré (2026-10-14)

- `age`, `experienceYears`, `responseTime` et `languages` vides ⇒ **rien ne
  s'affiche** (plus de « · 0 ans », de « 0 ans d'expérience » ni de « Langues
  parlées » vide).
- ⚠️ `drivers.response_time` valait **« ≈ 5 min » par défaut en base** et
  aucun écran ne la fait remplir : `declaredResponseTime` écarte cette valeur,
  et `2026-10-14-response-time-sans-defaut.sql` retire le défaut (**appliquée le 2026-10-14**).
- Prix à la française : `formatPrice` rend « 65 € » (espace insécable).
- Mobile : barre fixe « Demander un devis » (`lg:hidden`, ancre `#devis`).
- Pied de page : plus d'icônes Instagram / YouTube / TikTok (liens génériques,
  aucun compte Nova) ni de lien « Tarifs ».

## Disponibilité d'un chauffeur : planning + interrupteur

- **Deux choses distinctes.** `available` (l'interrupteur en ligne / hors ligne)
  ne parle que de *maintenant* ; le **planning hebdomadaire**
  (`lib/schedule.ts`, édité dans `ProfileEditor`) décrit les créneaux habituels.
- Le planning est stocké par chauffeur (`driverOverrides.schedule`,
  `Driver.schedule`) ; `scheduleOf(driver)` résout surcharge → fiche →
  `DEFAULT_SCHEDULE` (aucune contrainte).
- Il est **affiché** sur la fiche publique par `DriverContactCard`, à titre
  indicatif. ⚠️ Un planning « tous les jours 00:00–23:59 » **est** le défaut
  d'un chauffeur qui n'a rien renseigné : l'afficher comme une disponibilité
  déclarée serait une information inventée, d'où le test `hasRealSchedule`.
- **Le planning est ce que filtre la recherche.** `DriversExplorer` lit
  `?date=&dateEnd=&time=` (posés par la carte d'accueil) et écarte, via
  `isWithinScheduleRange(scheduleOf(d), date, dateEnd, time)`, les chauffeurs
  qui ne travaillent pas à ce moment-là. C'est le seul usage « actif » du
  planning depuis le retrait de la réservation — et il n'engage rien.
- **Plusieurs jours** : `isWithinScheduleRange` exige que le chauffeur travaille
  **tous** les jours de la plage, et que l'heure tienne dans le créneau de
  chacun. ⚠️ La conjonction est volontaire : « un chauffeur du vendredi au
  lundi » veut dire les quatre jours, et un « au moins un jour » ferait
  découvrir le trou au moment de l'appel. L'heure s'applique donc à chaque jour,
  ce n'est pas un départ suivi d'un retour.
  ⚠️ `MAX_SLOT_RANGE_DAYS = 31` borne le parcours : sans lui,
  `?dateEnd=2090-01-01` ferait itérer 23 000 jours dans le navigateur.
  ⚠️ **`scheduleOf` retombe sur `DEFAULT_SCHEDULE` (aucune contrainte)** pour un
  chauffeur qui n'a rien déclaré : il reste donc visible sur tous les créneaux.
  C'est voulu — l'absence de planning n'est pas une indisponibilité, et exclure
  ces profils viderait l'annuaire. La note sous le filtre le dit au visiteur.
- ⚠️ Le créneau apparaît comme une **puce effaçable** dans les filtres : un
  filtre venu de l'URL que le visiteur ne peut pas défaire est un piège.
- ⚠️ **L'état « En course » a disparu.** Il se déduisait d'une course payée dont
  la fenêtre contenait l'instant présent — il n'y a plus de course. Ne pas le
  remplacer par un drapeau que le chauffeur doit basculer à la main : c'est
  précisément ce qu'il oublie, et il disparaît alors de l'annuaire sans le
  savoir.

## Véhicules et tarifs

- **Grille tarifaire PAR VÉHICULE (2026-12-17)** — chaque véhicule porte
  `rates` : tarif horaire, journalier (obligatoires) et un forfait par aéroport
  (facultatifs, affichés si le chauffeur accepte les transferts). Colonne
  `vehicles.rates` (jsonb `{hour, day, cdg, ory, lbg}`), migration
  `2026-12-17-tarifs-par-vehicule.sql` **appliquée le 2026-12-17** ; sans elle, les véhicules
  s’enregistrent sans grille (repli `PGRST204` / `42703`). Saisie dans
  `VehicleFleetEditor` (`fleetDraftError`), refus 400 nommant le véhicule
  (`fleetRatesError`). ⚠️ `drivers.price_per_*` et
  `profiles.airport_flat_rates` sont désormais les **minimums** de la flotte
  (`minimumRates`), recopiés à l’enregistrement : carte d’annuaire, filtres
  et `isListable` les lisent sans changement. Un véhicule sans grille reprend
  ces tarifs de fiche (`toDriver`). Fiche : grille sous chaque véhicule
  (`DriverVehicles`), « dès » dans `DriverContactCard` si les grilles
  diffèrent (`ratesDiffer`). Transfert : un chauffeur paraît dans **chaque**
  classe qu’il conduit (plus seulement la plus haute), au prix de ses véhicules
  de cette classe (`driverForTransferClass`). Tests : `vehicleRates.test.ts`.
- **Plusieurs véhicules par chauffeur (2026-11-26)** — `lib/vehicles.ts` (pur,
  testé, 13) : `MAX_VEHICLES` = 5, `MAX_VEHICLE_PHOTOS` = 8, **exactement un
  principal** (`withSinglePrimary`). Édité dans `ProfileEditor` par
  `VehicleFleetEditor` (gamme, marque, modèle, année, couleur, places,
  photos — par véhicule). `POST /api/driver/profile` avec `vehicles: [...]`
  **remplace** la liste (`saveFleet`) : un `id` n'est mis à jour que s'il
  appartient déjà au compte, sinon c'est une insertion ; le drapeau principal
  est d'abord retiré partout puis le principal écrit en dernier (index partiel
  `vehicles_one_primary_idx`). Sans `vehicles` dans le corps (tunnel
  d'inscription), l'ancien chemin à un véhicule s'applique. `drivers.car_*`
  reste la **copie d'affichage du principal**, et `drivers.categories` l'**union
  des gammes** (un chauffeur berline + van paraît sous les deux filtres).
  Public : `Driver.vehicles` (sans plaque, photos chargées sur la fiche
  seulement), `DriverVehicles` sur `/drivers/[id]`, « +N » sur `DriverCard`.
  Aucune migration : la table acceptait déjà plusieurs lignes.
- Table `vehicles` (bloc 5 du schéma). ⚠️ **Ne pas recréer `driver_profiles`** :
  c'est `drivers`. Les enums `user_role` et `vehicle_category` ainsi que le
  trigger `on_auth_user_created` existent déjà.
- **`vehicles` n'est pas en lecture publique** : la table porte la plaque
  d'immatriculation et Postgres n'a pas de RLS par colonne. La fiche publique
  est servie par l'API, qui choisit les colonnes.
- **Chaque chauffeur fixe ses tarifs** (`lib/pricing.ts`, pur et testé) :
  `RATE_LIMITS` / `boundsFor(unit)` sont de simples garde-fous de saisie
  (1–1 000 €/h, 1–10 000 €/j), **identiques pour toutes les gammes**, qui
  n'arrêtent qu'un zéro de trop. `isRateAcceptable` valide, `rateError` parle au
  formulaire, `clampRate` est le dernier mot du serveur.
  ⚠️ Les plafonds recopient les `check` de `public.drivers` ; les élargir ici
  seulement ferait passer le formulaire puis **échouer l'insertion**, ce qui se
  lit comme une panne et non comme un refus.
- ⚠️ **`clampRate` n'invente jamais un prix** : un tarif absent, nul ou illisible
  rend **0**, qui se lit « non communiqué ». L'ancienne version remontait un 0
  au plancher de la bande — un chauffeur validé sans avoir rempli son dossier
  était donc publié à 120 €/h, un prix que personne n'avait choisi.
- **Corollaire : un tarif est obligatoire pour paraître.** `isListable`
  (`lib/driverDirectory.ts`) écarte une fiche sans tarif — de la liste **et** de
  sa page, qui répond 404 — exactement comme un profil non validé. Sinon elle
  s'afficherait à « 0 € ». Une validation par un administrateur ne suffit donc
  pas à publier une fiche vide.
- ⚠️ **Changer de gamme ne touche pas aux tarifs** dans `ProfileEditor` :
  l'effet qui les recalait dans la bande de la nouvelle classe écrasait
  silencieusement le prix du chauffeur.
- ⚠️ **Retiré du module, et à ne pas réintroduire** : `PRICE_BANDS`, `bandFor`,
  `PriceBand`, `isRateEditable`, `hasFixedPricing`, `isRateInBand`, la commission
  de 15 %, les frais client de 5 %, `priceBreakdown`, `breakdownFromClientTotal`
  et les raccourcis `commissionOn` / `driverNetOn` / `clientTotalOn`.

## Airport transfer & Contact

- **Transfert aéroport** (`/transfert-aeroport`) : `page.tsx` est un composant
  **serveur** qui lit l'annuaire (`listDirectory`) et le passe à
  `components/TransferAirport.tsx` (client, i18n). ⚠️ Ce découpage est
  indispensable : `listDirectory` exige le service role, donc un composant
  client ne peut pas l'appeler — et avant ce câblage la page annonçait
  « 0 chauffeur » sur tous les trajets.
- **La page décrit ce que les CHAUFFEURS proposent, jamais ce que Nova
  garantit.** Quatre promesses ont été retirées, et ne doivent pas revenir :
  « Confirmation e-mail & SMS » (bloc supprimé — plus aucun envoi au titre d'une
  course), « Disponible 24h/24 · 7j/7 » (la disponibilité de qui ? chacun a son
  planning), « Tout est pris en charge, de l'atterrissage à destination » (rien
  n'est pris en charge par Nova), « à la sortie de l'avion » (personne ne peut
  promettre un accueil en zone réservée à la place du chauffeur). Les cinq
  services restants portent tous **« selon le chauffeur »**.
- **`TransferEstimate` est une recherche, plus une estimation.** Elle liste les
  chauffeurs qui desservent le trajet, chacun avec **le tarif qu'il a annoncé**,
  et un « à partir de » qui est le **minimum de ces tarifs** — jamais une
  moyenne, jamais une valeur choisie par la plateforme. ⚠️ Un tarif à 0 (« non
  communiqué ») est exclu du calcul, et aucun tarif exploitable ⇒ **aucun montant
  affiché** : il n'y en a aucun à citer.
- **Forfait transfert aéroport (2026-10-12)** — `profiles.airport_flat_rate`,
  **fixé par le chauffeur** dans `ProfileEditor` (champ facultatif, visible
  quand il accepte les transferts, jamais prérempli). Affiché « Transfert dès
  … » dans la recherche et sur la fiche (`DriverContactCard`).
  `transferPriceOf` / `transferFromPrice` (`lib/transfer.ts`, testés) : forfait
  s'il existe, sinon tarif horaire **avec « / h »** ; le « à partir de » ne
  compare **jamais** un forfait à un horaire (minimum des forfaits dès qu'il y
  en a un). Aucun prix : aucun montant.
  ⚠️ La colonne est sur **`profiles`**, pas `drivers` (créée ainsi en base) :
  pas de `check`, et `profiles_update_own` laisse son propriétaire l'écrire
  par PostgREST. D'où les bornes `RATE_LIMITS.transfer` (1–1 000 €) appliquées
  à l'écriture (400, pas un clamp silencieux) **et** à la lecture (hors bornes
  = non communiqué, pas ramené au plafond). 0 s'écrit `NULL`.
  ⚠️ `profiles.min_rate` existe aussi en base mais **n'est lue nulle part** :
  son sens n'a jamais été défini. Ne pas l'afficher sans l'avoir défini.
  **Un forfait PAR AÉROPORT depuis le 2026-11-19** : `profiles.airport_flat_rates`
  (jsonb `{cdg, ory, lbg}`, clé absente = pas de forfait), trois champs dans
  `ProfileEditor`, une ligne par aéroport sur la fiche. `Driver.airportFlatRates`
  remplace `airportFlatRate`. La recherche transfert lit le forfait de
  l'aéroport du trajet (`airportRateIdOf` : destination, sinon départ) ; sans
  aéroport précis, le plus bas des forfaits du chauffeur. `readAirportFlatRates`
  (testé) re-borne à la lecture et fait valoir l'**ancien forfait unique pour
  les trois aéroports** tant qu'aucun forfait par aéroport n'existe ; la route
  le remet à `NULL` à chaque enregistrement. Lecture repliée sur trois jeux de
  colonnes (42703). ⚠️ Migration `2026-11-19-forfaits-par-aeroport.sql`
  **à lancer** dans l'éditeur SQL : avant elle, la fiche s'enregistre mais
  les forfaits répondent 503 avec un message.
  `ProfileEditor` **lit désormais la réponse du serveur** et affiche un refus
  au lieu de « Profil validé ». La validation reste aussi côté formulaire.
- **L'état vide nomme sa cause et propose une suite** (autre classe, autre
  destination, WhatsApp, annuaire complet) au lieu d'afficher « 0 chauffeur
  habilité ». ⚠️ Il distingue « personne ne dessert ce trajet » de « personne
  dans cette classe » : les deux se corrigent autrement.
- **« Habilitations vérifiées » est explicité** sous les badges : carte
  professionnelle VTC et son numéro au registre des exploitants, attestation
  d'assurance RC professionnelle, permis, carte grise — *contrôlés sur pièces*,
  avec la précision que Nova constate l'existence des pièces et n'exécute aucun
  transport. ⚠️ Un badge « vérifié » qui ne dit pas quoi ne vaut rien.
- **« Comment ça marche » en 3 étapes** (chercher · contacter · convenir) et la
  **mention légale d'annuaire** en bas de page — celle qui qualifie tout ce qui
  précède, donc lisible sans avoir à la chercher.
- ⚠️ Les forfaits par classe (Berline 100 € / Van 150 € / Première 200 €),
  `estimateTransfer`, `transferFareForDriver` et le `baseFare` de chaque aéroport
  ont été retirés de `lib/transfer.ts` : c'étaient des prix décidés par Nova. La
  date et l'heure de prise en charge sont parties avec eux — choisir un créneau
  ici était le premier pas d'une réservation.
- `transferVehicleForCategories` subsiste, mais comme **classement** : la classe
  sert à filtrer l'annuaire, elle ne détermine plus aucun prix.
- **Contact** (`/contact`): `ContactForm` with nom/prénom, e-mail, téléphone,
  type de demande, message. Client-side validation (required fields + email
  regex) and an animated success confirmation. Envoi réel par
  `POST /api/contact` (voir l'entrée `ContactForm` du plan). Both pages are fully bilingual
  (`contact.*` / `transfer.*` in `lib/dictionaries.ts`).

## Une seule prestation : la course VTC (et la qualification CNAPS)

⚠️ **Nova Compagnie ne vend, et ne peut vendre, qu'une prestation de transport.**
La société n'a pas d'autorisation d'exercer délivrée par le CNAPS, et l'article
**L612-2 du Code de la sécurité intérieure** interdit d'exercer **comme de
commercialiser** une activité de sécurité privée sans elle. La plateforme
encaissant la totalité du montant et éditant la facture (modèle centrale de
réservation), vendre un trajet « avec protection » y serait un exercice
illégal — quelle que soit la qualification du chauffeur qui l'exécute.

Ce qui reste licite, et ce que fait le code : **qualifier un profil**. « Ce
chauffeur est titulaire d'une carte professionnelle CNAPS, que nous avons
vérifiée » décrit une personne, comme ses années d'expérience ou ses langues.

`lib/cnaps.ts` (pur, testé) porte la règle. Une seule colonne :
`drivers.cnaps_verified` — bloc 8 de `schema.sql`.

### Ce qui a été retiré, et qu'il ne faut pas réintroduire

Un axe « second métier » a existé dans ce dépôt (`lib/serviceType.ts`, colonnes
`is_vtc`/`is_security`, bascule `[VTC | Protection Rapprochée]` dans
`SearchBar` et `DriversExplorer`, section d'accueil `CloseProtection`, opt-in
« proposer des prestations de protection » dans le tunnel et `ProfileEditor`,
clés i18n `service.*`). Tout cela **commercialisait** l'activité : retiré.

- ⚠️ Pas de sélecteur de prestation, pas de filtre « sécurité », pas de forfait
  ni de ligne de facture « protection ». Le bloc 8 n'ayant **jamais été
  appliqué**, il a été réécrit plutôt que corrigé par une migration : le schéma
  ne porte plus la trace de l'offre.
- ⚠️ `missingRequired(docs)` ne prend **plus** de drapeau `security`. Aucune
  pièce n'est conditionnellement obligatoire ; `tests/cnaps.test.ts` échoue si
  un tel drapeau réapparaît dans `DOCUMENT_LABELS` — c'est le signal qu'une
  seconde prestation est en train de revenir.
- Le rouvrir suppose soit l'autorisation d'exercer CNAPS (dossier société,
  dirigeant déclaré), soit un contrat de sous-traitance avec une société agréée
  qui **facture elle-même** la prestation. C'est une décision juridique, pas un
  booléen de plus.

### Ce qui reste : le badge

- **`cnaps_verified` n'est jamais écrit par le chauffeur.** Deux verrous, comme
  pour `role`/`driver_slug` : le trigger `drivers_protect_cnaps` annule toute
  écriture faite sous `auth.uid()`, et `refresh_cnaps_verified` **recalcule** la
  colonne depuis le statut de la carte déposée (même parti pris que
  `refresh_driver_rating` : une seule source de vérité). Redéposer une carte la
  remet en attente, donc retire aussitôt le badge de la fiche publique.
  `/api/driver/profile` n'accepte **aucune** déclaration de prestation.
- **La carte passe par `driver_documents`** (`kind` `cnaps_card`), pas par une
  colonne `cnaps_card_url` : le bucket `driver-docs` est privé et **aucune URL
  publique n'est jamais produite** pour une pièce — voir § Pièces
  justificatives. Elle est **facultative** et toujours proposée au dépôt.
- ⚠️ **L'ajout de `'cnaps_card'` à l'enum est isolé dans `2-enums.sql`** —
  `refresh_cnaps_verified()` l'emploie, et Postgres refuse une valeur d'enum
  dans la transaction qui l'ajoute. `compose-schema.ps1` le repère par son
  marqueur et le **retire** du bloc 3.
- ⚠️ **Le libellé compte.** « Carte CNAPS vérifiée », jamais « Certifié Nova »
  ni « Agent de protection agréé » : le CNAPS délivre la carte, la plateforme
  constate seulement qu'elle existe. Un badge qui ferait certifier Nova serait
  faux, et se lirait comme une offre.
- **Interfaces** : badge sur `DriverCard` et encart sur la fiche
  `/drivers/[id]` — avec la mention qui rappelle que la réservation porte sur
  une course de transport ; état en **lecture seule** dans `ProfileEditor` ;
  dépôt facultatif à l'étape 3 du tunnel. i18n sous `cnaps.*`. `/legal/mentions-legales`
  porte la mention « Nature de l'activité ». Testé dans `tests/cnaps.test.ts` (7).

## Emails

- Envoi transactionnel via l'**API REST Resend** (sans SDK) dans `lib/email.ts`
  (`server-only`). Drapeau `isEmailConfigured` (exige `RESEND_API_KEY=re_…`).
  Sans clé, l'envoi est ignoré et rien n'échoue.
- **Modèles dans `lib/emailTemplates.ts`** (pur, testé — `tests/emailTemplates.test.ts`),
  ré-exportés par `lib/email.ts`. Un seul gabarit sombre (fond #0B0F17, carte
  #111827, bouton champagne, étiquettes cyan #38BDF8), en tables et styles en
  ligne, avec version texte et pied de page légal tiré de `lib/legalEntity.ts`.
  ⚠️ Les modèles passent du **texte brut** + `href` : tout est échappé au
  rendu, aucun modèle n'écrit de HTML. Modèles : validation, refus, échéance
  d'une pièce, devis (vers l'équipe), contact (vers l'équipe), bienvenue
  (`/api/auth/register`, seulement quand le compte est ouvert sans
  confirmation). `bookingRequestEmail`, `bookingConfirmedEmail` et
  `paymentReceivedEmail` ont été retirés avec la réservation et le paiement.
- **Confirmation d'adresse et mot de passe oublié** : modèles produits par
  `supabaseAuthTemplates()` dans `supabase/email-templates/`
  (`UPDATE_EMAIL_TEMPLATES=1 npm test` les régénère, un test échoue s'ils
  divergent). ⚠️ À **coller à la main** dans le dashboard Supabase
  (Authentication → Email Templates) : le dépôt ne peut pas les appliquer.
- Activer : `RESEND_API_KEY` + domaine `EMAIL_FROM` vérifié dans `.env.local`.

### Deux systèmes d'e-mail, à ne pas confondre

| | Ce qui part | Où ça se règle |
|---|---|---|
| **API Resend** | validation d'un chauffeur (seul modèle restant) | `RESEND_API_KEY` + `EMAIL_FROM` dans `.env.local` (`lib/email.ts`) |
| **SMTP Supabase** | confirmation d'inscription, mot de passe oublié | dashboard Supabase → Auth → SMTP (`smtp.resend.com:465`, user `resend`, pass = la clé API) |

Renseigner la clé API ne réactive **pas** la confirmation d'inscription : celle-ci
part de Supabase, qui a besoin d'identifiants SMTP. Les deux viennent du même
compte Resend, mais se configurent à deux endroits différents.

✅ **`novacompagnie.com` est vérifié chez Resend** (constaté le 2026-10-14 via
`GET /domains` : `status: verified`, envoi activé, région `eu-west-1`), et
`EMAIL_FROM` est déjà sur ce domaine. Le paragraphe suivant ne décrit plus
que le comportement d'un domaine non vérifié. Restent à vérifier côté dashboard
Supabase : `smtp_admin_email` sur ce domaine, puis `mailer_autoconfirm`.

⚠️ **Tant qu'aucun domaine n'est vérifié chez Resend, l'envoi n'est autorisé que
vers l'adresse du titulaire du compte** — un alias `+quelquechose` est refusé
(403 `validation_error`). `sendEmail` renvoie alors `false` et la validation d'un
chauffeur répond `emailed: false` : ce n'est pas un bug, c'est le rapport fidèle
d'un envoi refusé. Vérifier `novacompagnie.com` dans Resend (SPF + DKIM), puis
basculer `EMAIL_FROM` et `smtp_admin_email` sur ce domaine.

`mailer_autoconfirm` reste à `true` (confirmation d'inscription coupée) tant que
le domaine n'est pas vérifié : sinon un visiteur quelconque ne recevrait jamais
son lien et resterait bloqué à l'inscription.

## Mentions légales — `lib/legalEntity.ts`

**Toute l'identité de l'éditeur vit dans ce module**, et nulle part ailleurs.
`app/(site)/legal/mentions-legales/page.tsx` ne code rien en dur.

Jusqu'au 2026-10-02 la page affichait des données **inventées** : « prototype
de démonstration », « société par actions simplifiée (exemple) », « 12 rue de
l'Élégance », « Directeur de la publication : l'équipe Nova Compagnie ». Les
mentions légales sont obligatoires (art. 6-III de la LCEN) et le site référence
de vrais professionnels — c'était à la fois inutilisable pour un contrôle et
faux pour un client cherchant à qui s'adresser.

- **Éditeur** : Jérémie Yang, **entrepreneur individuel (EI)**, micro-entreprise.
  ⚠️ Ce n'est **pas une société** : ni capital social, ni RCS de personne
  morale, et la page le dit explicitement. Ne pas réintroduire ces lignes.
  ⚠️ La dénomination doit comporter le nom **avec** « entrepreneur individuel »
  ou « EI » (obligatoire depuis le 15 mai 2022).
- **SIREN 933 822 868, SIRET 933 822 868 00016, 3 place Jean Giraudoux,
  94000 Créteil** — fournis par le propriétaire le 2026-10-12 (clés de Luhn
  valides). ⚠️ Si l'un d'eux est vidé, `missingLegalMentions()` le liste et la
  page réaffiche le bandeau « Mentions à compléter » : ne jamais y mettre une
  valeur plausible à la place — un SIREN inventé est une fausse déclaration
  d'identité d'entreprise.
- ⚠️ Le texte fourni par le propriétaire le 2026-10-12 nommait **Vercel**
  comme hébergeur, renvoyait vers le **formulaire de contact** (simulé, les
  messages sont perdus) et désignait le directeur de la publication comme
  « le responsable légal » sans le nommer : ces trois points n'ont **pas** été
  repris (la LCEN exige un directeur nommé).
- Le SIREN est validé par sa **clé de Luhn** (`isValidSiren`) : un numéro mal
  recopié a l'apparence de la conformité et désigne une autre entreprise. Un
  SIREN invalide compte comme manquant. Le **SIRET est facultatif** (recommandé
  seulement), mais s'il est renseigné il doit être valide (`invalidSiret`).
- ⚠️ **L'hébergeur est Microsoft Azure**, pas Vercel ni Cloudflare :
  `deploy.sh` déploie sur une VM Azure (`rg-nova` / `vm-nova`). Nommer un
  hébergeur qui n'héberge pas prive la mention de son seul usage. Un test
  l'interdit explicitement.
- **Nouvelles sections** : « Avis des clients » (la contrepartie de
  l'art. L111-7-2 : avis non vérifiés, aucune contrepartie, aucun tri par
  note) et « Réclamations » — qui distingue ce dont Nova répond (le site) de ce
  dont répond le chauffeur (la course).
- ⚠️ **L'e-mail reste `CONTACT_EMAIL`** (`ContactFrance@novacompagnie.com`),
  pas `contact@` : décision du 2026-10-02, § Contact.
- `tests/legalEntity.test.ts` (20) **lit le code source** de toutes les pages
  `/legal/*` et échoue si une mention factice réapparaît. ⚠️ Il retire les
  commentaires avant de chercher : une note « ne pas réintroduire » cite
  forcément le texte qu'elle interdit, et sans ce nettoyage documenter un
  retrait ferait échouer le test qui en vérifie l'effet.

## Deployment workflow

⚠️ **Hébergement : Render, depuis le 2026-11-13** (`render.yaml`, service web
Node, région Francfort, offre Starter). **Un push sur `main` du remote `nova`
déploie** — plus de `deploy.sh`. Raisons : le compte Microsoft de la VM Azure
est inaccessible au propriétaire, et la VM répondait en **7,2 s** sur toute
page qui lit Supabase (contre 0,15 s ailleurs avec le même code — panne réseau
de la VM, jamais diagnostiquée faute d'accès).

- **Pourquoi Render et pas Vercel** : un serveur Node permanent garde
  `rateLimit` (mémoire du processus) efficace, et accepte les pièces de 8 Mo
  (`/api/driver/documents`) — Vercel plafonne le corps d'une requête à 4,5 Mo.
- Clés : saisies dans le tableau de bord Render (`sync: false`), jamais dans
  le dépôt. ⚠️ `NEXT_PUBLIC_*` figées au build : en changer une = redéployer.
- `lib/publicOrigin.ts` reconstruit l'adresse publique derrière le proxy
  (`x-forwarded-host` → `Host` → URL) pour le lien du mot de passe oublié.
- Mentions légales : `HOST_NAME` / `HOST_ADDRESS` (`lib/legalEntity.ts`)
  nomment Render. ⚠️ L'adresse de Render est **à confirmer** (aucune page
  officielle ne la publie).

### État réel en ligne (2026-11-16)

- **`https://novacompagnie.com` est servi par Render** (certificat Google
  Trust Services, renouvelé par Render). Le domaine **nu** est l'adresse
  canonique : `www` et `http://` répondent 301 vers lui.
- ✅ **Bascule vers Francfort faite le 2026-11-16** : service Blueprint
  `nova-compagnie` (`nova-compagnie-6dkp.onrender.com`), `/drivers` ≈ 0,2 s.
  L'ancien service `NOVA-COMPAGNIE-` (Oregon, dans « My project ») n'a plus
  de domaine et est à supprimer. Historique de ce qui précédait :
- ⚠️ **Le premier service ne suivait pas `render.yaml`** : il s'appelle
  `NOVA-COMPAGNIE-` et tourne en **Oregon**, créé à la main et non par le
  Blueprint. Conséquence : une page qui lit Supabase (Irlande) traverse
  l'Atlantique — `/drivers` ≈ 1,2–1,5 s contre 0,25 s pour une page statique.
  Render ne change pas la région d'un service : passer à Francfort = créer le
  service par le Blueprint, y saisir les 5 clés, déplacer les Custom Domains,
  puis supprimer l'ancien.
- **DNS chez OVH** (`dns106.ovh.net`) : `A @ → 216.24.57.1` et
  `CNAME www → nova-compagnie-6dkp.onrender.com.` ⚠️ Les lignes e-mail (MX,
  `send`, `rsend`, `resend._domainkey`, `_dmarc`, `ovhmo-selector-*`) ne se
  touchent pas, et les TXT `1|www…` / `3|welcome` d'une redirection OVH
  bloquent l'ajout du CNAME `www` : à supprimer s'ils reviennent.
- **Supabase Auth** : `https://novacompagnie.com/**` doit figurer dans les
  Redirect URLs (la liste ne portait que `www`), sinon le lien du mot de passe
  oublié est refusé.
- ⚠️ La VM Azure (`20.111.46.101`) ne reçoit plus de trafic mais n'a pas pu
  être arrêtée : le compte Microsoft est perdu.

### Ancien déploiement (VM Azure) — conservé pour mémoire

- Local dev → `./deploy.sh` (build locally first; aborts if it fails). The script also
  **starts the VM if it's deallocated**, ships a tarball, runs `npm ci && npm run build`
  on the VM, restarts the `lumecar` service, and curls the HTTPS URL to confirm.
- Manual fallback steps: see "Azure deployment" below.

## Environment variables

| Var | Scope | Purpose |
|-----|-------|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | **server only** | Privileged ops (account deletion). NEVER expose to browser. |
| `NEXT_PUBLIC_MAPBOX_TOKEN` | public | Mapbox token (`pk....`) |
| `RESEND_API_KEY` | **server only** | Clé Resend (`re_…`) pour l'e-mail de validation d'un chauffeur. Absente = envoi ignoré. |
| `EMAIL_FROM` | **server only** | Sender for emails, verified domain in Resend (e.g. `Nova Compagnie <reservations@novacompagnie.com>`). |

Empty/placeholder → demo mode. Flags in `lib/config.ts` decide behaviour at
runtime; never hard-require a key.

⚠️ **Deux variables ont disparu** : `STRIPE_SECRET_KEY` (plus de paiement) et
`GOOGLE_MAPS_API_KEY` (plus de champ d'adresse, donc plus de `/api/places`).
Les retirer aussi du `.env.local` de la VM lors du prochain déploiement.

## Architecture principles (IMPORTANT)

1. **Graceful degradation everywhere.** Every integration (Supabase, Mapbox,
   live chat persistence) has a working fallback. Adding a feature must not
   break the no-keys demo. Gate real paths behind `isXConfigured` flags.
2. **Server/client boundary.** Secrets live in `serverEnv` (no `NEXT_PUBLIC`).
   `lib/supabase/admin.ts` imports `server-only` so it can never leak into a
   client bundle. API routes verify identity from the **session cookie**, never
   from client-supplied ids.
3. **Route groups** separate chrome: `(site)` has Navbar/Footer/CookieConsent;
   `auth/` is full-screen.

## GDPR / EU compliance

- **Cookie consent** (`CookieConsent` + `lib/consent.ts`): no non-essential
  cookies before opt-in; versioned, timestamped, withdrawable.
- **Legal pages** under `/legal/*` (privacy, terms, cookies, mentions légales).
- **Data-rights centre** `/legal/mes-donnees`: export (JSON) + erasure +
  consent management. Wired to `/api/account/*` when Supabase is configured,
  local/demo otherwise.
- **Schema** (`supabase/schema.sql`): RLS on all tables, `consents` registry,
  `audit_log`, and `delete_my_account()` security-definer RPC scoped to
  `auth.uid()`. Service-role deletion via `auth.admin.deleteUser`.
- **Booking date/time** is processing necessary for the service (Art. 6(1)(b));
  no extra consent. The home-search date prefill uses sessionStorage
  `jw_booking_date` — strictly-necessary functional storage (no tracking,
  cleared on tab close), so it needs no consent.
- ⚠️ **Le périmètre RGPD a beaucoup rétréci** : plus de réservations, plus de
  messages, plus d'avis — donc plus aucune donnée de course conservée. Restent
  le compte (`profiles`), la fiche d'un chauffeur (`drivers`, `vehicles`) et ses
  **pièces justificatives** (`driver_documents` + bucket privé), qui sont
  désormais les données personnelles les plus sensibles du dépôt.
- ⚠️ **Les tables de courses existent encore en base** (`bookings`, `messages`,
  `reviews`) alors que plus rien ne les alimente ni ne les purge : c'est une
  conservation sans finalité. Le `drop` est écrit dans
  `supabase/migrations/2026-09-28-annuaire-retire-reservation.sql`, à relire et
  à lancer à la main. Tant qu'il ne l'est pas, `/api/account/export` continue
  de les interroger (sans rien trouver) et `delete_my_account()` s'appuie sur
  les `on delete cascade` depuis `profiles`.

## Internationalisation (FR / EN)

- Client-side bilingual system: `lib/i18n.tsx` (`I18nProvider` in root layout,
  `useI18n()` → `{ lang, setLang, t }`) + `lib/dictionaries.ts` (typed FR + EN).
- Default language = visitor's **browser language**, then persisted in
  localStorage `lumecar_lang`. Same URL for both languages (no `/fr` `/en`
  routing) — `LanguageSwitcher` dropdown in the navbar flips it instantly.
- `t("section.key")` looks up the active lang, falls back to FR, then the key.
- ⚠️ **Une clé manquante ne plante pas : elle s'affiche en clair.** `t()`
  retombe sur la clé, et le typage ne l'attrape pas (`t` prend une `string`).
  L'accueil a ainsi publié « transfer.badge247 » et l'annuaire
  « drivers.category ». `tests/i18nKeys.test.ts` échoue désormais si un
  `t("a.b")` du code n'existe pas en FR **et** en EN. Retirer une clé du
  dictionnaire sans retirer son appel est exactement ce qu'il attrape.
- Translate UI strings via the dictionary — don't hardcode user-facing text in
  components. EN object must match the FR shape (typed as `Dict`).

## Security posture (OWASP-aware)

- **`profiles` n'est plus en lecture publique.** La policy `profiles_select`
  était `using (true)` ; depuis que la migration back-office a ajouté la colonne
  `email`, cela exposait l'adresse et le rôle de **tous** les comptes à quiconque
  possède la clé anon — publique par conception, embarquée dans le bundle. Elle
  est passée à `using (auth.uid() = id)`. Rien n'en dépendait : `/admin` lit avec
  le service role (qui contourne la RLS) et tout le reste ne consulte que sa
  propre ligne. Un annuaire public devra s'appuyer sur `drivers`, qui garde sa
  policy de lecture ouverte. ⚠️ Ne pas réintroduire un `select("*")` sur
  `profiles` avec une session utilisateur en croyant lire les autres.
- Security headers in `next.config.js` (`X-Frame-Options`, `nosniff`,
  `Referrer-Policy`, `Permissions-Policy`, **`Content-Security-Policy`** scoped
  for Mapbox/Supabase, HSTS); `X-Powered-By` removed.
- RLS enforces per-user/row access in Supabase.
- Auth: password `minLength=8`, proper `autoComplete`, server-side identity.
- Input validation/sanitisation on the public live API.
- No `dangerouslySetInnerHTML`; image hosts allow-listed (anti-SSRF).

## PWA (application installable, 2026-12-22)

- `app/manifest.ts` (→ `/manifest.webmanifest`) : `id`, `scope`, icônes 192/512
  `any` + `public/icon-maskable-512.png` (globe à 78 % sur #05060a, zone sûre
  Android), raccourcis Annuaire / Transfert.
- `public/sw.js`, enregistré par `ServiceWorkerRegister` (root layout,
  **production seulement**). ⚠️ Il ne met **aucune page en cache** : réseau
  d'abord, et `/offline.html` seulement sur panne réseau. Mettre en cache
  l'annuaire servirait des tarifs périmés ; `/compte`, `/admin`, `/api` des
  données personnelles qui survivraient à la déconnexion. Bumper `VERSION`
  à chaque modification de `sw.js` ou `offline.html`.
- `/sw.js` est servi `no-cache` (`next.config.js`) et exclu du middleware.
- `InstallAppButton` (barre légale du footer) : n'apparaît que si
  `beforeinstallprompt` a été émis (Chrome/Edge/Android) ou sur iPhone/iPad
  (bulle « Partager → Sur l'écran d'accueil »), jamais en mode standalone.

## iOS Safari / mobile conventions

- Use `min-h-screen-dvh` / `h-screen-dvh` (NOT `vh`) to avoid the address-bar jump.
- Safe-area helpers: `.pt-safe`, `.pb-safe`, `.top-safe` (notch/home indicator).
- Inputs forced to 16px under 640px (`globals.css`) to stop focus auto-zoom.
- `viewportFit: "cover"` + apple-web-app meta in `app/layout.tsx`.
- **Flex truncation gotcha:** a truncating `<p>` inside a flex row needs
  `min-w-0 flex-1`, otherwise siblings (time/badge) get clipped.

## UI / design system

- **Sober, premium "businessman" palette** (`tailwind.config.ts`): warm graphite
  `ink` surfaces, muted **champagne/bronze** accent (the `royal` scale was
  re-tuned from blue → champagne, so every existing `royal-*` usage follows
  automatically), `gold` refined to champagne for ratings. Primary button is a
  champagne fill with dark ink text. Animations `fade-up`, `pulse-ring`,
  `float`; `shadow-glow` (warm)/`card`.
- CSS component classes in `globals.css`: `.glass`, `.glass-strong`, `.btn-primary`,
  `.btn-ghost`, `.btn-white`, `.chip`, `.input`, `.section-eyebrow`,
  text gradients, `.prose-legal`.
- Animations: wrap sections in `<Reveal>`; respect existing easing
  `[0.22, 1, 0.36, 1]`. Shared motion tokens live in `lib/motion.ts`
  (springSoft/Snappy, reveal, popover, stagger). Direct interaction = spring,
  reveals = ease-out. Buttons have a tactile `active:scale-[0.97]`.
- **Apple-grade motion**: `(site)/template.tsx` adds a subtle page transition
  (fade + rise) on every route; hero testimonials use a stagger reveal.
- **Accessibility**: `prefers-reduced-motion` is honoured globally in
  `globals.css` (animations/transitions collapsed) AND via `useReducedMotion()`
  in JS components (template) — fade-only fallback, no transform.

## Mock data

> **Scope: Paris only.** The app is currently limited to Paris — all other
> cities (London, Barcelona, New York) have been removed from the data,
> dictionaries, footer, globe and airports. Re-add them in `lib/cities.ts`,
> `lib/geo.ts`, `lib/transfer.ts`, `lib/drivers.ts` and the dictionaries to
> expand again.

### ⚠️ L'annuaire est VIDE — ne pas le repeupler

`lib/drivers.ts` contenait 5 chauffeurs parisiens inventés (nom, photo,
véhicule, note **et avis clients fabriqués**). Ils ont été retirés : présenter
de faux professionnels et de faux avis sur un site marchand où l'on peut
réserver relève de la pratique commerciale trompeuse (directive Omnibus), et un
bandeau « démonstration » n'y change rien.

Ce qui a disparu avec eux, et pourquoi il ne faut pas le remettre :

- les 5 profils + leurs avis (`getDriver` / `driversByCity` renvoient
  désormais `undefined` / `[]` — les appelants itèrent sans garde, d'où le
  tableau vide plutôt qu'`undefined`) ;
- `city.driversCount: 248` → **dérivé** de l'annuaire réel dans `CityShowcase`
  (« Bientôt disponible » quand personne n'est inscrit) ;
- les 6 témoignages clients inventés des dictionnaires (`hero.*`,
  `transfer.*`) et `AuthQuote.tsx` — tous déjà orphelins côté rendu ;
- le lien `driverId` du compte démo `driver`/`driver`, qui pointait vers
  `jeremy-driver`.

⚠️ **Il n'y a plus d'avis du tout**, et c'est la suite logique : `lib/reviews.ts`
ne certifiait un avis que par la course terminée qui l'avait produit, et il n'y a
plus de course (§ STATUT D'ANNUAIRE). Un avis libre ramènerait exactement le faux
avis qu'on vient de retirer.

Conséquences assumées : `/drivers` affiche un état vide dédié
(`drivers.emptyTitle`, distinct du « aucun résultat » des filtres),
`generateStaticParams` ne produit aucune page, un ancien id renvoie 404, et
l'estimation de transfert compte zéro chauffeur par classe.

**Les tests utilisent `tests/fixtures/drivers.ts`** — ils vérifient des
fonctions pures (tarifs, transferts, surcharges), pas des données marketing.
Ne pas les faire lire l'annuaire réel : ils deviendraient dépendants du contenu
de la base.

### La vraie source : `public.drivers` (bloc 6 du schéma)

**`lib/driverDirectory.ts` (`server-only`) est le seul lecteur de l'annuaire.**
`listDirectory()`, `getDirectoryDriver(slug)`, `listDirectorySlugs()`.

- ⚠️ **Il lit avec le service role, et ce n'est pas un raccourci.** `drivers`
  est en lecture publique, mais le **statut de validation vit dans
  `profiles`**, que la RLS réserve à son propriétaire. Une lecture anon sur
  `drivers` seule publierait donc les chauffeurs **en attente de validation** —
  exactement ce que la validation sert à empêcher. Ne pas « simplifier » ça.
- `Driver.id` porte le **slug**, pas l'uuid : c'est l'identifiant que les URL
  manipulent.
- Les tarifs sont re-bornés **à la lecture** (garde-fous de saisie, pas un
  barème), et `isListable` écarte une fiche **sans tarif** : la plateforme
  n'impose aucun prix et n'en invente aucun. Voir § Véhicules et tarifs.
- Sans clé de service, l'annuaire est vide plutôt qu'en erreur.

**Le parcours d'un chauffeur** : inscription (`role=driver`, `status=pending`)
→ **tunnel d'onboarding `/compte/onboarding`** en trois étapes (nom, prénom,
date de naissance · un à cinq véhicules via `VehicleFleetEditor section="details"`, sans immatriculation · photos des véhicules (`section="photos"`, envoyées avec la flotte au clic sur « Transmettre ») + pièces justificatives).
⚠️ Depuis le 2026-12-17, permis, carte VTC et SIREN **ne se saisissent plus**
(`lib/driverIdentity.ts`) : ils se lisent sur les pièces de l'étape 3. Les
colonnes restent pour les anciens dossiers. `drivers.birth_date` vient de
`2026-12-17-date-de-naissance.sql` (**appliquée le 2026-12-17** ; sans elle, seul `age` est
écrit) → un admin
valide dans `/admin` → `approve_driver()` crée la ligne d'annuaire, attribue le
slug et pose `profiles.driver_slug`, **dans une seule transaction**.

Le tunnel enregistre à chaque étape (`onboarding_step`), donc un dossier
interrompu se reprend. `/compte/profil` reste l'édition ultérieure.

**Pièces justificatives** (`driver_documents` + bucket `driver-docs`) :

- ⚠️ **Le bucket doit être créé PRIVÉ**, le SQL ne pouvant pas le faire sur une
  instance hébergée. Deux chemins : le dashboard (Storage → New bucket →
  `driver-docs` → Public : OFF), ou l'API Storage avec la clé de service
  (`POST /storage/v1/bucket`, `{"name":"driver-docs","public":false}`).
  ✅ Déjà créé sur le projet `goayrdtgblpczbcojkaq` (privé, plafond 8 Mo, MIME
  restreints aux JPEG/PNG/WebP/PDF). Aucune policy Storage : les dépôts passent
  par le service role côté serveur, jamais par la clé anon — en ajouter une
  ouvrirait un accès direct qui ne passerait par aucune vérification.
- Les fichiers **ne partent jamais directement** du navigateur : tout transite
  par `POST /api/driver/documents`, qui vérifie session, rôle, type MIME et
  poids (8 Mo). Un dépôt direct n'aurait que les règles que Storage sait dire.
- ⚠️ **Aucune URL publique n'est jamais produite.** Une pièce d'identité
  derrière une URL publique reste accessible à qui obtient le lien (journal,
  partage d'écran, `Referer`). La consultation admin passera par une URL signée
  à durée de vie courte.
- Le chemin vient du compte + du type, **jamais du nom de fichier envoyé** :
  un nom contrôlé par l'appelant permet `../` ou d'écraser la pièce d'un autre
  (`documentPath`, testé).
- Redéposer **remplace et remet en attente d'examen** : sinon il suffirait de
  faire valider un document propre puis de le remplacer.
- Règles partagées client/serveur dans `lib/driverDocuments.ts` (pur, 43 tests).

### ⚠️ L'enum de la base peut être en retard sur le code

`DOCUMENT_KINDS` est la liste du **code**, `driver_document_kind` celle de la
**base**. Un nouveau type de pièce arrive donc en deux temps : le déploiement,
puis la migration. Entre les deux, l'ancien comportement était un **500 opaque**
— Postgres refuse la valeur d'enum, et le chauffeur lit « Enregistrement
impossible » pour un fichier parfaitement valide. Rendre `vtc_register` et
`kbis` obligatoires le 2026-10-02 a ainsi rendu l'étape 3 du tunnel
**infranchissable** : la porte réclamait deux pièces qu'aucun dépôt ne pouvait
satisfaire.

`lib/documentSupport.ts` (`server-only`) lit les valeurs **réellement en place**
dans le schéma publié par PostgREST (`definitions.driver_documents.properties.kind.enum`),
en cache 30 s — assez pour ne pas interroger l'API à chaque dépôt, assez peu
pour qu'une migration prenne effet sans redémarrer.

- `GET /api/driver/documents` renvoie `supportedKinds` à côté des pièces ;
  `missingRequired(docs, supported?)` n'exige que ce qui est déposable, et le
  tunnel affiche les autres « bientôt », bouton désactivé. **L'exigence revient
  d'elle-même après la migration, sans rien redéployer.**
- ⚠️ **`null` ne veut pas dire « rien n'est accepté »** mais « indéterminé » :
  en cas d'échec de la lecture, la règle complète s'applique. Une liste vide
  bloquerait tous les dépôts parce qu'une requête annexe a échoué.
- ⚠️ **Le refus a lieu AVANT le dépôt du fichier**, et répond **503** (la base
  n'est pas à jour), pas 400 (l'appelant n'a rien fait de mal). L'insertion
  venant après l'écriture dans le bucket, attendre l'erreur Postgres laisserait
  une pièce d'identité orpheline que plus rien ne désigne. Le filet
  (`isUnknownEnumError`) la supprime donc du bucket avant de répondre.
- ⚠️ `isUnknownEnumError` reconnaît le **message**, pas le code : PostgREST
  remonte `22P02` aussi bien pour un enum inconnu que pour un uuid mal formé,
  et confondre les deux masquerait un vrai bug derrière un message rassurant.
- Testé dans `tests/documentSupport.test.ts` (7, en environnement `node` —
  `server-only` lève à l'import sous jsdom).

⚠️ Cette transaction est indivisible pour une raison précise : un slug posé sur
`drivers` sans son pendant sur `profiles` donnerait un chauffeur visible
publiquement mais incapable d'accepter la moindre course — `bookingActor()` ne
le reconnaîtrait pas. Une panne qu'on ne découvre qu'à la première réservation.

**Ce que le chauffeur ne décide pas** : son slug (ce serait choisir la clé qui
l'autorise sur une salle de réservations — il pourrait prendre celle d'un
autre), son statut, ni un tarif hors bande (`clampRate` est le dernier mot du
serveur).

**Pages** : `/drivers` est `force-dynamic` et lit côté serveur, puis passe la
liste à `DriversExplorer` (client, il ne peut pas interroger la base).
`/drivers/[id]` est **aussi `force-dynamic`** depuis le 2026-10-12. ⚠️ Il
exportait `generateStaticParams` : l'annuaire étant lu en `no-store`, `next
start` répondait **500** (« Page changed from static to dynamic at runtime »)
sur toute fiche validée après le build — donc toutes, l'annuaire étant vide au
build. `next dev` ne le montre pas : seul le parcours joué sur `npm start` l'a
révélé. Un profil non validé répond 404.

⚠️ **Reste en dur** : `TransferEstimate` est le dernier composant client sans
page serveur pour l'alimenter — il lit encore `lib/drivers.ts`, donc rien, et
annonce « 0 chauffeur » sur tous les trajets. C'est le prochain câblage à faire
(lui passer la liste depuis `/transfert-aeroport`, comme `/drivers` le fait pour
`DriversExplorer`).

## Testing UI on a real mobile viewport

The integrated VS Code browser ignores `setViewportSize`. To emulate iPhone,
create a fresh Playwright context:
`browser.newContext({ viewport:{width:390,height:844}, isMobile:true, hasTouch:true, userAgent:"…iPhone…" })`.
Use `.tap()` (not `.click()`) — Framer Motion rows can make `.click()` hang.

## Gotchas / lessons

- Type the `@supabase/ssr` cookie `setAll` param explicitly (`CookieOptions[]`)
  or strict TS build fails.
- SSE routes need `export const dynamic = "force-dynamic"` and `runtime = "nodejs"`.
- `useSearchParams()` pages must be wrapped in `<Suspense>`.
