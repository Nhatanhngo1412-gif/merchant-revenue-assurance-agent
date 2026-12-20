import { Lock, Unlock } from "lucide-react";
import { useState } from "react";
import { Checkbox } from "../../../shared/ui/Checkbox";
import { ConsentRecord } from "../types";

const SCOPE_LABELS: Record<string, { title: string; desc: string; badge?: string }> = {
  SME_LENDING_VERIFIED_REVENUE: {
    title: "Chia sẻ doanh thu sạch để xét hạn mức vay",
    desc: "Mặc định khóa (Lộ trình mở rộng — Roadmap, không tự động dùng trong MVP). Khi chủ quán bật, ngân hàng chỉ thấy tổng doanh thu đã kiểm chứng và hoàn toàn không thấy tên hay số điện thoại khách mua.",
    badge: "Lộ trình mở rộng (Roadmap)",
  },
  RECONCILIATION: {
    title: "Tự động đối soát tiền hàng theo 6 kênh bán",
    desc: "Đọc bảng kê bán hàng, ví điện tử, tiền thu hộ giao hàng và sao kê của riêng cửa hàng bạn.",
  },
  VPBANK_PRODUCT_FIT: {
    title: "Gợi ý giải pháp thu tiền giúp giảm phí",
    desc: "Dựa trên mức phí đang trả để gợi ý phương án tiết kiệm hơn như MerchantQR, SmartPOS hay SoftPOS.",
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
      <h2 className="section-title">Quyền chia sẻ dữ liệu (chỉ Chủ cửa hàng được bật tắt)</h2>

      {confirmRevokeScope ? (
        <div
          className="banner error"
          role="alertdialog"
          aria-label="Xác nhận thu hồi quyền chia sẻ dữ liệu"
        >
          <span>
            Thu hồi quyền{" "}
            <strong>{SCOPE_LABELS[confirmRevokeScope]?.title ?? confirmRevokeScope}</strong>? Dữ
            liệu tương ứng phía ngân hàng VPBank sẽ bị khóa ngay.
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
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <strong>{meta.title}</strong>
                {meta.badge ? <span className="meta-tag">{meta.badge}</span> : null}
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
