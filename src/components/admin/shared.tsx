"use client";
// Building blocks shared by the admin screens: section layout, data loading, status pill.
import { useCallback, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { api, ApiError } from "@/lib/client";
import type { EventStatus } from "@/lib/types";

export type Toast = (message: string, tone?: "error" | "info") => void;

/** Titled block. `content-start` keeps the heading pinned to the top when a grid row is taller. */
export function Section({ title, description, action, children }: { title: string; description?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid content-start gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h2 className="text-xl font-semibold tracking-tight text-balance">{title}</h2>
          {description ? <p className="max-w-[70ch] text-sm text-pretty text-muted">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * Loads JSON from an admin endpoint. Refetches when `refreshKey` changes (pass the live
 * game version so lists follow the game) and exposes `reload` for after a save.
 */
export function useApiData<T>(path: string, toast: Toast, refreshKey?: unknown) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api<T>(path)
      .then((d) => { if (!cancelled) { setData(d); setError(null); } })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError) setError(err);
        toast(err instanceof ApiError ? err.message : "Couldn't load data.");
      });
    return () => { cancelled = true; };
  }, [path, toast, refreshKey, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, reload };
}

const STATUS_COPY: Record<EventStatus, { label: string; className: string }> = {
  draft: { label: "Draft", className: "bg-white/5 text-muted" },
  open: { label: "Check-in open", className: "bg-[#d2992226] text-warn" },
  live: { label: "Live", className: "bg-accent-soft text-accent" },
  ended: { label: "Ended", className: "bg-white/5 text-subtle" },
};

export function StatusPill({ status }: { status: EventStatus }) {
  const s = STATUS_COPY[status];
  return <span className={`inline-flex h-7 items-center rounded-full px-3 text-xs font-medium ${s.className}`}>{s.label}</span>;
}

/** Round icon button with a 40px hit area. */
export function IconButton({ tone = "neutral", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "neutral" | "danger"; "aria-label": string }) {
  const hover = tone === "danger" ? "hover:bg-danger-soft hover:text-danger" : "hover:bg-white/5 hover:text-fg";
  return (
    <button
      type="button"
      {...props}
      className={`grid size-10 shrink-0 place-items-center rounded-full text-muted transition-[background-color,color,scale] duration-150 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-30 ${hover} ${className}`}
    />
  );
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="grid gap-1">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="tnum text-2xl font-semibold">{value}</dd>
    </div>
  );
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`h-11 w-full rounded-xl bg-bg px-3 text-[15px] shadow-[0_0_0_1px_rgb(255_255_255/0.1)] outline-none focus:shadow-[0_0_0_2px_var(--color-accent)] ${props.className ?? ""}`}
    />
  );
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={`min-h-32 w-full rounded-xl bg-bg px-3.5 py-3 text-[15px] leading-relaxed text-fg placeholder:text-subtle shadow-[0_0_0_1px_rgb(255_255_255/0.1)] outline-none transition-shadow duration-150 focus:shadow-[0_0_0_2px_var(--color-accent)] ${props.className ?? ""}`}
    />
  );
}

/** Downloads rows as a CSV file. */
export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    // Spreadsheet apps can treat quoted text as a formula.
    const text = typeof v === "string" && /^(?:[\t\r\n]|\s*[=+@-])/.test(v) ? `'${v}` : String(v);
    return `"${text.replaceAll('"', '""')}"`;
  };
  const csv = rows.map((r) => r.map(esc).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const fileSafe = (name: string) => name.replace(/[^\w-]+/g, "_");

export const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);
