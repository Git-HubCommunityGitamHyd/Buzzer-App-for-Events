"use client";
// Live game state for any signed-in screen. Uses the /api/stream event stream and falls
// back to polling /api/state while the stream is down (flaky hall Wi-Fi, proxies, etc.).
import { useEffect, useRef, useState } from "react";
import type { GameSnapshot } from "@/lib/types";

const FALLBACK_POLL_MS = 1500;

export type Connection = "connecting" | "live" | "fallback" | "signed-out";

export function useGame() {
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [connection, setConnection] = useState<Connection>("connecting");
  const latest = useRef(-1);

  useEffect(() => {
    let es: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let disposed = false;

    const accept = (s: GameSnapshot) => {
      // Streams from different server instances can arrive out of order; keep the newest.
      if (s.version < latest.current) return;
      latest.current = s.version;
      setSnapshot(s);
    };

    const fetchOnce = async () => {
      const res = await fetch("/api/state", { cache: "no-store" }).catch(() => null);
      if (!res || disposed) return;
      if (res.status === 401) {
        disposed = true;
        es?.close();
        stopPolling();
        setSnapshot(null);
        setConnection("signed-out");
        return;
      }
      if (res.ok) {
        const next = await res.json();
        if (!disposed) accept(next);
      }
    };

    const startPolling = () => {
      if (poll) return;
      setConnection("fallback");
      void fetchOnce();
      poll = setInterval(fetchOnce, FALLBACK_POLL_MS);
    };
    const stopPolling = () => {
      if (poll) clearInterval(poll);
      poll = null;
    };

    const connect = () => {
      es = new EventSource("/api/stream");
      es.onmessage = (e) => {
        if (disposed) return;
        stopPolling();
        setConnection("live");
        accept(JSON.parse(e.data));
      };
      es.onerror = () => {
        if (disposed) return;
        // EventSource retries on its own; poll meanwhile so nobody misses a question.
        startPolling();
      };
    };

    // Phones suspend background tabs: reconnect fresh when the screen comes back.
    const onVisible = () => {
      if (disposed || document.visibilityState !== "visible") return;
      es?.close();
      void fetchOnce();
      connect();
    };

    connect();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      es?.close();
      stopPolling();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return { snapshot, connection };
}
