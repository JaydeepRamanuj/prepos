import "server-only";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

/** True when every server-side env var the judge needs is present. */
export function judgeConfigured(): boolean {
  return Boolean(
    process.env.JUDGE_MCP_TOKEN && process.env.JUDGE_OWNER_UID && process.env.FIREBASE_SERVICE_ACCOUNT,
  );
}

export function ownerUid(): string {
  return process.env.JUDGE_OWNER_UID as string;
}

let app: App | undefined;
function getApp(): App {
  if (app) return app;
  const existing = getApps()[0];
  if (existing) return (app = existing);
  const json = Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT as string, "base64").toString("utf8");
  app = initializeApp({ credential: cert(JSON.parse(json)) });
  return app;
}

export const adminDb = () => getFirestore(getApp());
export const adminAuth = () => getAuth(getApp());

/** users/{owner} document refs. The server reads and writes only this user's data. */
export function ownerRefs() {
  const db = adminDb();
  const user = db.collection("users").doc(ownerUid());
  return {
    db,
    attempts: user.collection("attempts"),
    mocks: user.collection("mocks"),
    runs: user.collection("runs"),
    state: user.collection("judge").doc("state"),
  };
}
