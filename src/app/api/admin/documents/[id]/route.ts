import { downloadDocument } from "@/server/documents/service";
import { errorResponse } from "@/server/security/http";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const d = await downloadDocument((await params).id);
    return new Response(new Uint8Array(d.bytes), {
      headers: {
        "Content-Type": d.mediaType,
        "Content-Disposition":
          "attachment; filename=\"document\"; filename*=UTF-8''" +
          encodeURIComponent(d.filename),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
