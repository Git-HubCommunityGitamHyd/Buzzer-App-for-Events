import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { roleForStaffPassword, setSessionCookie } from "@/lib/auth";
import { HttpError } from "@/lib/db";

const Body = z.object({ password: z.string().min(1, "Enter the password.") });

export async function POST(req: Request) {
  return handle(async () => {
    const { password } = await readBody(req, Body);
    const role = roleForStaffPassword(password);
    if (!role) throw new HttpError(401, "Wrong password.");
    await setSessionCookie(role);
    return { role };
  }, { write: false });
}
