import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { localDateTimeToIso } from "../../src/domain/operations/time";
import { visitDates } from "../../src/domain/discovery/visits";
import { publicFixtureDb } from "../helpers/public-listings";
import { fixturePassword } from "./fixtures";

test("a guided PG match carries move-in intent to a visit staff can confirm", async ({
  page,
}) => {
  const db = publicFixtureDb();
  const slug = `visit-${randomUUID()}`;
  const label = "Fictional Guide Neighbourhood";
  const email = `${slug}@example.invalid`;
  const timeZone = "Asia/Kolkata";
  const { firstVisit, lastVisit: moveIn } = visitDates(timeZone);
  const property = await db.property.findUniqueOrThrow({
    where: { code: "E2E-ONLY" },
  });
  try {
    const building = await db.building.create({
      data: {
        propertyId: property.id,
        code: slug,
        name: "Fictional visit building",
        floors: { create: { name: "First", number: 1 } },
      },
      include: { floors: true },
    });
    const roomType = await db.roomType.create({
      data: {
        propertyId: property.id,
        slug,
        name: "Double sharing",
        sharingCapacity: 2,
        monthlyRentPaise: 975000n,
      },
    });
    await db.room.create({
      data: {
        floorId: building.floors[0].id,
        roomTypeId: roomType.id,
        name: "101",
        capacity: 2,
        isPublic: true,
        beds: {
          create: [
            { bedCode: "A", status: "VACANT" },
            { bedCode: "B", status: "UNAVAILABLE" },
          ],
        },
      },
    });
    await db.publicPropertyListing.create({
      data: {
        slug,
        propertyId: property.id,
        listingStatus: "PUBLISHED",
        publicLocationLabel: label,
      },
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/pg");
    await page.getByRole("link", { name: "Guided search and visits" }).click();
    await page.getByLabel("City or neighbourhood").fill(label);
    await page.getByLabel("Max monthly rent").fill("10000");
    await page.getByLabel("Target move-in (optional)").fill(moveIn);
    await page.getByRole("button", { name: "Find matching PGs" }).click();
    await expect(
      page.getByRole("heading", { name: "Matching PGs", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("₹9,750.00")).toBeVisible();
    await expect(
      page.getByText("Availability shown is for today.", { exact: false }),
    ).toBeVisible();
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
    await page.getByRole("link", { name: /Request a visit at/ }).click();
    await expect(page).toHaveURL(new RegExp(`/pg/${slug}.*#visit$`));
    const visitForm = page.getByRole("region", { name: "Request a visit" });
    await expect(visitForm.getByLabel("Target move-in (optional)")).toHaveValue(
      moveIn,
    );
    await visitForm
      .getByLabel("Name for the visit")
      .fill("Fictional PG Visitor");
    await visitForm.getByLabel("Email for the visit").fill(email);
    await visitForm.getByLabel("Preferred visit date").fill(firstVisit);
    await visitForm.getByLabel("Preferred time").selectOption("AFTERNOON");
    await visitForm.getByRole("button", { name: "Send visit request" }).click();
    await expect(visitForm.getByRole("status")).toHaveText(
      /Visit requested. Wait for an email/,
    );
    await page.goto("/login");
    await page.getByLabel("Email address").fill("e2e-admin@example.invalid");
    await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByRole("link", { name: "Enquiries", exact: true }).click();
    await page
      .getByRole("link", { name: "Visit requests", exact: true })
      .click();
    const request = page
      .getByRole("listitem")
      .filter({ hasText: "Fictional PG Visitor" });
    await expect(
      request.getByText("Visit requested", { exact: true }),
    ).toBeVisible();
    await expect(request.getByText(/Afternoon \(12–4 pm\)/)).toBeVisible();
    await expect(
      request.getByRole("link", { name: `Reply to ${email}` }),
    ).toBeVisible();
    await request
      .getByLabel("Agreed date and time")
      .fill(`${firstVisit}T14:30`);
    await request.getByRole("button", { name: "Save visit decision" }).click();
    await expect(
      request.getByText("Visit confirmed", { exact: true }),
    ).toBeVisible();
    const record = await db.propertyEnquiry.findFirstOrThrow({
      where: { email },
    });
    expect(record.visitScheduledFor?.toISOString()).toBe(
      localDateTimeToIso(`${firstVisit}T14:30`, timeZone),
    );
  } finally {
    await db.propertyEnquiry.deleteMany({
      where: { propertyId: property.id, email },
    });
    await db.publicPropertyListing.deleteMany({ where: { slug } });
    await db.bed.deleteMany({
      where: { room: { roomType: { propertyId: property.id, slug } } },
    });
    await db.room.deleteMany({
      where: { roomType: { propertyId: property.id, slug } },
    });
    await db.roomType.deleteMany({ where: { propertyId: property.id, slug } });
    await db.floor.deleteMany({
      where: { building: { propertyId: property.id, code: slug } },
    });
    await db.building.deleteMany({
      where: { propertyId: property.id, code: slug },
    });
    await db.$disconnect();
  }
});
