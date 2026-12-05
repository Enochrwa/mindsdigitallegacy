import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { fillAboutYouAndConsent, gotoReady } from "./ready";
import { DEV_ADMIN, totpNow } from "./totp";

/** People and helpers for the journey tests. Everything here exists only in the in-memory dev API. */
export const API = "http://127.0.0.1:4000";
const MAILBOX = "http://127.0.0.1:4001";
export const PASSWORD = "correct horse battery";
export const LEARNER = "learner@example.rw";

export const unique = (prefix: string): string =>
  `${prefix}${String(Date.now() % 100_000_000)}${String(Math.floor(Math.random() * 100))}`;

/** A fresh browser profile, so two people never share cookies. */
export async function newPerson(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
  return context.newPage();
}

export async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await gotoReady(page, "/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/account/);
}

/** An authenticator code works only once, so wait for the next 30 second window if this one is used up. */
export async function adminSignIn(page: Page): Promise<void> {
  await signIn(page, DEV_ADMIN.email, DEV_ADMIN.password);
  await gotoReady(page, "/admin");
  const heading = page.getByRole("heading", { name: "Confirm it is you" });
  await expect(heading).toBeVisible();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.getByLabel("Code").fill(totpNow(DEV_ADMIN.totpSecret));
    await page.getByRole("button", { name: "Verify" }).click();
    try {
      await expect(heading).toBeHidden({ timeout: 4_000 });
      return;
    } catch {
      await page.waitForTimeout(30_000 - (Date.now() % 30_000) + 500);
    }
  }
  await expect(heading).toBeHidden();
}

/** The token from the newest email of this kind that the dev API "sent" to the address. */
export async function mailedToken(page: Page, to: string, kind: string): Promise<string> {
  let token = "";
  await expect
    .poll(async () => {
      const res = await page.request.get(`${MAILBOX}/?to=${encodeURIComponent(to)}`);
      const mail = (await res.json()) as { kind: string; args: string[] }[];
      const found = mail.filter((m) => m.kind === kind).at(-1);
      // The token is the last argument of every mail that carries one.
      token = found?.args.at(-1) ?? "";
      return token;
    })
    .not.toBe("");
  return token;
}

export async function register(
  page: Page,
  options: { email: string; guardianEmail?: string; inviteCode?: string },
): Promise<void> {
  await gotoReady(page, "/register");
  await page.getByLabel("Full name").fill("E2E Person");
  await page.getByLabel("Email", { exact: true }).fill(options.email);
  await page.getByLabel("Password", { exact: true }).fill("a-long-unusual-passphrase-2026");
  await page
    .getByLabel("Age group")
    .selectOption(options.guardianEmail === undefined ? "16_plus" : "under_16");
  if (options.guardianEmail !== undefined) {
    await page.getByLabel("Parent or guardian email").fill(options.guardianEmail);
  }
  if (options.inviteCode !== undefined) {
    await page.getByLabel("Invite code (optional)").fill(options.inviteCode);
  }
  await fillAboutYouAndConsent(page, unique("e2e"));
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
}

export async function verifyEmail(page: Page, email: string): Promise<void> {
  const token = await mailedToken(page, email, "sendVerification");
  await gotoReady(page, `/verify-email?token=${token}`);
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(page.getByText(/Your email is confirmed/)).toBeVisible();
}

/** No serious or critical accessibility violations on what is on screen now. */
export async function expectAccessible(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const blocking = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(
    blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => String(n.target)).join(", ")})`),
  ).toEqual([]);
}
