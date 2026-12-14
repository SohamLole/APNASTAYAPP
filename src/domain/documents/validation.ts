import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { OperationError } from "@/server/security/errors";
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
// Complete one-page fictional fixture, including cross-reference offsets.
// The development scanner recognizes only these exact bytes, never arbitrary PDFs.
export const fictionalPdf = (() => {
  const content =
    "BT /F1 12 Tf 20 60 Td (FICTIONAL APNASTAY test document) Tj ET\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 100] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}endstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const start = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  pdf += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join("");
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return Buffer.from(pdf);
})();
export function safeFilename(name: string) {
  const base = path.posix
    .basename(name.replaceAll("\\", "/"))
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, "")
    .replace(/[^\p{L}\p{N} ._()-]/gu, "_")
    .replace(/^\.+/, "")
    .trim();
  if (!base || base.length > 120)
    throw new OperationError("Use a filename between 1 and 120 characters.");
  return base;
}
export function validateFile(
  name: string,
  declared: string,
  bytes: Uint8Array,
) {
  const filename = safeFilename(name),
    ext = path.extname(filename).toLowerCase(),
    b = Buffer.from(bytes);
  const types: Record<string, string> = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
  };
  const mime = types[ext];
  if (!mime || mime !== declared)
    throw new OperationError(
      "Upload a PDF, JPEG or PNG with a matching filename and media type.",
    );
  if (
    !b.length ||
    b.length > (mime === "application/pdf" ? MAX_FILE_BYTES : 10 * 1024 * 1024)
  )
    throw new OperationError(
      "Files must be non-empty and at most 15 MB for PDFs or 10 MB for images.",
    );
  const valid =
    mime === "application/pdf"
      ? b.subarray(0, 5).toString() === "%PDF-" &&
        b.subarray(-1024).includes(Buffer.from("%%EOF"))
      : mime === "image/jpeg"
        ? b.length > 4 &&
          b[0] === 255 &&
          b[1] === 216 &&
          b[2] === 255 &&
          b.at(-2) === 255 &&
          b.at(-1) === 217
        : b.length >= 33 &&
          b
            .subarray(0, 8)
            .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
          b.subarray(12, 16).toString() === "IHDR" &&
          b.subarray(-8, -4).toString() === "IEND";
  if (!valid)
    throw new OperationError(
      "The file contents do not match a supported document type.",
    );
  return {
    filename,
    mediaType: mime,
    size: b.length,
    storageKey: randomUUID(),
    sha256: createHash("sha256").update(b).digest("hex"),
  };
}
