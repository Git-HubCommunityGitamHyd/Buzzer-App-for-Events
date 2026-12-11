// Fan-out for live screens. Each server instance polls one tiny row (app_state.version)
// while anyone is connected and pushes a fresh snapshot to all of its streams when it changes.
// Staff streams get the staff view. Team streams get the team view (no question text or
// answers), and only for their own event; teams of other events get an empty snapshot.
// Mutations in the same instance call poke() so their own screens update without waiting.
import "server-only";
import { db } from "./db";
import { buildSnapshot, teamView } from "./game";
import type { GameSnapshot } from "./types";

const POLL_MS = 300;
/** Rebuild at least this often even without writes, so online/offline dots stay current. */
const REFRESH_MS = 8_000;

/** "staff", or the team watching and its event. */
export type View = "staff" | { teamId: string | undefined; eventId: string | undefined };
type Listener = { view: View; send: (json: string | null) => void; last: string };
type Snapshots = { team: GameSnapshot; staff: GameSnapshot };

type Hub = {
  listeners: Set<Listener>;
  timer: NodeJS.Timeout | null;
  version: number;
  snap: Snapshots | null;
  builtAt: number;
  busy: boolean;
};

const g = globalThis as unknown as { __hub?: Hub };
const hub = (g.__hub ??= { listeners: new Set(), timer: null, version: -1, snap: null, builtAt: 0, busy: false });

function render(view: View, snap: Snapshots) {
  return JSON.stringify(view === "staff" ? snap.staff : teamView(snap.team, view.eventId, view.teamId));
}

/** A successful refresh also confirms the stream is current when its view hasn't changed. */
function deliver(l: Listener, snap: Snapshots) {
  const json = render(l.view, snap);
  if (json === l.last) return l.send(null);
  l.last = json;
  l.send(json);
}

async function tick(force = false) {
  if (hub.busy) return;
  hub.busy = true;
  try {
    const { rows } = await db().query("select version from app_state where id = 1");
    const version = Number(rows[0].version);
    if (!force && version === hub.version && Date.now() - hub.builtAt < REFRESH_MS) return;
    const snap = await buildSnapshot();
    hub.version = snap.staff.version;
    hub.builtAt = Date.now();
    hub.snap = snap;
    for (const l of hub.listeners) deliver(l, snap);
  } catch (err) {
    console.error("hub tick failed", err);
  } finally {
    hub.busy = false;
  }
}

export function subscribe(view: View, send: (json: string | null) => void) {
  const listener: Listener = { view, send, last: "" };
  hub.listeners.add(listener);
  if (hub.snap) deliver(listener, hub.snap);
  else void tick(true);
  hub.timer ??= setInterval(() => void tick(), POLL_MS);
  return () => {
    hub.listeners.delete(listener);
    if (hub.listeners.size === 0 && hub.timer) {
      clearInterval(hub.timer);
      hub.timer = null;
      hub.snap = null;
    }
  };
}

/** Push changes to this instance's streams right away (after a write). */
export function poke() {
  if (hub.listeners.size) void tick();
}
