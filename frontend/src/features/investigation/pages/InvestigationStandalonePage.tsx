import { useParams, useNavigate } from "react-router-dom";
import { useSession } from "../../../providers/SessionProvider";
import { InvestigationDrawer } from "../components/InvestigationDrawer";

export function InvestigationStandalonePage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { session } = useSession();
  const navigate = useNavigate();

  return (
    <InvestigationDrawer
      merchantId={session.merchantId}
      orderId={orderId ?? null}
      onClose={() => navigate("/")}
    />
  );
}
