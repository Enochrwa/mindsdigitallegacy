import { expect, test } from "@playwright/test";
import {
  API,
  LEARNER,
  adminSignIn,
  expectAccessible,
  mailedToken,
  newPerson,
  register,
  signIn,
  unique,
  verifyEmail,
} from "./people";
import { gotoReady } from "./ready";
import { totpNow } from "./totp";

test.describe("learner journeys", () => {
  test("register, verify, sign in, enrol and finish a lesson", async ({ page }) => {
    const email = `${unique("learn")}@example.rw`;
    await register(page, { email });
    await verifyEmail(page, email);
    await signIn(page, email, "a-long-unusual-passphrase-2026");

    await gotoReady(page, "/courses/introduction-to-computers");
    await page.getByRole("button", { name: "Enrol for free" }).click();
    await page.getByRole("link", { name: "Start learning" }).click();
    await expect(page).toHaveURL(/\/learn\//);
    // The button reads "Complete and continue" (or "Complete lesson" on the last one) and moves on by itself.
    const complete = page.getByRole("button", { name: /Complete and continue|Complete lesson/i });
    await expect(complete).toBeVisible();
    await expectAccessible(page);
    // Wait for the save: the page moves on straight after it, and leaving earlier would drop the result.
    const saved = page.waitForResponse(
      (r) => r.request().method() === "PUT" && /\/lessons\/[^/]+\/progress$/.test(r.url()),
    );
    await complete.click();
    expect((await saved).ok()).toBe(true);
    await gotoReady(page, "/courses/introduction-to-computers");
    await expect(page.getByText(/% complete/)).toBeVisible();
    await expectAccessible(page);
    await gotoReady(page, "/account");
    await expect(page.getByRole("tab").first()).toBeVisible();
    await expectAccessible(page);
  });

  test("a course locked behind an invitation opens when a friend joins", async ({ browser }) => {
    test.setTimeout(150_000);
    const admin = await newPerson(browser);
    await adminSignIn(admin);
    const headers = { "X-Requested-With": "mdl-web", Origin: "http://127.0.0.1:3000" };
    const list = await admin.request.get(`${API}/api/v1/admin/courses?pageSize=50`);
    const { items } = (await list.json()) as { items: { id: string; slug: string }[] };
    const course = items.find((c) => c.slug === "internet-and-email");
    expect(course).toBeDefined();
    const setPolicy = (unlockPolicy: object) =>
      admin.request.put(`${API}/api/v1/admin/courses/${course?.id ?? ""}`, {
        headers,
        data: { unlockPolicy },
      });
    expect((await setPolicy({ type: "referral", threshold: 1 })).ok()).toBe(true);
    // How many friends are needed is a platform setting; use one so a single friend is enough.
    const readSettings = async () => {
      const res = await admin.request.get(`${API}/api/v1/admin/settings`);
      return (await res.json()) as {
        settings: { referral: { threshold: number } };
        version: number;
      };
    };
    const before = await readSettings();
    const saveSettings = async (settings: typeof before.settings) =>
      admin.request.put(`${API}/api/v1/admin/settings`, {
        headers,
        data: { settings, version: (await readSettings()).version },
      });
    const one = { ...before.settings, referral: { ...before.settings.referral, threshold: 1 } };
    expect((await saveSettings(one)).ok()).toBe(true);

    try {
      const owner = await newPerson(browser);
      const email = `${unique("owner")}@example.rw`;
      await register(owner, { email });
      await verifyEmail(owner, email);
      await signIn(owner, email, "a-long-unusual-passphrase-2026");
      await gotoReady(owner, "/courses/internet-and-email");
      await owner.getByRole("button", { name: "Enrol for free" }).click();
      await expect(owner.getByText("This course is locked.", { exact: false })).toBeVisible();

      await gotoReady(owner, "/invite");
      const link = await owner.getByRole("textbox", { name: "Your invite link" }).inputValue();
      const code = link.split("/r/")[1] ?? "";
      expect(code).not.toBe("");

      const friend = await newPerson(browser);
      const friendEmail = `${unique("friend")}@example.rw`;
      await register(friend, { email: friendEmail, inviteCode: code });
      await verifyEmail(friend, friendEmail);

      await gotoReady(owner, "/courses/internet-and-email");
      await expect(owner.getByRole("link", { name: /Start learning|Continue/ })).toBeVisible();
    } finally {
      await setPolicy({ type: "open" });
      await saveSettings(before.settings);
    }
  });

  test("an under-16 account waits for the guardian", async ({ page }) => {
    const email = `${unique("child")}@example.rw`;
    const guardian = `${unique("parent")}@example.rw`;
    await register(page, { email, guardianEmail: guardian });
    await verifyEmail(page, email);

    const token = await mailedToken(page, guardian, "sendGuardianConsent");
    await gotoReady(page, `/guardian-consent?token=${token}`);
    await page.getByRole("button", { name: "I am the parent or guardian and I consent" }).click();
    await expect(page.getByRole("status").or(page.getByRole("heading")).first()).toBeVisible();
    await signIn(page, email, "a-long-unusual-passphrase-2026");
  });

  test("a new administrator sets up two-step verification", async ({ page }) => {
    await signIn(page, "newadmin@example.rw");
    await gotoReady(page, "/admin");
    const start = page.getByRole("button", { name: "Start setup" });
    // A retry of this test finds the account already set up.
    test.skip(!(await start.isVisible({ timeout: 10_000 }).catch(() => false)), "already set up");
    await start.click();
    await page.getByText("Can't scan? Enter a setup key").click();
    const secret = (await page.getByTestId("totp-secret").innerText()).replace(/\s/g, "");
    await page.getByLabel("6-digit code").fill(totpNow(secret));
    await page.getByRole("button", { name: "Turn on two-step verification" }).click();
    await expect(page.getByRole("heading", { name: "Save your recovery codes" })).toBeVisible();
  });
});

test.describe("internship journey", () => {
  test.describe.configure({ mode: "serial" });

  const title = `E2E data intern ${unique("")}`;
  let slug = "";

  test("an admin publishes and a visitor can find it", async ({ browser }) => {
    test.setTimeout(150_000);
    const admin = await newPerson(browser);
    await adminSignIn(admin);
    await gotoReady(admin, "/admin/internships");
    await admin.getByRole("button", { name: "New posting" }).click();
    const form = admin.getByRole("dialog");
    await form.getByLabel("Title").fill(title);
    await form.getByLabel("Short summary").fill("Help us turn programme data into clear reports.");
    await form
      .getByLabel("Description")
      .fill("You will clean data, build simple dashboards and explain them to the team each week.");
    await form.getByLabel("Requirements").fill("Basic spreadsheet skills");
    await form.getByLabel("What the intern will learn").fill("How to build a dashboard");
    await form.getByRole("textbox", { name: /^Skills/ }).fill("Excel, SQL");
    await form.getByRole("button", { name: "Add a question" }).click();
    await form.getByLabel("Question 1").fill("Do you have a laptop you can use?");
    await form.getByLabel("Answer type").selectOption("yes_no");
    await form.getByRole("checkbox", { name: "Required" }).check();
    await form.getByRole("checkbox", { name: /Dev Supervisor/ }).check();
    // A new posting is saved as a draft first; the table's Publish button below makes it live.
    await form.getByRole("button", { name: "Save as draft" }).click();
    await expect(form).toBeHidden();

    const row = admin.getByRole("row", { name: new RegExp(title) });
    await row.getByRole("button", { name: "Publish" }).click();
    await admin
      .getByRole("dialog")
      .or(admin.getByRole("alertdialog"))
      .getByRole("button", { name: "Publish" })
      .click();
    await expect(row.getByText(/live|published/i).first()).toBeVisible();

    const visitor = await newPerson(browser);
    await gotoReady(visitor, "/internships");
    await visitor.getByRole("searchbox").fill("E2E data intern");
    await visitor.getByRole("button", { name: "Search" }).click();
    await expect(visitor).toHaveURL(/q=/);
    await visitor.getByRole("link", { name: title, exact: true }).click();
    await expect(visitor.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(visitor.getByRole("heading", { name: "Sign in to apply" })).toBeVisible();
    await expectAccessible(visitor);
    slug = new URL(visitor.url()).pathname.split("/").at(-1) ?? "";
  });

  test("a learner saves it, fills a profile and applies with an answer", async ({ page }) => {
    expect(slug).not.toBe("");
    await signIn(page, LEARNER);

    await gotoReady(page, "/account/internships");
    await page.getByLabel("Headline").fill("IT student who likes data");
    await page.getByLabel("School or university").fill("Example Polytechnic");
    await page.getByLabel(/^Skills/).fill("Excel");
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByRole("button", { name: "Delete profile" })).toBeVisible();

    await gotoReady(page, `/internships/${slug}`);
    await expect(page.getByText("Your skills match: 50%")).toBeVisible();
    await page
      .getByRole("button", { name: `Save ${title}` })
      .first()
      .click();
    await expect(page.getByRole("button", { name: `Saved ${title}` }).first()).toBeVisible();

    // A half-written answer survives a reload.
    const statement =
      "I enjoy working with spreadsheets and want to learn how to present data clearly to a team.";
    await page.getByLabel(/Why do you want this internship/).fill(statement);
    await expect(page.getByText("Draft saved")).toBeVisible();
    await gotoReady(page, `/internships/${slug}`);
    await expect(page.getByLabel(/Why do you want this internship/)).toHaveValue(statement);
    await expectAccessible(page);

    await page.getByRole("button", { name: "Submit application" }).click();
    await expect(page.getByRole("alert")).toContainText("Do you have a laptop");
    await page.getByRole("radio", { name: "Yes" }).check();
    await page.getByRole("checkbox", { name: /I agree that MDL may store/ }).check();
    await page.getByRole("button", { name: "Submit application" }).click();
    await expect(page.getByRole("heading", { name: "Application received" })).toBeVisible();

    await gotoReady(page, "/account/internships");
    await expect(page.getByRole("link", { name: title, exact: true }).first()).toBeVisible();
    await page.getByText("Your answers").click();
    await expect(page.getByText("Do you have a laptop you can use?")).toBeVisible();
    await expectAccessible(page);
  });
});
