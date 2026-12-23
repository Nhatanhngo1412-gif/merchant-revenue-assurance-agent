import { Navigate } from "react-router-dom";

/**
 * Legacy `/ingest` route alias — redirects to the unified 4-step Reconciliation Workbench on `/`.
 */
export function IngestPage() {
  return <Navigate to="/" replace />;
}
