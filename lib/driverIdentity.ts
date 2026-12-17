/**
 * Identité déclarée par le chauffeur à l'étape 1 du dossier : nom, prénom,
 * date de naissance. Règles pures, partagées par le formulaire et la route.
 *
 * ⚠️ Le permis, la carte VTC et le SIREN ne se SAISISSENT plus (2026-12-17,
 * demande du propriétaire) : ils se constatent sur les pièces déposées à
 * l'étape 3, que l'administrateur contrôle avant de valider. Les colonnes
 * `licence_number` / `vtc_card_number` / `siret` restent en base pour les
 * dossiers anciens, mais plus rien ne les écrit.
 */

export const MIN_DRIVER_AGE = 18;
export const MAX_DRIVER_AGE = 90;
export const MAX_NAME_LENGTH = 60;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function toISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Bornes au format `AAAA-MM-JJ`, pour l'attribut `min`/`max` du champ :
 * `max` = né il y a 18 ans aujourd'hui, `min` = il y a 90 ans.
 */
export function birthDateBounds(now: Date = new Date()): { min: string; max: string } {
  const max = new Date(now.getFullYear() - MIN_DRIVER_AGE, now.getMonth(), now.getDate());
  const min = new Date(now.getFullYear() - MAX_DRIVER_AGE, now.getMonth(), now.getDate());
  return { min: toISO(min), max: toISO(max) };
}

/** Date réelle (pas de 31 février), au format `AAAA-MM-JJ`, ou `null`. */
export function parseBirthDate(value: unknown): { y: number; m: number; d: number } | null {
  const match = ISO_DATE.exec(String(value ?? "").trim());
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
    return null;
  }
  return { y, m, d };
}

/** Âge exact à la date `now` : l'anniversaire de l'année n'est compté que passé. */
export function ageFromBirthDate(value: unknown, now: Date = new Date()): number | null {
  const b = parseBirthDate(value);
  if (!b) return null;
  let age = now.getFullYear() - b.y;
  const beforeBirthday =
    now.getMonth() + 1 < b.m || (now.getMonth() + 1 === b.m && now.getDate() < b.d);
  if (beforeBirthday) age -= 1;
  return age;
}

export function isValidBirthDate(value: unknown, now: Date = new Date()): boolean {
  const age = ageFromBirthDate(value, now);
  return age !== null && age >= MIN_DRIVER_AGE && age <= MAX_DRIVER_AGE;
}

/** « 14/03/1985 » à partir de `1985-03-14`, ou "" si illisible. */
export function formatBirthDate(value: unknown): string {
  const b = parseBirthDate(value);
  return b ? `${pad(b.d)}/${pad(b.m)}/${b.y}` : "";
}

export function cleanName(value: unknown): string {
  return String(value ?? "")
    .replace(/[\u0000-\u001f<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_NAME_LENGTH);
}

export function isValidName(value: unknown): boolean {
  return cleanName(value).length >= 1;
}
