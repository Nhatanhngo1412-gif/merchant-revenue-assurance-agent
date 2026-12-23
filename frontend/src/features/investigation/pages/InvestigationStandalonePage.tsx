import { useNavigate, useParams } from "react-router-dom";
import { useSession } from "../../../providers/SessionProvider";
import { ReconciliationPage } from "../../reconciliation/pages/ReconciliationPage";
import { InvestigationDrawer } from "../components/InvestigationDrawer";

export function InvestigationStandalonePage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { session } = useSession();
  const navigate = useNavigate();

  return (
    <>
      <ReconciliationPage />
      <InvestigationDrawer
        merchantId={session.merchantId}
        orderId={orderId ?? null}
        onClose={() => navigate("/")}
      />
    </>
  );
}
