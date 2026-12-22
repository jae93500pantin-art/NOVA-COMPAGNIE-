import { describe, it, expect } from "vitest";
import {
  MAX_VEHICLES,
  MAX_VEHICLE_PHOTOS,
  moveItem,
  primaryFirst,
  primaryVehicle,
  sanitizeVehicles,
  vehicleCategories,
  withSinglePrimary,
} from "@/lib/vehicles";

const NOW = new Date("2026-11-26T12:00:00Z");
const UUID = "0b7c6f1e-2a3d-4c5b-9e8f-1a2b3c4d5e6f";

describe("sanitizeVehicles", () => {
  it("rend une liste vide pour une entrée qui n'est pas un tableau", () => {
    expect(sanitizeVehicles(null, NOW)).toEqual([]);
    expect(sanitizeVehicles({ make: "X" }, NOW)).toEqual([]);
  });

  it("ignore une ligne sans marque ni modèle", () => {
    const out = sanitizeVehicles([{ make: "", model: "" }, { make: "Mercedes" }], NOW);
    expect(out).toHaveLength(1);
    expect(out[0].make).toBe("Mercedes");
  });

  it(`plafonne à ${MAX_VEHICLES} véhicules`, () => {
    const raw = Array.from({ length: MAX_VEHICLES + 3 }, (_, i) => ({ make: `M${i}` }));
    expect(sanitizeVehicles(raw, NOW)).toHaveLength(MAX_VEHICLES);
  });

  it("garde exactement un principal : le premier marqué", () => {
    const out = sanitizeVehicles(
      [
        { make: "A" },
        { make: "B", isPrimary: true },
        { make: "C", isPrimary: true },
      ],
      NOW
    );
    expect(out.map((v) => v.isPrimary)).toEqual([false, true, false]);
  });

  it("désigne le premier comme principal quand aucun ne l'est", () => {
    const out = sanitizeVehicles([{ make: "A" }, { make: "B" }], NOW);
    expect(out.map((v) => v.isPrimary)).toEqual([true, false]);
  });

  it("ramène une gamme inconnue à Business", () => {
    expect(sanitizeVehicles([{ make: "A", category: "Jet" }], NOW)[0].category).toBe("Business");
    expect(sanitizeVehicles([{ make: "A", category: "Van" }], NOW)[0].category).toBe("Van");
  });

  it("n'invente ni année ni places hors bornes : null", () => {
    const [v] = sanitizeVehicles([{ make: "A", year: 1890, seats: 40 }], NOW);
    expect(v.year).toBeNull();
    expect(v.seats).toBeNull();
    const [w] = sanitizeVehicles([{ make: "A", year: 2027, seats: 7 }], NOW);
    expect(w.year).toBe(2027);
    expect(w.seats).toBe(7);
    expect(sanitizeVehicles([{ make: "A", year: 2028 }], NOW)[0].year).toBeNull();
  });

  it("met la plaque en majuscules et la tronque", () => {
    const [v] = sanitizeVehicles([{ make: "A", plate: "ab-123-cd" }], NOW);
    expect(v.plate).toBe("AB-123-CD");
  });

  it(`plafonne les photos à ${MAX_VEHICLE_PHOTOS} et écarte ce qui n'est pas une chaîne`, () => {
    const photos = [...Array.from({ length: MAX_VEHICLE_PHOTOS + 2 }, (_, i) => `p${i}`), 42];
    const [v] = sanitizeVehicles([{ make: "A", photos }], NOW);
    expect(v.photos).toHaveLength(MAX_VEHICLE_PHOTOS);
    expect(v.photos.every((p) => typeof p === "string")).toBe(true);
  });

  it("retire un id qui n'est pas un uuid, et un id en double", () => {
    const out = sanitizeVehicles(
      [
        { make: "A", id: "../autre" },
        { make: "B", id: UUID },
        { make: "C", id: UUID },
      ],
      NOW
    );
    expect(out[0].id).toBeUndefined();
    expect(out[1].id).toBe(UUID);
    expect(out[2].id).toBeUndefined();
  });
});

describe("principal et gammes", () => {
  const fleet = withSinglePrimary([
    { category: "Business" as const, isPrimary: false },
    { category: "Van" as const, isPrimary: true },
    { category: "Business" as const, isPrimary: false },
  ]);

  it("met le principal en tête", () => {
    expect(primaryFirst(fleet)[0].category).toBe("Van");
    expect(primaryVehicle(fleet)?.category).toBe("Van");
  });

  it("l'union des gammes, principal d'abord, sans doublon", () => {
    expect(vehicleCategories(fleet)).toEqual(["Van", "Business"]);
  });

  it("une liste vide reste vide", () => {
    expect(withSinglePrimary([])).toEqual([]);
    expect(primaryFirst([])).toEqual([]);
    expect(primaryVehicle([])).toBeUndefined();
  });
});

describe("moveItem (ordre des photos)", () => {
  const list = ["a", "b", "c", "d"];

  it("avance et recule un élément", () => {
    expect(moveItem(list, 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(moveItem(list, 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(list, 1, 2)).toEqual(["a", "c", "b", "d"]);
  });

  it("ne modifie pas la liste d'origine", () => {
    moveItem(list, 0, 3);
    expect(list).toEqual(["a", "b", "c", "d"]);
  });

  it("ignore un indice hors bornes ou non entier, sans perdre ni doubler", () => {
    expect(moveItem(list, -1, 2)).toEqual(list);
    expect(moveItem(list, 0, 4)).toEqual(list);
    expect(moveItem(list, 0.5, 1)).toEqual(list);
    expect(moveItem([], 0, 0)).toEqual([]);
  });
});
