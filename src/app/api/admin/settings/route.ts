import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { tx } from "@/lib/db";
import { getOrg } from "@/lib/events";

/** Organisation branding shown across the site (name in the footer, link to the club site). */
const Patch = z.object({
  orgName: z.string().trim().min(1).max(80),
  orgUrl: z.union([z.url({ protocol: /^https?$/ }), z.literal("")]),
}).partial();

export async function GET() {
  return handle(async () => {
    await requireRole("admin");
    return getOrg();
  }, { write: false });
}

export async function PATCH(req: Request) {
  return handle(async () => {
    await requireRole("admin");
    const p = await readBody(req, Patch);
    await tx((c) => c.query(
      "update app_state set org_name = coalesce($1, org_name), org_url = coalesce($2, org_url) where id = 1",
      [p.orgName ?? null, p.orgUrl ?? null],
    ));
  });
}
