import { Lock, Unlock } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../../../providers/I18nProvider";
import { Checkbox } from "../../../shared/ui/Checkbox";
import { ConsentRecord } from "../types";

const SCOPE_LABELS: Record<
  "vi" | "en",
  Record<string, { title: string; desc: string; badge?: string }>
> = {
  vi: {
    SME_LENDING_VERIFIED_REVENUE: {
      title: "Chia sẻ doanh thu sạch để xét hạn mức vay",
      desc: "Mặc định khóa · Chỉ chia sẻ tổng doanh thu sạch, ẩn thông tin khách.",
      badge: "Roadmap",
    },
    RECONCILIATION: {
      title: "Đối soát tiền hàng theo 6 kênh bán",
      desc: "Đọc bảng kê, ví điện tử, COD và sao kê của riêng cửa hàng.",
    },
    VPBANK_PRODUCT_FIT: {
      title: "Gợi ý giải pháp thu tiền giảm phí",
      desc: "So sánh mức phí thực tế để gợi ý kênh thu tiền tiết kiệm hơn.",
    },
  },
  en: {
    SME_LENDING_VERIFIED_REVENUE: {
      title: "Share verified revenue for SME lending",
      desc: "Locked by default · Shares aggregated revenue only, zero buyer PII.",
      badge: "Roadmap",
    },
    RECONCILIATION: {
      title: "Reconciliation across 6 sales channels",
      desc: "Reads orders, e-wallets, COD statements, and store bank credits.",
    },
    VPBANK_PRODUCT_FIT: {
      title: "Channel fee & VPBank product fit",
      desc: "Compares effective fee rates to suggest lower-cost collection channels.",
    },
  },
};

interface ConsentControlPanelProps {
  consents: ConsentRecord[];
  isBusy: boolean;
  onToggle: (scope: string, granted: boolean) => void;
}

export function ConsentControlPanel({ consents, isBusy, onToggle }: ConsentControlPanelProps) {
  const { locale } = useI18n();
  const vi = locale === "vi";
  const [confirmRevokeScope, setConfirmRevokeScope] = useState<string | null>(null);

  return (
    <section className="section-block">
      <h2 className="section-title">
        {vi
          ? "Quyền chia sẻ dữ liệu (chỉ Chủ cửa hàng được bật tắt)"
          : "Data Sharing Consents (Store Owner only)"}
      </h2>

      {confirmRevokeScope ? (
        <div
          className="banner error"
          role="alertdialog"
          aria-label={
            vi ? "Xác nhận thu hồi quyền chia sẻ dữ liệu" : "Confirm revoking data sharing consent"
          }
        >
          <span>
            {vi ? "Thu hồi quyền " : "Revoke "}
            <strong>
              {SCOPE_LABELS[locale][confirmRevokeScope]?.title ?? confirmRevokeScope}
            </strong>
            ?{" "}
            {vi
              ? "Dữ liệu tương ứng phía ngân hàng VPBank sẽ bị khóa ngay."
              : "Corresponding VPBank visibility will be locked immediately."}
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
              {vi ? "Thu hồi" : "Revoke"}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setConfirmRevokeScope(null)}
            >
              {vi ? "Hủy" : "Cancel"}
            </button>
          </div>
        </div>
      ) : null}

      {consents.map((c) => {
        const meta = SCOPE_LABELS[locale][c.scope] ?? { title: c.scope, desc: "" };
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
                      <Unlock size={11} aria-hidden="true" /> {vi ? "Đã cấp" : "Granted"}
                    </>
                  ) : (
                    <>
                      <Lock size={11} aria-hidden="true" /> {vi ? "Khóa" : "Locked"}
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
              label={c.granted ? (vi ? "Đang bật" : "Enabled") : vi ? "Cấp quyền" : "Grant"}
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
