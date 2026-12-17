-- 2026-12-17 — Grille tarifaire PAR VÉHICULE : tarif horaire, journalier et un
-- forfait par aéroport, fixés par le chauffeur pour chacun de ses véhicules.
--
-- Forme : {"hour": 80, "day": 600, "cdg": 70, "ory": 60, "lbg": 90}
-- (clé absente = non communiqué). Les bornes sont appliquées par l'API à
-- l'écriture et re-vérifiées à la lecture (lib/vehicles.ts, readVehicleRates).
--
-- `drivers.price_per_*` et `profiles.airport_flat_rates` restent écrits : ce
-- sont les MINIMUMS des véhicules (« à partir de »), lus par la carte
-- d'annuaire, les filtres et isListable.
--
-- Sans risque, rejouable. Tant qu'elle n'est pas passée, les véhicules
-- s'enregistrent sans leur grille et la fiche affiche ces minimums.

alter table public.vehicles
  add column if not exists rates jsonb not null default '{}'::jsonb;

notify pgrst, 'reload schema';
