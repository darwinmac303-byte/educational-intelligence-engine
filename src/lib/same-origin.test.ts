import { describe, expect, it } from "vitest";
import { isCrossSiteWrite } from "./same-origin";

describe("isCrossSiteWrite", () => {
  it("never blocks safe methods", () => {
    expect(isCrossSiteWrite("GET", "eie.test", "https://evil.example", null)).toBe(false);
  });
  it("allows same-origin writes", () => {
    expect(isCrossSiteWrite("POST", "eie.test", "https://eie.test", null)).toBe(false);
    expect(isCrossSiteWrite("POST", "localhost:3000", "http://localhost:3000", null)).toBe(false);
  });
  it("blocks cross-site writes by Origin or Referer", () => {
    expect(isCrossSiteWrite("POST", "eie.test", "https://evil.example", null)).toBe(true);
    expect(isCrossSiteWrite("PUT", "eie.test", null, "https://evil.example/x")).toBe(true);
    expect(isCrossSiteWrite("POST", "eie.test", "https://eie.test.evil.example", null)).toBe(true);
  });
  it("blocks opaque and malformed origins", () => {
    expect(isCrossSiteWrite("POST", "eie.test", "null", null)).toBe(true);
    expect(isCrossSiteWrite("POST", "eie.test", "not a url", null)).toBe(true);
  });
  it("allows header-less clients", () => {
    expect(isCrossSiteWrite("POST", "eie.test", null, null)).toBe(false);
  });
});
