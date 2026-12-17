import { Star, Users } from "lucide-react";
import type { Driver } from "@/lib/types";
import { hasVehicleRates, vehicleLabel } from "@/lib/vehicles";
import {
  AIRPORT_RATE_IDS,
  AIRPORT_SHORT_LABELS,
  acceptsAirportTransfers,
} from "@/lib/transfer";
import { formatPrice } from "@/lib/utils";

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
                {/* La grille de CE véhicule, telle que le chauffeur l'annonce. */}
                {hasVehicleRates(v.rates) && (
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 border-t border-white/5 pt-3 text-sm">
                    {v.rates.hour > 0 && (
                      <>
                        <dt className="text-white/50">À l&apos;heure</dt>
                        <dd className="text-right font-medium text-white">
                          {formatPrice(v.rates.hour)}
                          <span className="text-xs font-normal text-white/40"> / h</span>
                        </dd>
                      </>
                    )}
                    {v.rates.day > 0 && (
                      <>
                        <dt className="text-white/50">À la journée</dt>
                        <dd className="text-right font-medium text-white">
                          {formatPrice(v.rates.day)}
                          <span className="text-xs font-normal text-white/40"> / jour</span>
                        </dd>
                      </>
                    )}
                    {acceptsAirportTransfers(driver) &&
                      AIRPORT_RATE_IDS.map((id) => {
                        const rate = v.rates.airport[id] ?? 0;
                        if (rate <= 0) return null;
                        return (
                          <div key={id} className="contents">
                            <dt className="text-white/50">Transfert {AIRPORT_SHORT_LABELS[id]}</dt>
                            <dd className="text-right font-medium text-white">
                              <span className="text-xs font-normal text-white/40">dès </span>
                              {formatPrice(rate)}
                            </dd>
                          </div>
                        );
                      })}
                  </dl>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
