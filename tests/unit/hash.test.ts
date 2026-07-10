import { describe, expect, it } from "vitest";

import { canonicalJson, contentHash } from "@/lib/hash";

describe("canonicalJson", () => {
  it("sorts object keys recursively", () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe(
      '{"a":{"c":3,"d":2},"b":1}',
    );
  });

  it("preserves array order", () => {
    expect(canonicalJson([2, 1, { b: 1, a: 2 }])).toBe('[2,1,{"a":2,"b":1}]');
  });
});

describe("contentHash", () => {
  it("is identical for semantically equal objects with different key order", () => {
    expect(contentHash({ x: 1, y: [1, 2] })).toBe(
      contentHash({ y: [1, 2], x: 1 }),
    );
  });

  it("differs when values change", () => {
    expect(contentHash({ x: 1 })).not.toBe(contentHash({ x: 2 }));
  });
});
