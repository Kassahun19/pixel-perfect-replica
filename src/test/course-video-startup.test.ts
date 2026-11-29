import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.doUnmock("node:crypto");
  vi.resetModules();
});

describe("course video server startup", () => {
  it("does not generate a random signing key while the module is loading", async () => {
    vi.resetModules();
    const actual = await vi.importActual<typeof import("node:crypto")>("node:crypto");
    const randomBytes = vi.fn(() => {
      throw new Error("Random values are not allowed during global startup");
    });

    vi.doMock("node:crypto", () => ({
      ...actual,
      default: { ...actual, randomBytes },
      randomBytes,
    }));

    await expect(import("@/lib/course-videos/store.server")).resolves.toBeDefined();
    expect(randomBytes).not.toHaveBeenCalled();
  });
});
