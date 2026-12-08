import { handle } from "@/lib/api";
import { getMe } from "@/lib/auth";

export async function GET() {
  return handle(async () => ({ me: await getMe() }), { write: false });
}
