import { describe, it, expect } from "vitest";
import { NO_RATES, vehicleListings, type PublicVehicle } from "@/lib/vehicles";
import type { VehicleCategory } from "@/lib/types";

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

const driver = (vehicles: PublicVehicle[]) => ({
  id: "jean-d",
  vehicles,
  categories: [...new Set(vehicles.map((v) => v.category))] as VehicleCategory[],
  pricePerHour: 60,
  pricePerDay: 450,
  airportFlatRates: {},
  car: { make: "Mercedes", model: "Classe E", year: 2022, color: "Noir", photos: [] },
});

describe("une carte d'annuaire par véhicule", () => {
  it("garde une seule carte pour un chauffeur à un véhicule", () => {
    const d = driver([vehicle({ isPrimary: true })]);
    const out = vehicleListings(d);
    expect(out).toHaveLength(1);
    expect(out[0].driver).toBe(d);
  });

  it("produit une carte par véhicule, le principal en tête", () => {
    const d = driver([
      vehicle({ category: "Van", make: "Mercedes", model: "Classe V", rates: { hour: 90, day: 700, airport: { cdg: 120 } } }),
      vehicle({ isPrimary: true, rates: { hour: 60, day: 450, airport: {} } }),
    ]);
    const out = vehicleListings(d);
    expect(out.map((l) => l.driver.car.model)).toEqual(["Classe E", "Classe V"]);
    const van = out[1].driver;
    expect(van.id).toBe("jean-d"); // même fiche
    expect(van.categories).toEqual(["Van"]);
    expect(van.vehicles).toHaveLength(1); // plus de « +N »
    expect(van.pricePerHour).toBe(90);
    expect(van.pricePerDay).toBe(700);
    expect(van.airportFlatRates).toEqual({ cdg: 120 });
    expect(new Set(out.map((l) => l.key)).size).toBe(2);
  });

  it("un véhicule sans grille garde les tarifs de la fiche", () => {
    const d = driver([vehicle({ isPrimary: true }), vehicle({ category: "Van" })]);
    const van = vehicleListings(d)[1].driver;
    expect(van.pricePerHour).toBe(60);
    expect(van.pricePerDay).toBe(450);
  });
});
