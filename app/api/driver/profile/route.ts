import { NextRequest } from "next/server";
import { getServerUser } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isSupabaseAdminConfigured } from "@/lib/config";
import { clampRate, optionalRateError } from "@/lib/pricing";
import { sanitizeSchedule } from "@/lib/schedule";
import {
  parseAirportFlatRatesInput,
  readAirportFlatRates,
  sanitizeTransferDestinationIds,
  transferDestinationsForOptIn,
} from "@/lib/transfer";
import { sanitizeText, rateLimit } from "@/lib/validation";
import {
  ageFromBirthDate,
  cleanName,
  isValidBirthDate,
  isValidName,
} from "@/lib/driverIdentity";
import type { VehicleCategory } from "@/lib/types";
import {
  hasVehicleRates,
  minimumRates,
  primaryVehicle,
  readVehicleRates,
  sanitizeVehicles,
  vehicleCategories,
  vehicleRatesToRow,
  type VehicleInput,
} from "@/lib/vehicles";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Le profil public d'un chauffeur : sa fiche d'annuaire.
 *
 *  GET  → sa propre fiche (créée vide si elle n'existe pas encore).
 *  POST → l'enregistre.
 *
 * ## Pourquoi une route, et pas le localStorage
 *
 * `driverOverrides` gardait ces champs dans le navigateur : le profil se
 * perdait d'un appareil à l'autre et n'existait pour personne d'autre que son
 * auteur. Une fiche d'annuaire est par définition publique — elle doit vivre
 * en base.
 *
 * ## Ce que le chauffeur ne décide pas
 *
 * - **Son slug** : posé par l'administrateur à la validation. Le laisser au
 *   chauffeur reviendrait à le laisser choisir la clé qui l'autorise sur une
 *   salle de réservations — il pourrait prendre celle d'un autre.
 * - **Son statut** : `profiles.status`, verrouillé par
 *   `profiles_protect_privileged`.
 * - **Ses tarifs hors bande** : `clampRate` est le dernier mot du serveur, une
 *   gamme standard revient toujours au prix imposé par la plateforme.
 *
 * Un chauffeur **en attente** peut remplir sa fiche : c'est justement ce que
 * l'administrateur doit pouvoir examiner avant de valider. Elle ne devient
 * publique qu'une fois le compte approuvé (`lib/driverDirectory.ts`).
 */

const CATEGORIES: VehicleCategory[] = [
  "Business",
  "Moto",
  "Van",
  "Van Luxury",
  "Luxury",
];

const COLUMNS =
  "id, slug, city_id, bio, languages, experience_years, categories, transfer_destinations, cnaps_verified, price_per_hour, price_per_day, available, car_make, car_model, car_year, car_color, car_photos, schedule";

/** Session + rôle chauffeur + client privilégié, ou la réponse d'erreur. */
async function guard() {
  const session = await getServerUser();
  if (session.state === "unconfigured") {
    return {
      error: Response.json(
        { error: "Profil chauffeur indisponible : Supabase n'est pas configuré" },
        { status: 503 }
      ),
    } as const;
  }
  if (session.state === "anonymous") {
    return {
      error: Response.json({ error: "Authentification requise" }, { status: 401 }),
    } as const;
  }
  if (session.user.role !== "driver") {
    return {
      error: Response.json({ error: "Compte chauffeur requis" }, { status: 403 }),
    } as const;
  }
  const db = isSupabaseAdminConfigured ? getSupabaseAdmin() : null;
  if (!db) {
    return {
      error: Response.json(
        { error: "Écriture indisponible : SUPABASE_SERVICE_ROLE_KEY manquante" },
        { status: 503 }
      ),
    } as const;
  }
  return { user: session.user, db } as const;
}

export async function GET() {
  const g = await guard();
  if ("error" in g) return g.error;

  const { data, error } = await g.db
    .from("drivers")
    .select(COLUMNS)
    .eq("id", g.user.id)
    .maybeSingle();

  if (error) {
    return Response.json({ error: "Lecture impossible" }, { status: 500 });
  }
  // Les forfaits aéroport vivent sur `profiles` (colonnes ajoutées là en
  // base) : lus à part et renvoyés à côté de la fiche. Colonne absente : on
  // essaie la précédente, puis rien — le formulaire s'ouvre simplement vide.
  let flat: unknown = null;
  for (const columns of ["airport_flat_rate, airport_flat_rates", "airport_flat_rate"]) {
    const res = await g.db.from("profiles").select(columns).eq("id", g.user.id).maybeSingle();
    if (!res.error) {
      flat = res.data;
      break;
    }
    if (!isMissingColumn(res.error)) break;
  }
  const airportFlatRates = readAirportFlatRates(
    (flat ?? {}) as { airport_flat_rates?: unknown; airport_flat_rate?: unknown }
  );

  // Photo de profil enregistrée (`profiles.avatar_url`).
  const { data: avatarRow } = await g.db
    .from("profiles")
    .select("avatar_url")
    .eq("id", g.user.id)
    .maybeSingle();
  const avatarUrl =
    typeof (avatarRow as { avatar_url?: unknown } | null)?.avatar_url === "string"
      ? ((avatarRow as { avatar_url: string }).avatar_url)
      : "";

  // Ses véhicules, plaque comprise : c'est le propriétaire qui lit.
  const readVehicles = (columns: string) =>
    g.db
      .from("vehicles")
      .select(columns)
      .eq("owner_id", g.user.id)
      .order("is_primary", { ascending: false })
      .order("created_at", { ascending: true });
  let vehicleRes = await readVehicles(VEHICLE_COLUMNS_WITH_RATES);
  // Avant la migration du 2026-12-17, `rates` n'existe pas (42703).
  if (vehicleRes.error && isMissingColumn(vehicleRes.error)) {
    vehicleRes = await readVehicles(VEHICLE_COLUMNS);
  }
  const vehicleRows = vehicleRes.data;
  const vehicles = ((vehicleRows ?? []) as unknown as VehicleRow[]).map(fromVehicleRow);

  // Pas encore de fiche : on renvoie `null` plutôt qu'un 404. L'absence de
  // fiche est l'état NORMAL d'un chauffeur qui vient de s'inscrire, pas une
  // erreur — le formulaire doit s'ouvrir vide.
  return Response.json({
    profile: data ?? null,
    vehicles,
    airportFlatRates,
    avatarUrl,
    status: g.user.status,
  });
}

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";
  if (!rateLimit(`driver-profile:${ip}`, 20, 60_000).ok) {
    return Response.json({ error: "Trop de requêtes" }, { status: 429 });
  }

  const g = await guard();
  if ("error" in g) return g.error;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "JSON invalide" }, { status: 400 });
  }

  /**
   * Deux formes de corps :
   *  - `vehicles: [...]` (édition du profil) — la liste complète, qui
   *    REMPLACE celle en base ;
   *  - les champs `car*` / `category` d'un seul véhicule (tunnel
   *    d'inscription), qui ne touchent qu'au véhicule principal.
   */
  // Grille de chaque véhicule : un montant hors bornes est REFUSÉ en nommant
  // le véhicule, jamais ramené en silence (le chauffeur ne saurait pas que
  // son prix a changé).
  if (Array.isArray(body.vehicles)) {
    const rateProblem = fleetRatesError(body.vehicles);
    if (rateProblem) return Response.json({ error: rateProblem }, { status: 400 });
  }
  const fleet = Array.isArray(body.vehicles) ? sanitizeVehicles(body.vehicles) : null;
  /**
   * Tarifs de la FICHE = le minimum annoncé sur ses véhicules (« à partir
   * de »). La carte d'annuaire, les filtres et `isListable` lisent toujours
   * ces colonnes. Une flotte sans aucune grille (client ancien) garde les
   * tarifs envoyés au niveau de la fiche.
   */
  const fleetRates = fleet && fleet.some((v) => hasVehicleRates(v.rates)) ? minimumRates(fleet) : null;
  if (fleet && fleet.length === 0) {
    return Response.json(
      { error: "Renseignez au moins un véhicule (marque et modèle)." },
      { status: 400 }
    );
  }
  const primary = fleet ? primaryVehicle(fleet) : undefined;

  const category = primary
    ? primary.category
    : CATEGORIES.includes(body.category as VehicleCategory)
    ? (body.category as VehicleCategory)
    : "Business";

  // Les tarifs sont ramenés dans la bande de la gamme : c'est le dernier mot
  // du serveur, quoi qu'ait envoyé le formulaire.
  const pricePerHour = fleetRates ? fleetRates.hour : clampRate("hour", Number(body.pricePerHour));
  const pricePerDay = fleetRates ? fleetRates.day : clampRate("day", Number(body.pricePerDay));

  /**
   * Forfaits transfert aéroport, un par aéroport (CDG, Orly, Le Bourget) :
   * FACULTATIFS, et fixés par le chauffeur.
   * ⚠️ Refusés en 400 s'ils sont hors bornes, plutôt que ramenés en silence :
   * enregistrer 0 à la place d'un « 5000 » saisi par erreur ferait disparaître
   * le forfait sans que le chauffeur comprenne pourquoi. Le champ absent du
   * corps (tunnel d'inscription) ne touche à rien.
   */
  const hasFlatRates = Object.prototype.hasOwnProperty.call(body, "airportFlatRates");
  const parsedFlat = hasFlatRates ? parseAirportFlatRatesInput(body.airportFlatRates) : null;
  if (parsedFlat?.error) {
    return Response.json({ error: parsedFlat.error }, { status: 400 });
  }
  const airportFlatRates = fleetRates
    ? fleetRates.airport
    : parsedFlat
    ? parsedFlat.rates
    : null;

  const photos = primary
    ? primary.photos
    : Array.isArray(body.carPhotos)
    ? (body.carPhotos as unknown[])
        .filter((p): p is string => typeof p === "string")
        .slice(0, 8)
    : [];

  const year = Number.parseInt(String(body.carYear ?? ""), 10);

  /**
   * Identité déclarée à l'étape 1 du tunnel : nom, prénom, date de naissance.
   * Absente du corps (édition du profil) ⇒ rien n'est touché. Présente ⇒
   * validée ici, la règle du formulaire n'étant qu'une commodité.
   */
  const hasIdentity = Object.prototype.hasOwnProperty.call(body, "birthDate");
  let birthDate: string | null = null;
  if (hasIdentity) {
    if (!isValidName(body.firstName) || !isValidName(body.lastName)) {
      return Response.json({ error: "Renseignez votre nom et votre prénom." }, { status: 400 });
    }
    if (!isValidBirthDate(body.birthDate)) {
      return Response.json(
        { error: "Date de naissance invalide : vous devez avoir au moins 18 ans." },
        { status: 400 }
      );
    }
    birthDate = String(body.birthDate).trim();
  }

  const row = {
    id: g.user.id,
    // Paris uniquement pour l'instant (voir § Mock data dans CLAUDE.md).
    city_id: "paris",
    // ⚠️ `licence_number` / `vtc_card_number` / `siret` ne sont plus écrits
    // (2026-12-17) : ces numéros se constatent sur les pièces de l'étape 3.
    // Les omettre du corps laisse intacts ceux des dossiers anciens.
    //
    // L'âge dérive de la date de naissance, seulement quand elle est envoyée
    // (tunnel d'inscription) : l'édition du profil ne le touche pas.
    ...(birthDate !== null ? { age: ageFromBirthDate(birthDate) } : {}),
    // ⚠️ Aucune déclaration de prestation n'est acceptée ici. Les colonnes
    // `is_vtc` / `is_security` ont été retirées : la plateforme ne
    // commercialise qu'une seule prestation, la course VTC. Rouvrir cette
    // porte, c'est laisser un chauffeur déclarer une activité de sécurité que
    // Nova Compagnie n'a pas le droit de vendre (art. L612-2 CSI).
    //
    // ⚠️ `cnaps_verified` n'est PAS écrit ici non plus, et ne doit jamais l'être : c'est
    // la conclusion de l'examen de la carte CNAPS, pas une case du formulaire.
    // Le trigger `refresh_cnaps_verified` le recalcule depuis le statut de la
    // pièce, et `drivers_protect_cnaps` empêche le chauffeur d'y toucher même
    // en écrivant directement sur PostgREST. Se déclarer et être habilité sont
    // deux choses différentes — la confusion serait ici un délit.
    experience_years: Math.max(
      0,
      Math.min(60, Number.parseInt(String(body.experienceYears ?? 0), 10) || 0)
    ),
    // Sert seulement à rouvrir le tunnel là où il s'est arrêté.
    onboarding_step: Math.max(
      0,
      Math.min(3, Number.parseInt(String(body.onboardingStep ?? 0), 10) || 0)
    ),
    bio: sanitizeText(body.bio, 600),
    available: body.available === true,
    // L'union des gammes de ses véhicules : un chauffeur qui a une berline et
    // un van paraît sous les deux filtres.
    categories: fleet ? vehicleCategories(fleet) : [category],
    // L'interrupteur unique se déplie en liste complète : c'est la forme
    // stockée, celle que l'index GIN et tous les filtres interrogent déjà.
    transfer_destinations: sanitizeTransferDestinationIds(
      transferDestinationsForOptIn(body.acceptsTransfers === true)
    ),
    price_per_hour: pricePerHour,
    price_per_day: pricePerDay,
    // Les champs `car_*` restent la copie d'affichage du véhicule PRINCIPAL :
    // carte d'annuaire, carte, recherche transfert les lisent sans jointure.
    car_make: primary ? primary.make : sanitizeText(body.carMake, 40),
    car_model: primary ? primary.model : sanitizeText(body.carModel, 40),
    car_year: primary ? primary.year : Number.isFinite(year) && year > 1900 ? year : null,
    car_color: primary ? primary.color : sanitizeText(body.carColor, 30),
    car_photos: photos,
    schedule: body.schedule ? sanitizeSchedule(body.schedule as never) : null,
  };

  // `upsert` : la fiche est créée à la première sauvegarde, mise à jour
  // ensuite. Ni `slug` ni statut ne figurent ici — ils ne sont pas au chauffeur.
  const { error } = await g.db.from("drivers").upsert(row, { onConflict: "id" });

  if (error) {
    console.error(`[driver-profile] écriture refusée : ${error.message}`);
    return Response.json({ error: "Enregistrement impossible" }, { status: 500 });
  }

  /**
   * Photo de profil (2026-12-17). Jusqu'ici elle ne vivait que dans le
   * navigateur (`driverOverrides`) : en ligne, elle n'apparaissait donc nulle
   * part ailleurs que sur l'appareil du chauffeur. Elle est désormais écrite
   * dans `profiles.avatar_url`, que lit l'annuaire.
   * - data-URL JPEG / PNG / WebP seulement (jamais de SVG, qui exécute du
   *   script), 400 Ko au plus — le formulaire la réduit à 320 px.
   * - Absente ou vide : on ne touche pas à la photo enregistrée.
   */
  if (typeof body.avatar === "string" && body.avatar !== "") {
    const ok =
      /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(body.avatar) &&
      body.avatar.length <= 400_000;
    if (!ok) {
      return Response.json({ error: "Photo de profil illisible ou trop lourde." }, { status: 400 });
    }
    const { error: avatarError } = await g.db
      .from("profiles")
      .update({ avatar_url: body.avatar })
      .eq("id", g.user.id);
    if (avatarError) {
      console.error(`[driver-profile] photo non enregistrée : ${avatarError.message}`);
      return Response.json({ error: "Photo de profil non enregistrée." }, { status: 500 });
    }
  }

  if (birthDate !== null) {
    // Le nom vit sur `profiles` (annuaire, console, e-mails le lisent là).
    const { error: nameError } = await g.db
      .from("profiles")
      .update({ first_name: cleanName(body.firstName), last_name: cleanName(body.lastName) })
      .eq("id", g.user.id);
    if (nameError) {
      console.error(`[driver-profile] nom non enregistré : ${nameError.message}`);
      return Response.json({ error: "Enregistrement impossible" }, { status: 500 });
    }
    // La date exacte, pour la console. ⚠️ Colonne posée par la migration
    // 2026-12-17 : tant qu'elle manque, l'âge (écrit plus haut) suffit.
    const { error: yearError } = await g.db
      .from("drivers")
      .update({ birth_date: birthDate })
      .eq("id", g.user.id);
    if (yearError && !isMissingColumn(yearError)) {
      console.error(`[driver-profile] date de naissance non enregistrée : ${yearError.message}`);
    }
  }

  /**
   * L'immatriculation vit dans `vehicles`, pas sur la fiche d'annuaire : c'est
   * une donnée personnelle indirecte, et cette table n'est pas en lecture
   * publique. Les champs `car_*` de `drivers` restent la version d'affichage,
   * volontairement dupliquée et sans plaque.
   */
  if (fleet) {
    const fleetError = await saveFleet(g.db, g.user.id, fleet);
    if (fleetError) {
      return Response.json({ error: fleetError }, { status: 500 });
    }
  }

  // L'immatriculation n'est plus demandée par le tunnel (2026-12-17) : le
  // véhicule s'enregistre dès qu'il a une marque. Une plaque déjà connue n'est
  // pas effacée par un envoi qui n'en porte pas.
  const plate = sanitizeText(body.carPlate, 16).toUpperCase();
  if (!fleet && (plate || row.car_make)) {
    const vehicle = {
      ...(plate ? { plate } : {}),
      driver_slug: (await currentSlug(g.db, g.user.id)) ?? g.user.id,
      owner_id: g.user.id,
      category,
      make: row.car_make || "—",
      model: row.car_model || "—",
      year: row.car_year,
      color: row.car_color || null,
      is_primary: true,
    };

    /**
     * Lecture puis écriture, plutôt qu'un `upsert`.
     *
     * ⚠️ L'unicité du véhicule principal repose sur un index **partiel**
     * (`unique (driver_slug) where is_primary`). PostgREST ne sait pas viser
     * un index partiel comme cible de conflit : `on_conflict=driver_slug`
     * échouerait, ou pire, insérerait un doublon.
     */
    const { data: existing } = await g.db
      .from("vehicles")
      .select("id")
      .eq("owner_id", g.user.id)
      .eq("is_primary", true)
      .maybeSingle();

    const { error: vehicleError } = existing
      ? await g.db
          .from("vehicles")
          .update(vehicle)
          .eq("id", (existing as { id: string }).id)
      : await g.db.from("vehicles").insert(vehicle);

    if (vehicleError) {
      // Le profil EST enregistré ; seul le véhicule a échoué. On le signale
      // sans annuler ce qui a réussi.
      console.error(`[driver-profile] véhicule non enregistré : ${vehicleError.message}`);
    }
  }

  if (airportFlatRates !== null) {
    // Aucun forfait = NULL, pas `{}` ni 0, pour qu'aucune lecture ne puisse le
    // prendre pour un prix. L'ancien forfait unique est remis à NULL : sans
    // quoi il reviendrait comme repli (`readAirportFlatRates`) dès que le
    // chauffeur vide ses trois forfaits.
    const { error: flatWriteError } = await g.db
      .from("profiles")
      .update({
        airport_flat_rates: Object.keys(airportFlatRates).length > 0 ? airportFlatRates : null,
        airport_flat_rate: null,
      })
      .eq("id", g.user.id);
    if (flatWriteError) {
      console.error(`[driver-profile] forfaits non enregistrés : ${flatWriteError.message}`);
      return Response.json(
        {
          error: isMissingColumn(flatWriteError)
            ? "Votre fiche est enregistrée, mais les forfaits par aéroport ne sont pas encore disponibles (mise à jour de la base en attente)."
            : "Votre fiche est enregistrée, mais pas les forfaits aéroport. Réessayez.",
        },
        { status: isMissingColumn(flatWriteError) ? 503 : 500 }
      );
    }
  }

  return Response.json({
    ok: true,
    // Renvoyés parce que le serveur a pu les corriger : le formulaire doit
    // afficher ce qui a RÉELLEMENT été enregistré, pas ce qu'il a envoyé.
    pricePerHour,
    pricePerDay,
    airportFlatRates,
  });
}

