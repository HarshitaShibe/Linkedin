import { afterEach, describe, expect, it, vi } from "vitest";
import { NETWORK_ERROR, OFFLINE_ERROR, safeAction } from "./safe-action";

afterEach(() => vi.unstubAllGlobals());

describe("safeAction", () => {
  it("passes results and arguments through untouched", async () => {
    const fn = vi.fn(async (a: number, b: string) => ({ ok: true as const, data: `${a}${b}` }));
    expect(await safeAction(fn)(1, "x")).toEqual({ ok: true, data: "1x" });
    expect(fn).toHaveBeenCalledWith(1, "x");
  });

  it("turns a failed request into an ordinary error result", async () => {
    const res = await safeAction(async () => {
      throw new TypeError("Failed to fetch");
    })();
    expect(res).toEqual({ ok: false, error: NETWORK_ERROR, code: "server" });
  });

  it("says so when the browser is offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const res = await safeAction(async () => Promise.reject(new TypeError("Failed to fetch")))();
    expect(res).toMatchObject({ ok: false, error: OFFLINE_ERROR });
  });

  it("lets Next.js redirects and not-found errors through", async () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/login;307;" });
    await expect(safeAction(async () => Promise.reject(redirect))()).rejects.toBe(redirect);
  });
});
