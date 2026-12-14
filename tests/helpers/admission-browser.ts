import { createHash } from "node:crypto";
import sharp from "sharp";
import { expect, type Page } from "@playwright/test";
import { publicFixtureDb } from "./public-listings";

export async function prepareAdmissionTerms(token: string) {
  const db = publicFixtureDb();
  try {
    const invitation = await db.invitation.findUniqueOrThrow({
      where: { tokenHash: createHash("sha256").update(token).digest("hex") },
    });
    await db.propertyAdmissionSettings.upsert({
      where: { propertyId: invitation.propertyId! },
      update: {},
      create: {
        propertyId: invitation.propertyId!,
        terms:
          "Fictional browser-test PG terms. Keep shared spaces clean. Follow the published house rules.",
        ownerName: "Fictional Owner",
        phone: "+919876543210",
      },
    });
  } finally {
    await db.$disconnect();
  }
}
export async function fillAdmissionForm(page: Page) {
  await page.getByLabel("Phone number", { exact: true }).fill("+919876543210");
  await page.getByLabel("Date of birth", { exact: true }).fill("2000-01-01");
  await page
    .getByLabel("Permanent address", { exact: true })
    .fill("Fictional permanent address");
  await page.getByLabel("Previous address is the same").check();
  await page.getByLabel("Aadhaar number", { exact: true }).fill("234567890123");
  await page
    .getByLabel("Company name", { exact: true })
    .fill("Fictional Company");
  await page.getByLabel("Your designation", { exact: true }).fill("Engineer");
  await page
    .getByLabel("Company address", { exact: true })
    .fill("Fictional office address");
  await page
    .getByLabel("Company phone number", { exact: true })
    .fill("+911234567890");
  await page
    .getByLabel("Company email address", { exact: true })
    .fill("office@example.invalid");
  const buffer = await sharp({
    create: { width: 200, height: 100, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  for (const label of [
    "Passport-size photograph",
    "Aadhaar scan (both sides in one image)",
    "Your scanned signature",
    "Company ID, joining letter or joining email scan",
  ]) {
    await page
      .getByLabel(label, { exact: true })
      .setInputFiles({
        name: "fictional-scan.png",
        mimeType: "image/png",
        buffer,
      });
  }
  await page.getByLabel("I have read and agree").check();
  await expect(
    page.getByRole("button", { name: "Submit form, agree & activate account" }),
  ).toBeEnabled();
}
