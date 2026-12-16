import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { useWorkData } from "@/work-api";

type Page = Awaited<ReturnType<ReturnType<typeof useWorkData>["searchOffice"]>>;
export type OfficeMatch = Page["items"][number];

export function useOfficeSearch(text: string, purpose: "find" | "link", includeArchived = false, collection?: OfficeMatch["type"], caseClientId?: string | null) {
  const { sessionInfo, courtCaseScope, searchOffice } = useWorkData();
  // Finance links are chosen across the office, independently of the Processos tab.
  const scope = collection === "case" && purpose === "link" ? "all" : courtCaseScope;
  const term = text.trim().replace(/\s+/g, " ");
  const key = sessionInfo && term.length >= 2
    ? JSON.stringify([sessionInfo.tenant, sessionInfo.user.id, scope, caseClientId, purpose, includeArchived, collection, term]) : "";
  const [page, setPage] = useState<{ key: string; data: Page }>();
  const [more, setMore] = useState<{ key: string; cursor: string }>();
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({ key: "", failed: false, pending: false, revision: 0 });

  const cursor = more?.key === key ? more.cursor : undefined;
  useFocusEffect(useCallback(() => {
    if (!key) { setPage(undefined); setMore(undefined); return; }
    if (more && more.key !== key) setMore(undefined);
    const controller = new AbortController();
    const fail = () => setState({ key, revision, pending: false, failed: true });
    setState({ key, pending: true, failed: false, revision });
    const timeout = setTimeout(() => { controller.abort(); fail(); }, 10000);
    const timer = setTimeout(() => {
      void searchOffice({ term, purpose, includeArchived, scope, caseClientId: caseClientId ?? undefined, cursor,
        archivedOnly: !!collection && includeArchived, types: collection ? [collection] : purpose === "link"
          ? ["client", "matter", "case"] : ["client", "matter", "case", "task", "appointment", "financial", "document"] }, controller.signal).then(data => {
        if (controller.signal.aborted) return;
        setPage(previous => {
          if (!cursor || previous?.key !== key) return { key, data };
          const byId = new Map([...previous.data.items, ...data.items].map(item => [item.type + item.id, item]));
          return { key, data: { ...data, items: Array.from(byId.values()) } };
        });
        setState({ key, revision, pending: false, failed: false });
      }).catch(() => { if (!controller.signal.aborted) fail(); }).finally(() => clearTimeout(timeout));
    }, cursor ? 0 : 300);
    return () => { clearTimeout(timer); clearTimeout(timeout); controller.abort(); };
  }, [key, term, purpose, includeArchived, collection, cursor, caseClientId, scope, searchOffice, revision, more]));
  const data = key && page?.key === key ? page.data : undefined;
  const next = data?.nextCursor;
  return {
    items: data?.items ?? [], pending: !!key && (state.key !== key || state.revision !== revision || state.pending),
    failed: !!key && state.key === key && state.revision === revision && state.failed, retry: () => setRevision(value => value + 1),
    loadMore: next ? () => setMore({ key, cursor: next }) : undefined,
  };
}
