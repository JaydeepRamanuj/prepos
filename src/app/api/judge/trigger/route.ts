import { judgeConfigured } from "@/lib/judge/server/admin";
import { verifyOwner } from "@/lib/judge/server/auth";
import { dispatchWorkflow } from "@/lib/judge/server/dispatch";
import { ApiError, handleError, jsonError, jsonOk, readJsonLimited } from "@/lib/judge/server/http";
import { countQueued, createOrAttachRun, revertDispatch, sweepStale } from "@/lib/judge/server/runs";
import { TriggerInput } from "@/lib/judge/schema";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    if (!judgeConfigured() || !process.env.GITHUB_DISPATCH_TOKEN) return jsonError("NOT_CONFIGURED");
    const body = TriggerInput.safeParse(await readJsonLimited(req, 2 * 1024));
    if (!body.success) throw new ApiError("VALIDATION_ERROR");
    await verifyOwner(req);
    await sweepStale();

    const r = await createOrAttachRun(body.data.model);
    if (r.created && !(await dispatchWorkflow(r.runId, r.model))) {
      await revertDispatch(r.runId);
      throw new ApiError("DISPATCH_FAILED");
    }
    return jsonOk(
      {
        run_id: r.runId,
        attempts: r.attempts,
        attached: r.attached,
        model: r.model,
        remaining_queued: await countQueued(),
      },
      202,
    );
  } catch (e) {
    return handleError("trigger", e);
  }
}
