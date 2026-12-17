-- 2026-12-17 — Dossier chauffeur simplifié : l'étape 1 demande nom, prénom et
-- date de naissance ; permis, carte VTC et SIREN ne se saisissent plus (ils se
-- lisent sur les pièces déposées). Les anciennes colonnes restent, pour les
-- dossiers existants.
--
-- Sans risque, rejouable. Tant qu'elle n'est pas passée, le tunnel fonctionne :
-- seul `age` est écrit, et la console affiche l'âge au lieu de la date.

alter table public.drivers
  add column if not exists birth_date date
    check (birth_date is null or birth_date between date '1900-01-01' and date '2100-01-01');

notify pgrst, 'reload schema';
