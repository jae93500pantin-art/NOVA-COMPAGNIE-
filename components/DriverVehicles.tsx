import { Star, Users } from "lucide-react";
import type { Driver } from "@/lib/types";
import { vehicleLabel } from "@/lib/vehicles";

/**
 * Les véhicules d'un chauffeur sur sa fiche publique, le principal en tête.
 * Composant SERVEUR : la liste vient de l'annuaire (`Driver.vehicles`), sans
 * jamais d'immatriculation.
 */
export function DriverVehicles({ driver }: { driver: Driver }) {
  const list = driver.vehicles ?? [];
  if (list.length === 0) return null;
  const several = list.length > 1;

  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold text-white">
        {several ? `Les véhicules (${list.length})` : "Le véhicule"}
      </h2>
      <div className={`mt-3 grid gap-3 ${several ? "sm:grid-cols-2" : ""}`}>
        {list.map((v, i) => {
          const details = [v.year ? String(v.year) : "", v.color].filter(Boolean).join(" · ");
          return (
            <div key={i} className="flex gap-4 rounded-2xl glass p-4">
              {several && v.photos[0] && (
                <span className="relative h-16 w-24 shrink-0 overflow-hidden rounded-xl border border-white/10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={v.photos[0]}
                    alt={vehicleLabel(v)}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-medium text-white">
                  {vehicleLabel(v) || "Véhicule"}
                </p>
                {details && <p className="text-sm text-white/50">{details}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="chip">{v.category}</span>
                  {v.seats && (
                    <span className="chip">
                      <Users className="h-3 w-3" /> {v.seats} places
                    </span>
                  )}
                  {several && v.isPrimary && (
                    <span className="chip border-royal-400/30 bg-royal-500/15 text-royal-200">
                      <Star className="h-3 w-3" /> Principal
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
