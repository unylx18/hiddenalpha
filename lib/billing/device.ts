import "server-only";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { isDeviceId } from "./trial-claim";

const DEVICE_COOKIE = "ha_did";

/** This browser's ids: an HttpOnly cookie (created here when missing) plus the id kept in browser storage. */
export async function requestDevices(fromBody: unknown): Promise<string[]> {
  const jar = await cookies();
  let cookieId = jar.get(DEVICE_COOKIE)?.value ?? "";
  if (!isDeviceId(cookieId)) {
    cookieId = randomUUID().replace(/-/g, "");
    jar.set(DEVICE_COOKIE, cookieId, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 400 });
  }
  return isDeviceId(fromBody) ? [cookieId, fromBody] : [cookieId];
}
