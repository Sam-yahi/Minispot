import { describe, expect, it } from "vitest";
import { isValidSlug, slugCandidates, slugify } from "./slug";

describe("slugify", () => {
  it.each([
    ["Garderie des Lilas", "garderie-des-lilas"],
    ["Garderie Les Petits Érables!", "garderie-les-petits-erables"],
    ["  CPE   Ça Bouge  ", "cpe-ca-bouge"],
    ["L'Île aux Enfants", "l-ile-aux-enfants"],
    ["!!!", ""],
  ])("%s → %s", (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  it("never exceeds 60 characters and never ends with a hyphen", () => {
    const slug = slugify("a".repeat(59) + " b c d e");
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("slugCandidates", () => {
  it("adds -2, -3 … after the base", () => {
    expect(slugCandidates("Garderie du Parc", 3)).toEqual([
      "garderie-du-parc",
      "garderie-du-parc-2",
      "garderie-du-parc-3",
    ]);
  });

  it("prefixes reserved or too-short names", () => {
    expect(slugCandidates("Admin", 1)).toEqual(["garderie-admin"]);
    expect(slugCandidates("AB", 1)).toEqual(["garderie-ab"]);
  });

  it("only produces valid slugs", () => {
    for (const name of ["Garderie des Lilas", "x".repeat(80), "Login", "Été"]) {
      for (const slug of slugCandidates(name, 5)) expect(isValidSlug(slug)).toBe(true);
    }
  });
});
