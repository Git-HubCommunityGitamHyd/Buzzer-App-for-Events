import { handle } from "@/lib/api";
import { clearSessionCookie } from "@/lib/auth";

export async function POST() {
  return handle(() => clearSessionCookie(), { write: false });
}
