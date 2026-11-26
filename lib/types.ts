import type { WeeklySchedule } from "./schedule";
import type { AirportFlatRates } from "./transfer";
import type { PublicVehicle } from "./vehicles";

export type VehicleCategory = "Business" | "Moto" | "Van" | "Van Luxury" | "Luxury";

export interface City {
  id: string;
  name: string;
  country: string;
  countryCode: string;
  image: string;
  driversCount: number;
  /** Relative coordinates (0-100) used to position pins on the stylised map. */
  mapX: number;
  mapY: number;
  primary?: boolean;
}

/**
 * ⚠️ L interface `Review` a été retirée avec les avis certifiés.
 *
 * Un avis n existait que parce qu une course terminée l avait produit : sans
 * réservation, plus rien ne le certifie. Réintroduire un avis libre sur un site
 * marchand accessible, c est le faux avis que ce dépôt a déjà nettoyé une fois
 * (voir CLAUDE.md, § Mock data).
 */

export interface Driver {
  id: string;
  firstName: string;
  lastName: string;
  /** `null` = non renseigné : rien ne s'affiche (jamais « 0 ans »). */
  age: number | null;
  avatar: string;
  cityId: string;
  /**
   * ⚠️ Ni `rating`, ni `reviewsCount`, ni `trips`.
   *
   * Les trois ne pouvaient être renseignés que par des courses passées par la
   * plateforme. Elle n en organise plus : les colonnes existent encore en base
   * avec leurs valeurs par défaut (`rating` vaut 5.0), et les publier
   * afficherait « 5,0 ★ · 0 avis · 0 trajet » sur chaque fiche — une note
   * inventée sur un professionnel réel.
   */
  languages: string[];
  experienceYears: number;
  car: {
    make: string;
    model: string;
    year: number;
    color: string;
    photos: string[];
  };
  /**
   * Tous les véhicules du chauffeur, le principal en tête (`car` en est la
   * copie d'affichage). Jamais d'immatriculation. Toujours au moins un
   * élément pour une fiche lue en base : sans ligne `vehicles`, on retombe sur
   * `car`. ⚠️ Dans la LISTE de l'annuaire, les photos des véhicules
   * secondaires ne sont pas chargées (poids) : seule la fiche les a.
   */
  vehicles?: PublicVehicle[];
  categories: VehicleCategory[];
  /**
   * Transfer destination ids (lib/transfer.ts) the driver ticked in their
   * profile. The airport-transfer flow only proposes drivers listed here.
   */
  transferDestinations: string[];
  /**
   * Carte professionnelle CNAPS vérifiée — une **qualification du chauffeur**,
   * pas une prestation de la plateforme (voir `lib/cnaps.ts`).
   *
   * ⚠️ **Décision d'administration**, jamais une déclaration : le chauffeur
   * dépose sa carte, un administrateur l'examine, et la valeur est recalculée
   * depuis le statut de la pièce (`refresh_cnaps_verified`).
   *
   * ⚠️ Cette valeur n'ouvre **aucun** droit à réserver quoi que ce soit
   * d'autre qu'une course VTC : Nova Compagnie n'a pas d'autorisation
   * d'exercer CNAPS et ne peut donc pas commercialiser d'activité de sécurité
   * privée (art. L612-2 CSI). Les drapeaux `isVtc` / `isSecurity` qui
   * vivaient ici portaient cet axe de prestation : ils ont été retirés.
   */
  cnapsVerified: boolean;
  /** Online right now — about immediate rides only, never about bookings ahead. */
  available: boolean;
  /**
   * Weekly hours the driver accepts bookings for (lib/schedule.ts).
   * Absent = no constraint; see `scheduleOf()`.
   */
  schedule?: WeeklySchedule;
  /**
   * Délai de réponse DÉCLARÉ par le chauffeur, `null` s'il n'a rien dit.
   * ⚠️ Plus de « ≈ 5 min » par défaut : c'était une promesse inventée, publiée
   * sur chaque fiche au nom d'un professionnel qui ne l'avait jamais faite.
   */
  responseTime: string | null;
  pricePerHour: number;
  /** Fixed daily rate (euros) based on the vehicle model/category. */
  pricePerDay: number;
  pricePerKm: number;
  /**
   * Forfaits transfert aéroport annoncés PAR LE CHAUFFEUR (euros), un par
   * aéroport (CDG, Orly, Le Bourget), lus dans `profiles.airport_flat_rates`.
   * Absent ou 0 = non communiqué pour cet aéroport : on affiche alors son
   * tarif horaire. ⚠️ Nova n'en fixe aucun et n'en calcule aucun.
   */
  airportFlatRates?: AirportFlatRates;
  bio: string;
  badges: string[];
  /** Relative coordinates (0-100) used to position the live pin on the map. */
  mapX: number;
  mapY: number;
  /** Optional real-world coordinates (populated when backed by Supabase). */
  lng?: number;
  lat?: number;
  /**
   * Les pieces obligatoires ont-elles ete REELLEMENT controlees ?
   *
   * ⚠️ Distinct de « reference ». Un administrateur peut valider un dossier
   * incomplet par dérogation (route approve, 2026-10-02) : la fiche paraît,
   * mais elle ne porte **pas** la mention de contrôle. Calculé à la lecture par
   * `allRequiredChecked`, jamais stocké — une colonne figée mentirait dès
   * qu'une pièce expire.
   *
   * ⚠️ Faux par défaut, y compris quand les colonnes de contrôle n'existent
   * pas encore : une mention accordée par défaut ne vaut rien, et c'est elle
   * qui engage la plateforme.
   */
  documentsVerified?: boolean;
}
