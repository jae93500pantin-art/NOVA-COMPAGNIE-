import type { VehicleCategory } from "./types";
import { sanitizeText } from "./validation";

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
