import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ArrowRight, ArrowUpRight, Lightning, CheckCircle, ArrowsClockwise, HandTap } from "@phosphor-icons/react/dist/ssr";
import { DemoBuzzer } from "@/components/DemoBuzzer";
import { buttonClass } from "@/components/button";
import { Logo } from "@/components/ui";
import { getFeaturedEvent, getOrg, type OrgSettings } from "@/lib/events";
import type { Round } from "@/lib/types";

const FALLBACK = {
  name: "Tech Trivia",
  tagline: "Buzz first. Answer right. Climb the board.",
  meta: "",
  showLeaderboard: true,
  rounds: [] as Round[],
};
const FALLBACK_ORG: OrgSettings = { orgName: "GitHub Community GITAM Hyd", orgUrl: "https://ghcgitamhyd.club" };

/** The upcoming or running event, or a generic page when none is set up (or the DB is down). */
async function loadPublicData() {
  try {
    const [featured, org] = await Promise.all([getFeaturedEvent(), getOrg()]);
    if (!featured) return { ...FALLBACK, org };
    const { event, rounds } = featured;
    return {
      name: event.name,
      tagline: event.tagline || FALLBACK.tagline,
      meta: [event.eventDate, event.venue].filter(Boolean).join(", "),
      showLeaderboard: event.showLeaderboard,
      rounds,
      org,
    };
  } catch (err) {
    console.error("landing data unavailable", err);
    return { ...FALLBACK, org: FALLBACK_ORG };
  }
}

export default function Home() {
  return (
    <div className="relative overflow-x-clip">
      <header className="sticky top-0 z-30 bg-bg/80 backdrop-blur-md">
        <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Logo />
          <div className="hidden items-center gap-1 text-sm text-muted md:flex">
            <a href="#how" className="rounded-lg px-3 py-2 transition-colors hover:text-fg">How it works</a>
            <a href="#rounds" className="rounded-lg px-3 py-2 transition-colors hover:text-fg">Rounds</a>
            <a href="#faq" className="rounded-lg px-3 py-2 transition-colors hover:text-fg">FAQ</a>
          </div>
          <Link href="/play" className={buttonClass("primary", "sm")}>Team sign in</Link>
        </nav>
      </header>

      <Suspense fallback={<HeroSkeleton />}>
        <Content />
      </Suspense>
    </div>
  );
}

async function Content() {
  // Event details and rounds are editable live by the admin, so read them per request.
  await connection();
  const data = await loadPublicData();
  const { meta } = data;

  return (
    <>
      <main>
        {/* Hero */}
        <section className="contrib-grid relative">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_60%_at_75%_40%,rgb(63_185_80/0.10),transparent_70%)]" />
          <div className="relative mx-auto grid min-h-[calc(100dvh-4rem)] max-w-6xl items-center gap-12 px-4 py-14 sm:px-6 md:grid-cols-[1.1fr_1fr] md:py-20">
            <div className="grid gap-6">
              {meta ? <p className="rise text-sm font-medium text-accent" style={{ "--i": 0 } as React.CSSProperties}>{meta}</p> : null}
              <h1 className="rise text-5xl font-semibold leading-[0.95] tracking-tighter sm:text-6xl lg:text-7xl" style={{ "--i": 1 } as React.CSSProperties}>
                {data.name}
              </h1>
              <p className="rise max-w-[42ch] text-lg leading-relaxed text-muted" style={{ "--i": 2 } as React.CSSProperties}>
                {data.tagline}
              </p>
              <div className="rise flex flex-wrap gap-3 pt-2" style={{ "--i": 3 } as React.CSSProperties}>
                <Link href="/play" className={buttonClass("primary", "lg")}>
                  Sign in to play <ArrowRight size={18} weight="bold" />
                </Link>
                <a href="#how" className={buttonClass("secondary", "lg")}>How it works</a>
              </div>
            </div>
            <div className="rise justify-self-center" style={{ "--i": 2 } as React.CSSProperties}>
              <DemoBuzzer />
            </div>
          </div>
        </section>

        <HowItWorks />
        <RoundsSection rounds={data.rounds} />
        <Faq showLeaderboard={data.showLeaderboard} />
      </main>
      <Footer org={data.org} />
    </>
  );
}

