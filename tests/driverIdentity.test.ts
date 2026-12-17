import { describe, expect, it } from "vitest";
import {
  ageFromBirthDate,
  birthDateBounds,
  cleanName,
  formatBirthDate,
  isValidBirthDate,
  isValidName,
  parseBirthDate,
} from "@/lib/driverIdentity";

const NOW = new Date(2026, 11, 17); // 17/12/2026

describe("driverIdentity", () => {
  it("borne la date de naissance entre 18 et 90 ans, au jour près", () => {
    expect(birthDateBounds(NOW)).toEqual({ min: "1936-12-17", max: "2008-12-17" });
    expect(isValidBirthDate("1985-03-14", NOW)).toBe(true);
    expect(isValidBirthDate("2008-12-17", NOW)).toBe(true); // 18 ans aujourd'hui
    expect(isValidBirthDate("2008-12-18", NOW)).toBe(false); // 18 ans demain
    expect(isValidBirthDate("1935-01-01", NOW)).toBe(false);
  });

  it("refuse une date qui n'existe pas ou mal formée", () => {
    expect(parseBirthDate("1985-02-31")).toBeNull();
    expect(parseBirthDate("14/03/1985")).toBeNull();
    expect(isValidBirthDate(undefined, NOW)).toBe(false);
  });

  it("calcule l'âge exact, anniversaire compris", () => {
    expect(ageFromBirthDate("1985-03-14", NOW)).toBe(41);
    expect(ageFromBirthDate("1985-12-18", NOW)).toBe(40);
    expect(ageFromBirthDate("1985-12-17", NOW)).toBe(41);
  });

  it("affiche à la française", () => {
    expect(formatBirthDate("1985-03-04")).toBe("04/03/1985");
    expect(formatBirthDate("n'importe quoi")).toBe("");
  });

  it("nettoie et exige un nom", () => {
    expect(cleanName("  Jean   <b>Dupont ")).toBe("Jean bDupont");
    expect(isValidName("   ")).toBe(false);
    expect(isValidName("Li")).toBe(true);
    expect(cleanName("x".repeat(80))).toHaveLength(60);
  });
});
