/**
 * Prints a CycloneDX 1.5 bill of materials for the website from bun.lock. Written here because `npm sbom`
 * cannot read bun.lock and the job should not need another tool for forty lines of work.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** bun.lock is JSON with trailing commas. */
export function componentsFromLock(text) {
  const lock = JSON.parse(text.replace(/,(\s*[}\]])/g, "$1"));
  const seen = new Map();
  for (const entry of Object.values(lock.packages ?? {})) {
    const id = entry[0];
    const at = id.lastIndexOf("@");
    const name = id.slice(0, at);
    const version = id.slice(at + 1);
    const integrity = entry.find((part) => typeof part === "string" && part.startsWith("sha512-"));
    // Workspace and file entries have no checksum and are our own code.
    if (at <= 0 || integrity === undefined) continue;
    const purl = `pkg:npm/${name.replace(/^@/, "%40")}@${version}`;
    seen.set(purl, {
      type: "library",
      "bom-ref": purl,
      name,
      version,
      purl,
      hashes: [
        { alg: "SHA-512", content: Buffer.from(integrity.slice(7), "base64").toString("hex") },
      ],
    });
  }
  return [...seen.values()].sort((a, b) => a.purl.localeCompare(b.purl));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL("../", import.meta.url);
  const pkg = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
  const bom = {
    bomFormat: "CycloneDX",
    specVersion: "1.5",
    version: 1,
    metadata: {
      timestamp: new Date().toISOString(),
      component: { type: "application", name: pkg.name },
    },
    components: componentsFromLock(readFileSync(new URL("bun.lock", root), "utf8")),
  };
  process.stdout.write(`${JSON.stringify(bom, null, 2)}\n`);
}
