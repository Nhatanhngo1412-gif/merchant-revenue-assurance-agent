import { Lock, Unlock } from "lucide-react";
import { useState } from "react";
import { ConsentRecord } from "../types";

const SCOPE_LABELS: Record<string, { title: string; desc: string }> = {
  SME_LENDING_VERIFIED_REVENUE: {
    title: "Chia sẻ Doanh thu Xác thực Xét Vay vốn SME VPBank",
    desc: "Mặc định ĐÃ KHÓA. Chỉ chia sẻ tổng doanh thu đã trừ ngoại lệ & ẩn 100% PII người mua (Nghị định 13/2023) sang cổng Chuyên viên QHKH VPBank.",
  },
  RECONCILIATION: {
    title: "Đối soát Tự động 6 Nhóm Kênh Thu Tiền",
    desc: "Cho phép hệ thống đọc bảng kê bán hàng, quyết toán ví/sàn, COD và sao kê của riêng cửa hàng.",
  },
  VPBANK_PRODUCT_FIT: {
    title: "Tư vấn Gói Giải pháp Thu hộ VPBank Fit",
    desc: "Phân tích tỷ lệ lệch phí và dòng tiền trộn lẫn để gợi ý MerchantQR, SmartPOS, SoftPOS, EcomPay.",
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
      <h2 className="section-title">Phạm vi Quyền Dữ liệu (Scoped Revocable Consent)</h2>

      {confirmRevokeScope ? (
        <div
          className="banner error"
          role="alertdialog"
          aria-label="Xác nhận thu hồi quyền chia sẻ dữ liệu"
        >
          <span>
            Xác nhận thu hồi quyền <strong>{confirmRevokeScope}</strong>? Cổng VPBank RM sẽ bị khóa
            số liệu ngay lập tức.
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
              Xác nhận thu hồi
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
              padding: "12px 0",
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
                      <Unlock size={12} aria-hidden="true" /> Đang cấp quyền
                    </>
                  ) : (
                    <>
                      <Lock size={12} aria-hidden="true" /> Đang khóa
                    </>
                  )}
                </span>
              </div>
              <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--fg-secondary)" }}>
                {meta.desc}
              </p>
            </div>

            <button
              type="button"
              className={`btn btn-sm ${c.granted ? "" : "btn-primary"}`}
              disabled={isBusy}
              onClick={() => {
                if (c.granted) {
                  setConfirmRevokeScope(c.scope);
                } else {
                  onToggle(c.scope, true);
                }
              }}
            >
              {c.granted ? "Thu hồi quyền" : "Cấp quyền chia sẻ"}
            </button>
          </div>
        );
      })}
    </section>
  );
}
