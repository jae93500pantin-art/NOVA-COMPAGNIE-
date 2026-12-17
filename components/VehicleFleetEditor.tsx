"use client";

import { useState } from "react";
import { ImagePlus, Plus, Star, Trash2, X } from "lucide-react";
import type { VehicleCategory } from "@/lib/types";
import {
  MAX_VEHICLES,
  MAX_VEHICLE_PHOTOS,
  MIN_VEHICLE_YEAR,
  VEHICLE_CATEGORIES,
  maxVehicleYear,
  withSinglePrimary,
  type VehicleInput,
} from "@/lib/vehicles";
import { fileToDataUrl } from "@/lib/imageResize";
import { optionalRateError, rateError } from "@/lib/pricing";
import {
  AIRPORT_RATE_IDS,
  AIRPORT_RATE_LABELS,
  type AirportRateId,
} from "@/lib/transfer";

/**
 * Un véhicule tel que le formulaire le manipule : année et places en texte
 * (un champ doit pouvoir être vidé), plus une clé React stable — l'index ne
 * suffit pas, retirer le véhicule 1 ferait hériter le 2 de ses champs.
 */
export interface VehicleDraft {
  key: string;
  id?: string;
  category: VehicleCategory;
  make: string;
  model: string;
  year: string;
  color: string;
  plate: string;
  seats: string;
  photos: string[];
  isPrimary: boolean;
  /** Grille de CE véhicule, en texte pour que le champ puisse être vidé. */
  hour: string;
  day: string;
  airport: Record<AirportRateId, string>;
}

const EMPTY_AIRPORT: Record<AirportRateId, string> = { cdg: "", ory: "", lbg: "" };
const rateText = (n: number | undefined) => (n && n > 0 ? String(n) : "");
const rateNumber = (t: string) => (t.trim() === "" ? 0 : Number.parseFloat(t.replace(",", ".")));

let seq = 0;
const newKey = () => `v${Date.now().toString(36)}${(seq++).toString(36)}`;

export function emptyDraft(isPrimary = false): VehicleDraft {
  return {
    key: newKey(),
    category: "Business",
    make: "",
    model: "",
    year: "",
    color: "",
    plate: "",
    seats: "",
    photos: [],
    isPrimary,
    // ⚠️ Jamais prérempli : un chiffre proposé serait un tarif conseillé par
    // la plateforme (règle 3 du statut d'annuaire).
    hour: "",
    day: "",
    airport: { ...EMPTY_AIRPORT },
  };
}

export function draftFromInput(v: VehicleInput): VehicleDraft {
  return {
    key: newKey(),
    id: v.id,
    category: v.category,
    make: v.make,
    model: v.model,
    year: v.year ? String(v.year) : "",
    color: v.color,
    plate: v.plate,
    seats: v.seats ? String(v.seats) : "",
    photos: v.photos,
    isPrimary: v.isPrimary,
    hour: rateText(v.rates?.hour),
    day: rateText(v.rates?.day),
    airport: {
      cdg: rateText(v.rates?.airport.cdg),
      ory: rateText(v.rates?.airport.ory),
      lbg: rateText(v.rates?.airport.lbg),
    },
  };
}

/**
 * Erreur de la grille d'un véhicule, ou `null`. Heure et journée sont
 * obligatoires (c'est ce qui fait paraître la fiche) ; les forfaits aéroport
 * sont facultatifs, contrôlés seulement s'ils sont saisis.
 */
export function draftRatesError(
  d: VehicleDraft,
  opts: { airport: boolean } = { airport: true }
): string | null {
  const hour = rateError("hour", rateNumber(d.hour));
  if (hour) return hour;
  const day = rateError("day", rateNumber(d.day));
  if (day) return day;
  if (opts.airport) {
    for (const id of AIRPORT_RATE_IDS) {
      const e = optionalRateError("transfer", rateNumber(d.airport[id]));
      if (e) return `${AIRPORT_RATE_LABELS[id]} : ${e}`;
    }
  }
  return null;
}

/** Première erreur de la flotte, nommant le véhicule quand il y en a plusieurs. */
export function fleetDraftError(
  drafts: VehicleDraft[],
  opts: { airport: boolean } = { airport: true }
): string | null {
  for (let i = 0; i < drafts.length; i++) {
    const d = drafts[i];
    const who = drafts.length > 1 ? `Véhicule ${i + 1} — ` : "";
    if (d.make.trim().length < 2 || d.model.trim().length < 1) {
      return `${who}Indiquez la marque et le modèle.`;
    }
    const e = draftRatesError(d, opts);
    if (e) return `${who}${e}`;
  }
  return null;
}

