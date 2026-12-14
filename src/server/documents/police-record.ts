import "server-only";
// fontkit's Indic shaping state machine requires the generator runtime.
import "regenerator-runtime/runtime.js";
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import {
  PDFDocument,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  rgb,
  degrees,
} from "pdf-lib";
import { getDb } from "@/database/client";
import {
  authorizeAdmissionProperty,
  decryptAadhaar,
  readAdmissionDocument,
} from "@/server/services/admissions/tenant-admission";
import { registrationDetails } from "@/domain/admission/schema";
import { AccessError, OperationError } from "@/server/security/errors";
import { writeAudit } from "@/server/audit/service";
import { z } from "zod";

const A4: [number, number] = [595.28, 841.89];
type Fonts = { latin: PDFFont; devanagari: PDFFont };
function runs(value: string, fonts: Fonts) {
  return value
    .split(/([\u0900-\u097f\u1cd0-\u1cff\u200c\u200d]+)/u)
    .filter(Boolean)
    .map((text) => ({
      text,
      font: /[\u0900-\u097f]/u.test(text) ? fonts.devanagari : fonts.latin,
    }));
}
const textWidth = (value: string, fonts: Fonts, size: number) =>
  runs(value, fonts).reduce(
    (sum, r) => sum + r.font.widthOfTextAtSize(r.text, size),
    0,
  );
export function wrapRecordText(
  value: string,
  fonts: Fonts,
  size: number,
  width: number,
) {
  const lines: string[] = [];
  for (const paragraph of value.replace(/\r/g, "").split("\n")) {
    let line = "";
    for (const [word] of paragraph.matchAll(/\S+\s*|\s+/gu)) {
      if (textWidth(line + word, fonts, size) > width && line) {
        lines.push(line.trimEnd());
        line = "";
      }
      if (textWidth(word, fonts, size) <= width) {
        line += word;
        continue;
      }
      // Only split within a word when it cannot fit on an otherwise empty line.
      for (const { segment } of new Intl.Segmenter("en", {
        granularity: "grapheme",
      }).segment(word)) {
        if (textWidth(line + segment, fonts, size) > width && line) {
          lines.push(line);
          line = "";
        }
        line += segment;
      }
    }
    lines.push(line);
  }
  return lines;
}
function textBox(
  page: PDFPage,
  fonts: Fonts,
  text: string,
  x: number,
  top: number,
  width: number,
  height: number,
  preferred = 10,
) {
  let size = preferred;
  let lines = wrapRecordText(text, fonts, size, width);
  while (lines.length * size * 1.35 > height && size > 5) {
    size -= 0.25;
    lines = wrapRecordText(text, fonts, size, width);
  }
  if (lines.length * size * 1.35 > height)
    throw new OperationError(
      "The registration text is too long for a single A4 information page.",
    );
  for (const [index, line] of lines.entries()) {
    let left = x;
    for (const run of runs(line, fonts)) {
      page.drawText(run.text, {
        x: left,
        y: top - size - index * size * 1.35,
        font: run.font,
        size,
      });
      left += run.font.widthOfTextAtSize(run.text, size);
    }
  }
}
function imageBox(
  page: PDFPage,
  image: PDFImage,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const scale = Math.min(width / image.width, height / image.height);
  const w = image.width * scale,
    h = image.height * scale;
  page.drawImage(image, {
    x: x + (width - w) / 2,
    y: y + (height - h) / 2,
    width: w,
    height: h,
  });
}

export async function loadPoliceRecord(tenancyId: string) {
  const stay = await getDb().tenancy.findUnique({
    where: { id: z.uuid().parse(tenancyId) },
    include: {
      registration: true,
      property: {
        include: { admissionSettings: true, partnerOrganization: true },
      },
      bedAssignments: {
        orderBy: { startsOn: "desc" },
        take: 1,
        include: { bed: { include: { room: true } } },
      },
    },
  });
  if (!stay) throw new AccessError(404);
  const { actor } = await authorizeAdmissionProperty(stay.propertyId);
  return { stay, actor };
}

