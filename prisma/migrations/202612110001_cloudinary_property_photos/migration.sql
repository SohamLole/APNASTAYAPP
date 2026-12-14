ALTER TABLE "PropertyMedia" DROP CONSTRAINT "media_public_rendition";

ALTER TABLE "PropertyMedia" ADD CONSTRAINT "media_public_rendition" CHECK (
  "listingStatus" <> 'PUBLISHED' OR (
    (
      "storageKey" ~ '^/properties/[a-z0-9][a-z0-9-]*\.(jpg|jpeg|png|webp|avif)$'
      OR "storageKey" ~ '^https://res\.cloudinary\.com/[a-z0-9_-]{1,50}/image/upload/v[0-9]{1,20}/apnastay/properties/[0-9a-f-]{36}-[0-9a-f-]{36}\.(jpg|jpeg|png|webp|avif)$'
    )
    AND length(btrim("altText")) > 0
  )
);
