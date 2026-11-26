"use client";

import { useState } from "react";
import { ImagePlus, Plus, Star, Trash2, X, Lock } from "lucide-react";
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
}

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
  };
}

/** Ce que la route attend — elle re-valide tout (`sanitizeVehicles`). */
export function draftsToPayload(drafts: VehicleDraft[]) {
  return drafts.map(({ key: _key, year, seats, ...v }) => ({
    ...v,
    make: v.make.trim(),
    model: v.model.trim(),
    color: v.color.trim(),
    plate: v.plate.trim(),
    year: year.trim() === "" ? null : Number.parseInt(year, 10),
    seats: seats.trim() === "" ? null : Number.parseInt(seats, 10),
  }));
}

export function VehicleFleetEditor({
  vehicles,
  onChange,
}: {
  vehicles: VehicleDraft[];
  onChange: (next: VehicleDraft[]) => void;
}) {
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
                {v.isPrimary && (
                  <span className="chip border-royal-400/30 bg-royal-500/15 text-royal-200">
                    <Star className="h-3 w-3" /> Principal
                  </span>
                )}
              </p>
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
            </div>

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
              <div>
                <input
                  className="input uppercase"
                  value={v.plate}
                  maxLength={16}
                  placeholder="Immatriculation"
                  aria-label={`Véhicule ${i + 1} — immatriculation`}
                  onChange={(e) => patch(v.key, { plate: e.target.value })}
                />
                <p className="mt-1 flex items-center gap-1 text-[11px] text-white/30">
                  <Lock className="h-3 w-3" /> Jamais affichée publiquement
                </p>
              </div>
            </div>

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
          </div>
        ))}
      </div>

      {photoError && <p className="mt-2 text-xs text-red-300">{photoError}</p>}

      {vehicles.length < MAX_VEHICLES && (
        <button type="button" onClick={add} className="btn-ghost mt-3 text-sm">
          <Plus className="h-4 w-4" /> Ajouter un véhicule
        </button>
      )}
    </div>
  );
}
