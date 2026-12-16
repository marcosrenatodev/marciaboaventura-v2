import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { DjenDiscoveryPageLimit, type DjenRecipientSchema } from "@marcia/contracts";
import type { z } from "zod";
import { ActionButton } from "@/components/Ui";
import { RelationPicker } from "@/components/RelationPicker";
import { styles } from "@/theme";
import { useWorkData, type ClientItem } from "@/work-api";

export type DjenRecipient = z.infer<typeof DjenRecipientSchema>;

function nameKey(name: string) {
  return name.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
}

export function matchDjenClient(clients: ClientItem[], name: string) {
  const matches = clients.filter((client) => client.status === "active" && nameKey(client.displayName) === nameKey(name));
  return matches.length === 1 ? matches[0] : undefined;
}

const poleLabels: Record<string, string> = { A: "Polo ativo", P: "Polo passivo", T: "Terceiro" };

export function DjenRecipientPicker({ caseNumber, initialRecipients = [], disabled, onSelect }: {
  caseNumber: string;
  initialRecipients?: DjenRecipient[];
  disabled: boolean;
  onSelect: (name: string) => void;
}) {
  const { lookupDjenRecipients } = useWorkData();
  const inFlight = useRef(false);
  const [recipients, setRecipients] = useState<DjenRecipient[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const options = new Map<string, { name: string; poles: Set<string> }>();
  for (const item of [...initialRecipients, ...recipients]) {
    const key = nameKey(item.name);
    const option = options.get(key) ?? { name: item.name, poles: new Set<string>() };
    if (item.pole) option.poles.add(poleLabels[item.pole] ?? `Polo ${item.pole}`);
    options.set(key, option);
  }

  async function lookup() {
    if (inFlight.current || disabled) return;
    inFlight.current = true;
    setBusy(true); setIssue("");
    try {
      const result = await lookupDjenRecipients(caseNumber, page + 1);
      setRecipients((previous) => [...previous, ...result.recipients]);
      setPage((previous) => previous + 1);
      setHasMore(result.hasMore);
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível consultar o DJEN.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <View style={styles.tight}>
    {options.size ? <RelationPicker inline testID="djen-recipient-picker" label="Destinatários no DJEN"
      emptyLabel="Escolher um nome como cliente" selectedId={null} disabled={disabled}
      options={[...options.entries()].map(([id, item]) => ({ id, label: item.name, detail: [...item.poles].join(" · ") || undefined }))}
      onSelect={(id) => {
        const option = id ? options.get(id) : undefined;
        if (option) onSelect(option.name);
      }} /> : null}
    {page === 0 || (hasMore && page < DjenDiscoveryPageLimit) ? <ActionButton secondary compact
      label={busy ? "Consultando DJEN…" : options.size ? "Buscar mais destinatários no DJEN" : "Buscar destinatários no DJEN"}
      disabled={disabled || busy} onPress={() => void lookup()} /> : null}
    {options.size ? <Text style={styles.small}>Confira quem você representa antes de salvar. A lista pode incluir outras partes.</Text> : null}
    {page > 0 && !options.size ? <Text accessibilityLiveRegion="polite" style={styles.small}>Nenhum destinatário com nome disponível nas publicações consultadas.</Text> : null}
    {hasMore && page === DjenDiscoveryPageLimit ? <Text style={styles.small}>Limite de páginas atingido. Confira as demais publicações no DJEN.</Text> : null}
    {issue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{issue}</Text> : null}
  </View>;
}
