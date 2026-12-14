import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { publicFixtureDb } from "../helpers/public-listings";

test.beforeAll(async () => {
  execFileSync(
    process.execPath,
    [
      "--conditions=react-server",
      "--import",
      "tsx",
      "scripts/setup/dev-seed.ts",
    ],
    {
      env: {
        ...process.env,
        NODE_ENV: "test",
        DATABASE_URL: process.env.TEST_DATABASE_URL,
        APP_URL: "http://localhost:3100",
        APNASTAY_DEV_LOGIN_ENABLED: "true",
      },
      stdio: "pipe",
    },
  );
});
for (const width of [360, 390, 430, 768, 1024, 1440]) {
  test(`discovery and details are accessible without overflow at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 960 });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    for (const [route, label] of [
      ["/", "home"],
      ["/pg", "search"],
      ["/pg/dev-residence-1", "details"],
    ]) {
      const response = await page.goto(route);
      expect(response?.status()).toBe(200);
      await page.evaluate(() => document.fonts.ready);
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
      expect(await response!.text()).not.toMatch(
        /PRIVATE DEV ADDRESS|dev-[1-5]@example.invalid|Dev Tenant|monthlyAmountPaise|bedCode|partnerOrganizationId|session_token/,
      );
      if ([1440, 1024, 768, 390].includes(width))
        await page.screenshot({
          path: test.info().outputPath(`prompt3-${label}-${width}.png`),
          fullPage: true,
        });
    }
    expect(errors).toEqual([]);
  });
}
test("URL filters apply, persist, remove, clear and support browser history", async ({
  page,
}) => {
  await page.goto("/pg");
  await page
    .getByRole("textbox", { name: "Where would you like to stay?" })
    .fill("Wakad");
  await page.getByRole("button", { name: "Find a PG" }).click();
  await expect(page).toHaveURL(/location=Wakad/);
  await page.getByLabel("Minimum rent / month").first().fill("8000");
  await page.getByLabel("Maximum rent / month").first().fill("14000");
  await page.getByLabel("Room / sharing type").first().selectOption("double");
  await page.getByLabel("Available now", { exact: true }).first().check();
  await page.getByLabel("WiFi", { exact: true }).first().check();
  await page.getByRole("button", { name: "Apply filters" }).first().click();
  await expect(page).toHaveURL(
    /sharing=double.*available=true.*amenities=wifi/,
  );
  await expect(page.locator(".pg-results .property-tile")).toHaveCount(1);
  await page.reload();
  await expect(page.getByLabel("Maximum rent / month").first()).toHaveValue(
    "14000",
  );
  await page
    .getByRole("link", { name: "Remove Double Sharing filter" })
    .click();
  await expect(page).not.toHaveURL(/sharing=/);
  await page.goBack();
  await expect(page).toHaveURL(/sharing=double/);
  await page.goForward();
  await expect(page).not.toHaveURL(/sharing=/);
  await page
    .getByRole("link", { name: "Clear all filters", exact: true })
    .click();
  await expect(page).toHaveURL(/\/pg$/);
  await page.getByRole("link", { name: "Next", exact: true }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.locator(".pg-results .property-tile")).toHaveCount(3);
});
test("mobile filters trap focus, restore focus and apply by keyboard", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/pg");
  const trigger = page.getByRole("button", { name: "Filters & sort" });
  await trigger.click();
  const dialog = page.getByRole("dialog", {
    name: "Make it your kind of stay.",
  });
  await expect(dialog).toBeVisible();
  const close = dialog.getByRole("button", { name: "Close filters" });
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(
    dialog.getByRole("button", { name: "Apply filters" }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await dialog.getByLabel("Available now", { exact: true }).check();
  await dialog.getByRole("button", { name: "Apply filters" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/available=true/);
  await expect(dialog).not.toBeVisible();
});
test("details show honest full, missing-price and public-rule states; primary action reaches rooms", async ({
  page,
}) => {
  await page.goto("/pg/dev-residence-3");
  await expect(
    page.getByText("Sold out", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("link", { name: "Check rooms" }).click();
  await expect(page).toHaveURL(/#rooms$/);
  await expect(
    page.getByRole("heading", { name: "Respect shared spaces" }),
  ).toBeVisible();
  await page.goto("/pg/dev-residence-10");
  await expect(page.getByText("Contact for pricing").first()).toBeVisible();
  await expect(
    page.getByText("Partner property", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".pg-gallery .architectural-placeholder"),
  ).toBeVisible();
  const response = await page.goto("/pg/nonexistent-listing");
  expect(response?.status()).toBe(404);
});
test("single and multiple allowlisted test images render; private media never render", async ({
  page,
}) => {
  const db = publicFixtureDb();
  mkdirSync("public/properties", { recursive: true });
  // Test-only image sentinel: the existing logo, explicitly labelled. Never a fabricated PG photo.
  const paths = [
    "/properties/test-media-sentinel-one.png",
    "/properties/test-media-sentinel-two.png",
  ];
  const property = await db.property.findUniqueOrThrow({
    where: { code: "DEV-RESIDENCE-1" },
  });
  try {
    for (const p of paths)
      copyFileSync("public/brand/apnastay-logo.png", `public${p}`);
    await db.propertyMedia.create({
      data: {
        propertyId: property.id,
        storageKey: paths[0],
        altText: "Test-only logo image sentinel one",
        listingStatus: "PUBLISHED",
        isCover: true,
      },
    });
    await page.goto("/pg/dev-residence-1");
    await expect(page.locator(".pg-gallery img")).toHaveCount(1);
    await db.propertyMedia.create({
      data: {
        propertyId: property.id,
        storageKey: paths[1],
        altText: "Test-only logo image sentinel two",
        listingStatus: "PUBLISHED",
      },
    });
    await page.reload();
    await expect(page.locator(".pg-gallery img")).toHaveCount(2);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator(".pg-gallery").focus();
    await page.keyboard.press("ArrowRight");
    expect(
      (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze())
        .violations,
    ).toEqual([]);
    await db.propertyMedia.updateMany({
      where: { propertyId: property.id },
      data: { listingStatus: "DRAFT" },
    });
    await page.reload();
    await expect(page.locator(".pg-gallery img")).toHaveCount(0);
  } finally {
    await db.propertyMedia.deleteMany({ where: { propertyId: property.id } });
    await db.$disconnect();
    for (const p of paths) unlinkSync(`public${p}`);
  }
});
for (const [alias, portal] of [
  ["1", "super-admin"],
  ["2", "admin"],
  ["3", "tenant"],
  ["4", "partner"],
  ["5", "corporate"],
]) {
  test(`development alias ${alias} logs into ${portal} through the normal login page`, async ({
    page,
  }) => {
    await page.setExtraHTTPHeaders({
      "x-real-ip": `198.51.100.${100 + Number(alias)}`,
      "x-forwarded-for": `198.51.100.${100 + Number(alias)}`,
    });
    await page.goto("/login");
    await expect(
      page.getByRole("heading", { name: "Development accounts" }),
    ).toBeVisible();
    await page.getByLabel("Email address or development alias").fill(alias);
    await page.getByLabel("Password", { exact: true }).fill(alias);
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/${portal}$`), { timeout: 15000 });
    await page.getByRole("button", { name: "Logout", exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
}
