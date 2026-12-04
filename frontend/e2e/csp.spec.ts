import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { LEARNER, adminSignIn, newPerson, signIn } from "./people";
import { gotoReady } from "./ready";

/**
 * The enforced Content Security Policy must not break any page. Only meaningful against the built site
 * (E2E_PRODUCTION=1); the dev server only reports.
 */
test.skip(process.env["E2E_PRODUCTION"] !== "1", "needs the production build");

async function watch(page: Page): Promise<string[]> {
  const found: string[] = [];
  await page.exposeFunction("__cspViolation", (text: string) => found.push(text));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      const report = (window as unknown as { __cspViolation: (t: string) => void }).__cspViolation;
      report(`${e.violatedDirective} blocked ${e.blockedURI} on ${location.pathname}`);
    });
  });
  return found;
}

test("the policy is enforced and carries a fresh nonce each time", async ({ request }) => {
  const nonces = new Set<string>();
  for (let i = 0; i < 2; i += 1) {
    const csp = (await request.get("/")).headers()["content-security-policy"] ?? "";
    expect(csp).toContain("script-src 'self' 'nonce-");
    nonces.add(/'nonce-([^']+)'/.exec(csp)?.[1] ?? "");
  }
  expect(nonces.size).toBe(2);
});

test("public, learner and staff pages run without violations", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const found = await watch(page);
  for (const path of ["/", "/courses", "/internships", "/portfolio", "/contact", "/register"]) {
    await gotoReady(page, path);
  }
  await signIn(page, LEARNER);
  await gotoReady(page, "/courses/introduction-to-computers");
  const enrol = page.getByRole("button", { name: "Enrol for free" });
  const start = page.getByRole("link", { name: /Start learning|Continue/ });
  // The button or the link appears once the learner's enrolment has loaded.
  await expect(enrol.or(start).first()).toBeVisible();
  if (await enrol.isVisible()) await enrol.click();
  await start.click();
  // Pressing play loads the YouTube frame, the one third party the policy allows.
  const play = page.getByRole("button", { name: /Play/i }).first();
  if (await play.isVisible().catch(() => false)) await play.click();
  await page.waitForTimeout(1_000);
  await gotoReady(page, "/account");
  await gotoReady(page, "/account/internships");
  expect(found).toEqual([]);

  const admin = await newPerson(browser);
  const staffFound = await watch(admin);
  await adminSignIn(admin);
  for (const path of ["/admin", "/admin/courses", "/admin/internships", "/admin/settings"]) {
    await admin.goto(path);
    await expect(admin.getByRole("heading", { level: 1 })).toBeVisible();
  }
  expect(staffFound).toEqual([]);
});
