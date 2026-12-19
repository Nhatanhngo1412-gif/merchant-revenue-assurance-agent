import { useI18n } from "../../../providers/I18nProvider";
import { GuidedExcelWorkbench } from "../../reconciliation/components/GuidedExcelWorkbench";

export function IngestPage() {
  const { t } = useI18n();

  return (
    <>
      <div className="page-header">
        <div className="page-header-left">
          <h1 className="page-title">{t("ingestTitle")}</h1>
          <span className="meta-tag">Hỗ trợ file Excel (.xlsx) và CSV</span>
        </div>
      </div>

      <GuidedExcelWorkbench />
    </>
  );
}
