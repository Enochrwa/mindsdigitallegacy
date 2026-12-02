import type { Page } from "@playwright/test";

/**
 * Opens a page and waits until React has taken it over. The server sends the page before its scripts have run, and a
 * form submitted in that gap is ignored on purpose (see HOLD_SUBMITS_UNTIL_READY in src/routes/__root.tsx), so a test
 * that fills and sends a form straight after `goto` would race. The first visit is slow because the dev server
 * compiles each page when it is first opened.
 */
export async function gotoReady(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.waitForFunction(
    () => (window as unknown as { __mdlReady?: boolean }).__mdlReady === true,
    undefined,
    { timeout: 30_000 },
  );
}

/**
 * Fills the "about you" part of sign-up (username, country, what brings you here) and ticks the Terms and
 * Privacy box. The same fields appear on the register page and on "Finish signing up" after a provider.
 */
export async function fillAboutYouAndConsent(page: Page, username: string): Promise<void> {
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Country").selectOption("RW");
  await page.getByRole("checkbox", { name: "Learner" }).check();
  await page.getByRole("checkbox", { name: /Terms of Service/ }).check();
}
