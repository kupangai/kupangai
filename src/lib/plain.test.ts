import { describe, it, expect } from "vitest";
import { toPlain } from "./plain";

describe("toPlain", () => {
  it("returns a structured-cloneable copy of a Proxy", () => {
    const proxy = new Proxy({ a: 1, nested: { b: [1, 2] } }, {});
    expect(() => structuredClone(proxy)).toThrow();
    const plain = toPlain(proxy);
    expect(structuredClone(plain)).toEqual({ a: 1, nested: { b: [1, 2] } });
  });

  it("passes undefined through", () => {
    expect(toPlain(undefined)).toBeUndefined();
  });
});
