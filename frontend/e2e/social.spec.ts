import { expect, test } from "@playwright/test";

/**
 * Uses the demo providers the in-memory dev API switches on (no keys, no internet): clicking a button skips the
 * provider's page and returns a fixed demo person. See docs/11-social-sign-in-setup.md, section 9.
 */
test.describe("social sign-in", () => {
  test("sign-in and sign-up pages offer Google and GitHub only", async ({ page }) => {
    for (const path of ["/login", "/register"]) {
      await page.goto(path);
      for (const name of ["Google", "GitHub"]) {
        await expect(page.getByRole("link", { name: new RegExp(`with ${name}`) })).toBeVisible();
      }
      for (const gone of ["Microsoft", "Facebook", "LinkedIn"]) {
        await expect(page.getByRole("link", { name: new RegExp(`with ${gone}`) })).toHaveCount(0);
      }
    }
  });

  test("a new person signs up with GitHub and lands in their account", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("link", { name: /Sign in with GitHub/ }).click();
    await expect(page).toHaveURL(/\/auth\/complete/);
    await expect(page.getByRole("heading", { name: "Finish signing up" })).toBeVisible();
    await expect(page.getByText("github.demo@example.rw")).toBeVisible();

    await page.getByLabel("Age group").selectOption("16_plus");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create my account" }).click();
    await expect(page).toHaveURL(/\/account/);
    await expect(page.getByRole("heading", { name: "Sign-in methods" })).toBeVisible();
  });

  test("a failed provider trip shows a calm message, not provider text", async ({ page }) => {
    await page.goto("/login?error=oauth_account_exists&provider=google");
    await expect(page.getByText(/already exists/i)).toBeVisible();
    await page.goto("/login?error=oauth_%3Cscript%3E");
    await expect(page.getByText("<script>")).toHaveCount(0);
  });
});
