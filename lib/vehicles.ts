import type { VehicleCategory } from "./types";
import { sanitizeText } from "./validation";
import { clampRate } from "./pricing";
import {
  AIRPORT_RATE_IDS,
  readAirportFlatRates,
  transferVehicleForCategories,
  type AirportFlatRates,
} from "./transfer";

/**
 * La grille tarifaire d'UN véhicule (2026-12-17) : tarif horaire, journalier,
 * et un forfait par aéroport. Fixée par le chauffeur, véhicule par véhicule —
 * un van peut coûter plus qu'une berline.
 *
 * 0 / clé absente = « non communiqué », jamais un prix inventé.
 * Stockée dans `vehicles.rates` (jsonb : `{hour, day, cdg, ory, lbg}`).
 */
export interface VehicleRates {
  hour: number;
  day: number;
  airport: AirportFlatRates;
}

export const NO_RATES: VehicleRates = { hour: 0, day: 0, airport: {} };

/**
 * Plusieurs véhicules par chauffeur — règles pures, partagées par le
 * formulaire (`ProfileEditor`) et la route (`/api/driver/profile`).
 *
 * La table `vehicles` acceptait déjà plusieurs lignes par chauffeur ; seul le
 * code n'en gérait qu'une (`is_primary`). Le véhicule **principal** reste
 * celui que la carte d'annuaire, la galerie et les champs `drivers.car_*`
 * mettent en avant ; les autres s'affichent sur la fiche.
 *
 * ⚠️ L'immatriculation (`plate`) n'appartient qu'au propriétaire et à
 * l'administration : `PublicVehicle` ne la porte pas, et l'annuaire ne la
 * sélectionne jamais.
 */

export const VEHICLE_CATEGORIES: VehicleCategory[] = [
  "Business",
  "Moto",
  "Van",
  "Van Luxury",
  "Luxury",
];

/** Un chauffeur, une flotte raisonnable : au-delà, c'est une société de location. */
export const MAX_VEHICLES = 5;
export const MAX_VEHICLE_PHOTOS = 8;
export const MIN_VEHICLE_YEAR = 1990;

/** Ce que le chauffeur saisit, et ce qu'il relit (plaque comprise). */
export interface VehicleInput {
  /** uuid de la ligne `vehicles`, absent pour un véhicule pas encore enregistré. */
  id?: string;
  category: VehicleCategory;
  make: string;
  model: string;
  year: number | null;
  color: string;
  plate: string;
  seats: number | null;
  photos: string[];
  isPrimary: boolean;
  rates: VehicleRates;
}

