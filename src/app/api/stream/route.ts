import { getSessionReader } from "@/lib/auth";
import { heartbeat } from "@/lib/game";
import { subscribe } from "@/lib/hub";

// Server-Sent Events: pushes a GameSnapshot whenever the game changes. The stream closes
// itself before the platform time limit; EventSource reconnects automatically.
export const maxDuration = 300;
const STREAM_MS = 240_000;
const KEEPALIVE_MS = 10_000;

export async function GET(req: Request) {
  const readSession = await getSessionReader();
  const me = await readSession();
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
      if (me.teamId) void heartbeat(me.teamId).catch(() => {});

      const view = me.role === "team" ? { eventId: me.eventId, teamId: me.teamId } : "staff";
      const unsubscribe = subscribe(view, (json) => send(`data: ${json}\n\n`));
      let checkingSession = false;
      const keepalive = setInterval(async () => {
        if (checkingSession || closed) return;
        checkingSession = true;
        try {
          if (!(await readSession())) return cleanup();
          if (closed) return;
          send(": ping\n\n");
          if (me.teamId) await heartbeat(me.teamId);
        } catch {
          cleanup();
        } finally {
          checkingSession = false;
        }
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
      if (req.signal.aborted) cleanup();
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
