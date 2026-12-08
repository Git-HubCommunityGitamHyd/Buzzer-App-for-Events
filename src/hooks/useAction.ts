"use client";
// Runs a POST to the game API with a busy flag, so buttons can't fire twice while a request
// is in flight, and reports server errors through the given callback.
import { useCallback, useState } from "react";
import { api, ApiError } from "@/lib/client";

export function useAction(onError: (message: string) => void) {
  const [busy, setBusy] = useState<string | null>(null);

  const run = useCallback(
    async <T,>(key: string, body: unknown, path = "/api/game"): Promise<T | null> => {
      setBusy(key);
      try {
        return await api<T>(path, body);
      } catch (err) {
        onError(err instanceof ApiError ? err.message : "Something went wrong.");
        return null;
      } finally {
        setBusy(null);
      }
    },
    [onError],
  );

  return { run, busy };
}
