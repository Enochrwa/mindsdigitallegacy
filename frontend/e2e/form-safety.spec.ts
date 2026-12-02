import { expect, test } from "@playwright/test";

test.describe("forms before the page is ready", () => {
  test("a sign-in sent before React loads never puts the password in the address bar", async ({
    page,
  }) => {
    // Block every script, so the page stays exactly as the server sent it: the state a slow connection is in.
    await page.route("**/*", (route) =>
      route.request().resourceType() === "script" ? route.abort() : route.continue(),
    );
    await page.goto("/login");

    await page.getByLabel("Email", { exact: true }).fill("someone@example.rw");
    await page.getByLabel("Password", { exact: true }).fill("a-secret-passphrase-2026");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForTimeout(500);

    const url = page.url();
    expect(url).not.toContain("password");
    expect(url).not.toContain("a-secret-passphrase-2026");
    expect(url).not.toContain("someone%40example.rw");
    await expect(page).toHaveURL(/\/login$/);
  });
});
