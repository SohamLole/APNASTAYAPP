"use client";
import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import type { uploadSlots } from "@/domain/admission/schema";

const scanRequestLimit = 4 * 1024 * 1024;

async function prepareScan(file: File, slot: (typeof uploadSlots)[number]) {
  const signature = slot === "signature" || slot === "owner-signature";
  const portrait = slot === "photo" || slot === "owner-photo";
  const [width, height, targetBytes] = signature
    ? [1300, 750, 350 * 1024]
    : portrait
      ? [1400, 1800, 650 * 1024]
      : [2600, 3400, 2 * 1024 * 1024];
  if (file.size <= targetBytes) return file;
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, width / bitmap.width, height / bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Choose a smaller JPEG or PNG scan.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.94, 0.9]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality),
      );
      if (
        blob &&
        blob.type === "image/jpeg" &&
        blob.size < file.size &&
        blob.size <= scanRequestLimit
      )
        return new File([blob], "scan.jpg", { type: blob.type });
    }
    if (file.size <= scanRequestLimit) return file;
    throw new Error("Choose a smaller JPEG or PNG scan.");
  } finally {
    bitmap.close();
  }
}

export function ScanUpload({
  slot,
  label,
  token,
  propertyId,
  inline = false,
  existingId,
  onUploaded,
  presentation,
}: {
  slot: (typeof uploadSlots)[number];
  label: string;
  token?: string;
  propertyId?: string;
  inline?: boolean;
  existingId?: string;
  onUploaded?: (id: string) => void;
  presentation?: "portrait" | "signature";
}) {
  const inputId = useId();
  const [preview, setPreview] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const url = useRef("");
  useEffect(
    () => () => {
      if (url.current) URL.revokeObjectURL(url.current);
    },
    [],
  );
  async function upload(file?: File) {
    if (!file) return;
    onUploaded?.("");
    setPending(true);
    setMessage("");
    if (url.current) URL.revokeObjectURL(url.current);
    setPreview("");
    try {
      if (
        !["image/png", "image/jpeg"].includes(file.type) ||
        file.size > 10 * 1024 * 1024
      )
        throw new Error("Choose a JPEG or PNG up to 10 MB.");
      const form = new FormData();
      const scan = await prepareScan(file, slot);
      form.set("file", scan);
      form.set("slot", slot);
      if (token) form.set("token", token);
      if (propertyId) form.set("propertyId", propertyId);
      const response = await fetch("/api/admission/uploads", {
        method: "POST",
        body: form,
      });
      if (response.status === 413)
        throw new Error("Choose a smaller JPEG or PNG scan.");
      const body = await response.json().catch(() => null);
      if (!response.ok || typeof body?.id !== "string")
        throw new Error(
          body?.error ?? "The scan could not be saved. Try again.",
        );
      url.current = URL.createObjectURL(scan);
      setPreview(url.current);
      onUploaded?.(body.id);
      setMessage("Scan saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setPending(false);
    }
  }
  const src =
    preview || (existingId ? `/api/admission/documents/${existingId}` : "");
  return (
    <div
      className={`admission-scan ${inline ? "inline" : ""} ${presentation ? `admission-scan-${presentation}` : ""}`}
    >
      <label htmlFor={inputId}>{label}</label>
      {inline &&
        (src ? (
          <div className="admission-scan-image">
            <Image unoptimized src={src} alt={label} width={140} height={120} />
          </div>
        ) : presentation ? (
          <div className="admission-scan-placeholder" aria-hidden="true">
            {presentation === "portrait"
              ? "Passport photograph"
              : "Scanned signature"}
          </div>
        ) : null)}
      <input
        id={inputId}
        type="file"
        accept="image/png,image/jpeg"
        disabled={pending}
        onChange={(e) => void upload(e.target.files?.[0])}
      />
      {src && (
        <a href={src} target="_blank" rel="noreferrer">
          View scan
        </a>
      )}
      <small role="status">
        {pending ? "Uploading scan…" : message || "JPEG or PNG · maximum 10 MB"}
      </small>
    </div>
  );
}
