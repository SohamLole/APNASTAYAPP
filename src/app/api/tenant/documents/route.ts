import { uploadTenantDocument } from "@/server/documents/tenant-service";
import { MAX_FILE_BYTES } from "@/domain/documents/validation";
import {
  errorResponse,
  privateJson,
  requireSameOrigin,
} from "@/server/security/http";
import { InputError } from "@/server/security/errors";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    if (
      !request.headers.get("content-type")?.startsWith("multipart/form-data") ||
      !request.body
    )
      throw new InputError();
    const reader = request.body.getReader(),
      chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > MAX_FILE_BYTES + 32768) {
        await reader.cancel();
        throw new InputError();
      }
      chunks.push(part.value);
    }
    const form = await new Response(Buffer.concat(chunks), {
      headers: { "content-type": request.headers.get("content-type")! },
    }).formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new InputError();
    return privateJson(
      await uploadTenantDocument(
        {
          category: form.get("category"),
          ...(form.get("requestId")
            ? { requestId: form.get("requestId") }
            : {}),
        },
        {
          name: file.name,
          type: file.type,
          bytes: new Uint8Array(await file.arrayBuffer()),
        },
      ),
      201,
    );
  } catch (error) {
    return errorResponse(error);
  }
}
