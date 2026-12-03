import { fillAboutYouAndConsent } from "./ready";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

/**
 * The hamburger menu on a small, short phone (the hardest case for a tall menu). Signing in uses the demo
 * Google button the in-memory dev API switches on (no keys, no internet), the same as social.spec.ts.
 */
test.use({ viewport: { width: 375, height: 560 }, hasTouch: true });

const menu = (page: Page) => page.getByRole("navigation", { name: "Menu" });

/** Server-rendered HTML can be tapped before React attaches to it, so settle first and retry the tap. */
async function openMenu(page: Page, path = "/") {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  const toggle = page.getByRole("button", { name: "Toggle menu" });
  await expect(async () => {
    if (!(await menu(page).isVisible())) await toggle.click();
    await expect(menu(page)).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });
}

/** Signs in as the demo Google person, creating the account the first time. */
async function signInWithDemoGoogle(page: Page) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByRole("link", { name: /Sign in with Google/ }).click();
  await page.waitForURL(/\/(auth\/complete|account)/);
  if (page.url().includes("/auth/complete")) {
    await page.getByLabel("Age group").selectOption("16_plus");
    await fillAboutYouAndConsent(page, "google-demo");
    await page.getByRole("button", { name: "Create my account" }).click();
  }
  await expect(page).toHaveURL(/\/account/);
}

test.describe("hamburger menu", () => {
  test("offers Sign in, and no Sign out, to a visitor who is not signed in", async ({ page }) => {
    await openMenu(page);
    await expect(menu(page).getByRole("link", { name: "Sign in" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
  });

  test("closes with Escape and gives the focus back to its button", async ({ page }) => {
    await openMenu(page);
    await page.keyboard.press("Escape");
    await expect(menu(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Toggle menu" })).toBeFocused();
  });

  test("lets a signed-in person sign out, and closes the private pages again", async ({ page }) => {
    await signInWithDemoGoogle(page);
    await openMenu(page, "/about");

    await expect(menu(page).getByRole("link", { name: "My account" })).toBeVisible();
    const signOut = page.getByRole("button", { name: "Sign out" });
    // The menu scrolls on a short screen, so the last row must still be reachable.
    await signOut.scrollIntoViewIfNeeded();
    await expect(signOut).toBeInViewport();

    await signOut.click();
    await expect(page).toHaveURL(/\/$/);
    await expect(menu(page)).toHaveCount(0);

    await openMenu(page);
    await expect(menu(page).getByRole("link", { name: "Sign in" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);

    await page.goto("/account");
    await expect(page).toHaveURL(/\/login/);
  });

  test("has no serious accessibility violations, open or showing its error", async ({ page }) => {
    const blocking = async () =>
      (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze()
      ).violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id}: ${v.help} (${String(v.nodes.length)} node(s))`);

    await signInWithDemoGoogle(page);
    await openMenu(page, "/about");
    expect(await blocking()).toEqual([]);

    await page.route("**/api/v1/auth/logout", (route) => route.abort("failed"));
    const signOut = page.getByRole("button", { name: "Sign out" });
    await signOut.scrollIntoViewIfNeeded();
    await signOut.click();
    await expect(
      page.getByRole("alert").filter({ hasText: /could not sign you out/i }),
    ).toBeVisible();
    expect(await blocking()).toEqual([]);
  });

  test("says so, and stays signed in, when the server cannot be reached", async ({ page }) => {
    await signInWithDemoGoogle(page);
    await openMenu(page, "/about");
    await page.route("**/api/v1/auth/logout", (route) => route.abort("failed"));

    const signOut = page.getByRole("button", { name: "Sign out" });
    await signOut.scrollIntoViewIfNeeded();
    await signOut.click();

    const problem = page.getByRole("alert").filter({ hasText: /could not sign you out/i });
    await expect(problem).toBeVisible();
    await expect(problem).toBeInViewport(); // not hidden below the fold of the scrolling menu
    await expect(menu(page).getByRole("link", { name: "My account" })).toBeVisible();

    // Once the network is back, signing out works.
    await page.unroute("**/api/v1/auth/logout");
    await signOut.click();
    await expect(page).toHaveURL(/\/$/);
  });
});
