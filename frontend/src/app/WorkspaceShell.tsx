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
import { NavLink, Outlet } from "react-router-dom";
import { useMerchantDirectory } from "../features/reconciliation/hooks";
import { useAgentConfig } from "../providers/AgentConfigProvider";
import { useI18n } from "../providers/I18nProvider";
import { ROLE_ACTORS, useSession } from "../providers/SessionProvider";
import { useTheme } from "../providers/ThemeProvider";
import { UserRoleKey } from "../shared/storage/tokenStore";
import { BrandLogo } from "../shared/ui/BrandLogo";

export function WorkspaceShell() {
  const { theme, toggleTheme } = useTheme();
  const { locale, toggleLocale, t } = useI18n();
  const { session, switchMerchant, switchRole } = useSession();
  const { isLiveConfigured } = useAgentConfig();
  const merchantsQuery = useMerchantDirectory();

  const merchants = merchantsQuery.data?.merchants ?? [];

  return (
    <div className="app-shell">
      <header className="topbar">
        <BrandLogo />

        <div className="topbar-controls">
          <label
            style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}
          >
            <span style={{ color: "var(--fg-secondary)", fontWeight: 600 }}>
              {t("merchantLabel")}:
            </span>
            <select
              className="select"
              value={session.merchantId}
              aria-label={t("merchantLabel")}
              onChange={(e) => switchMerchant(e.target.value)}
            >
              {merchants.length > 0 ? (
                merchants.map((m) => (
                  <option key={m.merchant_id} value={m.merchant_id}>
                    {m.merchant_id} · {m.merchant_name}
                  </option>
                ))
              ) : (
                <option value={session.merchantId}>{session.merchantId}</option>
              )}
            </select>
          </label>

          <label
            style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}
          >
            <span style={{ color: "var(--fg-secondary)", fontWeight: 600 }}>
              {t("roleLabel")}:
            </span>
            <select
              className="select"
              value={session.role}
              aria-label={t("roleLabel")}
              onChange={(e) => switchRole(e.target.value as UserRoleKey)}
            >
              {(Object.keys(ROLE_ACTORS) as UserRoleKey[]).map((r) => (
                <option key={r} value={r}>
                  {locale === "vi" ? ROLE_ACTORS[r].labelVi : ROLE_ACTORS[r].labelEn}
                </option>
              ))}
            </select>
          </label>

          <NavLink
            to="/settings"
            className="btn btn-sm"
            style={{
              textDecoration: "none",
              borderColor: isLiveConfigured ? "var(--brand-primary)" : undefined,
              color: isLiveConfigured ? "var(--brand-primary)" : undefined,
            }}
          >
            <Cpu size={13} aria-hidden="true" />
            {isLiveConfigured ? t("agentLive") : t("agentOffline")}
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
            className="btn btn-sm"
            onClick={toggleTheme}
            aria-label="Chuyển giao diện Sáng / Tối"
          >
            {theme === "light" ? <Moon size={14} /> : <Sun size={14} />}
          </button>
        </div>
      </header>

      <nav className="module-nav" aria-label="Điều hướng phân hệ">
        <NavLink
          to="/"
          end
          className={({ isActive }) => `module-tab${isActive ? " active" : ""}`}
        >
          <Scale size={14} aria-hidden="true" />
          {t("tabLedger")}
        </NavLink>

        <NavLink
          to="/approvals"
          className={({ isActive }) => `module-tab${isActive ? " active" : ""}`}
        >
          <CheckSquare size={14} aria-hidden="true" />
          {t("tabApprovals")}
        </NavLink>

        <NavLink
          to="/portfolio"
          className={({ isActive }) => `module-tab${isActive ? " active" : ""}`}
        >
          <Building2 size={14} aria-hidden="true" />
          {t("tabPortfolio")}
        </NavLink>

        <NavLink
          to="/governance"
          className={({ isActive }) => `module-tab${isActive ? " active" : ""}`}
        >
          <Shield size={14} aria-hidden="true" />
          {t("tabGovernance")}
        </NavLink>

        <NavLink
          to="/ingest"
          className={({ isActive }) => `module-tab${isActive ? " active" : ""}`}
        >
          <FileSpreadsheet size={14} aria-hidden="true" />
          {t("tabIngest")}
        </NavLink>

        <NavLink
          to="/settings"
          className={({ isActive }) => `module-tab${isActive ? " active" : ""}`}
        >
          <Cpu size={14} aria-hidden="true" />
          {t("tabAgentSettings")}
        </NavLink>
      </nav>

      <main className="workspace-main">
        <Outlet />
      </main>
    </div>
  );
}
