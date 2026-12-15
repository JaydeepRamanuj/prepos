import "server-only";

export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "PAYLOAD_TOO_LARGE"
  | "NOT_FOUND"
  | "NOT_CLAIMED"
  | "NOTHING_QUEUED"
  | "RUN_FULL"
  | "DISPATCH_FAILED"
  | "NOT_CONFIGURED"
  | "INTERNAL";

const STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  PAYLOAD_TOO_LARGE: 413,
  NOT_FOUND: 404,
  NOT_CLAIMED: 409,
  NOTHING_QUEUED: 409,
  RUN_FULL: 409,
  DISPATCH_FAILED: 502,
  NOT_CONFIGURED: 503,
  INTERNAL: 500,
};

/** Thrown inside handlers; carries a fixed code, never user content. */
export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message?: string,
  ) {
    super(message ?? code);
  }
}

function send(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

const NO_STORE = { "Cache-Control": "no-store" };

export function jsonError(code: ErrorCode, extra?: HeadersInit): Response {
  const headers: Record<string, string> = { ...NO_STORE, ...(extra as Record<string, string>) };
  return send({ error: { code, message: code } }, STATUS[code], headers);
}

export function jsonOk(body: unknown, status = 200): Response {
  return send(body, status, NO_STORE);
}

/** Read a request body as text, aborting once it passes `max` bytes. */
export async function readBodyLimited(req: Request, max: number): Promise<string> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) throw new ApiError("PAYLOAD_TOO_LARGE");
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      throw new ApiError("PAYLOAD_TOO_LARGE");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function readJsonLimited(req: Request, max: number): Promise<unknown> {
  const text = await readBodyLimited(req, max);
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError("VALIDATION_ERROR");
  }
}

/** Log only a route label and a code. Never answers, verdict text, reference text or tokens. */
export function logCode(where: string, code: string) {
  console.error(`[judge] ${where} ${code}`);
}

export function handleError(where: string, e: unknown): Response {
  if (e instanceof ApiError) return jsonError(e.code);
  logCode(where, "INTERNAL");
  return jsonError("INTERNAL");
}