const VEHICLE_COLUMNS =
  "id, category, make, model, year, color, plate, seats, photos, is_primary, created_at";
/** Avec la grille tarifaire — repli sur `VEHICLE_COLUMNS` avant la migration. */
const VEHICLE_COLUMNS_WITH_RATES = `${VEHICLE_COLUMNS}, rates`;

interface VehicleRow {
  id: string;
  category: VehicleCategory;
  make: string | null;
  model: string | null;
  year: number | null;
  color: string | null;
  plate: string | null;
  seats: number | null;
  photos: string[] | null;
  is_primary: boolean | null;
  rates?: unknown;
}

function fromVehicleRow(r: VehicleRow): VehicleInput {
  return {
    id: r.id,
    category: r.category,
    // « — » est le bouche-trou de l'ancienne écriture (marque vide) : on ne le
    // renvoie pas dans le champ, où il passerait pour une saisie.
    make: r.make === "—" ? "" : r.make ?? "",
    model: r.model === "—" ? "" : r.model ?? "",
    year: r.year,
    color: r.color ?? "",
    plate: r.plate ?? "",
    seats: r.seats,
    photos: r.photos ?? [],
    isPrimary: r.is_primary === true,
    rates: readVehicleRates(r.rates),
  };
}

/**
 * Message d'erreur pour le premier montant hors bornes d'une flotte envoyée,
 * ou `null`. Vide ou 0 = non communiqué, accepté.
 */
