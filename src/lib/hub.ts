// Fan-out for live screens. Each server instance polls one tiny row (app_state.version)
// while anyone is connected and pushes a fresh snapshot to all of its streams when it changes.
// Mutations in the same instance call poke() so their own screens update without waiting.
import "server-only";
import { db } from "./db";
import { buildSnapshot } from "./game";

const POLL_MS = 300;
/** Rebuild at least this often even without writes, so online/offline dots stay current. */
const REFRESH_MS = 8_000;

type Listener = (json: string) => void;

const g = globalThis as unknown as {
  __hub?: { listeners: Set<Listener>; timer: NodeJS.Timeout | null; version: number; json: string; builtAt: number; busy: boolean };
};
const hub = (g.__hub ??= { listeners: new Set(), timer: null, version: -1, json: "", builtAt: 0, busy: false });

async function tick(force = false) {
  if (hub.busy) return;
  hub.busy = true;
  try {
    const { rows } = await db().query("select version from app_state where id = 1");
    const version = Number(rows[0].version);
    if (!force && version === hub.version && Date.now() - hub.builtAt < REFRESH_MS) return;
    const json = JSON.stringify(await buildSnapshot());
    hub.version = version;
    hub.builtAt = Date.now();
    if (json !== hub.json) {
      hub.json = json;
      for (const l of hub.listeners) l(json);
    }
  } catch (err) {
    console.error("hub tick failed", err);
  } finally {
    hub.busy = false;
  }
}

export function subscribe(listener: Listener) {
  hub.listeners.add(listener);
  if (hub.json) listener(hub.json);
  else void tick(true);
  hub.timer ??= setInterval(() => void tick(), POLL_MS);
  return () => {
    hub.listeners.delete(listener);
    if (hub.listeners.size === 0 && hub.timer) {
      clearInterval(hub.timer);
      hub.timer = null;
      hub.json = "";
    }
  };
}

/** Push changes to this instance's streams right away (after a write). */
export function poke() {
  if (hub.listeners.size) void tick();
}
