import { InputError } from "@/server/security/errors";
import { errorResponse, privateJson } from "@/server/security/http";
import { acceptRentPayment } from "@/server/services/finance/rent-checkout";

export async function POST(request: Request) {
  try {
    if (!request.body) throw new InputError();
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 64 * 1024) {
        await reader.cancel();
        throw new InputError();
      }
      chunks.push(value);
    }
    await acceptRentPayment(
      Buffer.concat(chunks),
      request.headers.get("x-razorpay-signature"),
    );
    return privateJson({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
