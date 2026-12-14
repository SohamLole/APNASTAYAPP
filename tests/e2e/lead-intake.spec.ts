import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { publicFixtureDb } from "../helpers/public-listings";
import { fixturePassword } from "./fixtures";

test("a website enquiry reaches its property inbox with campaign and contact preferences", async ({
  page,
}) => {
  const db = publicFixtureDb();
  const property = await db.property.findUniqueOrThrow({
    where: { code: "E2E-ONLY" },
  });
  const slug = `e2e-lead-${randomUUID()}`;
  const email = `${slug}@example.invalid`;
  try {
    await db.publicPropertyListing.create({
      data: { slug, propertyId: property.id, listingStatus: "PUBLISHED" },
    });
    await page.goto(
      `/pg/${slug}?utm_source=newsletter&utm_campaign=december-openings`,
    );
    await page.getByLabel("Your name").fill("Fictional Website Prospect");
    await page.getByLabel("Email address").fill(email);
    await page
      .getByLabel("Message (optional)")
      .fill("Is a room available next month?");
    await page
      .getByLabel("Email me about future availability at this PG.")
      .check();
    await page.getByRole("button", { name: "Send enquiry" }).click();
    await expect(
      page.getByText("Your enquiry was sent.", { exact: false }),
    ).toBeVisible();

    await page.goto("/login");
    await page.getByLabel("Email address").fill("e2e-admin@example.invalid");
    await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await page.getByRole("link", { name: "Enquiries", exact: true }).click();
    const lead = page
      .getByRole("listitem")
      .filter({ hasText: "Fictional Website Prospect" });
    await expect(
      lead.getByText("Website · newsletter · december-openings"),
    ).toBeVisible();
    await expect(lead.getByText("Availability emails requested")).toBeVisible();
    await expect(
      lead.getByRole("link", { name: `Reply to ${email}` }),
    ).toBeVisible();
    await lead.getByLabel("Follow-up status").selectOption("CONTACTED");
    await lead.getByRole("button", { name: "Update status" }).click();
    await expect
      .poll(
        async () =>
          (
            await db.propertyEnquiry.findFirst({
              where: { email },
              select: { status: true },
            })
          )?.status,
      )
      .toBe("CONTACTED");
    await page.getByRole("link", { name: "Contacted", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/enquiries\?status=CONTACTED$/);
    await expect(lead.getByLabel("Follow-up status")).toHaveValue("CONTACTED");
  } finally {
    await db.propertyEnquiry.deleteMany({
      where: { propertyId: property.id, email },
    });
    await db.publicPropertyListing.deleteMany({ where: { slug } });
    await db.$disconnect();
  }
});