export async function generatePoliceRecord(tenancyId: string) {
  const { stay, actor } = await loadPoliceRecord(tenancyId);
  const registration = stay.registration,
    settings = stay.property.admissionSettings;
  if (!registration)
    throw new OperationError(
      "The tenant has not submitted the registration form yet.",
    );
  if (!settings?.ownerSignatureId)
    throw new OperationError(
      "Save the property signatory's signature in the PG registration settings before generating this record.",
    );
  const d = registrationDetails.parse(registration.details);
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(
    await readFile(
      path.join(
        process.cwd(),
        "node_modules/@fontsource/manrope/files/manrope-latin-400-normal.woff",
      ),
    ),
    { subset: true },
  );
  const devanagari = await pdf.embedFont(
    await readFile(
      path.join(
        process.cwd(),
        "node_modules/@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff",
      ),
    ),
    { subset: true },
  );
  const fonts = { latin: font, devanagari };
  const bold = await pdf.embedFont(
    await readFile(
      path.join(
        process.cwd(),
        "node_modules/@fontsource/manrope/files/manrope-latin-700-normal.woff",
      ),
    ),
    { subset: true },
  );
  const headingFonts = { latin: bold, devanagari };
  const ids = [
    registration.photoId,
    registration.signatureId,
    registration.aadhaarPhotoId,
    registration.employmentPhotoId,
    settings.ownerSignatureId,
  ];
  const images: PDFImage[] = [];
  for (const id of ids) {
    const { bytes, row } = await readAdmissionDocument(id, stay.propertyId);
    images.push(
      row.mediaType === "image/png"
        ? await pdf.embedPng(bytes)
        : await pdf.embedJpg(bytes),
    );
  }
  const generatedAt = new Date();
  const stamp = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "long",
    timeZone: "Asia/Kolkata",
  }).format(generatedAt);
  const p = stay.property;
  const brand =
    p.ownershipType === "APNASTAY"
      ? "ApnaStay"
      : p.partnerOrganization?.brandName ||
        p.partnerOrganization?.legalName ||
        settings.ownerName;
  const address = [
    p.addressLine1,
    p.addressLine2,
    p.locality,
    p.city,
    p.state,
    p.postalCode,
  ]
    .filter(Boolean)
    .join(", ");
  const logo = await pdf.embedPng(
    await readFile(path.join(process.cwd(), "public/brand/apnastay-logo.png")),
  );
  const ink = rgb(0.12, 0.19, 0.25),
    muted = rgb(0.4, 0.45, 0.49),
    line = rgb(0.83, 0.86, 0.88),
    orange = rgb(0.91, 0.46, 0.19);
  const left = 42,
    right = A4[0] - 42,
    width = right - left,
    gap = 20,
    column = (width - gap) / 2;
  pdf.setTitle(`Police record - ${d.fullName}`);
  pdf.setAuthor(brand);
  pdf.setCreator("ApnaStay");
  pdf.setCreationDate(generatedAt);
  const pages = [pdf.addPage(A4), pdf.addPage(A4), pdf.addPage(A4)];
  function rule(page: PDFPage, y: number, color = line, thickness = 0.6) {
    page.drawLine({
      start: { x: left, y },
      end: { x: right, y },
      color,
      thickness,
    });
  }
  function section(page: PDFPage, title: string, top: number) {
    page.drawRectangle({
      x: left,
      y: top - 20,
      width,
      height: 20,
      color: rgb(0.94, 0.95, 0.96),
    });
    page.drawRectangle({
      x: left,
      y: top - 20,
      width: 2.5,
      height: 20,
      color: orange,
    });
    page.drawText(title, {
      x: left + 10,
      y: top - 13.5,
      font: bold,
      size: 8.3,
      color: ink,
    });
  }
  function field(
    page: PDFPage,
    label: string,
    value: string,
    x: number,
    top: number,
    w: number,
    height: number,
  ) {
    page.drawText(label.toUpperCase(), {
      x,
      y: top - 7,
      font: bold,
      size: 6.8,
      color: muted,
    });
    textBox(page, fonts, value, x, top - 13, w, height - 15, 9.5);
    page.drawLine({
      start: { x, y: top - height },
      end: { x: x + w, y: top - height },
      color: line,
      thickness: 0.45,
    });
  }
  function watermark(page: PDFPage) {
    page.drawText("ApnaStay", {
      x: 112,
      y: 300,
      size: 77,
      font: bold,
      color: rgb(0.49, 0.54, 0.58),
      opacity: 0.055,
      rotate: degrees(36),
    });
  }
  function footer(page: PDFPage, index: number) {
    rule(page, 70);
    page.drawText("GENERATED BY APNASTAY", {
      x: left,
      y: 55,
      font: bold,
      size: 6.6,
      color: muted,
    });
    page.drawText(stamp, { x: left, y: 42, font, size: 7.2, color: ink });
    page.drawText(`POLICE RECORD  /  ${index + 1} OF 3`, {
      x: left,
      y: 24,
      font,
      size: 6.6,
      color: muted,
    });
    // An unsigned ApnaStay seal must never claim certificate-backed signing.
    page.drawRectangle({
      x: right - 158,
      y: 20,
      width: 158,
      height: 43,
      borderColor: line,
      borderWidth: 0.6,
      color: rgb(0.975, 0.98, 0.985),
    });
    imageBox(page, logo, right - 152, 25, 33, 32);
    page.drawText("ApnaStay", {
      x: right - 111,
      y: 48,
      font: bold,
      size: 11,
      color: ink,
    });
    page.drawText("DOCUMENT SEAL", {
      x: right - 111,
      y: 36,
      font: bold,
      size: 6.4,
      color: muted,
    });
    page.drawText("Unsigned - certificate required", {
      x: right - 111,
      y: 26,
      font,
      size: 5.6,
      color: muted,
    });
  }
  const page = pages[0];
  // Letterhead: a single identity block, a clear contact block, and a ruled baseline.
  page.drawRectangle({ x: left, y: 818, width, height: 3, color: orange });
  const headerX = p.ownershipType === "APNASTAY" ? 128 : left;
  if (p.ownershipType === "APNASTAY") imageBox(page, logo, left, 745, 65, 64);
  textBox(page, headingFonts, brand, headerX, 804, right - headerX, 26, 21);
  textBox(page, headingFonts, p.name, headerX, 774, right - headerX, 17, 9.5);
  textBox(
    page,
    fonts,
    `${address}\n${settings.phone}${settings.email ? `  |  ${settings.email}` : ""}`,
    headerX,
    755,
    right - headerX,
    31,
    8,
  );
  rule(page, 718, ink, 1);
  textBox(
    page,
    headingFonts,
    "TENANT INFORMATION RECORD",
    left,
    703,
    width,
    25,
    17,
  );
  page.drawText("Resident registration particulars for police records", {
    x: left,
    y: 670,
    font,
    size: 8.5,
    color: muted,
  });
  const assignment = stay.bedAssignments[0];
  const joining =
    (stay.actualCheckInDate ?? stay.expectedCheckIn ?? stay.startedAt)
      ?.toISOString()
      .slice(0, 10) ?? "Not recorded";
  page.drawRectangle({
    x: left,
    y: 632,
    width,
    height: 26,
    color: rgb(0.97, 0.975, 0.98),
  });
  page.drawText(`RECORD  ${stay.id.slice(0, 8).toUpperCase()}`, {
    x: left + 9,
    y: 642,
    font: bold,
    size: 7.4,
    color: ink,
  });
  textBox(
    page,
    fonts,
    `BED  ${assignment ? `${assignment.bed.room.name} / ${assignment.bed.bedCode}` : "Not assigned"}`,
    left + 173,
    651,
    156,
    16,
    7.4,
  );
  page.drawText(`JOINING  ${joining}`, {
    x: right - 130,
    y: 642,
    font: bold,
    size: 7.4,
    color: ink,
  });
  section(page, "01  PERSONAL INFORMATION", 619);
  const photoWidth = 88,
    photoX = right - photoWidth;
  const personalWidth = width - photoWidth - gap;
  field(page, "Full name", d.fullName, left, 588, personalWidth, 36);
  field(
    page,
    "Phone number",
    d.phone,
    left,
    543,
    (personalWidth - gap) / 2,
    36,
  );
  field(
    page,
    "Date of birth",
    d.dateOfBirth,
    left + (personalWidth + gap) / 2,
    543,
    (personalWidth - gap) / 2,
    36,
  );
  field(
    page,
    "Aadhaar number",
    decryptAadhaar(registration.aadhaarEncrypted),
    left,
    498,
    personalWidth,
    36,
  );
  page.drawRectangle({
    x: photoX,
    y: 474,
    width: photoWidth,
    height: 114,
    borderColor: line,
    borderWidth: 0.7,
  });
  imageBox(page, images[0], photoX + 4, 478, photoWidth - 8, 106);
  field(page, "Permanent address", d.permanentAddress, left, 451, width, 45);
  field(page, "Previous address", d.previousAddress, left, 397, width, 45);
  section(page, "02  COMPANY INFORMATION", 338);
  field(page, "Company name", d.companyName, left, 307, column, 36);
  field(
    page,
    "Designation",
    d.designation,
    left + column + gap,
    307,
    column,
    36,
  );
  field(page, "Company address", d.companyAddress, left, 262, width, 45);
  field(page, "Company phone", d.companyPhone, left, 208, column, 36);
  field(
    page,
    "Company email",
    d.companyEmail,
    left + column + gap,
    208,
    column,
    36,
  );
  textBox(
    page,
    fonts,
    `Terms version ${registration.acceptedRevision} accepted on ${new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(registration.acceptedAt)} (IST).`,
    left,
    160,
    width,
    15,
    7.1,
  );
  for (const [x, image, label] of [
    [left, images[1], "TENANT SIGNATURE"],
    [left + column + gap, images[4], "PROPERTY SIGNATORY"],
  ] as const) {
    page.drawRectangle({
      x,
      y: 83,
      width: column,
      height: 56,
      borderColor: line,
      borderWidth: 0.6,
    });
    imageBox(page, image, x + 10, 104, column - 20, 29);
    page.drawText(label, {
      x: x + 10,
      y: 91,
      font: bold,
      size: 6.6,
      color: muted,
    });
  }
  for (const [index, image] of [images[2], images[3]].entries()) {
    const attachment = pages[index + 1];
    attachment.drawRectangle({
      x: left,
      y: 818,
      width,
      height: 3,
      color: orange,
    });
    textBox(
      attachment,
      headingFonts,
      index === 0 ? "AADHAAR DOCUMENT" : "EMPLOYMENT DOCUMENT",
      left,
      802,
      width,
      25,
      16,
    );
    textBox(
      attachment,
      fonts,
      `${d.fullName}  |  ${p.name}`,
      left,
      771,
      width,
      22,
      8.5,
    );
    rule(attachment, 739, ink, 1);
    attachment.drawRectangle({
      x: left,
      y: 88,
      width,
      height: 633,
      borderColor: line,
      borderWidth: 0.6,
    });
    imageBox(attachment, image, left + 16, 104, width - 32, 601);
    watermark(attachment);
  }
  watermark(page);
  pages.forEach(footer);

  const bytes = await pdf.save();
  await getDb().$transaction(async (tx) => {
    await authorizeAdmissionProperty(stay.propertyId, false, tx);
    for (const id of ids)
      await writeAudit(tx, {
        action: "DOCUMENT_ACCESSED",
        subjectType: "Document",
        subjectId: id,
        actorId: actor.id,
        propertyId: stay.propertyId,
      });
  });
  return bytes;
}
