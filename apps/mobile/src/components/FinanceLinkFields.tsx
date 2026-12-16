import { useState } from "react";
import { useOfficeSearch } from "@/use-office-search";
import { useWorkData } from "@/work-api";
import { ClientPicker, RelationPicker, type RelationOption } from "@/components/RelationPicker";
import { Text, View } from "react-native";
import { styles } from "@/theme";

export type FinanceClientOption = { id: string; displayName: string };
export type FinanceCaseOption = {
  id: string;
  label: string;
  detail: string;
  clientId: string | null;
  matterId: string | null;
};

/** Reusable client/process links for an ad-hoc entry or an honorarium plan. */
export function FinanceLinkFields({
  clients,
  courtCases,
  clientId,
  caseId,
  onClientChange,
  onCaseChange,
  requireClientForCase = false,
  caseDisabled = false,
  disabled = false,
}: {
  clients: FinanceClientOption[];
  courtCases: FinanceCaseOption[];
  clientId: string | null;
  caseId: string | null;
  onClientChange: (id: string | null) => void;
  onCaseChange: (id: string | null) => void;
  requireClientForCase?: boolean;
  caseDisabled?: boolean;
  disabled?: boolean;
}) {
  const [term, setTerm] = useState("");
  const { courtCaseScope, courtCasesNextCursor, courtCasesIssue, courtCasesLoading } = useWorkData();
  const partial = courtCaseScope !== "all" || courtCasesNextCursor || courtCasesIssue || courtCasesLoading;
  const matches = useOfficeSearch(partial && !caseDisabled ? term : "", "link", false, "case", clientId);
  const clientOptions: RelationOption[] = clients.map((client) => ({ id: client.id, label: client.displayName }));
  const allowedCases = courtCases.filter((courtCase) => {
    if (requireClientForCase) return Boolean(clientId && courtCase.clientId === clientId);
    if (!clientId) return true;
    return courtCase.clientId === clientId;
  });
  const caseOptions: RelationOption[] = allowedCases.map((courtCase) => ({
    id: courtCase.id,
    label: courtCase.label,
    detail: courtCase.detail,
  }));

  const local = new Set(caseOptions.map(item => item.id));
  for (const result of matches.items) {
    if (!local.has(result.id)) caseOptions.push({ id: result.id, label: result.title, detail: result.detail });
  }

  return <View style={styles.tight}>
    <Text style={styles.inputLabel}>Vincular a</Text>
    <ClientPicker testID="finance-client-picker" label={requireClientForCase ? "Cliente pagador" : "Cliente (opcional)"} emptyLabel={requireClientForCase ? "Escolha um cliente" : "Sem cliente · lançamento geral"}
      selectedId={clientId} options={clientOptions} onSelect={onClientChange} disabled={disabled} />
    <RelationPicker testID="finance-case-picker" label="Processo (opcional)" emptyLabel="Sem processo vinculado"
      selectedId={caseId} remote={matches} onQuery={setTerm} options={caseOptions} onSelect={onCaseChange}
      disabled={disabled || caseDisabled || (requireClientForCase && !clientId)} />
    {requireClientForCase ? <Text style={styles.small}>Honorários exigem cliente. Se o processo ainda não estiver vinculado a esse cliente, ajuste o vínculo em Processos antes de criar o plano.</Text> : null}
    {!partial && !requireClientForCase && clientId && allowedCases.length === 0 ? <Text style={styles.small}>Nenhum processo ativo vinculado a este cliente.</Text> : null}
  </View>;
}
