import { Lock, Unlock } from "lucide-react";
import { useState } from "react";
import { Checkbox } from "../../../shared/ui/Checkbox";
import { ConsentRecord } from "../types";

const SCOPE_LABELS: Record<string, { title: string; desc: string }> = {
  SME_LENDING_VERIFIED_REVENUE: {
    title: "Chia sẻ Doanh thu Xác thực Xét Vay SME",
    desc: "Mặc định khóa · Chỉ chia sẻ tổng doanh thu sạch (ẩn 100% PII Nghị định 13) cho VPBank RM.",
  },
  RECONCILIATION: {
    title: "Đối soát Tự động 6 Nhóm Kênh Thu",
    desc: "Đọc bảng kê bán hàng, quyết toán ví/sàn, COD và sao kê của riêng cửa hàng.",
  },
  VPBANK_PRODUCT_FIT: {
    title: "Gợi ý Giải pháp Thu hộ VPBank Fit",
    desc: "Phân tích lệch phí để đề xuất MerchantQR, SmartPOS, SoftPOS, EcomPay.",
  },
};

interface ConsentControlPanelProps {
  consents: ConsentRecord[];
  isBusy: boolean;
  onToggle: (scope: string, granted: boolean) => void;
}

export function ConsentControlPanel({ consents, isBusy, onToggle }: ConsentControlPanelProps) {
  const [confirmRevokeScope, setConfirmRevokeScope] = useState<string | null>(null);

  return (
    <section className="section-block">
      <h2 className="section-title">Quyền Chia sẻ Dữ liệu (Chủ cửa hàng độc quyền)</h2>

      {confirmRevokeScope ? (
        <div
          className="banner error"
          role="alertdialog"
          aria-label="Xác nhận thu hồi quyền chia sẻ dữ liệu"
        >
          <span>
            Thu hồi quyền <strong>{confirmRevokeScope}</strong>? Cổng VPBank RM sẽ bị khóa ngay.
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => {
                onToggle(confirmRevokeScope, false);
                setConfirmRevokeScope(null);
              }}
            >
              Thu hồi
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setConfirmRevokeScope(null)}
            >
              Hủy
            </button>
          </div>
        </div>
      ) : null}

      {consents.map((c) => {
        const meta = SCOPE_LABELS[c.scope] ?? { title: c.scope, desc: "" };
        return (
          <div
            key={c.scope}
            style={{
              padding: "10px 0",
              borderBottom: "1px solid var(--border-subtle)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 14,
              flexWrap: "wrap",
            }}
          >
            <div style={{ flex: 1, minWidth: 240 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <strong>{meta.title}</strong>
                <span className={`prio-badge ${c.granted ? "prio-P4" : "prio-P2"}`}>
                  {c.granted ? (
                    <>
                      <Unlock size={11} aria-hidden="true" /> Đã cấp
                    </>
                  ) : (
                    <>
                      <Lock size={11} aria-hidden="true" /> Khóa
                    </>
                  )}
                </span>
              </div>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--fg-secondary)" }}>
                {meta.desc}
              </p>
            </div>

            <Checkbox
              id={`consent-chk-${c.scope}`}
              checked={c.granted}
              disabled={isBusy}
              pill
              label={c.granted ? "Đang bật" : "Cấp quyền"}
              onChange={(next) => {
                if (!next) {
                  setConfirmRevokeScope(c.scope);
                } else {
                  onToggle(c.scope, true);
                }
              }}
            />
          </div>
        );
      })}
    </section>
  );
}
