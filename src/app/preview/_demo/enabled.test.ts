import { afterEach, describe, expect, it, vi } from "vitest";
import { previewsEnabled } from "./enabled";

describe("previewsEnabled", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is on in development and test", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("EIE_PREVIEWS", "");
    expect(previewsEnabled()).toBe(true);
  });

  it("is off in a production build unless EIE_PREVIEWS=1", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("EIE_PREVIEWS", "");
    expect(previewsEnabled()).toBe(false);
    vi.stubEnv("EIE_PREVIEWS", "true");
    expect(previewsEnabled()).toBe(false);
    vi.stubEnv("EIE_PREVIEWS", "1");
    expect(previewsEnabled()).toBe(true);
  });
});
