import { downloadTenantDocument } from "@/server/documents/tenant-service";
import { errorResponse } from "@/server/security/http";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const document = await downloadTenantDocument((await params).id);
    return new Response(new Uint8Array(document.bytes), {
      headers: {
        "Content-Type": document.mediaType,
        "Content-Disposition":
          "attachment; filename=\"document\"; filename*=UTF-8''" +
          encodeURIComponent(document.filename),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
