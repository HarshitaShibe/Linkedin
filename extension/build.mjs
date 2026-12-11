// Builds the extension for the web app at a production address, ready for a store.
//
//   node extension/build.mjs --origin https://postshelf.vercel.app
//   node extension/build.mjs --origin https://postshelf.vercel.app --keep-key
//
// Writes extension/dist/postshelf-<version>/ (load it unpacked to try it) and
// extension/dist/postshelf-<version>.zip (upload it to the Edge Add-ons or Chrome Web Store).
// The build talks only to that origin: localhost is removed from the manifest and config.
// The dev "key" is removed too, so each store gives the extension its own ID; --keep-key keeps
// it (the ID stays the dev ID) for trying the build unpacked before a store ID exists.
// The source folder isn't changed, so local development keeps working.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateRawSync } from "node:zlib";

const fail = (message) => {
  console.error(message);
  process.exit(1);
};
const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const raw = arg("--origin");
if (!raw) fail("Pass the web app's address: --origin https://<your-app>.vercel.app");
let url;
try {
  url = new URL(raw);
} catch {
  fail(`--origin must be a plain https origin like https://postshelf.vercel.app (got ${raw})`);
}
if (url.protocol !== "https:" || url.pathname !== "/" || url.search || url.hash || url.username || url.port) {
  fail(`--origin must be a plain https origin like https://postshelf.vercel.app (got ${raw})`);
}
const origin = url.origin;
const keepKey = args.includes("--keep-key");

const manifest = JSON.parse(readFileSync(path.join(here, "manifest.json"), "utf8"));
const name = `postshelf-${manifest.version}`;
const dist = path.join(here, "dist");
const out = path.join(dist, name);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(path.join(here, "icons"), path.join(out, "icons"), { recursive: true });
cpSync(path.join(here, "src"), path.join(out, "src"), { recursive: true });

// Manifest: only the production origin.
if (!keepKey) delete manifest.key;
manifest.host_permissions = [`${origin}/*`];
manifest.externally_connectable = { matches: [`${origin}/*`] };
writeFileSync(path.join(out, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

// Config: only the production origin.
const configPath = path.join(out, "src", "config.js");
let config = readFileSync(configPath, "utf8");
const replaceOnce = (pattern, value, what) => {
  if (!pattern.test(config)) fail(`Couldn't find ${what} in src/config.js`);
  config = config.replace(pattern, value);
};
replaceOnce(/export const ALLOWED_ORIGINS = \[[^\]]*\];/, `export const ALLOWED_ORIGINS = [${JSON.stringify(origin)}];`, "ALLOWED_ORIGINS");
replaceOnce(/export const DEFAULT_APP_ORIGIN = "[^"]*";/, `export const DEFAULT_APP_ORIGIN = ${JSON.stringify(origin)};`, "DEFAULT_APP_ORIGIN");
writeFileSync(configPath, config);

// Every file in the build, relative to its root.
const files = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir).sort()) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full);
    else files.push(path.relative(out, full).split(path.sep).join("/"));
  }
};
walk(out);

// Nothing may still point at a local address.
for (const f of files.filter((f) => /\.(js|json|html|css)$/.test(f))) {
  if (/localhost|127\.0\.0\.1/.test(readFileSync(path.join(out, f), "utf8"))) fail(`${f} still mentions a local address`);
}

// A plain zip (deflate), the format both stores accept.
const local = [];
const central = [];
let offset = 0;
for (const f of files) {
  const data = readFileSync(path.join(out, f));
  const packed = deflateRawSync(data, { level: 9 });
  const nameBuf = Buffer.from(f, "utf8");
  const crc = crc32(data) >>> 0;
  const head = Buffer.alloc(30);
  head.writeUInt32LE(0x04034b50, 0);
  head.writeUInt16LE(20, 4); // version needed
  head.writeUInt16LE(0x0800, 6); // UTF-8 names
  head.writeUInt16LE(8, 8); // deflate
  head.writeUInt32LE(0x00210000, 10); // 1980-01-01 00:00, so builds are reproducible
  head.writeUInt32LE(crc, 14);
  head.writeUInt32LE(packed.length, 18);
  head.writeUInt32LE(data.length, 22);
  head.writeUInt16LE(nameBuf.length, 26);
  local.push(head, nameBuf, packed);
  const entry = Buffer.alloc(46);
  entry.writeUInt32LE(0x02014b50, 0);
  entry.writeUInt16LE(20, 4);
  entry.writeUInt16LE(20, 6);
  entry.writeUInt16LE(0x0800, 8);
  entry.writeUInt16LE(8, 10);
  entry.writeUInt32LE(0x00210000, 12);
  entry.writeUInt32LE(crc, 16);
  entry.writeUInt32LE(packed.length, 20);
  entry.writeUInt32LE(data.length, 24);
  entry.writeUInt16LE(nameBuf.length, 28);
  entry.writeUInt32LE(offset, 42);
  central.push(entry, nameBuf);
  offset += head.length + nameBuf.length + packed.length;
}
const centralSize = central.reduce((n, b) => n + b.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(centralSize, 12);
end.writeUInt32LE(offset, 16);
const zipPath = path.join(dist, `${name}.zip`);
writeFileSync(zipPath, Buffer.concat([...local, ...central, end]));

console.log(`Built for ${origin}${keepKey ? " (dev key kept: ID hgmnbcinbnelkpfdpckjbmmckgcflgmh)" : ""}`);
console.log(`  unpacked: ${path.relative(process.cwd(), out)}`);
console.log(`  zip:      ${path.relative(process.cwd(), zipPath)} (${files.length} files)`);
