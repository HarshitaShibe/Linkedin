// Regenerate src/lib/types/database.ts from the local Supabase DB.
// Writes only if generation succeeds, so a stopped stack can't wipe the file.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = path.resolve(root, "web", "src", "lib", "types", "database.ts");
let types;
try {
  types = execFileSync("npx", ["--yes", "supabase", "gen", "types", "typescript", "--local"], {
    cwd: root,
    encoding: "utf8",
    shell: process.platform === "win32",
    stdio: ["ignore", "pipe", "inherit"],
  });
} catch {
  console.error("Type generation failed — is `npx supabase start` running? database.ts left unchanged.");
  process.exit(1);
}
if (!types.includes("export type Database")) {
  console.error("Unexpected output from supabase gen types; database.ts left unchanged.");
  process.exit(1);
}
writeFileSync(out, types);
console.log(`Wrote ${path.relative(root, out)}`);
