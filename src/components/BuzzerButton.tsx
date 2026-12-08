"use client";
// The big red button. Fires on pointerdown (not click) so a tap registers the instant the
// finger lands, and supports Space/Enter for laptops.
import { useEffect, useState } from "react";

export type BuzzerLook = "ready" | "idle" | "pressed" | "answering" | "correct" | "wrong";

const CAP: Record<BuzzerLook, string> = {
  ready: "radial-gradient(circle at 50% 30%, #ff6b5e 0%, var(--color-buzz) 45%, var(--color-buzz-deep) 100%)",
  idle: "radial-gradient(circle at 50% 30%, #6b3a3a 0%, #4a2626 50%, #2b1717 100%)",
  pressed: "radial-gradient(circle at 50% 30%, #ff6b5e 0%, var(--color-buzz) 45%, var(--color-buzz-deep) 100%)",
  answering: "radial-gradient(circle at 50% 30%, #7ee787 0%, var(--color-accent) 45%, #1a6b2a 100%)",
  correct: "radial-gradient(circle at 50% 30%, #7ee787 0%, var(--color-accent) 45%, #1a6b2a 100%)",
  wrong: "radial-gradient(circle at 50% 30%, #6b3a3a 0%, #4a2626 50%, #2b1717 100%)",
};

export function BuzzerButton({
  look, label, sublabel, onBuzz, size = "min(74vw, 46dvh, 340px)",
}: {
  look: BuzzerLook;
  label: string;
  sublabel?: string;
  onBuzz?: () => void;
  size?: string;
}) {
  const [down, setDown] = useState(false);
  const armed = look === "ready" && !!onBuzz;
  const sunk = down || look === "pressed" || look === "answering" || look === "correct";

  useEffect(() => {
    if (!armed) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.code === "Space" || e.code === "Enter") && !e.repeat && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        onBuzz?.();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [armed, onBuzz]);

  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={!armed}
      onPointerDown={(e) => {
        if (!armed) return;
        e.preventDefault();
        setDown(true);
        onBuzz?.();
      }}
      onPointerUp={() => setDown(false)}
      onPointerLeave={() => setDown(false)}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative grid touch-none select-none place-items-center rounded-full outline-offset-8 [-webkit-touch-callout:none] ${armed ? "cursor-pointer" : "cursor-default"} ${look === "answering" ? "ring-pulse" : ""}`}
      style={{ width: size, height: size }}
    >
      {/* Housing */}
      <span
        className="absolute inset-0 rounded-full"
        style={{
          background: "linear-gradient(180deg, #2a313b 0%, #12161c 100%)",
          boxShadow: "inset 0 2px 0 rgb(255 255 255 / 0.08), 0 30px 60px -20px rgb(0 0 0 / 0.9), 0 0 0 1px rgb(255 255 255 / 0.05)",
        }}
      />
      {/* Cap: drops 8px when pressed, the shadow below it shrinks to match. */}
      <span
        className="absolute inset-[9%] rounded-full transition-[translate,box-shadow,background] duration-100 ease-out"
        style={{
          background: CAP[look],
          translate: sunk ? "0 6px" : "0 0",
          boxShadow: sunk
            ? "inset 0 4px 10px rgb(255 255 255 / 0.18), inset 0 -6px 14px rgb(0 0 0 / 0.35), 0 2px 0 #3d0c0b"
            : "inset 0 6px 14px rgb(255 255 255 / 0.22), inset 0 -10px 18px rgb(0 0 0 / 0.35), 0 10px 0 #3d0c0b, 0 14px 24px rgb(0 0 0 / 0.5)",
        }}
      />
      <span
        className="relative grid place-items-center gap-1 px-6 text-center transition-[translate] duration-100 ease-out"
        style={{ translate: sunk ? "0 6px" : "0 0" }}
      >
        <span className={`text-[clamp(1.75rem,9vw,3rem)] font-black uppercase leading-none tracking-tight ${look === "idle" || look === "wrong" ? "text-white/45" : "text-white"} drop-shadow-[0_2px_0_rgb(0_0_0/0.35)]`}>
          {label}
        </span>
        {sublabel ? (
          <span className={`max-w-[16ch] text-sm font-medium leading-snug ${look === "idle" || look === "wrong" ? "text-white/40" : "text-white/85"}`}>
            {sublabel}
          </span>
        ) : null}
      </span>
    </button>
  );
}
