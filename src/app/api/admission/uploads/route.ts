import { uploadAdmissionImage } from "@/server/services/admissions/tenant-admission";
import {
  errorResponse,
  privateJson,
  requireSameOrigin,
} from "@/server/security/http";
import { InputError } from "@/server/security/errors";
import { limitRequest } from "@/server/security/rate-limit";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    await limitRequest(request, "admission-upload", 40);
    const contentType = request.headers.get("content-type");
    if (!contentType?.startsWith("multipart/form-data") || !request.body)
      throw new InputError();
    const reader = request.body.getReader(),
      chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 10 * 1024 * 1024 + 32768) {
        await reader.cancel();
        throw new InputError();
      }
      chunks.push(value);
    }
    const form = await new Response(Buffer.concat(chunks), {
      headers: { "content-type": contentType },
    }).formData();
    return privateJson(await uploadAdmissionImage(form), 201);
  } catch (error) {
    return errorResponse(error);
  }
}
