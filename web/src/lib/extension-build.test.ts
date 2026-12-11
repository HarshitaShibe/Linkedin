// @vitest-environment node
import { describe, expect, it } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { inflateRawSync } from "node:zlib";

// The store build of the extension (extension/build.mjs).
const ROOT = path.resolve(__dirname, "../../../extension");
const build = (...args: string[]) => spawnSync(process.execPath, [path.join(ROOT, "build.mjs"), ...args], { encoding: "utf8" });

/** The files in a zip written by build.mjs (deflate only, no extras). */
function unzip(file: string): Map<string, string> {
  const buf = readFileSync(file);
  const files = new Map<string, string>();
  let at = 0;
  while (buf.readUInt32LE(at) === 0x04034b50) {
    const size = buf.readUInt32LE(at + 18);
    const nameLen = buf.readUInt16LE(at + 26);
    const name = buf.toString("utf8", at + 30, at + 30 + nameLen);
    const start = at + 30 + nameLen;
    files.set(name, inflateRawSync(buf.subarray(start, start + size)).toString("utf8"));
    at = start + size;
  }
  return files;
}

describe("extension store build", () => {
  it("talks only to the given origin, drops the dev key and makes a valid zip", () => {
    const out = execFileSync(process.execPath, [path.join(ROOT, "build.mjs"), "--origin", "https://postshelf-test.vercel.app"], { encoding: "utf8" });
    expect(out).toContain("Built for https://postshelf-test.vercel.app");
    const version = JSON.parse(readFileSync(path.join(ROOT, "manifest.json"), "utf8")).version;
    const files = unzip(path.join(ROOT, "dist", `postshelf-${version}.zip`));
    const manifest = JSON.parse(files.get("manifest.json")!);
    expect(manifest.key).toBeUndefined();
    expect(manifest.host_permissions).toEqual(["https://postshelf-test.vercel.app/*"]);
    expect(manifest.externally_connectable).toEqual({ matches: ["https://postshelf-test.vercel.app/*"] });
    expect(files.get("src/config.js")).toContain('export const ALLOWED_ORIGINS = ["https://postshelf-test.vercel.app"];');
    expect(files.get("src/config.js")).toContain('export const DEFAULT_APP_ORIGIN = "https://postshelf-test.vercel.app";');
    for (const [name, text] of files) if (/\.(js|json|html|css)$/.test(name)) expect(text, name).not.toMatch(/localhost|127\.0\.0\.1/);
    expect([...files.keys()]).toContain("src/background.js");
    expect([...files.keys()].some((f) => f.endsWith("README.md"))).toBe(false);
    // The source folder is untouched, so development keeps working.
    expect(readFileSync(path.join(ROOT, "src", "config.js"), "utf8")).toContain("http://localhost:3000");
  });

  it("keeps the dev key only when asked", () => {
    build("--origin", "https://postshelf-test.vercel.app", "--keep-key");
    const version = JSON.parse(readFileSync(path.join(ROOT, "manifest.json"), "utf8")).version;
    expect(JSON.parse(readFileSync(path.join(ROOT, "dist", `postshelf-${version}`, "manifest.json"), "utf8")).key).toBeTruthy();
  });

  it("refuses anything but a plain https origin", () => {
    for (const origin of ["http://localhost:3000", "https://x.vercel.app/path", "https://x.vercel.app:8443", "not a url"]) {
      const r = build("--origin", origin);
      expect(r.status, origin).not.toBe(0);
    }
    expect(build().status).not.toBe(0);
  });
});
