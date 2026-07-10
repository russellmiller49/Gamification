import { describe, expect, it } from "vitest";

import {
  frameAncestorsValue,
  parseAllowedOrigins,
} from "@/modules/games/embed";

describe("parseAllowedOrigins", () => {
  it("parses one origin per line and tolerates commas and blanks", () => {
    const result = parseAllowedOrigins(
      "https://school.example.com\n\n https://lms.example.org , http://localhost:8080\n",
    );
    expect(result).toEqual({
      ok: true,
      origins: [
        "https://school.example.com",
        "https://lms.example.org",
        "http://localhost:8080",
      ],
    });
  });

  it("returns an empty list for empty input", () => {
    expect(parseAllowedOrigins("")).toEqual({ ok: true, origins: [] });
    expect(parseAllowedOrigins("  \n \n")).toEqual({ ok: true, origins: [] });
  });

  it("normalizes case and deduplicates", () => {
    const result = parseAllowedOrigins(
      "https://School.Example.com\nhttps://school.example.com",
    );
    expect(result).toEqual({
      ok: true,
      origins: ["https://school.example.com"],
    });
  });

  it("drops default ports during normalization", () => {
    const result = parseAllowedOrigins("https://example.com:443");
    expect(result).toEqual({ ok: true, origins: ["https://example.com"] });
  });

  it("rejects entries that are not URLs", () => {
    const result = parseAllowedOrigins("school.example.com");
    expect(result.ok).toBe(false);
  });

  it("rejects non-http(s) schemes", () => {
    expect(parseAllowedOrigins("ftp://example.com").ok).toBe(false);
    expect(parseAllowedOrigins("javascript:alert(1)").ok).toBe(false);
  });

  it("rejects origins with paths, queries, or credentials", () => {
    expect(parseAllowedOrigins("https://example.com/lms").ok).toBe(false);
    expect(parseAllowedOrigins("https://example.com?x=1").ok).toBe(false);
    expect(parseAllowedOrigins("https://user:pw@example.com").ok).toBe(false);
  });

  it("accepts a trailing slash (it is the bare origin)", () => {
    expect(parseAllowedOrigins("https://example.com/")).toEqual({
      ok: true,
      origins: ["https://example.com"],
    });
  });

  it("caps the list size", () => {
    const many = Array.from(
      { length: 21 },
      (_, i) => `https://site${i}.example.com`,
    ).join("\n");
    expect(parseAllowedOrigins(many).ok).toBe(false);
  });
});

describe("frameAncestorsValue", () => {
  it("returns null for an empty list (embed anywhere)", () => {
    expect(frameAncestorsValue([])).toBeNull();
  });

  it("builds a frame-ancestors directive including 'self'", () => {
    expect(
      frameAncestorsValue(["https://a.example.com", "https://b.example.org"]),
    ).toBe("frame-ancestors 'self' https://a.example.com https://b.example.org");
  });
});