function Footer({ org }: { org: OrgSettings }) {
  return (
    <footer className="mx-auto mt-24 flex max-w-6xl flex-col gap-6 px-4 pb-12 pt-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
      <div className="flex items-center gap-4">
        <Logo size={28} withName={false} />
        <p>Run by {org.orgName}.</p>
      </div>
      <div className="flex items-center gap-5">
        {org.orgUrl ? (
          <a href={org.orgUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 transition-colors hover:text-fg">
            {org.orgUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")} <ArrowUpRight size={14} />
          </a>
        ) : null}
        <Link href="/staff" className="transition-colors hover:text-fg">Staff sign in</Link>
      </div>
    </footer>
  );
}

const FLOW = [
  { icon: Lightning, title: "Buzz", body: "The host reads the question from the slides. The first team to hit the button gets to answer." },
  { icon: CheckCircle, title: "Answer", body: "The scorer taps correct or wrong. Points land on the board the moment they tap." },
  { icon: HandTap, title: "Steal", body: "A wrong answer passes the question to the next team in the buzz queue, for a smaller reward and no penalty." },
  { icon: ArrowsClockwise, title: "Reset", body: "Buzzers clear for every new question. Each team gets one buzz per question." },
];

function HowItWorks() {
  return (
    <section id="how" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-24 sm:px-6">
      <h2 className="max-w-xl text-3xl font-semibold tracking-tight sm:text-4xl">How a question plays out</h2>
      <ol className="mt-12 grid gap-px overflow-hidden rounded-2xl bg-line/60 sm:grid-cols-2 lg:grid-cols-4">
        {FLOW.map(({ icon: Icon, title, body }) => (
          <li key={title} className="grid content-start gap-4 bg-bg p-6">
            <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
              <Icon size={20} weight="bold" />
            </span>
            <h3 className="text-lg font-semibold">{title}</h3>
            <p className="text-[15px] leading-relaxed text-muted">{body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function RoundsSection({ rounds }: { rounds: Round[] }) {
  return (
    <section id="rounds" className="scroll-mt-20 bg-surface/40">
      <div className="mx-auto grid max-w-6xl gap-12 px-4 py-24 sm:px-6 lg:grid-cols-[1fr_1.6fr]">
        <div className="grid content-start gap-4">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Rounds and points</h2>
          <p className="max-w-[44ch] text-muted">
            The first team to answer plays for full points and risks a penalty. Steals are safer: a smaller reward and nothing to lose. The team with the most points at the end wins it all.
          </p>
        </div>
        {rounds.length ? (
          <div className="grid gap-3">
            {rounds.map((r, i) => (
              <article key={r.id} className="panel grid gap-4 p-5 sm:grid-cols-[1fr_auto] sm:items-center">
                <div className="flex items-baseline gap-3">
                  <span className="tnum font-mono text-sm text-subtle">{String(i + 1).padStart(2, "0")}</span>
                  <h3 className="text-xl font-semibold">{r.name}</h3>
                </div>
                <dl className="grid grid-cols-3 gap-6 text-right">
                  <Points label="Correct" value={r.correctPoints} />
                  <Points label="Wrong" value={r.wrongPoints} />
                  <Points label="Steal" value={r.stealPoints} />
                </dl>
              </article>
            ))}
          </div>
        ) : (
          <p className="text-muted">Rounds will be announced on the day.</p>
        )}
      </div>
    </section>
  );
}

function Points({ label, value }: { label: string; value: number }) {
  const tone = value > 0 ? "text-accent" : value < 0 ? "text-danger" : "text-muted";
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`tnum font-mono text-2xl font-semibold ${tone}`}>{value > 0 ? `+${value}` : value}</dd>
    </div>
  );
}

function Faq({ showLeaderboard }: { showLeaderboard: boolean }) {
  const items = [
    { q: "How do we sign in?", a: "The organisers hand each team a username and password at the venue. Sign in on the Team sign in page once the organisers open check-in, and your buzzer appears when the game goes live." },
    { q: "Can our team use more than one phone?", a: "Yes. Sign in on as many devices as you like. Whichever one buzzes first counts, and the team still gets only one buzz per question." },
    { q: "What decides who buzzed first?", a: "The server records the exact moment each buzz arrives. Stay on a steady connection, and keep the page open so the button is ready." },
    { q: "Our phone locked or the page reloaded. Did we lose our place?", a: "No. Open the page again and you're back where you were, with your score and the current question." },
    { q: "Can we change the buzzer sound?", a: "Yes. Open the settings on the buzzer screen and pick from game show, air horn, laser, duck and more. The host screen plays your sound when you buzz first." },
    { q: "Can we see the scores?", a: showLeaderboard ? "Yes. Your score and rank sit above your buzzer and update after every question." : "You'll see your own score. The full leaderboard is revealed by the host." },
  ];
  return (
    <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-4 py-24 sm:px-6">
      <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Before you play</h2>
      <div className="mt-10 grid gap-2">
        {items.map((item) => (
          <details key={item.q} className="group rounded-2xl bg-surface/60 px-5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)] open:bg-surface">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium [&::-webkit-details-marker]:hidden">
              {item.q}
              <span className="text-muted transition-transform duration-200 group-open:rotate-45" aria-hidden>+</span>
            </summary>
            <p className="pb-5 leading-relaxed text-muted">{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function HeroSkeleton() {
  return (
    <div className="mx-auto grid min-h-[calc(100dvh-4rem)] max-w-6xl items-center gap-12 px-4 py-20 sm:px-6 md:grid-cols-2">
      <div className="grid gap-5">
        <div className="h-16 w-3/4 animate-pulse rounded-xl bg-surface" />
        <div className="h-6 w-2/3 animate-pulse rounded-lg bg-surface" />
        <div className="h-14 w-48 animate-pulse rounded-2xl bg-surface" />
      </div>
      <div className="size-72 animate-pulse justify-self-center rounded-full bg-surface" />
    </div>
  );
}