/** Ce que la route attend — elle re-valide tout (`sanitizeVehicles`). */
export function draftsToPayload(drafts: VehicleDraft[]) {
  return drafts.map(({ key: _key, year, seats, hour, day, airport, ...v }) => ({
    ...v,
    rates: {
      hour: rateNumber(hour),
      day: rateNumber(day),
      airport: Object.fromEntries(
        AIRPORT_RATE_IDS.map((id) => [id, rateNumber(airport[id])])
      ) as Record<AirportRateId, number>,
    },
    make: v.make.trim(),
    model: v.model.trim(),
    color: v.color.trim(),
    plate: v.plate.trim(),
    year: year.trim() === "" ? null : Number.parseInt(year, 10),
    seats: seats.trim() === "" ? null : Number.parseInt(seats, 10),
  }));
}

/**
 * `section` découpe l'éditeur pour le tunnel d'inscription :
 *  - "all" (profil) : tout ;
 *  - "details" (étape 2) : gamme, marque, modèle… sans les photos ;
 *  - "photos" (étape 3) : les photos de chaque véhicule déjà déclaré, sans
 *    rien pouvoir ajouter, retirer ni modifier d'autre.
 */
export function VehicleFleetEditor({
  vehicles,
  onChange,
  section = "all",
  showAirport = true,
}: {
  vehicles: VehicleDraft[];
  onChange: (next: VehicleDraft[]) => void;
  section?: "all" | "details" | "photos";
  /** Forfaits aéroport : seulement si le chauffeur accepte les transferts. */
  showAirport?: boolean;
}) {
  const showDetails = section !== "photos";
  const showPhotos = section !== "details";
  const [photoError, setPhotoError] = useState<string | null>(null);

  const patch = (key: string, p: Partial<VehicleDraft>) =>
    onChange(vehicles.map((v) => (v.key === key ? { ...v, ...p } : v)));

  const remove = (key: string) =>
    // Retirer le principal fait passer le suivant en tête.
    onChange(withSinglePrimary(vehicles.filter((v) => v.key !== key)));

  const makePrimary = (key: string) =>
    onChange(vehicles.map((v) => ({ ...v, isPrimary: v.key === key })));

  const add = () => {
    if (vehicles.length >= MAX_VEHICLES) return;
    onChange([...vehicles, emptyDraft(vehicles.length === 0)]);
  };

  const onFiles = async (key: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    setPhotoError(null);
    const current = vehicles.find((v) => v.key === key);
    if (!current) return;
    const room = Math.max(0, MAX_VEHICLE_PHOTOS - current.photos.length);
    try {
      const urls = await Promise.all(files.slice(0, room).map((f) => fileToDataUrl(f)));
      patch(key, { photos: [...current.photos, ...urls].slice(0, MAX_VEHICLE_PHOTOS) });
    } catch {
      setPhotoError("Impossible de charger une image.");
    }
  };

  const yearMax = maxVehicleYear();

  return (
    <div>
      {showDetails && (
      <>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <span className="block text-xs text-white/40">
          Mes véhicules ({vehicles.length}/{MAX_VEHICLES})
        </span>
      </div>
      <p className="mb-3 text-[11px] leading-relaxed text-white/40">
        Déclarez chaque véhicule avec lequel vous travaillez. Le véhicule
        <strong className="text-white/60"> principal </strong>
        apparaît sur votre carte dans l&apos;annuaire ; tous s&apos;affichent
        sur votre fiche, et vous paraissez dans la recherche pour chacune de
        leurs gammes.
      </p>
      </>
      )}

      <div className="space-y-4">
        {vehicles.map((v, i) => (
          <div
            key={v.key}
            className={`rounded-2xl border p-4 ${
              v.isPrimary
                ? "border-royal-400/40 bg-royal-500/[0.06]"
                : "border-white/10 bg-white/[0.02]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-sm font-medium text-white">
                Véhicule {i + 1}
                {!showDetails && (v.make || v.model) && (
                  <span className="font-normal text-white/55">
                    — {[v.make, v.model].filter(Boolean).join(" ")}
                  </span>
                )}
                {v.isPrimary && (
                  <span className="chip border-royal-400/30 bg-royal-500/15 text-royal-200">
                    <Star className="h-3 w-3" /> Principal
                  </span>
                )}
              </p>
              {showDetails && (
              <div className="flex items-center gap-2">
                {!v.isPrimary && (
                  <button
                    type="button"
                    onClick={() => makePrimary(v.key)}
                    className="rounded-full border border-white/10 px-3 py-1 text-xs text-white/70 transition hover:bg-white/5 hover:text-white"
                  >
                    Mettre en principal
                  </button>
                )}
                {vehicles.length > 1 && (
                  <button
                    type="button"
                    onClick={() => remove(v.key)}
                    aria-label={`Retirer le véhicule ${i + 1}`}
                    className="inline-flex items-center gap-1 rounded-full border border-white/10 px-3 py-1 text-xs text-white/60 transition hover:border-red-400/40 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Retirer
                  </button>
                )}
              </div>
              )}
            </div>

            {showDetails && (
            <>
            <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Gamme">
              {VEHICLE_CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={v.category === c}
                  onClick={() => patch(v.key, { category: c })}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    v.category === c
                      ? "border-royal-400/50 bg-royal-500/20 text-white"
                      : "border-white/10 text-white/60 hover:bg-white/5"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <input
                className="input"
                value={v.make}
                maxLength={40}
                placeholder="Marque (ex : Mercedes-Benz)"
                aria-label={`Véhicule ${i + 1} — marque`}
                onChange={(e) => patch(v.key, { make: e.target.value })}
              />
              <input
                className="input"
                value={v.model}
                maxLength={40}
                placeholder="Modèle (ex : Classe V)"
                aria-label={`Véhicule ${i + 1} — modèle`}
                onChange={(e) => patch(v.key, { model: e.target.value })}
              />
              <input
                className="input"
                value={v.year}
                type="number"
                inputMode="numeric"
                min={MIN_VEHICLE_YEAR}
                max={yearMax}
                placeholder="Année"
                aria-label={`Véhicule ${i + 1} — année`}
                onChange={(e) => patch(v.key, { year: e.target.value })}
              />
              <input
                className="input"
                value={v.color}
                maxLength={30}
                placeholder="Couleur (ex : Noir)"
                aria-label={`Véhicule ${i + 1} — couleur`}
                onChange={(e) => patch(v.key, { color: e.target.value })}
              />
              <input
                className="input"
                value={v.seats}
                type="number"
                inputMode="numeric"
                min={1}
                max={9}
                placeholder="Places passagers (facultatif)"
                aria-label={`Véhicule ${i + 1} — places passagers`}
                onChange={(e) => patch(v.key, { seats: e.target.value })}
              />
              {/* L'immatriculation n'est plus demandée (2026-12-17). Une plaque
                  déjà enregistrée reste portée par `v.plate` et repart telle
                  quelle à l'enregistrement : rien n'est effacé. */}
            </div>

            <VehicleRatesFields
              draft={v}
              index={i}
              showAirport={showAirport}
              onPatch={(p) => patch(v.key, p)}
            />
            </>
            )}

            {showPhotos && (
            <>
            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {v.photos.map((p, idx) => (
                <div
                  key={idx}
                  className="relative aspect-video overflow-hidden rounded-xl border border-white/10"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p} alt={`Véhicule ${i + 1}, photo ${idx + 1}`} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() =>
                      patch(v.key, { photos: v.photos.filter((_, j) => j !== idx) })
                    }
                    aria-label="Retirer la photo"
                    className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/60 text-white transition hover:bg-black/80"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              {v.photos.length < MAX_VEHICLE_PHOTOS && (
                <label className="grid aspect-video cursor-pointer place-items-center rounded-xl border border-dashed border-white/15 text-white/50 transition hover:border-royal-400/50 hover:text-white">
                  <span className="flex flex-col items-center gap-1 text-[11px]">
                    <ImagePlus className="h-5 w-5" />
                    Photos
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => onFiles(v.key, e)}
                  />
                </label>
              )}
            </div>
            <p className="mt-1 text-[11px] text-white/30">
              {v.photos.length}/{MAX_VEHICLE_PHOTOS} photos · redimensionnées automatiquement
            </p>
            </>
            )}
          </div>
        ))}
      </div>

      {photoError && <p className="mt-2 text-xs text-red-300">{photoError}</p>}

      {showDetails && vehicles.length < MAX_VEHICLES && (
        <button type="button" onClick={add} className="btn-ghost mt-3 text-sm">
          <Plus className="h-4 w-4" /> Ajouter un véhicule
        </button>
      )}
    </div>
  );
}

/**
 * La grille tarifaire d'un véhicule. ⚠️ Le prix est celui DU CHAUFFEUR : aucune
 * valeur par défaut, aucun barème — seuls les garde-fous de saisie (`boundsFor`).
 */
function VehicleRatesFields({
  draft,
  index,
  showAirport,
  onPatch,
}: {
  draft: VehicleDraft;
  index: number;
  showAirport: boolean;
  onPatch: (p: Partial<VehicleDraft>) => void;
}) {
  const hourErr = draft.hour.trim() ? rateError("hour", rateNumber(draft.hour)) : null;
  const dayErr = draft.day.trim() ? rateError("day", rateNumber(draft.day)) : null;
  return (
    <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-3">
      <p className="text-xs font-medium text-white/70">Tarifs de ce véhicule (TTC)</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <RateBox
          label="Tarif horaire"
          suffix="€ / h"
          value={draft.hour}
          error={hourErr}
          ariaLabel={`Véhicule ${index + 1} — tarif horaire`}
          onChange={(hour) => onPatch({ hour })}
        />
        <RateBox
          label="Tarif journalier"
          suffix="€ / jour"
          value={draft.day}
          error={dayErr}
          ariaLabel={`Véhicule ${index + 1} — tarif journalier`}
          onChange={(day) => onPatch({ day })}
        />
      </div>
      {showAirport && (
        <>
          <p className="mt-3 text-[11px] text-white/45">
            Forfaits transfert aéroport (facultatifs) — vide = votre tarif horaire s&apos;affiche
          </p>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            {AIRPORT_RATE_IDS.map((id) => {
              const text = draft.airport[id];
              const err = text.trim() ? optionalRateError("transfer", rateNumber(text)) : null;
              return (
                <RateBox
                  key={id}
                  label={AIRPORT_RATE_LABELS[id]}
                  suffix="€"
                  value={text}
                  error={err}
                  ariaLabel={`Véhicule ${index + 1} — forfait ${AIRPORT_RATE_LABELS[id]}`}
                  onChange={(t) => onPatch({ airport: { ...draft.airport, [id]: t } })}
                />
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function RateBox({
  label,
  suffix,
  value,
  placeholder,
  error,
  ariaLabel,
  onChange,
}: {
  label: string;
  suffix: string;
  value: string;
  placeholder?: string;
  error: string | null;
  ariaLabel: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] text-white/45">{label}</span>
      <span className="relative block">
        <input
          className={`input pr-16 ${error ? "border-red-400/50" : ""}`}
          value={value}
          inputMode="decimal"
          placeholder={placeholder}
          aria-label={ariaLabel}
          aria-invalid={!!error}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-white/35">
          {suffix}
        </span>
      </span>
      {error && <span className="mt-1 block text-[11px] text-red-300">{error}</span>}
    </label>
  );
}

/**
 * Les forfaits transfert aéroport de CHAQUE véhicule, regroupés sous
 * l'interrupteur « Accepter les transferts aéroport » du profil : c'est là que
 * le chauffeur les cherche. Même état que l'éditeur de flotte (`vehicles`),
 * seul l'emplacement change. Facultatifs, jamais préremplis.
 */
export function AirportRatesEditor({
  vehicles,
  onChange,
}: {
  vehicles: VehicleDraft[];
  onChange: (next: VehicleDraft[]) => void;
}) {
  const setRate = (key: string, id: AirportRateId, text: string) =>
    onChange(
      vehicles.map((v) => (v.key === key ? { ...v, airport: { ...v.airport, [id]: text } } : v))
    );

  return (
    <div className="mt-3 space-y-3">
      <p className="text-xs font-medium text-white/70">
        Forfaits transfert aéroport TTC (facultatifs)
      </p>
      {vehicles.map((v, i) => {
        const name = [v.make, v.model].filter(Boolean).join(" ") || `Véhicule ${i + 1}`;
        return (
          <div key={v.key} className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
            <p className="mb-2 text-sm text-white">
              {name}
              <span className="ml-2 text-xs text-white/40">{v.category}</span>
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {AIRPORT_RATE_IDS.map((id) => {
                const text = v.airport[id];
                const err = text.trim() ? optionalRateError("transfer", rateNumber(text)) : null;
                return (
                  <RateBox
                    key={id}
                    label={AIRPORT_RATE_LABELS[id]}
                    suffix="€"
                    value={text}
                    error={err}
                    ariaLabel={`${name} — forfait ${AIRPORT_RATE_LABELS[id]}`}
                    onChange={(t) => setRate(v.key, id, t)}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
      <p className="text-[11px] leading-relaxed text-white/40">
        Le prix d&apos;un trajet entre Paris et chaque aéroport, pour ce
        véhicule. Il s&apos;affiche « Transfert dès … € » sur votre fiche et dans
        la recherche de transfert. Un aéroport laissé vide affiche votre tarif
        horaire.
      </p>
    </div>
  );
}
