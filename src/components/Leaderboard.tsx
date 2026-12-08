"use client";
// Ranked team list used on the team, host and scorer screens. Rows slide when ranks change.
import { motion, useReducedMotion } from "motion/react";
import type { SnapshotTeam } from "@/lib/types";
import { TeamSwatch } from "./ui";

/** Standard competition ranking: equal scores share a rank (1, 2, 2, 4). */
export function rankOf(teams: SnapshotTeam[], id: string) {
  const me = teams.find((t) => t.id === id);
  if (!me) return null;
  return teams.filter((t) => t.score > me.score).length + 1;
}

export function Leaderboard({
  teams, highlightId, showOnline = false, dense = false,
}: {
  teams: SnapshotTeam[];
  highlightId?: string;
  showOnline?: boolean;
  dense?: boolean;
}) {
  const reduce = useReducedMotion();
  if (!teams.length) return <p className="py-6 text-center text-sm text-muted">No teams have joined yet.</p>;

  return (
    <ol className="grid gap-1">
      {teams.map((t) => {
        const rank = rankOf(teams, t.id)!;
        return (
          <motion.li
            key={t.id}
            layout={!reduce}
            transition={{ type: "spring", duration: 0.45, bounce: 0 }}
            className={`flex items-center gap-3 rounded-xl px-3 ${dense ? "py-2" : "py-2.5"} ${t.id === highlightId ? "bg-accent-soft" : ""}`}
          >
            <span className="tnum w-6 text-right font-mono text-sm text-subtle">{rank}</span>
            <TeamSwatch color={t.color} />
            <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
            {showOnline ? (
              <span
                title={t.online ? "Online" : "Offline"}
                className={`size-1.5 rounded-full ${t.online ? "bg-accent" : "bg-subtle/50"}`}
              />
            ) : null}
            <span className={`tnum w-12 text-right font-mono font-semibold ${t.score < 0 ? "text-danger" : ""}`}>{t.score}</span>
          </motion.li>
        );
      })}
    </ol>
  );
}
