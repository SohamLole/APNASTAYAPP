import { InputError } from "@/server/security/errors";
import {
  errorResponse,
  privateJson,
  requireSameOrigin,
} from "@/server/security/http";
import {
  UIDAI_MAX_PACKAGE_BYTES,
  verifyUidaiOfflinePackage,
} from "@/server/identity/uidai-offline";

const MAX_MULTIPART_BYTES = UIDAI_MAX_PACKAGE_BYTES + 32 * 1024;

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const contentType = request.headers.get("content-type");
    if (!contentType?.startsWith("multipart/form-data") || !request.body)
      throw new InputError();
    const declared = Number(request.headers.get("content-length") ?? "0");
    if (declared > MAX_MULTIPART_BYTES) throw new InputError();
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > MAX_MULTIPART_BYTES) {
        await reader.cancel();
        throw new InputError();
      }
      chunks.push(chunk.value);
    }
    const multipartBytes = Buffer.concat(chunks);
    try {
      const form = await new Response(multipartBytes, {
        headers: { "content-type": contentType },
      }).formData();
      const file = form.get("package");
      const shareCode = form.get("shareCode");
      if (
        !(file instanceof File) ||
        typeof shareCode !== "string" ||
        file.size > UIDAI_MAX_PACKAGE_BYTES
      )
        throw new InputError();
      const bytes = new Uint8Array(await file.arrayBuffer());
      try {
        return privateJson(
          await verifyUidaiOfflinePackage({
            bytes,
            mediaType: file.type,
            shareCode,
            consent: form.get("consent") === "yes",
          }),
          201,
        );
      } finally {
        bytes.fill(0);
      }
    } finally {
      multipartBytes.fill(0);
      for (const chunk of chunks) chunk.fill(0);
    }
  } catch (error) {
    return errorResponse(error);
  }
}
