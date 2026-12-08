import { getMe } from "@/lib/auth";
import { heartbeat } from "@/lib/game";
import { subscribe } from "@/lib/hub";

// Server-Sent Events: pushes a GameSnapshot whenever the game changes. The stream closes
// itself before the platform time limit; EventSource reconnects automatically.
export const maxDuration = 300;
const STREAM_MS = 240_000;
const KEEPALIVE_MS = 10_000;

export async function GET(req: Request) {
  const me = await getMe();
  if (!me) return new Response("Unauthorized", { status: 401 });

  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (text: string) => {
        if (!closed) controller.enqueue(encoder.encode(text));
      };
      send("retry: 1000\n\n");
      if (me.teamId) void heartbeat(me.teamId);

      const unsubscribe = subscribe((json) => send(`data: ${json}\n\n`));
      const keepalive = setInterval(() => {
        send(": ping\n\n");
        if (me.teamId) void heartbeat(me.teamId).catch(() => {});
      }, KEEPALIVE_MS);
      const end = setTimeout(() => cleanup(), STREAM_MS);

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(keepalive);
        clearTimeout(end);
        unsubscribe();
        try { controller.close(); } catch {}
      };
      req.signal.addEventListener("abort", () => cleanup());
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
