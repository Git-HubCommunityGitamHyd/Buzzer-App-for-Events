"use client";
// The ordered list of buzzes on the current question, shared by the host and scorer screens.
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { GameSnapshot } from "@/lib/types";
import { ordinal } from "@/lib/client";
import { TeamSwatch } from "./ui";

export function BuzzQueue({ snapshot, large = false }: { snapshot: GameSnapshot; large?: boolean }) {
  const reduce = useReducedMotion();
  const q = snapshot.question;
  if (!q || !q.buzzes.length) return null;
  const teams = new Map(snapshot.teams.map((t) => [t.id, t]));

  return (
    <ol className="grid gap-1.5">
      <AnimatePresence initial={false}>
        {q.buzzes.map((b, i) => {
          const team = teams.get(b.teamId);
          const answering = q.answeringBuzzId === b.id;
          const chip = b.result === "correct" ? { text: "Correct", cls: "bg-accent-soft text-accent" }
            : b.result === "wrong" ? { text: "Wrong", cls: "bg-danger-soft text-danger" }
            : answering ? { text: "Answering", cls: "bg-accent text-[#04110a]" }
            : q.status === "closed" ? { text: "Not needed", cls: "bg-white/5 text-subtle" }
            : { text: "Waiting", cls: "bg-white/5 text-muted" };
          return (
            <motion.li
              key={b.id}
              initial={reduce ? false : { opacity: 0, y: 8, filter: "blur(4px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ type: "spring", duration: 0.35, bounce: 0 }}
              className={`flex items-center gap-3 rounded-xl px-3 ${large ? "py-3 text-lg" : "py-2.5"} ${answering ? "bg-surface-2" : ""}`}
            >
              <span className="tnum w-9 font-mono text-sm text-subtle">{ordinal(i + 1)}</span>
              <TeamSwatch color={team?.color ?? "#6e7781"} />
              <span className="min-w-0 flex-1 truncate font-medium">{team?.name ?? "Removed team"}</span>
              <span className="tnum font-mono text-xs text-subtle">{i === 0 ? "first" : `+${(b.gapMs / 1000).toFixed(2)}s`}</span>
              <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${chip.cls}`}>{chip.text}</span>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ol>
  );
}
