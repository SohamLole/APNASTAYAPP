import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  publicFixtureDb,
  createPublicFixtures,
} from "../helpers/public-listings";

const widths = [1440, 1024, 768, 390, 360, 430];

for (const width of widths) {
  test(`homepage empty state, accessibility and layout at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 960 });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(
      page.getByText("New homes are being prepared for listing."),
    ).toBeVisible();
    await expect(page.locator(".property-tile")).toHaveCount(0);
    const logo = page.locator("header .brand img");
    await expect(logo).toBeVisible();
    await expect(logo).not.toHaveAttribute("style");
    expect(
      await logo.evaluate(
        (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
      ),
    ).toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze()
      ).violations,
    ).toEqual([]);
    expect(errors).toEqual([]);
    await page.screenshot({
      path: test.info().outputPath(`homepage-${width}.png`),
      fullPage: true,
    });
    if (width === 1440 || width === 390 || width === 768 || width === 1024) {
      await page
        .locator(".home-hero")
        .screenshot({ path: test.info().outputPath(`hero-${width}.png`) });
      await page
        .locator(".home-journey")
        .screenshot({ path: test.info().outputPath(`journey-${width}.png`) });
      await page.locator(".home-everyday").screenshot({
        path: test.info().outputPath(`connected-stay-${width}.png`),
      });
      await page
        .locator(".home-ownership")
        .screenshot({ path: test.info().outputPath(`ownership-${width}.png`) });
    }
  });
}

test("search works with keyboard input, safe encoding and deliberate empty navigation", async ({
  page,
}) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to content" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  const field = page.getByRole("textbox", {
    name: "Where would you like to stay?",
  });
  await expect(field).toBeFocused();
  const focus = await page
    .locator(".search-control")
    .evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(focus).toBe("solid");
  await field.fill("  Area & नगर  ");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(
    /\/pg\?location=Area\+%26\+%E0%A4%A8%E0%A4%97%E0%A4%B0$/,
  );
  await expect(page.locator(".search-context")).toContainText("Area & नगर");
  await field.fill("");
  await page.getByRole("button", { name: "Find a PG" }).click();
  await expect(page).toHaveURL(/\/pg$/);
});

test("hostile and excessive search params stay text and receive safe validation", async ({
  page,
}) => {
  const payload = '<script>alert("x")</script>&location=elsewhere';
  const dialogs: string[] = [];
  page.on("dialog", async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });
  await page.goto("/");
  await page.getByRole("textbox").fill(payload);
  await page.getByRole("button", { name: "Find a PG" }).click();
  await expect(page.locator(".search-context strong")).toHaveText(payload);
  expect(new URL(page.url()).searchParams.getAll("location")).toEqual([
    payload,
  ]);
  expect(dialogs).toEqual([]);
  await page.goto(`/pg?location=${"x".repeat(101)}`);
  await expect(page.getByRole("alert")).toHaveText(
    "Use a location of 100 characters or fewer.",
  );
  await expect(
    page.getByRole("textbox", { name: "Where would you like to stay?" }),
  ).toHaveValue("");
  await page.goto("/pg?location=a&location=b");
  await expect(page.getByRole("alert")).toBeVisible();
});

test("public links, metadata, mobile focus cycle and reduced motion remain correct", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.goto("/");
  await expect(page).toHaveTitle("APNASTAY | Find & Manage Your PG Stay");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "http://localhost:3100",
  );
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex, nofollow",
  );
  const html = await response!.text();
  expect(html).not.toMatch(
    /e2e-tenant|e2e-admin|FICTIONAL E2E PROPERTY|session_token|assignedPropertyId/,
  );
  const hrefs = await page
    .locator("a")
    .evaluateAll((links) => links.map((a) => a.getAttribute("href")));
  expect(
    hrefs.some((href) =>
      /signup|register|\/admin|\/tenant|\/super-admin/.test(href ?? ""),
    ),
  ).toBe(false);
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  await menu.click();
  const close = page.getByRole("button", { name: "Close navigation" });
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(
    page
      .getByRole("dialog")
      .getByRole("link", { name: "Contact", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  const duration = await page
    .locator(".search-control .button")
    .evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration));
  expect(duration).toBeLessThanOrEqual(0.00001);
  await menu.click();
  await page
    .getByRole("dialog")
    .getByRole("link", { name: "About", exact: true })
    .click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.goto("/");
  await page
    .locator(".home-partner")
    .getByRole("link", { name: "Partner with APNASTAY" })
    .click();
  await expect(page).toHaveURL(/\/partner-with-us$/);
  await expect(page.getByRole("textbox")).toHaveCount(0);
});

test("search progressively enhances without JavaScript", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto("http://localhost:3100/");
    await page.getByRole("textbox").fill("Test area & neighbourhood");
    await page.getByRole("button", { name: "Find a PG" }).click();
    await expect(page.locator(".search-context strong")).toHaveText(
      "Test area & neighbourhood",
    );
  } finally {
    await context.close();
  }
});

test("spatial search stays readable at zoom and motion is optional", async ({
  page,
}) => {
  // 720 CSS px models a 1440px viewport at 200% browser zoom.
  await page.setViewportSize({ width: 720, height: 960 });
  await page.goto("/");
  const input = page.getByRole("textbox", {
    name: "Where would you like to stay?",
  });
  expect(
    await input.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBeGreaterThanOrEqual(16);
  await expect(
    page.getByText("Connected-stay concept · tools are being built"),
  ).toBeVisible();
  expect(await page.locator(".home-everyday").innerText()).not.toMatch(
    /₹|\b\d{1,2}[/-]\d{1,2}\b/,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const button = page.getByRole("button", { name: "Find a PG" });
  await button.hover();
  await expect(button).toHaveCSS("transform", "none");
  await input.focus();
  await expect(page.locator(".search-control")).toHaveCSS(
    "outline-style",
    "solid",
  );
});

test.describe("published test listings", () => {
  let db: ReturnType<typeof publicFixtureDb>;
  let fixture: Awaited<ReturnType<typeof createPublicFixtures>>;
  test.beforeAll(async () => {
    db = publicFixtureDb();
    fixture = await createPublicFixtures(db);
  });
  test.afterAll(async () => {
    if (fixture) await fixture.cleanup();
    if (db) await db.$disconnect();
  });

  for (const width of [1440, 768, 390]) {
    test(`published tiles adapt at ${width}px without private data or fabricated facts`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 960 });
      const response = await page.goto("/");
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator(".property-tile")).toHaveCount(6);
      const first = page.locator(".property-tile").first();
      await expect(first).toContainText("Test Residence Alpha");
      await expect(first).toContainText("Managed by APNASTAY");
      await expect(first).toContainText("Contact for pricing");
      await expect(first).toContainText("Property photography to come");
      const second = page.locator(".property-tile").nth(1);
      await expect(second).toContainText("Partner property");
      await expect(second).toContainText("₹12,345.67");
      expect(await page.locator(".property-grid").innerText()).not.toMatch(
        /verified|rating|Available|PRIVATE TEST|₹0/i,
      );
      const html = await response!.text();
      for (const privateValue of [
        fixture.property.id,
        fixture.partner.id,
        fixture.property.code,
        fixture.partner.legalName,
        "PRIVATE TEST DRAFT",
        "PRIVATE TEST PAUSED",
        "PRIVATE TEST ARCHIVED",
      ]) {
        // The fixture code shares its prefix with public slugs; only match its quoted value.
        expect(html).not.toContain(
          privateValue === fixture.property.code
            ? `"code":"${privateValue}"`
            : privateValue,
        );
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
            .analyze()
        ).violations,
      ).toEqual([]);
      // Axe can leave focus on the skip link. Restore the normal visual state.
      await page.evaluate(() => {
        if (document.activeElement instanceof HTMLElement)
          document.activeElement.blur();
        window.scrollTo(0, 0);
      });
      await page.locator(".home-discovery").screenshot({
        path: test.info().outputPath(`properties-${width}.png`),
      });
    });
  }
  test("property details recheck publication and never render a private selection", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Test Residence Alpha" }).click();
    await expect(page).toHaveURL(new RegExp(`/pg/${fixture.prefix}-alpha$`));
    await expect(
      page.getByRole("heading", { name: "Test Residence Alpha" }),
    ).toBeVisible();
    for (const slug of [
      `${fixture.prefix}-draft`,
      `${fixture.prefix}-paused`,
      `${fixture.prefix}-archived`,
      "../admin",
    ]) {
      const response = await page.goto(`/pg/${encodeURIComponent(slug)}`);
      expect(response?.status()).toBe(404);
      await expect(page.locator(".property-tile")).toHaveCount(0);
    }
  });
});
