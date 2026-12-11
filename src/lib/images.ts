// Pictures for prepared questions (code screenshots, flags, logos), stored in Postgres.
// Files are checked by their first bytes, not the name or header the browser sent, and only
// raster formats are accepted: an SVG could carry script.
import "server-only";
import { createHash } from "node:crypto";
import { db, HttpError, tx } from "./db";

/** Vercel caps request bodies at 4.5 MB; stay clear of it. */
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
export const IMAGE_TOO_LARGE = `Pictures can be up to ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`;

type ImageType = "image/png" | "image/jpeg" | "image/webp" | "image/gif";

const startsWith = (b: Uint8Array, bytes: number[], at = 0) => bytes.every((v, i) => b[at + i] === v);

/** The image type from the file's magic bytes, or null for anything else. */
export function sniffImageType(b: Uint8Array): ImageType | null {
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(b, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(b, [0x47, 0x49, 0x46, 0x38])) return "image/gif";
  if (startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

/** Stores the picture once per distinct file and returns its id. */
export async function saveImage(bytes: Uint8Array): Promise<string> {
  if (bytes.length === 0) throw new HttpError(400, "That file is empty.");
  if (bytes.length > MAX_IMAGE_BYTES) throw new HttpError(413, IMAGE_TOO_LARGE);
  const type = sniffImageType(bytes);
  if (!type) throw new HttpError(415, "Use a PNG, JPEG, WebP or GIF picture.");
  const id = createHash("sha256").update(bytes).digest("hex");
  await db().query(
    `insert into images (id, type, data) values ($1, $2, $3)
     on conflict (id) do update set created_at = clock_timestamp()`,
    [id, type, Buffer.from(bytes)],
  );
  return id;
}

export async function loadImage(id: string): Promise<{ type: string; data: Buffer } | null> {
  const { rows } = await db().query("select type, data from images where id = $1", [id]);
  return rows[0] ?? null;
}

/** Uploads not used by any question after a day are leftovers from edits that were never saved. */
export async function deleteUnusedImages() {
  await tx(async (c) => {
    const { rows } = await c.query<{ id: string }>(
      `select i.id from images i where i.created_at < now() - interval '1 day'
         and not exists (select 1 from prompts p where p.image_id = i.id)
       for update of i skip locked`,
    );
    if (!rows.length) return;
    // Recheck after locking so a prompt committed during the candidate scan keeps its picture.
    await c.query(
      `delete from images i where i.id = any($1) and i.created_at < now() - interval '1 day'
         and not exists (select 1 from prompts p where p.image_id = i.id)`,
      [rows.map(({ id }) => id)],
    );
  }, { shouldBump: () => false });
}
