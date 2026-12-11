import { handle } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { HttpError } from "@/lib/db";
import { IMAGE_TOO_LARGE, MAX_IMAGE_BYTES, saveImage } from "@/lib/images";

/** Uploads a question picture. The body is the raw file. Returns its id for the question. */
export async function POST(req: Request) {
  return handle(async () => {
    await requireRole("admin");
    const declared = Number(req.headers.get("content-length") ?? 0);
    if (declared > MAX_IMAGE_BYTES) throw new HttpError(413, IMAGE_TOO_LARGE);
    if (!req.body) throw new HttpError(400, "That file is empty.");
    const reader = req.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_IMAGE_BYTES) {
          void reader.cancel().catch(() => {});
          throw new HttpError(413, IMAGE_TOO_LARGE);
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const id = await saveImage(Buffer.concat(chunks, size));
    return { id };
  }, { write: false });
}
