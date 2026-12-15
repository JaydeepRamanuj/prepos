import { firebaseEnabled } from "@/lib/firebase/client";

/** The whole judge UI hides unless Firebase and the owner uid are configured (D-06). */
export const JUDGE_OWNER_UID = process.env.NEXT_PUBLIC_JUDGE_OWNER_UID;
export const judgeEnabled = firebaseEnabled && Boolean(JUDGE_OWNER_UID);

/** Only decides which buttons show; the server and the rules enforce the owner independently. */
export const isJudgeOwner = (uid: string | null | undefined) => judgeEnabled && !!uid && uid === JUDGE_OWNER_UID;
