"use client";
// Who is signed in on this device (from the login cookie, checked by the server).
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { Me } from "@/lib/types";

export function useMe() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);

  const refresh = useCallback(async () => {
    try {
      const res = await api<{ me: Me | null }>("/api/auth/me");
      setMe(res.me);
    } catch {
      setMe(null);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    api<{ me: Me | null }>("/api/auth/me")
      .then((res) => !cancelled && setMe(res.me))
      .catch(() => !cancelled && setMe(null));
    return () => { cancelled = true; };
  }, []);

  const signOut = useCallback(async () => {
    await api("/api/auth/logout", {}).catch(() => {});
    setMe(null);
  }, []);

  return { me, setMe, refresh, signOut, loading: me === undefined };
}
