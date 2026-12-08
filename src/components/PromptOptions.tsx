// Multiple-choice options of a prepared question, lettered A, B, C... The correct one is
// highlighted only when `reveal` is on.
import { Check } from "@phosphor-icons/react";
import type { PreparedQuestion } from "@/lib/types";

export const optionLetter = (i: number) => String.fromCharCode(65 + i);

export function PromptOptions({ prompt, reveal, large = false }: { prompt: PreparedQuestion; reveal: boolean; large?: boolean }) {
  return (
    <ol className={`grid gap-2 ${large ? "sm:grid-cols-2" : ""}`}>
      {prompt.options.map((o, i) => {
        const correct = reveal && o === prompt.answer;
        return (
          <li
            key={i}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 transition-[background-color,box-shadow] duration-150 ${
              correct ? "bg-accent-soft shadow-[inset_0_0_0_1px_rgb(63_185_80/0.5)]" : "bg-bg/60 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]"
            }`}
          >
            <span className={`grid size-7 shrink-0 place-items-center rounded-lg font-mono text-xs font-semibold ${correct ? "bg-accent text-[#04110a]" : "bg-white/5 text-muted"}`}>
              {correct ? <Check size={14} weight="bold" /> : optionLetter(i)}
            </span>
            <span className={`text-pretty ${large ? "text-base" : "text-sm"} ${correct ? "font-semibold text-accent" : ""}`}>{o}</span>
          </li>
        );
      })}
    </ol>
  );
}
