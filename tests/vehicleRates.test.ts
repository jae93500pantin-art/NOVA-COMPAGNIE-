import { describe, it, expect } from "vitest";
import {
  NO_RATES,
  driverForTransferClass,
  hasVehicleRates,
  minimumRates,
  ratesDiffer,
  readVehicleRates,
  sanitizeVehicles,
  vehicleRatesToRow,
  type PublicVehicle,
} from "@/lib/vehicles";
import { driverHasTransferVehicle } from "@/lib/transfer";

const vehicle = (p: Partial<PublicVehicle>): PublicVehicle => ({
  category: "Business",
  make: "Mercedes",
  model: "Classe E",
  year: null,
  color: "",
  seats: null,
  photos: [],
  isPrimary: false,
  rates: NO_RATES,
  ...p,
});

describe("grille tarifaire par véhicule", () => {
  it("lit la forme stockée et la forme du formulaire", () => {
    const stored = readVehicleRates({ hour: 80, day: 600, cdg: 70 });
    expect(stored).toEqual({ hour: 80, day: 600, airport: { cdg: 70 } });
    const posted = readVehicleRates({ hour: 80, day: 600, airport: { ory: 55, lbg: 0 } });
    expect(posted).toEqual({ hour: 80, day: 600, airport: { ory: 55 } });
  });

  it("n'invente aucun prix : illisible ou absent = non communiqué", () => {
    expect(readVehicleRates(null)).toEqual(NO_RATES);
    expect(readVehicleRates({ hour: "abc", cdg: -5 })).toEqual(NO_RATES);
    expect(hasVehicleRates(readVehicleRates({}))).toBe(false);
  });

  it("écrit seulement ce qui est annoncé", () => {
    expect(vehicleRatesToRow({ hour: 80, day: 0, airport: { cdg: 70 } })).toEqual({
      hour: 80,
      cdg: 70,
    });
  });

  it("sanitizeVehicles porte la grille de chaque véhicule", () => {
    const [v] = sanitizeVehicles([
      { make: "Mercedes", model: "Classe V", rates: { hour: 95, day: 750, airport: { cdg: 110 } } },
    ]);
    expect(v.rates).toEqual({ hour: 95, day: 750, airport: { cdg: 110 } });
  });

  it("le « à partir de » de la fiche est le MINIMUM, poste par poste", () => {
    const min = minimumRates([
      { rates: { hour: 80, day: 600, airport: { cdg: 70 } } },
      { rates: { hour: 95, day: 0, airport: { cdg: 110, ory: 90 } } },
    ]);
    expect(min).toEqual({ hour: 80, day: 600, airport: { cdg: 70, ory: 90 } });
  });

  it("dit si les véhicules n'ont pas la même grille", () => {
    const a = { rates: { hour: 80, day: 600, airport: {} } };
    expect(ratesDiffer([a, { ...a }])).toBe(false);
    expect(ratesDiffer([a, { rates: { hour: 95, day: 600, airport: {} } }])).toBe(true);
  });
});

describe("recherche transfert : le prix du véhicule de la classe choisie", () => {
  const driver = {
    categories: ["Business", "Van"],
    pricePerHour: 80,
    pricePerDay: 600,
    airportFlatRates: { cdg: 70 },
    car: { make: "Mercedes", model: "Classe E" },
    vehicles: [
      vehicle({ isPrimary: true, rates: { hour: 80, day: 600, airport: { cdg: 70 } } }),
      vehicle({
        category: "Van",
        model: "Classe V",
        rates: { hour: 95, day: 750, airport: { cdg: 110 } },
      }),
    ],
  };

  it("un chauffeur berline + van paraît dans les deux classes", () => {
    expect(driverHasTransferVehicle(driver, "business")).toBe(true);
    expect(driverHasTransferVehicle(driver, "van")).toBe(true);
  });

  it("la classe Van affiche le prix et le modèle du van", () => {
    const van = driverForTransferClass(driver, "van");
    expect(van.pricePerHour).toBe(95);
    expect(van.airportFlatRates).toEqual({ cdg: 110 });
    expect(van.car.model).toBe("Classe V");
    const berline = driverForTransferClass(driver, "business");
    expect(berline.airportFlatRates).toEqual({ cdg: 70 });
  });

  it("sans grille dans la classe, garde les tarifs de la fiche", () => {
    const old = { ...driver, vehicles: driver.vehicles.map((v) => ({ ...v, rates: NO_RATES })) };
    expect(driverForTransferClass(old, "van")).toBe(old);
  });
});
