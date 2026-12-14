import { generatePoliceRecord } from "@/server/documents/police-record";
import { errorResponse } from "@/server/security/http";
import { limitRequest } from "@/server/security/rate-limit";
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await limitRequest(request, "police-record", 30);
    const bytes = await generatePoliceRecord((await context.params).id);
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Cache-Control": "no-store",
        "Content-Disposition": 'inline; filename="tenant-police-record.pdf"',
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
