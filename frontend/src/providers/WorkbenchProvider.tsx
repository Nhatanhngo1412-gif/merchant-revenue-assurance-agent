import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { IngestBatchResponse, IngestBundleResponse } from "../features/ingest/types";
import { InvestigationPayload } from "../features/investigation/types";
import { SpreadsheetPreviewResult } from "../shared/files/spreadsheetPreview";

export interface CreatedApprovalCard {
  approvalId: string;
  orderId: string;
  status: string;
  requiredApprovers: number;
}

export interface BtcBundleDraft {
  files: File[];
  fileNames: string[];
  hasSqlite: boolean;
  hasSalesOrders: boolean;
  totalKb: number;
}

interface PersistedWorkbenchSnapshot {
  singlePreview: SpreadsheetPreviewResult | null;
  singleResult: IngestBatchResponse | null;
  btcResult: IngestBundleResponse | null;
  query: string;
  priority: string;
  channelGroup: string;
  onlyExceptions: boolean;
  bottomTab: "vpbank" | "channels" | "nonsales";
  activeOrderId: string | null;
  investigation: InvestigationPayload | null;
  createdApproval: CreatedApprovalCard | null;
}

const WORKBENCH_STORAGE_KEY = "revguard.workbench.v2";

function loadInitialSnapshot(): Partial<PersistedWorkbenchSnapshot> {
  try {
    const raw = window.sessionStorage.getItem(WORKBENCH_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<PersistedWorkbenchSnapshot>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export interface WorkbenchContextValue {
  selectedFile: File | null;
  setSelectedFile: (file: File | null) => void;
  singlePreview: SpreadsheetPreviewResult | null;
  setSinglePreview: (preview: SpreadsheetPreviewResult | null) => void;
  singleResult: IngestBatchResponse | null;
  setSingleResult: (res: IngestBatchResponse | null) => void;
  btcDraft: BtcBundleDraft | null;
  setBtcDraft: (draft: BtcBundleDraft | null) => void;
  btcResult: IngestBundleResponse | null;
  setBtcResult: (res: IngestBundleResponse | null) => void;
  query: string;
  setQuery: (q: string) => void;
  priority: string;
  setPriority: (p: string) => void;
  channelGroup: string;
  setChannelGroup: (c: string) => void;
  onlyExceptions: boolean;
  setOnlyExceptions: (v: boolean) => void;
  bottomTab: "vpbank" | "channels" | "nonsales";
  setBottomTab: (tab: "vpbank" | "channels" | "nonsales") => void;
  activeOrderId: string | null;
  setActiveOrderId: (id: string | null) => void;
  investigation: InvestigationPayload | null;
  setInvestigation: (inv: InvestigationPayload | null) => void;
  createdApproval: CreatedApprovalCard | null;
  setCreatedApproval: (card: CreatedApprovalCard | null) => void;
  expandedTraceStep: number | null;
  setExpandedTraceStep: (step: number | null) => void;
  resetWorkbenchState: () => void;
}

const WorkbenchContext = createContext<WorkbenchContextValue | null>(null);

export function WorkbenchProvider({ children }: { children: ReactNode }) {
  const [initial] = useState<Partial<PersistedWorkbenchSnapshot>>(() => loadInitialSnapshot());

  // File objects live in React memory so switching tabs keeps Step 1 drafts alive too
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [btcDraft, setBtcDraft] = useState<BtcBundleDraft | null>(null);

  // Serializable state survives both tab switching AND same-tab refresh (sessionStorage)
  const [singlePreview, setSinglePreview] = useState<SpreadsheetPreviewResult | null>(
    () => initial.singlePreview ?? null,
  );
  const [singleResult, setSingleResult] = useState<IngestBatchResponse | null>(
    () => initial.singleResult ?? null,
  );
  const [btcResult, setBtcResult] = useState<IngestBundleResponse | null>(
    () => initial.btcResult ?? null,
  );

  const [query, setQuery] = useState<string>(() => initial.query ?? "");
  const [priority, setPriority] = useState<string>(() => initial.priority ?? "");
  const [channelGroup, setChannelGroup] = useState<string>(() => initial.channelGroup ?? "");
  const [onlyExceptions, setOnlyExceptions] = useState<boolean>(
    () => Boolean(initial.onlyExceptions),
  );
  const [bottomTab, setBottomTab] = useState<"vpbank" | "channels" | "nonsales">(
    () => initial.bottomTab ?? "vpbank",
  );

  const [activeOrderId, setActiveOrderId] = useState<string | null>(
    () => initial.activeOrderId ?? null,
  );
  const [investigation, setInvestigation] = useState<InvestigationPayload | null>(
    () => initial.investigation ?? null,
  );
  const [createdApproval, setCreatedApproval] = useState<CreatedApprovalCard | null>(
    () => initial.createdApproval ?? null,
  );
  const [expandedTraceStep, setExpandedTraceStep] = useState<number | null>(null);

  useEffect(() => {
    const hasPersistedResult = Boolean(singleResult || btcResult || investigation || createdApproval);
    try {
      if (!hasPersistedResult) {
        window.sessionStorage.removeItem(WORKBENCH_STORAGE_KEY);
        return;
      }
      const snapshot: PersistedWorkbenchSnapshot = {
        singlePreview,
        singleResult,
        btcResult,
        query,
        priority,
        channelGroup,
        onlyExceptions,
        bottomTab,
        activeOrderId,
        investigation,
        createdApproval,
      };
      window.sessionStorage.setItem(WORKBENCH_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota errors in restricted sandboxes; React memory context still keeps state alive
    }
  }, [
    activeOrderId,
    bottomTab,
    btcResult,
    channelGroup,
    createdApproval,
    investigation,
    onlyExceptions,
    priority,
    query,
    singlePreview,
    singleResult,
  ]);

  const resetWorkbenchState = () => {
    setSelectedFile(null);
    setSinglePreview(null);
    setSingleResult(null);
    setBtcDraft(null);
    setBtcResult(null);
    setQuery("");
    setPriority("");
    setChannelGroup("");
    setOnlyExceptions(false);
    setBottomTab("vpbank");
    setActiveOrderId(null);
    setInvestigation(null);
    setCreatedApproval(null);
    setExpandedTraceStep(null);
    try {
      window.sessionStorage.removeItem(WORKBENCH_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <WorkbenchContext.Provider
      value={{
        selectedFile,
        setSelectedFile,
        singlePreview,
        setSinglePreview,
        singleResult,
        setSingleResult,
        btcDraft,
        setBtcDraft,
        btcResult,
        setBtcResult,
        query,
        setQuery,
        priority,
        setPriority,
        channelGroup,
        setChannelGroup,
        onlyExceptions,
        setOnlyExceptions,
        bottomTab,
        setBottomTab,
        activeOrderId,
        setActiveOrderId,
        investigation,
        setInvestigation,
        createdApproval,
        setCreatedApproval,
        expandedTraceStep,
        setExpandedTraceStep,
        resetWorkbenchState,
      }}
    >
      {children}
    </WorkbenchContext.Provider>
  );
}

export function useWorkbench(): WorkbenchContextValue {
  const ctx = useContext(WorkbenchContext);
  if (!ctx) {
    throw new Error("useWorkbench must be used inside WorkbenchProvider");
  }
  return ctx;
}