/** Ce que le public voit — jamais la plaque. */
export interface PublicVehicle {
  category: VehicleCategory;
  make: string;
  model: string;
  year: number | null;
  color: string;
  seats: number | null;
  photos: string[];
  isPrimary: boolean;
  rates: VehicleRates;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const text = sanitizeText;

function intIn(raw: unknown, min: number, max: number): number | null {
  const n = Number.parseInt(String(raw ?? ""), 10);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

export function maxVehicleYear(now = new Date()): number {
  return now.getFullYear() + 1;
}

/**
 * Corps de requête → liste propre.
 *
 * - au plus `MAX_VEHICLES` ; une entrée sans marque NI modèle est ignorée
 *   (ligne ajoutée puis laissée vide) ;
 * - une gamme inconnue redevient `Business`, une année ou un nombre de places
 *   hors bornes devient `null` (non renseigné), jamais une valeur inventée ;
 * - **exactement un principal** : le premier marqué, sinon le premier de la
 *   liste. L'index partiel `vehicles_one_primary_idx` l'exige en base, et une
 *   fiche sans véhicule principal n'aurait rien à mettre sur sa carte ;
 * - un `id` qui n'a pas la forme d'un uuid est retiré : la route ne mettra à
 *   jour que des lignes dont elle a vérifié le propriétaire.
 */
export function sanitizeVehicles(raw: unknown, now = new Date()): VehicleInput[] {
  if (!Array.isArray(raw)) return [];
  const list: VehicleInput[] = [];
  for (const item of raw) {
    if (list.length >= MAX_VEHICLES) break;
    if (!item || typeof item !== "object") continue;
    const v = item as Record<string, unknown>;
    const make = text(v.make, 40);
    const model = text(v.model, 40);
    if (!make && !model) continue;
    const category = VEHICLE_CATEGORIES.includes(v.category as VehicleCategory)
      ? (v.category as VehicleCategory)
      : "Business";
    const id = typeof v.id === "string" && UUID_RE.test(v.id) ? v.id : undefined;
    list.push({
      ...(id ? { id } : {}),
      category,
      make,
      model,
      year: intIn(v.year, MIN_VEHICLE_YEAR, maxVehicleYear(now)),
      color: text(v.color, 30),
      plate: text(v.plate, 16).toUpperCase(),
      seats: intIn(v.seats, 1, 9),
      photos: Array.isArray(v.photos)
        ? v.photos
            .filter((p): p is string => typeof p === "string" && p.length > 0)
            .slice(0, MAX_VEHICLE_PHOTOS)
        : [],
      isPrimary: v.isPrimary === true,
      rates: readVehicleRates(v.rates),
    });
  }
  // Un id ne peut désigner qu'une ligne : un doublon ferait écrire deux fois
  // la même, et perdre l'un des deux véhicules.
  const seen = new Set<string>();
  for (const v of list) {
    if (!v.id) continue;
    if (seen.has(v.id)) delete v.id;
    else seen.add(v.id);
  }
  return withSinglePrimary(list);
}

/**
 * Déplace l'élément `from` à la position `to` (photos d'un véhicule : le
 * chauffeur choisit leur ordre, la première sert de couverture). Un indice
 * hors bornes rend la liste inchangée, jamais un trou ni un doublon.
 */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const n = list.length;
  if (!Number.isInteger(from) || !Number.isInteger(to)) return [...list];
  if (from < 0 || from >= n || to < 0 || to >= n || from === to) return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Exactement un principal (le premier marqué, sinon le premier). */
export function withSinglePrimary<T extends { isPrimary: boolean }>(list: T[]): T[] {
  if (list.length === 0) return list;
  const idx = Math.max(0, list.findIndex((v) => v.isPrimary));
  return list.map((v, i) => ({ ...v, isPrimary: i === idx }));
}

export function primaryVehicle<T extends { isPrimary: boolean }>(list: T[]): T | undefined {
  return list.find((v) => v.isPrimary) ?? list[0];
}

/** Le principal en tête, les autres dans leur ordre. */
export function primaryFirst<T extends { isPrimary: boolean }>(list: T[]): T[] {
  const p = primaryVehicle(list);
  return p ? [p, ...list.filter((v) => v !== p)] : [];
}

/**
 * Les gammes d'un chauffeur = l'union de celles de ses véhicules, principal
 * d'abord. C'est ce qui le fait paraître sous « Van » ET « Business » s'il a
 * les deux — `drivers.categories` porte cette union.
 */
export function vehicleCategories(list: { category: VehicleCategory; isPrimary: boolean }[]): VehicleCategory[] {
  const out: VehicleCategory[] = [];
  for (const v of primaryFirst(list)) if (!out.includes(v.category)) out.push(v.category);
  return out;
}

/** Libellé « Mercedes-Benz Classe V » d'un véhicule. */
export function vehicleLabel(v: { make: string; model: string }): string {
  return `${v.make} ${v.model}`.trim();
}

/* -------------------------------------------------------------------------- */
/*  Grille tarifaire par véhicule                                              */
/* -------------------------------------------------------------------------- */

/**
 * `{hour, day, cdg, ory, lbg}` (colonne ou corps de requête) → grille propre.
 * Re-bornée à la lecture : un montant hors bornes devient « non communiqué »
 * pour les forfaits (comme `readAirportFlatRates`) et est ramené par
 * `clampRate` pour l'heure et la journée (comme la fiche chauffeur).
 * Accepte aussi `{hour, day, airport: {cdg…}}`, la forme du type.
 */
export function readVehicleRates(raw: unknown): VehicleRates {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...NO_RATES, airport: {} };
  const r = raw as Record<string, unknown>;
  const airportSource =
    r.airport && typeof r.airport === "object" && !Array.isArray(r.airport) ? r.airport : r;
  return {
    hour: clampRate("hour", Number(r.hour ?? 0)),
    day: clampRate("day", Number(r.day ?? 0)),
    airport: readAirportFlatRates({ airport_flat_rates: airportSource }),
  };
}

/** La forme stockée en base. Aucun forfait = clé absente. */
export function vehicleRatesToRow(rates: VehicleRates): Record<string, number> {
  const row: Record<string, number> = {};
  if (rates.hour > 0) row.hour = rates.hour;
  if (rates.day > 0) row.day = rates.day;
  for (const id of AIRPORT_RATE_IDS) {
    const v = rates.airport[id];
    if (v && v > 0) row[id] = v;
  }
  return row;
}

/** Le véhicule annonce-t-il au moins un tarif ? */
export function hasVehicleRates(rates: VehicleRates | undefined): boolean {
  if (!rates) return false;
  return (
    rates.hour > 0 ||
    rates.day > 0 ||
    AIRPORT_RATE_IDS.some((id) => (rates.airport[id] ?? 0) > 0)
  );
}

function minPositive(values: (number | undefined)[]): number {
  const ok = values.filter((v): v is number => typeof v === "number" && v > 0);
  return ok.length > 0 ? Math.min(...ok) : 0;
}

/**
 * Les tarifs « à partir de » d'un ensemble de véhicules : le MINIMUM annoncé,
 * poste par poste. C'est ce qui est recopié sur la fiche chauffeur
 * (`drivers.price_per_*`, `profiles.airport_flat_rates`) pour que la carte
 * d'annuaire, les filtres et `isListable` continuent de lire une seule valeur.
 * ⚠️ Un minimum, jamais une moyenne : c'est un prix que le chauffeur annonce
 * vraiment, pour l'un de ses véhicules.
 */
export function minimumRates(list: { rates?: VehicleRates }[]): VehicleRates {
  const airport: AirportFlatRates = {};
  for (const id of AIRPORT_RATE_IDS) {
    const v = minPositive(list.map((x) => x.rates?.airport[id]));
    if (v > 0) airport[id] = v;
  }
  return {
    hour: minPositive(list.map((x) => x.rates?.hour)),
    day: minPositive(list.map((x) => x.rates?.day)),
    airport,
  };
}

/** Tous les véhicules annoncent-ils la même grille ? (sinon la fiche dit « dès »). */
export function ratesDiffer(list: { rates?: VehicleRates }[]): boolean {
  const keys = list.map((x) => JSON.stringify(vehicleRatesToRow(x.rates ?? NO_RATES)));
  return new Set(keys).size > 1;
}

/**
 * Un chauffeur vu depuis UNE classe de transfert (berline, van, premium) : ses
 * tarifs deviennent ceux de ses véhicules de cette classe, et le véhicule
 * affiché le premier d'entre eux. Sans quoi la recherche « Van » afficherait
 * le prix de sa berline.
 *
 * Aucun véhicule de la classe porteur d'une grille (fiche ancienne) ⇒ le
 * chauffeur tel quel : ses tarifs de fiche restent les seuls connus.
 */
export function driverForTransferClass<
  T extends {
    vehicles?: PublicVehicle[];
    pricePerHour: number;
    pricePerDay: number;
    airportFlatRates?: AirportFlatRates;
    car: { make: string; model: string };
  }
>(driver: T, classId: string): T {
  const inClass = (driver.vehicles ?? []).filter(
    (v) => transferVehicleForCategories([v.category]) === classId && hasVehicleRates(v.rates)
  );
  if (inClass.length === 0) return driver;
  const min = minimumRates(inClass);
  const first = primaryFirst(inClass)[0];
  return {
    ...driver,
    pricePerHour: min.hour,
    pricePerDay: min.day,
    airportFlatRates: min.airport,
    car: { ...driver.car, make: first.make, model: first.model },
  };
}

/**
 * Une carte d'annuaire PAR VÉHICULE (2026-12-17) : un chauffeur qui a une
 * berline et un van paraît deux fois, chaque carte avec la gamme, le modèle
 * et les tarifs de CE véhicule. Le client voit ainsi tous les véhicules
 * disponibles, et le filtre par gamme porte sur le véhicule, pas sur le
 * chauffeur.
 *
 * Chaque vue garde l'identité du chauffeur (id = slug, la fiche est la même)
 * et ne porte que son véhicule : `vehicles: [v]`, donc plus de « +N ».
 * Un chauffeur sans liste de véhicules reste une carte unique, telle quelle.
 */
export function vehicleListings<
  T extends {
    vehicles?: PublicVehicle[];
    categories: VehicleCategory[];
    pricePerHour: number;
    pricePerDay: number;
    airportFlatRates?: AirportFlatRates;
    car: { make: string; model: string; year: number; color: string; photos: string[] };
  }
>(driver: T): { key: string; driver: T; vehicleIndex: number | null }[] {
  const list = primaryFirst(driver.vehicles ?? []);
  if (list.length <= 1) return [{ key: "0", driver, vehicleIndex: null }];
  return list.map((v, i) => ({
    key: String(i),
    vehicleIndex: i,
    driver: {
      ...driver,
      vehicles: [v],
      categories: [v.category],
      car: {
        ...driver.car,
        make: v.make,
        model: v.model,
        year: v.year ?? 0,
        color: v.color,
        // Les photos de CE véhicule seulement : reprendre celles du principal
        // montrerait la berline sur l'annonce du van.
        photos: v.photos,
      },
      // Les tarifs de CE véhicule ; sans grille propre, ceux de la fiche
      // (que `toDriver` lui a déjà recopiés).
      ...(hasVehicleRates(v.rates)
        ? { pricePerHour: v.rates.hour, pricePerDay: v.rates.day, airportFlatRates: v.rates.airport }
        : {}),
    },
  }));
}
