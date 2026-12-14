import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { canTransition, noticeState } from "@/domain/operations/domain";
import { operationsSchema } from "@/domain/operations/schemas";
import { localDateTimeToIso } from "@/domain/operations/time";
import {
  fictionalJpeg as jpeg,
  fictionalPng as png,
} from "../helpers/document-files";
import {
  fictionalPdf,
  safeFilename,
  validateFile,
  MAX_FILE_BYTES,
} from "@/domain/documents/validation";
describe("deliberate workflows", () => {
  it.each([
    ["MAINTENANCE", "OPEN", "IN_PROGRESS", true],
    ["MAINTENANCE", "CLOSED", "IN_PROGRESS", false],
    ["COMPLAINT", "OPEN", "RESOLVED", false],
    ["COMPLAINT", "UNDER_REVIEW", "RESOLVED", true],
    ["REQUEST", "SUBMITTED", "COMPLETED", false],
    ["REQUEST", "UNDER_REVIEW", "APPROVED", true],
  ] as const)("%s %s to %s", (k, a, b, valid) =>
    expect(canTransition(k, a, b)).toBe(valid),
  );
  it("rejects browser scope and actor injection", () => {
    const d = {
      key: randomUUID(),
      action: "request.create",
      kind: "MAINTENANCE",
      title: "Fan",
      description: "Needs repair",
      priority: "NORMAL",
      category: "ELECTRICAL",
    };
    for (const field of [
      "propertyId",
      "tenantId",
      "createdBy",
      "origin",
      "assignedStaffId",
    ])
      expect(
        operationsSchema.safeParse({ ...d, [field]: randomUUID() }).success,
      ).toBe(false);
    expect(
      operationsSchema.safeParse({ ...d, category: "NOISE" }).success,
    ).toBe(false);
  });
  it("derives expiry without mutating publication history", () =>
    expect(
      noticeState({ status: "PUBLISHED", expiresAt: new Date("2020-01-01") }),
    ).toBe("EXPIRED"));
  it("converts property local schedules and rejects nonexistent times", () => {
    expect(localDateTimeToIso("2026-09-16T10:00", "Asia/Kolkata")).toBe(
      "2026-09-16T04:30:00.000Z",
    );
    expect(() =>
      localDateTimeToIso("2026-03-08T02:30", "America/New_York"),
    ).toThrow();
  });
});
describe("document validation", () => {
  it("keeps the fictional PDF page and cross-reference offsets valid", () => {
    const pdf = fictionalPdf.toString();
    const start = Number(/startxref\n(\d+)/.exec(pdf)![1]);
    expect(pdf.slice(start)).toMatch(/^xref\n0 6\n/);
    const entries = pdf.slice(start).split("\n").slice(3, 8);
    entries.forEach((entry, i) => {
      expect(pdf.slice(Number(entry.slice(0, 10)))).toMatch(
        new RegExp(`^${i + 1} 0 obj\\n`),
      );
    });
    expect(pdf).toContain("/Type /Page /Parent 2 0 R");
    expect(pdf).toContain("FICTIONAL APNASTAY test document");
  });
  it.each([
    ["fiction.pdf", "application/pdf", fictionalPdf],
    ["image.png", "image/png", png],
    ["image.jpg", "image/jpeg", jpeg],
  ])("accepts supported signatures for %s", (name, mime, bytes) => {
    const result = validateFile(String(name), String(mime), bytes as Buffer);
    expect(result.storageKey).toMatch(/^[a-f0-9-]{36}$/);
    expect(result.storageKey).not.toContain(String(name));
  });
  it.each([
    ["x.html", "text/html"],
    ["x.svg", "image/svg+xml"],
    ["x.js", "application/javascript"],
    ["x.zip", "application/zip"],
    ["x.exe", "application/octet-stream"],
    ["x.jpg", "application/pdf"],
    ["x.pdf", "image/png"],
  ])("rejects unsupported or mismatched %s", (name, mime) =>
    expect(() => validateFile(name, mime, fictionalPdf)).toThrow(),
  );
  it("rejects forged magic bytes and excessive sizes", () => {
    expect(() =>
      validateFile("x.pdf", "application/pdf", Buffer.from("<html>bad</html>")),
    ).toThrow();
    expect(() => validateFile("x.png", "image/png", fictionalPdf)).toThrow();
    expect(() =>
      validateFile(
        "x.pdf",
        "application/pdf",
        Buffer.alloc(MAX_FILE_BYTES + 1),
      ),
    ).toThrow();
    expect(() =>
      validateFile("x.png", "image/png", Buffer.alloc(10 * 1024 * 1024 + 1)),
    ).toThrow();
  });
  it("normalizes paths and control characters and bounds filenames", () => {
    expect(safeFilename("../../secrets.pdf")).toBe("secrets.pdf");
    expect(safeFilename("C:\\fakepath\\evil\r\n.pdf")).toBe("evil.pdf");
    expect(() => safeFilename("x".repeat(121) + ".pdf")).toThrow();
    expect(
      validateFile("x.pdf", "application/pdf", fictionalPdf).storageKey,
    ).not.toBe(
      validateFile("x.pdf", "application/pdf", fictionalPdf).storageKey,
    );
  });
});