function fleetRatesError(raw: unknown[]): string | null {
  for (let i = 0; i < raw.length; i++) {
    const r = (raw[i] as { rates?: Record<string, unknown> } | null)?.rates;
    if (!r || typeof r !== "object") continue;
    const who = raw.length > 1 ? `Véhicule ${i + 1} — ` : "";
    const hour = optionalRateError("hour", Number(r.hour ?? 0));
    if (hour) return `${who}${hour}`;
    const day = optionalRateError("day", Number(r.day ?? 0));
    if (day) return `${who}${day}`;
    const airport = parseAirportFlatRatesInput(r.airport ?? r).error;
    if (airport) return `${who}${airport}`;
  }
  return null;
}

/**
 * Remplace les véhicules du chauffeur par la liste envoyée.
 *
 * ⚠️ Chaque `id` reçu n'est mis à jour que s'il appartient DÉJÀ à ce
 * chauffeur : un uuid inconnu ou celui d'un autre compte devient une
 * insertion, jamais l'écrasement du véhicule d'un confrère.
 *
 * ⚠️ Ordre imposé par l'index partiel `vehicles_one_primary_idx` (un seul
 * principal par `driver_slug`) : on retire d'abord le drapeau partout, puis on
 * écrit le principal en dernier — sinon l'ancien et le nouveau coexistent un
 * instant et la base refuse l'écriture.
 *
 * Pas de transaction possible par PostgREST : en cas d'échec à mi-chemin, la
 * fiche reste lisible (les champs `car_*` sont déjà écrits) et le chauffeur
 * est invité à réenregistrer, ce qui rejoue la séquence entière.
 */
