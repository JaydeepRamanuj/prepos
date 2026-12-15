import "server-only";
import { logCode } from "./http";

/** workflow_dispatch for judge.yml. Success is 204. Never logs the token or the response body. */
export async function dispatchWorkflow(runId: string, model: string): Promise<boolean> {
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!token) return false;
  const repo = process.env.GITHUB_REPOSITORY ?? "jaydeepramanuj/prepos";
  const ref = process.env.GITHUB_REF_NAME ?? "main";
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/judge.yml/dispatches`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref, inputs: { run_id: runId, model } }), // inputs must be strings
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status !== 204) logCode("dispatch", `HTTP_${res.status}`);
    return res.status === 204;
  } catch {
    logCode("dispatch", "FETCH_FAILED");
    return false;
  }
}
