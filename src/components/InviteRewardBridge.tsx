/**
 * 초대 보상 확인 (2026-10-18 대표님: "초대하면 챔피언머니 1000원 보상하자").
 *
 * 앱을 열 때 한 번(세션마다) claim_invite_reward_v2 를 부른다. 초대 링크(?inv=코드)로 들어와 처음 로그인한 회원이면
 * 서버가 그 코드 주인(나를 미리 초대해 둔 사람)에게 챔피언 머니 1,000과 알림을 준다 (2026-10-19 "4번 진행").
 * 초대받은 나에게는 환영 한 줄. 카카오로 들어와 기존 계정과 합친 직후에도 한 번 더 부른다 (LinkAccountPrompt → runInviteClaim).
 * 서버가 확인을 끝냈다고 하면(done) 남겨 둔 코드를 지운다 — 승인·계정 합치기 전이면 코드를 남겨 두고 다음에.
 */
import { useEffect } from "react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { clearStoredInviteCode, readStoredInviteCode } from "@/lib/appInvite";
import { claimInviteReward } from "@/services/boxingEngagementService";

/** 서버가 확인을 끝냈다고 하면 true */
export const runInviteClaim = async (): Promise<boolean> => {
  try {
    const r = await claimInviteReward(readStoredInviteCode());
    if (r.done) clearStoredInviteCode();
    if (r.inviter) toast.success(`${r.inviter}님이 초대해 주셨어요. 마이복서153에 오신 걸 환영해요!`);
    return !!r.done;
  } catch {
    return false; // 다음에 다시
  }
};

const InviteRewardBridge = () => {
  const { user } = useAuth();
  useEffect(() => {
    if (!user?.id) return;
    const key = `invite-claim:${user.id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      // 확인이 이미 끝난 회원은 앱을 열 때마다 묻지 않는다 — 새 초대 코드가 있으면 다시 (2026-12-29 · 문서 85)
      if (localStorage.getItem(key) === "done" && !readStoredInviteCode()) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* 저장소를 못 쓰면 그냥 한 번 부른다 */
    }
    void runInviteClaim().then((done) => {
      if (!done) return;
      try {
        localStorage.setItem(key, "done");
      } catch {
        /* 저장소를 못 쓰면 다음에 다시 묻는다 */
      }
    });
  }, [user?.id]);
  return null;
};

export default InviteRewardBridge;
