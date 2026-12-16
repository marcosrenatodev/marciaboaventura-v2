import { useMemo } from "react";
import { findCourtRegistration } from "@/court-portal-options";
import { relationSearchKey } from "@/search";
import type { ClientItem, CourtCaseItem, FinancialItem, MatterItem } from "@/work-api";

// Search the currently visible records without fetching related lists on each keystroke.
export function useLinkSearch(clients: ClientItem[], matters: MatterItem[], cases: CourtCaseItem[]) {
  return useMemo(() => {
    const names = new Map(clients.map(client => [client.id, client.displayName]));
    const subjects = new Map(matters.map(matter => [matter.id, matter]));
    const records = new Map(cases.map(item => [item.id, item]));
    function caseKey(item: CourtCaseItem) {
      const matter = item.matterId ? subjects.get(item.matterId) : undefined;
      return relationSearchKey(item.courtName, findCourtRegistration(item.courtName)?.code, item.jurisdiction,
        item.caseNumber, item.label, matter?.title, item.clientId ? names.get(item.clientId) : matter?.client?.displayName,
        item.leadDisplayName);
    }
    function financeLabel(entry: FinancialItem) {
      const item = entry.caseId ? records.get(entry.caseId) : undefined;
      const client = entry.clientId ? names.get(entry.clientId) ?? entry.clientName ?? "Cliente vinculado" : null;
      const process = entry.caseId ? item?.caseNumber || item?.label || item?.courtName || entry.caseLabel || "Processo vinculado" : null;
      return [client, process, item?.caseNumber && item.label !== process && item.label].filter(Boolean).join(" · ");
    }
    function financeKey(entry: FinancialItem) {
      return relationSearchKey(entry.description, entry.category, financeLabel(entry));
    }
    return { caseKey, financeKey, financeLabel };
  }, [clients, matters, cases]);
}
