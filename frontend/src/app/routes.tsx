import { Navigate, RouteObject } from "react-router-dom";
import { AgentSettingsPage } from "../features/agent-settings/pages/AgentSettingsPage";
import { ApprovalsPage } from "../features/approvals/pages/ApprovalsPage";
import { GovernancePage } from "../features/governance/pages/GovernancePage";
import { IngestPage } from "../features/ingest/pages/IngestPage";
import { InvestigationStandalonePage } from "../features/investigation/pages/InvestigationStandalonePage";
import { PortfolioPage } from "../features/portfolio/pages/PortfolioPage";
import { InsightsPage } from "../features/reconciliation/pages/InsightsPage";
import { ReconciliationPage } from "../features/reconciliation/pages/ReconciliationPage";
import { WorkspaceShell } from "./WorkspaceShell";

export const appRoutes: RouteObject[] = [
  {
    path: "/",
    element: <WorkspaceShell />,
    children: [
      { index: true, element: <ReconciliationPage /> },
      { path: "insights", element: <InsightsPage /> },
      { path: "orders/:orderId", element: <InvestigationStandalonePage /> },
      { path: "approvals", element: <ApprovalsPage /> },
      { path: "portfolio", element: <PortfolioPage /> },
      { path: "governance", element: <GovernancePage /> },
      { path: "ingest", element: <IngestPage /> },
      { path: "settings", element: <AgentSettingsPage /> },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
];
