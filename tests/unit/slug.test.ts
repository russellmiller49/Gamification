import { describe, expect, it } from "vitest";

import { randomSlugSuffix, slugify, withSuffix } from "@/lib/slug";

describe("slugify", () => {
  it("lowercases and hyphenates", () => {
    expect(slugify("Airway Anatomy Quest")).toBe("airway-anatomy-quest");
  });

  it("strips punctuation and collapses separators", () => {
    expect(slugify("Math!  --  Level: 2 (beta)")).toBe("math-level-2-beta");
  });

  it("strips diacritics", () => {
    expect(slugify("Éducation générale")).toBe("education-generale");
  });

  it("falls back for fully non-latin titles", () => {
    expect(slugify("数学の冒険")).toBe("game");
  });

  it("caps length at 60 characters without trailing hyphen", () => {
    const slug = slugify(`${"word ".repeat(30)}end`);
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("suffixes", () => {
  it("appends a 4-character suffix", () => {
    expect(withSuffix("my-game")).toMatch(/^my-game-[a-z2-9]{4}$/);
  });

  it("generates suffixes from the unambiguous alphabet", () => {
    for (let i = 0; i < 50; i += 1) {
      expect(randomSlugSuffix()).toMatch(/^[abcdefghjkmnpqrstuvwxyz23456789]{4}$/);
    }
  });
});
