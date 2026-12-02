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
