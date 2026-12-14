"use client";
import Image, { type ImageLoaderProps } from "next/image";
import { useState } from "react";
import { ArchitecturalPlaceholder } from "./architectural-placeholder";
import { CLOUDINARY_COVER_PATTERN } from "@/domain/discovery/public-property";

function cloudinaryLoader({ src, width }: ImageLoaderProps) {
  return src.replace(
    "/image/upload/",
    `/image/upload/c_limit,w_${width},q_auto/f_auto/`,
  );
}

const imageSizes = {
  card: "(max-width: 600px) 90vw, (max-width: 1100px) 44vw, (max-width: 1440px) 29vw, 420px",
  inset: "(max-width: 600px) 28vw, (max-width: 1100px) 16vw, 175px",
  "gallery-cover":
    "(max-width: 767px) 88vw, (max-width: 980px) 62vw, (max-width: 1440px) 46vw, 660px",
  "gallery-photo":
    "(max-width: 767px) 88vw, (max-width: 980px) 31vw, (max-width: 1440px) 23vw, 330px",
  "gallery-single": "(max-width: 1440px) 94vw, 1320px",
};

export function PropertyImage({
  src,
  name,
  fallback = "placeholder",
  placement = "card",
  eager = false,
}: {
  src: string;
  name: string;
  fallback?: "placeholder" | "omit";
  placement?: keyof typeof imageSizes;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    fallback === "omit" ? null : (
      <ArchitecturalPlaceholder />
    )
  ) : (
    <Image
      src={src}
      loader={CLOUDINARY_COVER_PATTERN.test(src) ? cloudinaryLoader : undefined}
      alt={name}
      width={960}
      height={720}
      // Cropping lives in CSS; omit Next/Image's default inline color for CSP.
      style={{ color: "" }}
      sizes={imageSizes[placement]}
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : undefined}
      onError={() => setFailed(true)}
    />
  );
}
