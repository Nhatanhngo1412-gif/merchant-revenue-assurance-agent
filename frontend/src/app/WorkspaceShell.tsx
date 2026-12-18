import {
  Building2,
  CheckSquare,
  Cpu,
  FileSpreadsheet,
  Globe,
  Moon,
  Scale,
  Shield,
  Sun,
} from "lucide-react";
import { useMemo } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useApprovals } from "../features/approvals/hooks";
import { useMerchantDirectory } from "../features/reconciliation/hooks";
import { useAgentConfig } from "../providers/AgentConfigProvider";
import { useI18n } from "../providers/I18nProvider";
import { ROLE_ACTORS, useSession } from "../providers/SessionProvider";
import { useTheme } from "../providers/ThemeProvider";
import { UserRoleKey } from "../shared/storage/tokenStore";
import { BrandLogo } from "../shared/ui/BrandLogo";
import { CustomSelect, SelectOption } from "../shared/ui/CustomSelect";

export function WorkspaceShell() {
  const { theme, toggleTheme } = useTheme();
  const { locale, toggleLocale, t } = useI18n();
  const { session, switchMerchant, switchRole } = useSession();
  const { isLiveConfigured } = useAgentConfig();
  const merchantsQuery = useMerchantDirectory();
  const approvalsQuery = useApprovals(session.merchantId);

  const pendingApprovals = useMemo(
    () =>
      (approvalsQuery.data?.approvals ?? []).filter(
        (a) => a.status === "PENDING" || a.status === "AWAITING_SECOND_APPROVER",
      ).length,
    [approvalsQuery.data],
  );

  const merchantList = merchantsQuery.data?.merchants;

  const merchantOptions: SelectOption[] = useMemo(() => {
    const list = merchantList ?? [];
    if (list.length === 0) {
      return [{ value: session.merchantId, code: session.merchantId, label: session.merchantId }];
    }
    return list.map((m) => ({
      value: m.merchant_id,
      code: m.merchant_id,
      label: m.merchant_name,
      hint: `${m.industry_name} · ${m.city}`,
    }));
  }, [merchantList, session.merchantId]);

  const roleOptions: SelectOption[] = useMemo(
    () =>
      (Object.keys(ROLE_ACTORS) as UserRoleKey[]).map((r) => ({
        value: r,
        label: locale === "vi" ? ROLE_ACTORS[r].labelVi : ROLE_ACTORS[r].labelEn,
        hint: ROLE_ACTORS[r].actor,
      })),
    [locale],
  );

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Thanh công cụ và điều hướng">
        <div className="sidebar-top">
          <div className="sidebar-brand-row">
            <BrandLogo />
          </div>

          <div className="sidebar-scope">
            <CustomSelect
              id="sidebar-merchant-select"
              value={session.merchantId}
              options={merchantOptions}
              onChange={switchMerchant}
              ariaLabel={t("merchantLabel")}
              searchable={(merchantList?.length ?? 0) > 5}
              searchPlaceholder="Tìm mã hoặc tên quán…"
              compact
              fullWidth
            />

            <CustomSelect
              id="sidebar-role-select"
              value={session.role}
              options={roleOptions}
              onChange={(val) => switchRole(val as UserRoleKey)}
              ariaLabel={t("roleLabel")}
              searchable={false}
              compact
              fullWidth
            />
          </div>

          <nav className="sidebar-nav" aria-label="Điều hướng phân hệ">
            <NavLink
              to="/"
              end
              className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
            >
              <span className="nav-item-main">
                <Scale size={15} className="nav-item-icon" aria-hidden="true" />
                <span>{t("tabLedger")}</span>
              </span>
            </NavLink>

            <NavLink
              to="/approvals"
              className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
            >
              <span className="nav-item-main">
                <CheckSquare size={15} className="nav-item-icon" aria-hidden="true" />
                <span>{t("tabApprovals")}</span>
              </span>
              {pendingApprovals > 0 ? (
                <span className="nav-count">{pendingApprovals}</span>
              ) : null}
            </NavLink>

            <NavLink
              to="/portfolio"
              className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
            >
              <span className="nav-item-main">
                <Building2 size={15} className="nav-item-icon" aria-hidden="true" />
                <span>{t("tabPortfolio")}</span>
              </span>
            </NavLink>

            <NavLink
              to="/governance"
              className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
            >
              <span className="nav-item-main">
                <Shield size={15} className="nav-item-icon" aria-hidden="true" />
                <span>{t("tabGovernance")}</span>
              </span>
            </NavLink>

            <NavLink
              to="/ingest"
              className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
            >
              <span className="nav-item-main">
                <FileSpreadsheet size={15} className="nav-item-icon" aria-hidden="true" />
                <span>{t("tabIngest")}</span>
              </span>
            </NavLink>

            <NavLink
              to="/settings"
              className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
            >
              <span className="nav-item-main">
                <Cpu size={15} className="nav-item-icon" aria-hidden="true" />
                <span>{t("tabAgentSettings")}</span>
              </span>
            </NavLink>
          </nav>
        </div>

        <div className="sidebar-footer">
          <div className="sidebar-utility-row">
            <NavLink
              to="/settings"
              className={`ai-status-pill${isLiveConfigured ? " is-live" : ""}`}
              title="Cấu hình Custom LLM API"
            >
              <span className="ai-status-dot" aria-hidden="true" />
              <span>{isLiveConfigured ? t("agentLive") : t("agentOffline")}</span>
            </NavLink>

            <button
              type="button"
              className="btn btn-sm btn-has-icon"
              onClick={toggleLocale}
              aria-label="Chuyển đổi ngôn ngữ VI/EN"
            >
              <Globe size={13} aria-hidden="true" />
              <span translate="no">{locale.toUpperCase()}</span>
            </button>

            <button
              type="button"
              className="btn btn-icon"
              onClick={toggleTheme}
              aria-label="Chuyển giao diện Sáng / Tối"
            >
              {theme === "light" ? <Moon size={14} /> : <Sun size={14} />}
            </button>
          </div>
        </div>
      </aside>

      <main className="workspace-main">
        <Outlet />
      </main>
    </div>
  );
}
