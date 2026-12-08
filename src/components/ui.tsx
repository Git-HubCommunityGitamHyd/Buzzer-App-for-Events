"use client";
// Small design-system pieces shared by every screen.
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import type { Connection } from "@/hooks/useGame";

import { buttonClass, type Size, type Variant } from "./button";

export { buttonClass };

export function Button({
  variant = "primary", size = "md", className = "", busy, children, ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; busy?: boolean }) {
  return (
    <button {...props} disabled={props.disabled || busy} aria-busy={busy} className={buttonClass(variant, size, className)}>
      {busy ? <Spinner /> : null}
      {children}
    </button>
  );
}

export function Spinner() {
  return <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />;
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="grid gap-2 text-sm">
      <span className="font-medium text-fg">{label}</span>
      {children}
      {error ? <span className="text-danger">{error}</span> : hint ? <span className="text-muted">{hint}</span> : null}
    </label>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`h-11 w-full rounded-xl bg-bg px-3.5 text-[15px] text-fg placeholder:text-subtle shadow-[0_0_0_1px_rgb(255_255_255/0.1)] outline-none transition-shadow duration-150 focus:shadow-[0_0_0_2px_var(--color-accent)] ${props.className ?? ""}`}
    />
  );
}

export function Logo({ size = 32, withName = true }: { size?: number; withName?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5 rounded-lg">
      <Image
        src="/club-logo.png" alt="GitHub Community GITAM Hyd logo" width={size} height={size}
        className="rounded-full outline outline-1 -outline-offset-1 outline-white/10" priority
      />
      {withName ? (
        <span className="leading-tight">
          <span className="block text-sm font-semibold">GitHub Community</span>
          <span className="block text-[11px] font-medium text-muted">GITAM Hyd</span>
        </span>
      ) : null}
    </Link>
  );
}

const CONNECTION_COPY: Record<Connection, { label: string; color: string }> = {
  connecting: { label: "Connecting", color: "bg-warn" },
  live: { label: "Connected", color: "bg-accent" },
  fallback: { label: "Reconnecting", color: "bg-warn" },
  "signed-out": { label: "Signed out", color: "bg-danger" },
};

/** Connection status. The dot carries real state, so it's the one place we use one. */
export function ConnectionBadge({ connection }: { connection: Connection }) {
  const c = CONNECTION_COPY[connection];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1 text-xs text-muted" role="status">
      <span className={`size-1.5 rounded-full ${c.color}`} />
      {c.label}
    </span>
  );
}

/** Transient message at the bottom of the screen. */
export function useToast() {
  const [toast, setToast] = useState<{ text: string; tone: "error" | "info"; id: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((text: string, tone: "error" | "info" = "error") => {
    clearTimeout(timer.current);
    setToast({ text, tone, id: Date.now() });
    timer.current = setTimeout(() => setToast(null), 3200);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const node = toast ? (
    <div className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 flex justify-center px-4">
      <div
        key={toast.id}
        role="alert"
        className={`rise max-w-md rounded-xl px-4 py-3 text-sm font-medium shadow-[0_10px_30px_-10px_rgb(0_0_0/0.8)] ${
          toast.tone === "error" ? "bg-[#2d1517] text-[#ffb3ad] shadow-[0_0_0_1px_rgb(248_81_73/0.3)]" : "bg-surface-2 text-fg"
        }`}
      >
        {toast.text}
      </div>
    </div>
  ) : null;
  return { show, node };
}

/** Promise-based confirm dialog built on <dialog>. */
export function useConfirm() {
  const ref = useRef<HTMLDialogElement>(null);
  const resolver = useRef<(v: string | null) => void>(undefined);
  const [opts, setOpts] = useState<{ title: string; body?: ReactNode; actions: { id: string; label: string; variant?: Variant }[] } | null>(null);

  const ask = (o: NonNullable<typeof opts>) =>
    new Promise<string | null>((resolve) => {
      resolver.current = resolve;
      setOpts(o);
      requestAnimationFrame(() => ref.current?.showModal());
    });

  const close = (v: string | null) => {
    ref.current?.close();
    resolver.current?.(v);
    resolver.current = undefined;
  };

  const node = (
    <dialog
      ref={ref}
      onCancel={(e) => { e.preventDefault(); close(null); }}
      className="m-auto w-[min(92vw,420px)] rounded-[20px] bg-surface p-0 text-fg shadow-[0_0_0_1px_rgb(255_255_255/0.08),0_30px_80px_-20px_rgb(0_0_0/0.9)] backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      {opts ? (
        <div className="grid gap-4 p-5">
          <h2 className="text-lg font-semibold">{opts.title}</h2>
          {opts.body ? <div className="text-sm leading-relaxed text-muted">{opts.body}</div> : null}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => close(null)}>Cancel</Button>
            {opts.actions.map((a) => (
              <Button key={a.id} variant={a.variant ?? "primary"} onClick={() => close(a.id)}>{a.label}</Button>
            ))}
          </div>
        </div>
      ) : null}
    </dialog>
  );
  return { ask, node };
}

export function EmptyState({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid place-items-center gap-3 rounded-2xl px-6 py-12 text-center shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">
      <p className="text-base font-medium">{title}</p>
      {body ? <p className="max-w-sm text-sm text-muted">{body}</p> : null}
      {action}
    </div>
  );
}

export function TeamSwatch({ color, size = 10 }: { color: string; size?: number }) {
  return <span className="inline-block shrink-0 rounded-[3px]" style={{ background: color, width: size, height: size }} aria-hidden />;
}
