import { createContext, useCallback, useContext, useMemo, useRef, useState, type Dispatch, type SetStateAction, type PropsWithChildren } from "react";
import { useRouter } from "expo-router";
import { useWorkData, type CourtCaseItem, type TaskItem } from "@/work-api";
import { useAuth } from "@/auth";

export type ProcessesScreenView = "matters" | "courtCases" | "clients";
export type WorkspaceSearchTarget = ProcessesScreenView | "agenda" | "finance";

type WorkspaceSearchQueries = Record<WorkspaceSearchTarget, string>;

export type TaskLink = Pick<TaskItem, "matterId" | "caseId" | "clientId" | "contextLabel" | "origin"> & {
  courtCase?: CourtCaseItem;
  fromClientFile?: boolean;
};
type CollectionFilters = Record<ProcessesScreenView, "active" | "archived">;
type FinanceFilter = "all" | "planned" | "paid" | "cancelled";
type WorkspaceSearchNavigationValue = {
  expanded: string | null;
  setExpanded: Dispatch<SetStateAction<string | null>>;
  collectionStatus: CollectionFilters;
  setCollectionStatus: Dispatch<SetStateAction<CollectionFilters>>;
  financeStatus: FinanceFilter;
  setFinanceStatus: Dispatch<SetStateAction<FinanceFilter>>;
  queueActivity: (kind: "task" | "appointment" | "document", link: Partial<TaskLink>) => string;
  pendingTaskRef: { current: { key: string; link: TaskLink } | null };
  pendingDocumentRef: { current: { key: string; link: TaskLink } | null };
  pendingAppointmentRef: { current: { key: string; link: TaskLink } | null };
  searchQueries: WorkspaceSearchQueries;
  processesView: ProcessesScreenView;
  requestSearch: (target: WorkspaceSearchTarget, query: string, archived?: boolean) => void;
  setSearchQuery: (target: WorkspaceSearchTarget, query: string) => void;
  setProcessesView: (view: ProcessesScreenView) => void;
  showCourtCaseList: () => void;
};

type WorkspaceSearchState = {
  searchQueries: WorkspaceSearchQueries;
  processesView: ProcessesScreenView;
};

const EMPTY_QUERIES: WorkspaceSearchQueries = { matters: "", courtCases: "", clients: "", agenda: "", finance: "" };
const WorkspaceSearchNavigationContext = createContext<WorkspaceSearchNavigationValue | null>(null);

export function WorkspaceSearchNavigationProvider({ children }: PropsWithChildren) {
  const { demoMode, session } = useAuth();
  const { sessionInfo } = useWorkData();
  const identity = demoMode ? "mode:demo" : session?.user.id ? `account:${session.session.id}:${sessionInfo?.tenant.id ?? ""}` : "mode:signed-out";

  return <WorkspaceSearchNavigationState key={identity ?? "anonymous"}>{children}</WorkspaceSearchNavigationState>;
}

function WorkspaceSearchNavigationState({ children }: PropsWithChildren) {
  const [state, setState] = useState<WorkspaceSearchState>(() => ({
    searchQueries: EMPTY_QUERIES,
    processesView: "courtCases",
  }));
  const [expanded, setExpanded] = useState<string | null>(null);
  const [collectionStatus, setCollectionStatus] = useState<CollectionFilters>({
    matters: "active", courtCases: "active", clients: "active",
  });
  const [financeStatus, setFinanceStatus] = useState<FinanceFilter>("all");
  const requestSearch = useCallback((target: WorkspaceSearchTarget, query: string, archived = false) => {
    if (target === "finance") setFinanceStatus("all");
    if (target === "matters" || target === "clients" || target === "courtCases") {
      setCollectionStatus(current => ({ ...current, [target]: archived ? "archived" : "active" }));
    }
    const normalizedQuery = query.trim().slice(0, 120);
    setState((current) => ({
      ...current,
      searchQueries: { ...current.searchQueries, [target]: normalizedQuery },
      processesView: target === "matters" || target === "courtCases" || target === "clients" ? target : current.processesView,
    }));
  }, []);
  const setProcessesView = useCallback((view: ProcessesScreenView) => {
    setState((current) => ({ ...current, processesView: view }));
  }, []);
  const setSearchQuery = useCallback((target: WorkspaceSearchTarget, query: string) => {
    setState((current) => ({ ...current, searchQueries: { ...current.searchQueries, [target]: query } }));
  }, []);
  const showCourtCaseList = useCallback(() => {
    setState((current) => ({ ...current, processesView: "courtCases" }));
  }, []);
  const pendingTaskRef = useRef<{ key: string; link: TaskLink } | null>(null);
  const pendingDocumentRef = useRef<{ key: string; link: TaskLink } | null>(null);
  const pendingAppointmentRef = useRef<{ key: string; link: TaskLink } | null>(null);
  const queueActivity = useCallback((kind: "task" | "appointment" | "document", link: Partial<TaskLink>) => {
    const key = globalThis.crypto?.randomUUID?.() ?? String(Date.now());
    const target = kind === "task" ? pendingTaskRef : kind === "document" ? pendingDocumentRef : pendingAppointmentRef;
    target.current = { key, link: { matterId: null, ...link } };
    return key;
  }, []);
  const value = useMemo(() => ({
    queueActivity,
    ...state, expanded, setExpanded,
    pendingTaskRef,
    pendingAppointmentRef, pendingDocumentRef,
    collectionStatus,
    setCollectionStatus,
    financeStatus,
    setFinanceStatus,
    requestSearch,
    setSearchQuery,
    setProcessesView,
    showCourtCaseList,
  }), [state, expanded, queueActivity, collectionStatus, financeStatus, requestSearch, setSearchQuery, setProcessesView, showCourtCaseList]);

  return <WorkspaceSearchNavigationContext.Provider value={value}>{children}</WorkspaceSearchNavigationContext.Provider>;
}

export function useWorkspaceSearchNavigation() {
  const context = useContext(WorkspaceSearchNavigationContext);
  if (!context) throw new Error("useWorkspaceSearchNavigation precisa do WorkspaceSearchNavigationProvider");
  return context;
}

// Only the navigation key goes into history. The draft belongs to this session.
function useStartActivity(quick: "task" | "appointment") {
  const { queueActivity } = useWorkspaceSearchNavigation();
  const router = useRouter();
  return (link: Partial<TaskLink>) => {
    const key = queueActivity(quick, link);
    router.push({ pathname: "/agenda", params: { quick, draft: key } });
  };
}

export function useStartTask() {
  return useStartActivity("task");
}

export function useStartAppointment() {
  return useStartActivity("appointment");
}

export function useStartDocument() {
  const { queueActivity } = useWorkspaceSearchNavigation();
  const router = useRouter();
  return (link: Partial<TaskLink>) => {
    const draft = queueActivity("document", link);
    router.push({ pathname: "/arquivos", params: { draft } });
  };
}
