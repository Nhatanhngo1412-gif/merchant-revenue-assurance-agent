import {
  BarChart3,
  Building2,
  CheckSquare,
  Cpu,
  Moon,
  Scale,
  Shield,
  Sun,
} from "lucide-react";
import { useMemo } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAgentSpec } from "../features/agent-settings/hooks";
import { useApprovals } from "../features/approvals/hooks";
import { RevGuardAssistantDock } from "../features/reconciliation/components/RevGuardAssistantDock";
import { useMerchantDirectory } from "../features/reconciliation/hooks";
import { useAgentConfig } from "../providers/AgentConfigProvider";
import { useI18n } from "../providers/I18nProvider";
import { ROLE_ACTORS, useSession } from "../providers/SessionProvider";
import { useTheme } from "../providers/ThemeProvider";
import { UserRoleKey } from "../shared/storage/tokenStore";
import { trIndustry } from "../shared/i18n/domainLabels";
import { BrandLogo } from "../shared/ui/BrandLogo";
import { CustomSelect, SelectOption } from "../shared/ui/CustomSelect";

function getInitials(actorName: string): string {
  const clean = actorName.split("(")[0].trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "RG";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[parts.length - 2][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

function getShortActorName(actorName: string): string {
  return actorName.split("(")[0].trim() || actorName;
}

export function WorkspaceShell() {
  const { theme, toggleTheme } = useTheme();
  const { locale, toggleLocale, t } = useI18n();
  const { session, switchMerchant, switchRole } = useSession();
  const { isLiveConfigured } = useAgentConfig();
  const agentSpecQuery = useAgentSpec();
  const merchantsQuery = useMerchantDirectory();
  const approvalsQuery = useApprovals(session.merchantId);
  const effectiveLive =
    isLiveConfigured || Boolean(agentSpecQuery.data?.model_parameters?.has_api_key);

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
      hint: `${trIndustry(m.industry_name, locale)} · ${m.city}`,
    }));
  }, [merchantList, session.merchantId, locale]);

  const roleOptions: SelectOption[] = useMemo(
    () =>
      (Object.keys(ROLE_ACTORS) as UserRoleKey[]).map((r) => ({
        value: r,
        label: locale === "vi" ? ROLE_ACTORS[r].labelVi : ROLE_ACTORS[r].labelEn,
      })),
    [locale],
  );

  const shortActor = getShortActorName(session.actorName);
  const initials = getInitials(session.actorName);
  const currentMerchantName =
    merchantList?.find((m) => m.merchant_id === session.merchantId)?.merchant_name ??
    session.merchantId;
  const activeSpecModel = String(agentSpecQuery.data?.model_parameters?.active_model ?? "");

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        {locale === "vi" ? "Chuyển tới nội dung chính" : "Skip to main content"}
      </a>
      <aside
        className="sidebar"
        aria-label={locale === "vi" ? "Thanh công cụ và điều hướng" : "Workspace navigation"}
      >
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
              searchPlaceholder={
                locale === "vi" ? "Tìm mã hoặc tên quán…" : "Search store ID or name…"
              }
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

          <nav
            className="sidebar-nav"
            aria-label={locale === "vi" ? "Điều hướng phân hệ" : "Module navigation"}
          >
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
              to="/insights"
              className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
            >
              <span className="nav-item-main">
                <BarChart3 size={15} className="nav-item-icon" aria-hidden="true" />
                <span>{t("tabInsights")}</span>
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
              to="/settings"
              className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
            >
              <span className="nav-item-main">
                <Cpu size={15} className="nav-item-icon" aria-hidden="true" />
                <span>{t("tabAgentSettings")}</span>
              </span>
              <span
                className={`nav-engine-tag${effectiveLive ? " is-live" : ""}`}
              >
                {effectiveLive ? (
                  <>
                    <span className="nav-live-dot" aria-hidden="true" />
                    {t("agentLive")}
                  </>
                ) : (
                  t("agentOffline")
                )}
              </span>
            </NavLink>
          </nav>
        </div>

        <div className="sidebar-footer">
          <div className="operator-bar">
            <div className="operator-identity">
              <span className="operator-avatar" aria-hidden="true" translate="no">
                {initials}
              </span>
              <div className="operator-text">
                <span className="operator-name">{shortActor}</span>
                <span className="operator-scope mono" translate="no">
                  {session.merchantId}
                </span>
              </div>
            </div>

            <div
              className="pref-group"
              role="group"
              aria-label={locale === "vi" ? "Tuỳ chọn ngôn ngữ và giao diện" : "Language and theme options"}
            >
              <button
                type="button"
                className="pref-btn mono"
                onClick={toggleLocale}
                aria-label={locale === "vi" ? "Chuyển đổi ngôn ngữ VI/EN" : "Switch language VI/EN"}
                translate="no"
              >
                {locale.toUpperCase()}
              </button>
              <span className="pref-sep" aria-hidden="true" />
              <button
                type="button"
                className="pref-btn"
                onClick={toggleTheme}
                aria-label={locale === "vi" ? "Chuyển giao diện Sáng / Tối" : "Switch Light / Dark theme"}
              >
                {theme === "light" ? <Moon size={13} /> : <Sun size={13} />}
              </button>
            </div>
          </div>
        </div>
      </aside>

      <main id="main-content" className="workspace-main">
        <Outlet />
      </main>

      <RevGuardAssistantDock
        merchantId={session.merchantId}
        merchantName={currentMerchantName}
        isLiveConfigured={effectiveLive}
        activeModel={activeSpecModel}
      />
    </div>
  );
}
