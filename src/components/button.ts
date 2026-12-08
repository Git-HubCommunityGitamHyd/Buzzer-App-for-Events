// Button styles as a plain function so server components can use them on links too.

export type Variant = "primary" | "secondary" | "ghost" | "danger";
export type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-[#04110a] hover:bg-[#4ac95b] shadow-[inset_0_1px_0_rgb(255_255_255/0.25)]",
  secondary: "bg-surface-2 text-fg hover:bg-[#252d37] shadow-[0_0_0_1px_rgb(255_255_255/0.07)]",
  ghost: "text-muted hover:text-fg hover:bg-white/5",
  danger: "bg-danger-soft text-danger hover:bg-[#f8514930] shadow-[0_0_0_1px_rgb(248_81_73/0.25)]",
};
const SIZES: Record<Size, string> = {
  sm: "h-9 px-3 text-sm rounded-[10px] gap-1.5",
  md: "h-11 px-4 text-[15px] rounded-xl gap-2",
  lg: "h-14 px-6 text-base rounded-2xl gap-2.5",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra = "") {
  return [
    "inline-flex select-none items-center justify-center whitespace-nowrap font-medium",
    "transition-[background-color,color,scale,opacity] duration-150 ease-out active:scale-[0.96]",
    "disabled:pointer-events-none disabled:opacity-45",
    VARIANTS[variant], SIZES[size], extra,
  ].join(" ");
}
