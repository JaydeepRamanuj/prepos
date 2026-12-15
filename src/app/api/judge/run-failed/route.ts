import { judgeConfigured } from "@/lib/judge/server/admin";
import { verifyMcpToken } from "@/lib/judge/server/auth";
import { ApiError, handleError, jsonError, jsonOk, readJsonLimited } from "@/lib/judge/server/http";
import { failRun } from "@/lib/judge/server/runs";
import { RunFailedInput } from "@/lib/judge/schema";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    if (!judgeConfigured()) return jsonError("NOT_CONFIGURED");
    if (!verifyMcpToken(req)) return jsonError("UNAUTHENTICATED", { "WWW-Authenticate": "Bearer" });
    const body = RunFailedInput.safeParse(await readJsonLimited(req, 1024));
    if (!body.success) throw new ApiError("VALIDATION_ERROR");
    const r = await failRun(body.data.run_id, body.data.outcome);
    return jsonOk({ run_id: body.data.run_id, failed: r.failed, status: r.status });
  } catch (e) {
    return handleError("run-failed", e);
  }
}
