"use client";
// Wraps host, scorer and admin screens: shows the staff password form until the device is
// signed in with the right role.
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { useMe } from "@/hooks/useMe";
import { api, ApiError } from "@/lib/client";
import { unlockAudio } from "@/lib/sounds";
import type { Me, Role } from "@/lib/types";
import { Button, buttonClass, Field, Input, Logo, Spinner } from "./ui";

export function StaffGate({ need = "staff", children }: { need?: Exclude<Role, "team">; children: (me: Me, signOut: () => void) => ReactNode }) {
  const { me, setMe, signOut, loading } = useMe();
  if (loading) return <div className="grid min-h-dvh place-items-center text-muted"><Spinner /></div>;

  const allowed = me && (me.role === "admin" || (need === "staff" && me.role === "staff"));
  if (allowed) return <>{children(me, signOut)}</>;

  if (me?.role === "staff" && need === "admin") {
    return (
      <main className="grid min-h-dvh place-content-center justify-items-center gap-4 px-4 text-center">
        <h1 className="text-2xl font-semibold">Admins only</h1>
        <p className="max-w-sm text-muted">The staff password opens the host and scorer screens. Sign in with the admin password to manage teams and rounds.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link href="/host" className={buttonClass("secondary")}>Host screen</Link>
          <Link href="/scorer" className={buttonClass("secondary")}>Scorer screen</Link>
          <Button variant="ghost" onClick={signOut}>Switch account</Button>
        </div>
      </main>
    );
  }
  return <StaffLogin onSignedIn={setMe} />;
}

function StaffLogin({ onSignedIn }: { onSignedIn: (me: Me) => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    unlockAudio();
    setBusy(true);
    setError("");
    try {
      onSignedIn(await api<Me>("/api/auth/staff", { password }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't sign in.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="contrib-grid grid min-h-dvh place-items-center px-4 py-10">
      <div className="grid w-full max-w-sm gap-8">
        <div className="rise flex justify-center"><Logo size={40} /></div>
        <form onSubmit={submit} className="panel rise grid gap-5 p-6" style={{ "--i": 1 } as React.CSSProperties}>
          <div className="grid gap-1.5">
            <h1 className="text-2xl font-semibold tracking-tight">Staff sign in</h1>
            <p className="text-sm text-muted">For the admin, host and scorer. Teams sign in on the buzzer page.</p>
          </div>
          <Field label="Password" error={error || undefined}>
            <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
          </Field>
          <Button type="submit" size="lg" busy={busy}>Sign in</Button>
        </form>
      </div>
    </main>
  );
}
