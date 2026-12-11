"use client";
// Live game state for any signed-in screen. Uses the /api/stream event stream and falls
// back to polling /api/state while the stream is down (flaky hall Wi-Fi, proxies, etc.).
import { useEffect, useRef, useState } from "react";
import type { GameSnapshot } from "@/lib/types";

const FALLBACK_POLL_MS = 1500;
const STREAM_RETRY_MS = 10_000;
const STREAM_FRESHNESS_MS = 30_000;

export type Connection = "connecting" | "live" | "fallback" | "signed-out";

export function useGame() {
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [connection, setConnection] = useState<Connection>("connecting");
  const latest = useRef(-1);

  useEffect(() => {
    let es: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let disposed = false;
    let pending: AbortController | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let watchdog: ReturnType<typeof setTimeout> | null = null;

    const accept = (s: GameSnapshot) => {
      // Streams from different server instances can arrive out of order; keep the newest.
      if (s.version < latest.current) return;
      latest.current = s.version;
      setSnapshot(s);
    };

    const fetchOnce = async () => {
      if (pending) return;
      const request = new AbortController();
      pending = request;
      const timeout = setTimeout(() => request.abort(), STREAM_RETRY_MS);
      try {
        const res = await fetch("/api/state", {
          cache: "no-store", signal: request.signal,
        });
        if (disposed || request.signal.aborted) return;
        if (res.status === 401) {
          disposed = true;
          es?.close();
          stopPolling();
          if (retry) clearTimeout(retry);
          if (watchdog) clearTimeout(watchdog);
          setSnapshot(null);
          setConnection("signed-out");
        } else if (res.ok) {
          const next: GameSnapshot = await res.json();
          if (!disposed && !request.signal.aborted) accept(next);
        }
      } catch {
        // The next poll can recover from a dropped request or an incomplete response.
      } finally {
        clearTimeout(timeout);
        if (pending === request) pending = null;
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
      pending?.abort();
      pending = null;
    };

    const connect = () => {
      if (retry) clearTimeout(retry);
      retry = null;
      const source = new EventSource("/api/stream");
      es = source;
      const expectRefresh = () => {
        if (disposed || es !== source) return;
        if (watchdog) clearTimeout(watchdog);
        watchdog = setTimeout(() => {
          source.close();
          startPolling();
          connect();
        }, STREAM_FRESHNESS_MS);
      };
      expectRefresh();
      source.addEventListener("tick", expectRefresh);
      source.onmessage = (e) => {
        if (disposed || es !== source) return;
        let next: GameSnapshot;
        try { next = JSON.parse(e.data); } catch { return; }
        if (next.version < latest.current) return;
        expectRefresh();
        stopPolling();
        setConnection("live");
        accept(next);
      };
      source.onerror = () => {
        if (disposed || es !== source) return;
        startPolling();
        // EventSource does not retry a terminal HTTP response.
        if (source.readyState === EventSource.CLOSED && !retry) {
          if (watchdog) clearTimeout(watchdog);
          retry = setTimeout(connect, STREAM_RETRY_MS);
        }
      };
    };

    // Phones suspend background tabs: reconnect fresh when the screen comes back.
    const onVisible = () => {
      if (disposed || document.visibilityState !== "visible") return;
      es?.close();
      startPolling();
      connect();
    };

    startPolling();
    connect();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      es?.close();
      stopPolling();
      if (retry) clearTimeout(retry);
      if (watchdog) clearTimeout(watchdog);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return { snapshot, connection };
}
