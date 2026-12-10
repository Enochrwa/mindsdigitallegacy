import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// `wrangler deploy` (npm run deploy:cloudflare) publishes to the Worker named in wrangler.jsonc. A wrong name silently
// creates a second Worker instead of updating the real one, so the name is pinned here (docs/12-deployment.md, section 13).
describe("wrangler.jsonc", () => {
  it("deploys to the mindsdigitallegacy Worker", () => {
    const file = resolve(process.cwd(), "wrangler.jsonc"); // tests run from frontend/
    const json = readFileSync(file, "utf8").replace(/^\s*\/\/.*$/gm, "");
    expect(JSON.parse(json)).toMatchObject({ name: "mindsdigitallegacy" });
  });
});
