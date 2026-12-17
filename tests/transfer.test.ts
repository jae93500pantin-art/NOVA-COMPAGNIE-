import { describe, it, expect } from "vitest";
import {
  zones,
  transferDestinations,
  getTransferDestination,
  isKnownTransferDestination,
  transferDestinationLabel,
  zoneDestinationId,
  driverServesTransferDestination,
  driversForTransferDestination,
  sanitizeTransferDestinationIds,
  transferVehicleForCategories,
  vehicles,
  ALL_TRANSFER_DESTINATION_IDS,
  acceptsAirportTransfers,
  transferDestinationsForOptIn,
  driverHasTransferVehicle,
  driversForTransferVehicle,
  transferPriceOf,
  transferFromPrice,
  airportRateIdOf,
  airportFlatRateFor,
  readAirportFlatRates,
  parseAirportFlatRatesInput,
} from "@/lib/transfer";
import { FIXTURE_DRIVERS as drivers } from "./fixtures/drivers";

const driver = (list: string[]) => ({ transferDestinations: list });

describe("transfer destinations", () => {
  it("offers both directions plus the catch-all inbound route", () => {
    expect(transferDestinations.map((d) => d.id)).toEqual([
      "paris",
      "cdg",
      "ory",
      "lbg",
      "cdg-paris",
      "ory-paris",
      "lbg-paris",
    ]);
  });

  it("keeps every route id unique", () => {
    const ids = transferDestinations.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("maps every zone of the form to a destination", () => {
    for (const z of zones) {
      expect(isKnownTransferDestination(z.destinationId), z.id).toBe(true);
      expect(zoneDestinationId(z.id)).toBe(z.destinationId);
    }
  });

  it("returns no destination for an unknown zone", () => {
    expect(zoneDestinationId("nowhere")).toBe("");
  });

  it("spells out the direction of travel", () => {
    expect(transferDestinationLabel(getTransferDestination("ory")!)).toBe(
      "Paris · Île-de-France → Orly (ORY)"
    );
    expect(transferDestinationLabel(getTransferDestination("ory-paris")!)).toBe(
      "Orly (ORY) → Paris · Île-de-France"
    );
    expect(transferDestinationLabel(getTransferDestination("paris")!)).toBe(
      "Aéroport → Paris · Île-de-France"
    );
  });

  it("never labels a route with the same place on both sides", () => {
    for (const d of transferDestinations) {
      expect(d.from, d.id).not.toBe(d.to);
    }
  });

  it("rejects unknown, empty and nullish ids", () => {
    expect(isKnownTransferDestination("cdg")).toBe(true);
    expect(isKnownTransferDestination("bva")).toBe(false);
    expect(isKnownTransferDestination("")).toBe(false);
    expect(isKnownTransferDestination(null)).toBe(false);
  });
});

describe("driverServesTransferDestination", () => {
  it("is true when the driver ticked the destination", () => {
    expect(driverServesTransferDestination(driver(["cdg", "ory"]), "cdg")).toBe(true);
  });

  it("is false when the driver did not tick it", () => {
    expect(driverServesTransferDestination(driver(["cdg"]), "lbg")).toBe(false);
  });

  it("is false for a driver who ticked nothing", () => {
    expect(driverServesTransferDestination(driver([]), "cdg")).toBe(false);
  });

  it("does not filter when no destination is selected", () => {
    expect(driverServesTransferDestination(driver([]), "")).toBe(true);
    expect(driverServesTransferDestination(driver([]), null)).toBe(true);
  });

  it("ignores an unknown destination rather than excluding everyone", () => {
    expect(driverServesTransferDestination(driver(["cdg"]), "bva")).toBe(true);
  });
});

describe("driversForTransferDestination", () => {
  const list = [driver(["cdg"]), driver(["ory"]), driver(["cdg", "lbg"])];

  it("keeps only the drivers who ticked it", () => {
    expect(driversForTransferDestination(list, "cdg")).toHaveLength(2);
    expect(driversForTransferDestination(list, "ory")).toHaveLength(1);
  });

  it("returns an empty list when nobody serves it — the flow must block", () => {
    expect(driversForTransferDestination(list, "paris")).toHaveLength(0);
  });

  it("returns everyone when unfiltered", () => {
    expect(driversForTransferDestination(list, "")).toHaveLength(3);
  });
});

describe("sanitizeTransferDestinationIds", () => {
  it("drops unknown ids and non-strings", () => {
    expect(sanitizeTransferDestinationIds(["cdg", "bva", 7, null, "paris"])).toEqual([
      "cdg",
      "paris",
    ]);
  });

  it("returns an empty array for a non-array input", () => {
    expect(sanitizeTransferDestinationIds("cdg")).toEqual([]);
    expect(sanitizeTransferDestinationIds(undefined)).toEqual([]);
  });
});

describe("chauffeurs (fixtures)", () => {
  it("only reference declared destinations", () => {
    for (const d of drivers) {
      for (const id of d.transferDestinations) {
        expect(isKnownTransferDestination(id), `${d.id} → ${id}`).toBe(true);
      }
    }
  });

  it("holds an all-or-nothing opt-in, never a partial list", () => {
    for (const d of drivers) {
      const ids = [...d.transferDestinations].sort();
      const all = [...ALL_TRANSFER_DESTINATION_IDS].sort();
      expect(ids.length === 0 || ids.join() === all.join(), d.id).toBe(true);
    }
  });

  it("covers every route, in both directions", () => {
    for (const id of ALL_TRANSFER_DESTINATION_IDS) {
      expect(driversForTransferDestination(drivers, id).length, id).toBeGreaterThan(0);
    }
  });

  it("keeps at least one driver opted out", () => {
    expect(drivers.some((d) => !acceptsAirportTransfers(d))).toBe(true);
  });
});

describe("global airport opt-in (single switch)", () => {
  it("expands the switch to every route, or to nothing", () => {
    expect(transferDestinationsForOptIn(true)).toEqual(ALL_TRANSFER_DESTINATION_IDS);
    expect(transferDestinationsForOptIn(false)).toEqual([]);
  });

  it("hands back a copy, never the shared constant", () => {
    const list = transferDestinationsForOptIn(true);
    list.push("tampered");
    expect(ALL_TRANSFER_DESTINATION_IDS).not.toContain("tampered");
  });

  it("reads a full opt-in as accepted and an empty one as refused", () => {
    expect(acceptsAirportTransfers({ transferDestinations: ALL_TRANSFER_DESTINATION_IDS })).toBe(true);
    expect(acceptsAirportTransfers({ transferDestinations: [] })).toBe(false);
    expect(acceptsAirportTransfers({})).toBe(false);
  });

  it("treats a legacy partial list as accepted, so nobody silently drops out", () => {
    expect(acceptsAirportTransfers({ transferDestinations: ["cdg"] })).toBe(true);
  });

  it("normalises a legacy partial list on the next save", () => {
    const legacy = { transferDestinations: ["paris", "cdg"] };
    const saved = transferDestinationsForOptIn(acceptsAirportTransfers(legacy));
    expect(saved).toEqual(ALL_TRANSFER_DESTINATION_IDS);
  });

  it("survives a round-trip through the id sanitiser", () => {
    expect(
      sanitizeTransferDestinationIds(transferDestinationsForOptIn(true))
    ).toEqual(ALL_TRANSFER_DESTINATION_IDS);
  });
});

describe("strict filtering by vehicle class", () => {
  const withCats = (categories: string[]) => ({ categories });

  it("matches a driver on the class they are billed at", () => {
    expect(driverHasTransferVehicle(withCats(["Business"]), "business")).toBe(true);
    expect(driverHasTransferVehicle(withCats(["Van"]), "van")).toBe(true);
    expect(driverHasTransferVehicle(withCats(["Luxury"]), "premium")).toBe(true);
  });

  it("excludes every other class — the filter is strict", () => {
    expect(driverHasTransferVehicle(withCats(["Business"]), "van")).toBe(false);
    expect(driverHasTransferVehicle(withCats(["Van"]), "premium")).toBe(false);
    expect(driverHasTransferVehicle(withCats(["Luxury"]), "business")).toBe(false);
  });

  // 2026-12-17 : chaque véhicule a sa grille, donc un chauffeur paraît dans
  // CHAQUE classe qu'il conduit (avant : seulement la plus haute).
  it("lists a multi-category driver under each class they drive", () => {
    const d = withCats(["Business", "Luxury"]);
    expect(driverHasTransferVehicle(d, "premium")).toBe(true);
    expect(driverHasTransferVehicle(d, "business")).toBe(true);
    expect(driverHasTransferVehicle(d, "van")).toBe(false);
  });

  it("does not filter on an empty or unknown class", () => {
    expect(driverHasTransferVehicle(withCats(["Van"]), "")).toBe(true);
    expect(driverHasTransferVehicle(withCats(["Van"]), "helicopter")).toBe(true);
    expect(driversForTransferVehicle(drivers, "")).toHaveLength(drivers.length);
  });

  it("loses no driver across classes", () => {
    const seen = new Set(
      vehicles.flatMap((v) => driversForTransferVehicle(drivers, v.id).map((d) => d.id))
    );
    expect(seen.size).toBe(drivers.length);
  });
});

const allAirports = (r: number) => ({ cdg: r, ory: r, lbg: r });

describe("prix d'un transfert — toujours celui du chauffeur", () => {
  it("prefere le forfait aeroport annonce", () => {
    expect(
      transferPriceOf({ airportFlatRates: { cdg: 70 }, pricePerHour: 60 }, "cdg")
    ).toEqual({ amount: 70, unit: "flat" });
  });

  it("retombe sur le tarif horaire, avec son unite", () => {
    expect(transferPriceOf({ pricePerHour: 60 })).toEqual({ amount: 60, unit: "hour" });
    expect(
      transferPriceOf({ airportFlatRates: { cdg: 0 }, pricePerHour: 60 }, "cdg")
    ).toEqual({ amount: 60, unit: "hour" });
  });

  it("n'invente rien quand aucun prix n'est annonce", () => {
    expect(transferPriceOf({ airportFlatRates: {}, pricePerHour: 0 })).toBeNull();
    expect(
      transferPriceOf({ airportFlatRates: { cdg: Number.NaN }, pricePerHour: 0 }, "cdg")
    ).toBeNull();
  });

  it("« a partir de » = minimum des forfaits, sans les comparer a un horaire", () => {
    expect(
      transferFromPrice([
        { airportFlatRates: allAirports(90), pricePerHour: 50 },
        { airportFlatRates: allAirports(70), pricePerHour: 80 },
        { pricePerHour: 30 },
      ])
    ).toEqual({ amount: 70, unit: "flat" });
  });

  it("« a partir de » = minimum horaire quand personne n'a de forfait", () => {
    expect(transferFromPrice([{ pricePerHour: 80 }, { pricePerHour: 55 }])).toEqual({
      amount: 55,
      unit: "hour",
    });
  });

  it("aucun prix : aucun montant", () => {
    expect(transferFromPrice([])).toBeNull();
    expect(transferFromPrice([{ pricePerHour: 0 }])).toBeNull();
  });
});

describe("forfaits par aeroport — CDG, Orly, Le Bourget", () => {
  it("rattache un trajet a son aeroport, dans les deux sens", () => {
    expect(airportRateIdOf("cdg")).toBe("cdg");
    expect(airportRateIdOf("ory-paris")).toBe("ory");
    expect(airportRateIdOf("lbg")).toBe("lbg");
    expect(airportRateIdOf("paris")).toBeNull();
    expect(airportRateIdOf("")).toBeNull();
  });

  it("lit le forfait de l'aeroport demande, sans en emprunter un autre", () => {
    const rates = { cdg: 90, ory: 70 };
    expect(airportFlatRateFor(rates, "cdg")).toBe(90);
    expect(airportFlatRateFor(rates, "ory")).toBe(70);
    expect(airportFlatRateFor(rates, "lbg")).toBe(0);
    // Sans aeroport precis : le plus bas, pour un « des ... ».
    expect(airportFlatRateFor(rates)).toBe(70);
    expect(airportFlatRateFor({})).toBe(0);
  });

  it("un aeroport sans forfait retombe sur le tarif horaire", () => {
    expect(
      transferPriceOf({ airportFlatRates: { cdg: 90 }, pricePerHour: 60 }, "lbg")
    ).toEqual({ amount: 60, unit: "hour" });
  });

  it("« a partir de » par aeroport", () => {
    const list = [
      { airportFlatRates: { cdg: 90, ory: 60 }, pricePerHour: 50 },
      { airportFlatRates: { cdg: 80 }, pricePerHour: 40 },
    ];
    expect(transferFromPrice(list, "cdg")).toEqual({ amount: 80, unit: "flat" });
    expect(transferFromPrice(list, "ory")).toEqual({ amount: 60, unit: "flat" });
    expect(transferFromPrice(list, "lbg")).toEqual({ amount: 40, unit: "hour" });
  });

  it("lecture : bornes appliquees, hors bornes = non communique", () => {
    expect(
      readAirportFlatRates({ airport_flat_rates: { cdg: 95, ory: "70", lbg: 5000 } })
    ).toEqual({ cdg: 95, ory: 70 });
    expect(readAirportFlatRates({ airport_flat_rates: [1, 2] })).toEqual({});
    expect(readAirportFlatRates({})).toEqual({});
  });

  it("lecture : l'ancien forfait unique vaut pour les trois aeroports", () => {
    expect(readAirportFlatRates({ airport_flat_rate: 80 })).toEqual(allAirports(80));
    // ...mais plus des qu'un forfait par aeroport existe.
    expect(
      readAirportFlatRates({ airport_flat_rates: { ory: 60 }, airport_flat_rate: 80 })
    ).toEqual({ ory: 60 });
  });

  it("saisie : vides omis, hors bornes refuse en nommant l'aeroport", () => {
    expect(parseAirportFlatRatesInput({ cdg: 95, ory: 0, lbg: "" })).toEqual({
      rates: { cdg: 95 },
      error: null,
    });
    const bad = parseAirportFlatRatesInput({ cdg: 95, ory: 5000 });
    expect(bad.rates).toEqual({});
    expect(bad.error).toContain("Orly");
    expect(parseAirportFlatRatesInput(null)).toEqual({ rates: {}, error: null });
  });
});
