import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fixtureUsers, fixturePassword } from "./fixtures";
import {
  fillAdmissionForm,
  prepareAdmissionTerms,
} from "../helpers/admission-browser";

test("public shell is accessible and has security headers", async ({
  page,
}) => {
  const response = await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Find your place.",
  );
  expect(response?.headers()["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  expect(response?.headers()["x-content-type-options"]).toBe("nosniff");
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to content" }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await page.screenshot({
    path: test.info().outputPath("public-desktop.png"),
    fullPage: true,
  });
});

test("mobile navigation traps focus, supports Escape and restores the trigger", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  await menu.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Close navigation" }),
  ).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(
    page
      .getByRole("dialog")
      .getByRole("link", { name: "Contact", exact: true }),
  ).toBeFocused();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await page.screenshot({
    path: test.info().outputPath("public-mobile.png"),
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

for (const route of [
  "/tenant",
  "/admin",
  "/super-admin",
  "/partner",
  "/corporate",
]) {
  test(`anonymous visitor cannot access ${route}`, async ({ page }) => {
    await page.goto(route);
    await expect(page).toHaveURL(/\/login$/);
  });
}
for (const route of [
  "/signup/tenant",
  "/signup/admin",
  "/api/auth/sign-up/email",
]) {
  test(`no public signup at ${route}`, async ({ request }) => {
    const response = await request.get(route);
    expect(response.status()).toBe(404);
  });
}

for (const [index, fixture] of fixtureUsers.entries()) {
  test(`${fixture.context} logs in to its own responsive accessible shell and can log out`, async ({
    page,
    context,
  }) => {
    await context.setExtraHTTPHeaders({
      "x-real-ip": `198.51.100.${index + 10}`,
      "x-forwarded-for": `198.51.100.${index + 10}`,
    });
    await page.goto("/login");
    await page.getByLabel("Email address").fill(fixture.email);
    await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/${fixture.context}$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      fixture.title,
    );
    const cookie = (await context.cookies()).find((cookie) =>
      cookie.name.includes("session_token"),
    );
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe("Lax");
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze()
      ).violations,
    ).toEqual([]);
    await page.screenshot({
      path: test.info().outputPath(`${fixture.context}-desktop.png`),
      fullPage: true,
    });
    if (
      fixture.context === "tenant" ||
      fixture.context === "admin" ||
      fixture.context === "partner"
    ) {
      await page.goto("/super-admin");
      await expect(page).toHaveURL(/\/access-denied$/);
      if (fixture.context !== "admin") {
        await page.goto("/admin");
        await expect(page).toHaveURL(/\/access-denied$/);
      }
      await page.goto(`/${fixture.context}`);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      page.getByRole("button", { name: "Menu", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: test.info().outputPath(`${fixture.context}-mobile.png`),
      fullPage: true,
    });
    await page.getByRole("button", { name: "Logout", exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto(`/${fixture.context}`);
    await expect(page).toHaveURL(/\/login$/);
  });
}

test("login has no role selector and passes accessibility checks", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(page.getByRole("combobox")).toHaveCount(0);
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
});

test("an invited resident activates their own account with the token kept out of request URLs", async ({
  page,
  context,
}) => {
  await context.setExtraHTTPHeaders({
    "x-real-ip": "198.51.100.30",
    "x-forwarded-for": "198.51.100.30",
  });
  const token = process.env.E2E_ACTIVATION_TOKEN;
  expect(token).toBeTruthy();
  await prepareAdmissionTerms(token!);
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto(`/activate#token=${token}`);
  await expect(page).toHaveURL(/\/activate$/);
  await fillAdmissionForm(page);
  await page.getByLabel("Choose your password").fill(fixturePassword);
  await page
    .getByRole("button", { name: "Submit form, agree & activate account" })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Your account is activated.",
  );
  expect(requests.some((url) => url.includes(token!))).toBe(false);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});
