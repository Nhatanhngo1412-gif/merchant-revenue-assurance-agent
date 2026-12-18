import { createContext, ReactNode, useContext, useState } from "react";
import { SessionState, tokenStore, UserRoleKey } from "../shared/storage/tokenStore";

export const ROLE_ACTORS: Record<UserRoleKey, { actor: string; labelVi: string; labelEn: string }> =
  {
    merchant_accountant: {
      actor: "Nguyễn Lan Anh (Kế toán)",
      labelVi: "Kế toán cửa hàng",
      labelEn: "Merchant Accountant",
    },
    merchant_owner: {
      actor: "Trần Minh Quân (Chủ cửa hàng)",
      labelVi: "Chủ cửa hàng",
      labelEn: "Merchant Owner",
    },
    bank_rm: {
      actor: "Lê Hoàng Nam (VPBank RM)",
      labelVi: "Chuyên viên QHKH VPBank",
      labelEn: "VPBank RM",
    },
    ops_auditor: {
      actor: "Phạm Thu Hà (Kiểm toán nội bộ)",
      labelVi: "Kiểm toán nội bộ",
      labelEn: "Internal Ops Auditor",
    },
  };

interface SessionContextValue {
  session: SessionState;
  switchRole: (role: UserRoleKey) => void;
  switchMerchant: (merchantId: string) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSessionState] = useState<SessionState>(() => tokenStore.getSession());

  const update = (next: SessionState) => {
    tokenStore.setSession(next);
    setSessionState(next);
  };

  const switchRole = (role: UserRoleKey) => {
    update({
      ...session,
      role,
      actorName: ROLE_ACTORS[role].actor,
    });
  };

  const switchMerchant = (merchantId: string) => {
    update({
      ...session,
      merchantId,
    });
  };

  return (
    <SessionContext.Provider value={{ session, switchRole, switchMerchant }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}
