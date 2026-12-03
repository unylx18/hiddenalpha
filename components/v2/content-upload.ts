import { createClient } from "@/lib/supabase/client";

export const CONTENT_BUCKET = "ha-content";

/** Uploads a file into the private content bucket (analyst only) and returns its path. */
export async function uploadContent(prefix: "course" | "outlook", file: File): Promise<string> {
  const safe = file.name.toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "").slice(-80) || "file";
  const path = `${prefix}/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID().slice(0, 8)}-${safe}`;
  const { error } = await createClient().storage.from(CONTENT_BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) throw new Error(error.message);
  return path;
}

/** Short-lived link to a private file for a signed-in subscriber. */
export async function signedUrl(path: string, seconds = 3600): Promise<string | null> {
  const { data } = await createClient().storage.from(CONTENT_BUCKET).createSignedUrl(path, seconds);
  return data?.signedUrl ?? null;
}
