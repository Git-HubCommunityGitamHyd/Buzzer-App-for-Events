// Login cookies and password hashing. Cookies are HMAC-signed (SESSION_SECRET), so no
// session table is needed and logins survive serverless cold starts.
import "server-only";
import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { db, HttpError } from "./db";
import type { Me, Role } from "./types";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

const COOKIE = "tt_session";
const SESSION_HOURS = 14;
const KEY_LEN = 32;

type TokenPayload = { role: Role; teamId?: string; /** ties the cookie to the current password */ pw?: string; exp: number };

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET must be set (at least 16 characters)");
  return s;
}

function sign(data: string) {
  return createHmac("sha256", secret()).update(data).digest("base64url");
}

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LEN);
  return `${salt.toString("base64url")}:${hash.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = await scrypt(password, Buffer.from(salt, "base64url"), KEY_LEN);
  return safeEqual(candidate.toString("base64url"), hash);
}

/** Short fingerprint of a password hash; changing a team's password invalidates its cookies. */
function passwordFingerprint(hash: string) {
  return sign(hash).slice(0, 12);
}

export async function setSessionCookie(role: Role, team?: { id: string; passwordHash: string }) {
  const payload: TokenPayload = {
    role,
    teamId: team?.id,
    pw: team ? passwordFingerprint(team.passwordHash) : undefined,
    exp: Date.now() + SESSION_HOURS * 3600_000,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  (await cookies()).set(COOKIE, `${body}.${sign(body)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(COOKIE);
}

/** Checks a staff/admin password typed on the login page. Returns the role it unlocks. */
export function roleForStaffPassword(password: string): Role | null {
  const admin = process.env.ADMIN_PASSWORD;
  const staff = process.env.STAFF_PASSWORD;
  if (admin && safeEqual(password, admin)) return "admin";
  if (staff && safeEqual(password, staff)) return "staff";
  return null;
}

/** Reads and verifies the login cookie. Team cookies are checked against the database. */
export async function getMe(): Promise<Me | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [body, sig] = raw.split(".");
  if (!body || !sig || !safeEqual(sign(body), sig)) return null;

  let payload: TokenPayload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString());
  } catch {
    return null;
  }
  if (payload.exp < Date.now()) return null;
  if (payload.role !== "team") return { role: payload.role };

  const { rows } = await db().query<{ name: string; password_hash: string }>(
    "select name, password_hash from teams where id = $1",
    [payload.teamId],
  );
  const team = rows[0];
  if (!team || payload.pw !== passwordFingerprint(team.password_hash)) return null;
  return { role: "team", teamId: payload.teamId, teamName: team.name };
}

const ROLE_RANK: Record<Role, number> = { team: 0, staff: 1, admin: 2 };

/** Throws 401/403 unless the caller has one of the given roles. Admin passes any staff check. */
export async function requireRole(...roles: Role[]): Promise<Me> {
  const me = await getMe();
  if (!me) throw new HttpError(401, "Please sign in again.");
  const ok = roles.some((r) => r === me.role || (r === "staff" && ROLE_RANK[me.role] >= ROLE_RANK.staff));
  if (!ok) throw new HttpError(403, "You don't have access to this.");
  return me;
}
