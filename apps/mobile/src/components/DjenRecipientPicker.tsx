import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { DjenDiscoveryPageLimit, type DjenRecipientSchema } from "@marcia/contracts";
import type { z } from "zod";
import { ActionButton } from "@/components/Ui";
import { styles } from "@/theme";
import { useWorkData, type ClientItem } from "@/work-api";

export type DjenRecipient = z.infer<typeof DjenRecipientSchema>;

function nameKey(name: string) {
  return name.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
}

const nameParticles = new Set(["a", "as", "da", "das", "de", "do", "dos", "e", "em", "na", "nas", "no", "nos"]);
const nameAcronyms = new Set(["CEF", "CNJ", "EPP", "INSS", "LTDA", "ME", "OAB", "STF", "STJ", "TJPR", "TJRS", "TJSC", "TRF4"]);

export function formatDjenRecipientName(name: string) {
  const compact = name.normalize("NFC").trim().replace(/\s+/g, " ");
  const letters = compact.replace(/[^\p{L}]/gu, "");
  if (!letters || (letters !== letters.toLocaleUpperCase("pt-BR") && letters !== letters.toLocaleLowerCase("pt-BR"))) {
    return compact;
  }
  let wordIndex = 0;
  return compact.split(/([\s'’\-])/u).map((part) => {
    if (!part || /^[\s'’\-]$/u.test(part)) return part;
    wordIndex += 1;
    if (/[./\d]/u.test(part)) return part;
    const upper = part.toLocaleUpperCase("pt-BR");
    if (nameAcronyms.has(upper)) return upper;
    const lower = part.toLocaleLowerCase("pt-BR");
    if (wordIndex > 1 && nameParticles.has(lower)) return lower;
    const [first = "", ...rest] = Array.from(lower);
    return first.toLocaleUpperCase("pt-BR") + rest.join("");
  }).join("");
}

export function matchDjenClient(clients: ClientItem[], name: string) {
  const matches = clients.filter((client) => client.status === "active" && nameKey(client.displayName) === nameKey(name));
  return matches.length === 1 ? matches[0] : undefined;
}

const poleLabels: Record<string, string> = { A: "Polo ativo", P: "Polo passivo", T: "Terceiro" };

export function groupDjenRecipients(recipients: DjenRecipient[]) {
  const options = new Map<string, { name: string; poles: Set<string> }>();
  for (const item of recipients) {
    const key = nameKey(item.name);
    const option = options.get(key) ?? { name: item.name, poles: new Set<string>() };
    if (item.pole) option.poles.add(poleLabels[item.pole] ?? `Polo ${item.pole}`);
    options.set(key, option);
  }
  return [...options].map(([key, item]) => ({
    key,
    name: item.name,
    displayName: formatDjenRecipientName(item.name),
    poles: [...item.poles],
  }));
}

export function DjenRecipientSuggestions({ recipients, disabled, onSelect }: {
  recipients: DjenRecipient[];
  disabled: boolean;
  onSelect: (name: string) => void;
}) {
  const options = groupDjenRecipients(recipients);
  if (!options.length) return null;
  return <View style={styles.tight} testID="djen-recipient-picker">
    <Text style={styles.inputLabel}>Sugestões de destinatários do DJEN</Text>
    <Text style={styles.small}>Selecione um nome apenas se você representa essa pessoa.</Text>
    {options.map((item) => <ActionButton key={item.key} compact secondary
      label={[item.displayName, ...item.poles].join(" · ")} disabled={disabled} onPress={() => onSelect(item.displayName)} />)}
  </View>;
}

export function DjenRecipientPicker({ caseNumber, disabled, onSelect }: {
  caseNumber: string;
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
    <DjenRecipientSuggestions recipients={recipients} disabled={disabled || busy} onSelect={onSelect} />
    {page === 0 || (hasMore && page < DjenDiscoveryPageLimit) ? <ActionButton secondary compact
      label={busy ? "Consultando DJEN…" : recipients.length ? "Buscar mais destinatários no DJEN" : "Buscar destinatários no DJEN"}
      disabled={disabled || busy} onPress={() => void lookup()} /> : null}
    {page > 0 && !recipients.length ? <Text accessibilityLiveRegion="polite" style={styles.small}>Nenhum destinatário com nome disponível nas publicações consultadas.</Text> : null}
    {hasMore && page === DjenDiscoveryPageLimit ? <Text style={styles.small}>Limite de páginas atingido. Confira as demais publicações no DJEN.</Text> : null}
    {issue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{issue}</Text> : null}
  </View>;
}
