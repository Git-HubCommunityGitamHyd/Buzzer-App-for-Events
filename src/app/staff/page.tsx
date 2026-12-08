"use client";
// Staff landing: sign in, then pick the screen this device will run.
import Link from "next/link";
import { Gauge, Presentation, ListChecks } from "@phosphor-icons/react";
import { StaffGate } from "@/components/StaffGate";
import { Button, Logo } from "@/components/ui";

const SCREENS = [
  { href: "/host", icon: Presentation, title: "Host screen", body: "For the laptop running the slides. Shows who buzzed first and controls each question.", role: "staff" },
  { href: "/scorer", icon: ListChecks, title: "Scorer", body: "For the phone of whoever judges answers. Two big buttons: correct and wrong.", role: "staff" },
  { href: "/admin", icon: Gauge, title: "Admin dashboard", body: "Events, their teams and logins, rounds and questions, and final results.", role: "admin" },
] as const;

export default function StaffPage() {
  return (
    <StaffGate>
      {(me, signOut) => (
        <main className="mx-auto grid min-h-dvh max-w-3xl content-center gap-8 px-4 py-10">
          <div className="flex items-center justify-between">
            <Logo />
            <Button variant="ghost" size="sm" onClick={signOut}>Sign out</Button>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">What is this device for?</h1>
          <div className="grid gap-3">
            {SCREENS.filter((s) => s.role === "staff" || me.role === "admin").map(({ href, icon: Icon, title, body }) => (
              <Link key={href} href={href} className="panel group flex items-center gap-4 p-5 transition-[scale,background-color] duration-150 hover:bg-surface-2 active:scale-[0.99]">
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent"><Icon size={22} weight="bold" /></span>
                <span className="grid gap-1">
                  <span className="font-semibold">{title}</span>
                  <span className="text-sm text-muted">{body}</span>
                </span>
              </Link>
            ))}
          </div>
        </main>
      )}
    </StaffGate>
  );
}
