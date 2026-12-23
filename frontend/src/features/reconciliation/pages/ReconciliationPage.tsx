import { useI18n } from "../../../providers/I18nProvider";
import { useSession } from "../../../providers/SessionProvider";
import { GuidedExcelWorkbench } from "../components/GuidedExcelWorkbench";
import { useMerchantDirectory } from "../hooks";

export function ReconciliationPage() {
  const { locale, t } = useI18n();
  const { session } = useSession();
  const merchantsQuery = useMerchantDirectory();
  const activeMerchant = merchantsQuery.data?.merchants.find(
    (m) => m.merchant_id === session.merchantId,
  );

  return (
    <>
      <div className="page-header">
        <div className="page-header-left">
          <h1 className="page-title">{t("ledgerTitle")}</h1>
          <div className="page-meta-pills">
            <span className="meta-tag">
              <strong>{activeMerchant?.merchant_name ?? session.merchantId}</strong>
            </span>
            {activeMerchant ? (
              <span className="meta-tag mono" translate="no">
                {activeMerchant.account_masked}
              </span>
            ) : null}
            <span className="meta-tag tabular">
              {locale === "vi" ? "Chốt 02/12/2026" : "As of Dec 02, 2026"}
            </span>
          </div>
        </div>
      </div>

      <GuidedExcelWorkbench />
    </>
  );
}
