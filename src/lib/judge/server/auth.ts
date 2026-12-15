import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { adminAuth, ownerUid } from "./admin";
import { ApiError } from "./http";

const sha = (s: string) => createHash("sha256").update(s).digest();

/** Constant-time compare on equal-length digests. */
export function tokenOk(given: string | undefined, expected: string | undefined) {
  if (!given || !expected) return false;
  return timingSafeEqual(sha(given), sha(expected));
}

export function bearerOf(req: Request): string | undefined {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m?.[1]?.trim();
}

export function verifyMcpToken(req: Request): boolean {
  return tokenOk(bearerOf(req), process.env.JUDGE_MCP_TOKEN);
}

/** Verifies a Firebase ID token and that it belongs to the owner. */
export async function verifyOwner(req: Request): Promise<string> {
  const token = bearerOf(req);
  if (!token) throw new ApiError("UNAUTHENTICATED");
  let uid: string;
  try {
    uid = (await adminAuth().verifyIdToken(token)).uid;
  } catch {
    throw new ApiError("UNAUTHENTICATED");
  }
  if (uid !== ownerUid()) throw new ApiError("FORBIDDEN");
  return uid;
}
