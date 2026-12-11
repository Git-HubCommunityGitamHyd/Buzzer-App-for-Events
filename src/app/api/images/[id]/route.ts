import { requireRole } from "@/lib/auth";
import { HttpError } from "@/lib/db";
import { loadImage } from "@/lib/images";
import { ImageId } from "@/lib/schemas";

const privateHeaders = { "Cache-Control": "private, no-store" };

/**
 * Serves a question picture to staff screens (host, stage, admin). Teams never get one: a
 * picture can give the question away before it's asked. Recheck the role on every request
 * because the same browser can switch from a staff login to a team login.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/images/[id]">) {
  try {
    await requireRole("staff");
    const id = ImageId.safeParse((await ctx.params).id);
    const image = id.success ? await loadImage(id.data) : null;
    if (!image) return new Response("Not found", { status: 404, headers: privateHeaders });
    return new Response(new Uint8Array(image.data), {
      headers: {
        "Content-Type": image.type,
        ...privateHeaders,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (err) {
    if (err instanceof HttpError) return new Response(err.message, { status: err.status, headers: privateHeaders });
    throw err;
  }
}
