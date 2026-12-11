// Postgres access (Neon in production, any Postgres locally). One pool per server instance.
import "server-only";
import { Pool, type PoolClient } from "pg";
import { attachDatabasePool } from "@vercel/functions";

const POOL_MAX = 5;

const globalForPool = globalThis as unknown as { __triviaPool?: Pool };

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const pool = new Pool({ connectionString, max: POOL_MAX, idleTimeoutMillis: 10_000 });
  // Lets Vercel Fluid compute close idle clients before an instance is suspended.
  attachDatabasePool(pool);
  return pool;
}

export function db(): Pool {
  globalForPool.__triviaPool ??= createPool();
  return globalForPool.__triviaPool;
}

/** Run `fn` in a transaction; every write bumps app_state.version so live screens refresh. */
export async function tx<T>(fn: (c: PoolClient) => Promise<T>, {
  shouldBump = () => true, readOnly = false,
}: { shouldBump?: (result: T) => boolean; readOnly?: boolean } = {}): Promise<T> {
  const client = await db().connect();
  try {
    await client.query(readOnly ? "begin isolation level repeatable read read only" : "begin");
    const result = await fn(client);
    if (!readOnly && shouldBump(result)) await client.query("update app_state set version = version + 1 where id = 1");
    await client.query("commit");
    return result;
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
}

/** Error with an HTTP status, thrown by game/admin logic and turned into a JSON response. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** True for a Postgres unique-constraint violation (code 23505). */
export function isUniqueViolation(err: unknown) {
  return (err as { code?: string } | null)?.code === "23505";
}