async function saveFleet(
  db: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  ownerId: string,
  fleet: VehicleInput[]
): Promise<string | null> {
  const failed = "Votre fiche est enregistrée, mais pas vos véhicules. Réessayez.";
  const { data: existingRows, error: readError } = await db
    .from("vehicles")
    .select("id")
    .eq("owner_id", ownerId);
  if (readError) {
    console.error(`[driver-profile] véhicules illisibles : ${readError.message}`);
    return failed;
  }
  const owned = new Set(((existingRows ?? []) as { id: string }[]).map((r) => r.id));
  const kept = new Set(
    fleet.map((v) => v.id).filter((id): id is string => !!id && owned.has(id))
  );
  const removed = Array.from(owned).filter((id) => !kept.has(id));

  if (removed.length > 0) {
    const { error } = await db
      .from("vehicles")
      .delete()
      .eq("owner_id", ownerId)
      .in("id", removed);
    if (error) {
      console.error(`[driver-profile] suppression de véhicule refusée : ${error.message}`);
      return failed;
    }
  }
  if (kept.size > 0) {
    const { error } = await db
      .from("vehicles")
      .update({ is_primary: false })
      .eq("owner_id", ownerId);
    if (error) {
      console.error(`[driver-profile] véhicule principal non réinitialisé : ${error.message}`);
      return failed;
    }
  }

  const driverSlug = (await currentSlug(db, ownerId)) ?? ownerId;
  let ratesColumn = true;
  const ordered = [...fleet.filter((v) => !v.isPrimary), ...fleet.filter((v) => v.isPrimary)];
  for (const v of ordered) {
    const row = {
      driver_slug: driverSlug,
      owner_id: ownerId,
      category: v.category,
      make: v.make || "—",
      model: v.model || "—",
      year: v.year,
      color: v.color || null,
      plate: v.plate || null,
      seats: v.seats,
      photos: v.photos,
      is_primary: v.isPrimary,
      ...(ratesColumn ? { rates: vehicleRatesToRow(v.rates) } : {}),
    };
    const write = (r: typeof row) =>
      v.id && kept.has(v.id)
        ? db.from("vehicles").update(r).eq("id", v.id).eq("owner_id", ownerId)
        : db.from("vehicles").insert(r);
    let { error } = await write(row);
    // ⚠️ Colonne `rates` posée par la migration du 2026-12-17. Avant elle, le
    // véhicule s'enregistre sans sa grille : les minimums restent écrits sur
    // la fiche, donc rien n'est publié sans tarif.
    if (error && ratesColumn && isMissingColumn(error)) {
      ratesColumn = false;
      const { rates: _omit, ...withoutRates } = row as typeof row & { rates?: unknown };
      ({ error } = await write(withoutRates as typeof row));
    }
    if (error) {
      console.error(`[driver-profile] véhicule non enregistré : ${error.message}`);
      return failed;
    }
  }
  return null;
}

/**
 * Colonne absente : `42703` quand elle est nommée dans un `select`,
 * `PGRST204` quand elle est dans le corps d'un update (cache de schéma
 * PostgREST). Les deux existent sur ce projet — voir CLAUDE.md § Avis de compte.
 */
function isMissingColumn(error: { code?: string } | null): boolean {
  return error?.code === "42703" || error?.code === "PGRST204";
}

/**
 * Le slug d'un chauffeur, s'il en a déjà un.
 *
 * Un dossier en cours n'est pas encore validé et n'a donc pas de slug : le
 * véhicule est alors rattaché provisoirement à l'identifiant du compte, et
 * `approve_driver()` reliera le tout à la validation.
 */
async function currentSlug(
  db: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  accountId: string
): Promise<string | null> {
  const { data } = await db
    .from("drivers")
    .select("slug")
    .eq("id", accountId)
    .maybeSingle();
  return (data as { slug: string | null } | null)?.slug ?? null;
}
