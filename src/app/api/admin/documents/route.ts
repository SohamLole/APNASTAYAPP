import { requirePropertyAdmin } from "@/server/authorization/guards";
import { uploadDocument, scanDocument } from "@/server/documents/service";
import { MAX_FILE_BYTES } from "@/domain/documents/validation";
import {
  errorResponse,
  privateJson,
  requireSameOrigin,
  readJson,
} from "@/server/security/http";
import { InputError } from "@/server/security/errors";
import { z } from "zod";
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    await requirePropertyAdmin();
    if (
      !request.headers.get("content-type")?.startsWith("multipart/form-data") ||
      !request.body
    )
      throw new InputError();
    const reader = request.body.getReader(),
      chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const r = await reader.read();
      if (r.done) break;
      size += r.value.length;
      if (size > MAX_FILE_BYTES + 32768) {
        await reader.cancel();
        throw new InputError();
      }
      chunks.push(r.value);
    }
    const form = await new Response(Buffer.concat(chunks), {
      headers: { "content-type": request.headers.get("content-type")! },
    }).formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new InputError();
    const metadata = Object.fromEntries(
      [...form.entries()].filter(([k]) => k !== "file"),
    );
    return privateJson(
      await uploadDocument(metadata, {
        name: file.name,
        type: file.type,
        bytes: new Uint8Array(await file.arrayBuffer()),
      }),
      201,
    );
  } catch (e) {
    return errorResponse(e);
  }
}
export async function PATCH(request: Request) {
  try {
    requireSameOrigin(request);
    const d = await readJson(request, z.object({ id: z.uuid() }).strict());
    return privateJson(await scanDocument(d.id));
  } catch (e) {
    return errorResponse(e);
  }
}
