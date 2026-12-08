"use client";
// Bottom sheet on phones, centered dialog on larger screens. Built on <dialog> for focus
// trapping and Escape handling.
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "@phosphor-icons/react";

const WIDTHS = { md: "sm:w-[min(92vw,460px)]", lg: "sm:w-[min(94vw,760px)]" } as const;

export function Sheet({
  open, onClose, title, size = "md", children,
}: { open: boolean; onClose: () => void; title: string; size?: keyof typeof WIDTHS; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // showModal focuses the close button; start in the first field instead so typing works.
      d.querySelector<HTMLElement>("input, textarea, select")?.focus();
    }
    if (!open && d.open) d.close();
    // Next keeps a page mounted but hidden after navigating away. An open modal there would
    // still block the new page, so close it whenever this effect is torn down.
    return () => d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className={`mb-0 mt-auto w-full max-w-none rounded-t-[24px] bg-surface p-0 text-fg shadow-[0_0_0_1px_rgb(255_255_255/0.08)] backdrop:bg-black/60 backdrop:backdrop-blur-sm sm:m-auto ${WIDTHS[size]} sm:rounded-[24px]`}
    >
      <div className="grid max-h-[85dvh] gap-4 overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-full text-muted transition-colors hover:bg-white/5 hover:text-fg">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
