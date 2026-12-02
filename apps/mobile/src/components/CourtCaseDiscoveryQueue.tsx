import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { formatCnjCaseNumber } from "@marcia/contracts";
import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { ActionButton, Card, Heading } from "@/components/Ui";
import { RelationPicker } from "@/components/RelationPicker";
import type { ClientItem, CourtCaseDiscovery, CourtCaseDiscoveryResolution, MatterItem } from "@/work-api";
import { colors, styles } from "@/theme";

export type CourtCaseDiscoveryTarget = {
  id: string;
  caseNumber: string;
  tribunalCode: string;
  availableOn: string;
  status: "pending" | "linked" | "dismissed";
  updatedAt: string;
  existingCaseId: string | null;
};

type QueueProps = {
  searchItems: CourtCaseDiscoveryTarget[];
  clients: ClientItem[];
  matters: MatterItem[];
  blocked: boolean;
  loadPending: () => Promise<CourtCaseDiscovery[]>;
  resolve: (id: string, input: CourtCaseDiscoveryResolution) => Promise<unknown>;
  dismiss: (id: string, expectedUpdatedAt: string) => Promise<void>;
};

export function CourtCaseDiscoveryQueue({ searchItems, clients, matters, blocked, loadPending, resolve, dismiss }: QueueProps) {
  const [persisted, setPersisted] = useState<CourtCaseDiscovery[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [creatingClient, setCreatingClient] = useState(false);
  const [newClientName, setNewClientName] = useState("");
  const [newMatterTitle, setNewMatterTitle] = useState("");
  const [matterId, setMatterId] = useState<string | null>(null);
  const [creatingMatter, setCreatingMatter] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [finishedIds, setFinishedIds] = useState<Set<string>>(() => new Set());
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");

  const pendingTargets = useMemo(() => {
    const merged = new Map<string, CourtCaseDiscoveryTarget>();
    for (const item of persisted) {
      merged.set(item.id, {
        id: item.id, caseNumber: item.caseNumber, tribunalCode: item.tribunalCode,
        availableOn: item.availableOn, status: item.status, updatedAt: item.updatedAt,
        existingCaseId: item.registeredCaseId ?? item.linkedCaseId,
      });
    }
    for (const item of searchItems) if (!merged.has(item.id) && item.status === "pending" && !finishedIds.has(item.id)) merged.set(item.id, item);
    return [...merged.values()].sort((a, b) => b.availableOn.localeCompare(a.availableOn));
  }, [finishedIds, persisted, searchItems]);

  const load = async () => {
    if (loading) return;
    setLoading(true); setIssue("");
    try {
      setPersisted(await loadPending());
      setLoaded(true);
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível abrir a fila salva.");
    } finally { setLoading(false); }
  };

  function begin(item: CourtCaseDiscoveryTarget) {
    setActiveId((current) => current === item.id ? null : item.id);
    setClientId(null); setMatterId(null); setNewClientName(""); setNewMatterTitle(""); setCreatingClient(false); setCreatingMatter(false);
    setIssue(""); setNotice("");
  }

  async function submit(item: CourtCaseDiscoveryTarget) {
    if (busyId || blocked) return;
    setBusyId(item.id); setIssue(""); setNotice("");
    const payload: CourtCaseDiscoveryResolution = {
      expectedUpdatedAt: item.updatedAt,
      ...(creatingClient && newClientName.trim() ? { newClientName: newClientName.trim() } : clientId ? { clientId } : {}),
      ...(creatingMatter && newMatterTitle.trim() ? { newMatterTitle: newMatterTitle.trim() } : matterId ? { matterId } : {}),
    };
    try {
      await resolve(item.id, payload);
      setFinishedIds((current) => new Set(current).add(item.id));
      setPersisted((items) => items.filter((saved) => saved.id !== item.id));
      setActiveId(null); setClientId(null); setMatterId(null); setNewClientName(""); setNewMatterTitle(""); setCreatingClient(false); setCreatingMatter(false);
      setNotice(item.existingCaseId
        ? `Resultado ligado ao processo já cadastrado ${formatCnjCaseNumber(item.caseNumber)}.`
        : `Processo ${formatCnjCaseNumber(item.caseNumber)} cadastrado e ligado à ficha.`);
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível concluir esta triagem.");
    } finally { setBusyId(null); }
  }

  async function discard(item: CourtCaseDiscoveryTarget) {
    if (busyId || blocked) return;
    setBusyId(item.id); setIssue(""); setNotice("");
    try {
      await dismiss(item.id, item.updatedAt);
      setFinishedIds((current) => new Set(current).add(item.id));
      setPersisted((items) => items.filter((saved) => saved.id !== item.id));
      setActiveId((current) => current === item.id ? null : current);
      setNotice(`Resultado ${formatCnjCaseNumber(item.caseNumber)} removido da fila. O processo não foi apagado.`);
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível retirar este resultado da fila.");
    } finally { setBusyId(null); }
  }

  return <View style={styles.stack} testID="oab-discovery-triage">
    <Card>
      <Heading>Triagem dos resultados</Heading>
      <Text style={styles.small}>Cada número fica salvo nesta fila até você organizar ou ignorar. O app não cria vínculo com cliente só porque a OAB apareceu na publicação.</Text>
      <ActionButton testID="oab-discovery-load-pending" label={loading ? "Abrindo fila…" : loaded ? `Atualizar pendências (${pendingTargets.length})` : "Ver pendências salvas"}
        secondary disabled={loading} onPress={() => void load()} />
      {loaded ? <Text style={styles.small}>{pendingTargets.length} {pendingTargets.length === 1 ? "resultado pendente" : "resultados pendentes"} nesta fila.</Text> : null}
      {pendingTargets.length === 0 && loaded ? <Text style={styles.small}>Nenhum resultado pendente. Faça uma busca por OAB ou consulte novamente mais tarde.</Text> : null}
      {pendingTargets.map((item) => {
        const open = activeId === item.id;
        const busy = busyId === item.id;
        const selectedMatter = matters.find((matter) => matter.id === matterId);
        const selectedClientId = creatingClient && newClientName.trim() ? null : clientId;
        const availableMatters = matters.filter((matter) => (matter.status !== "archived" || matter.id === matterId)
          && (!selectedClientId || !matter.client || matter.client.id === selectedClientId));
        const inferredClient = selectedMatter?.client ?? null;
        return <View key={item.id} testID={`oab-discovery-item-${item.id}`} style={queueStyles.item}>
          <Text style={styles.strong}>{item.tribunalCode} · {formatCnjCaseNumber(item.caseNumber)}</Text>
          <Text style={styles.small}>Publicação encontrada em {item.availableOn.split("-").reverse().join("/")}
            {item.existingCaseId ? " · número já cadastrado" : " · ainda não cadastrado"}</Text>
          {item.status === "linked" ? <Text style={queueStyles.status}>Já triado</Text> : null}
          {item.status === "dismissed" ? <Text style={styles.small}>Este resultado foi ignorado.</Text> : null}
          {item.status === "pending" ? <>
            <ActionButton testID={`oab-discovery-open-${item.id}`} label={open ? "Fechar organização" : item.existingCaseId ? "Revisar vínculo existente" : "Organizar este processo"}
              secondary disabled={Boolean(busyId)} onPress={() => begin(item)} />
            {open ? <View style={styles.stack}>
              {item.existingCaseId ? <Text style={styles.small}>A ficha existente será reutilizada; não será criado um processo duplicado.</Text> : null}
              {creatingClient ? <View style={styles.tight}>
                <Text style={styles.inputLabel}>Novo cliente</Text>
                <AccessibleTextInput testID={`oab-discovery-client-name-${item.id}`} accessibilityLabel="Nome do novo cliente"
                  value={newClientName} onChangeText={setNewClientName} maxLength={160} editable={!busy} style={styles.input} />
                <ActionButton label="Escolher cliente cadastrado" secondary compact disabled={busy} onPress={() => { setNewClientName(""); setClientId(null); setCreatingClient(false); }} />
              </View> : <>
                <RelationPicker testID={`oab-discovery-client-${item.id}`} label="Cliente (opcional)" emptyLabel="Sem cliente por enquanto"
                  selectedId={clientId} options={clients.filter((client) => client.status === "active" || client.id === clientId)
                    .map((client) => ({ id: client.id, label: client.displayName, detail: client.status === "archived" ? "Arquivado" : undefined }))}
                  disabled={busy} onSelect={(id) => {
                    setClientId(id);
                    if (id && matters.find((matter) => matter.id === matterId)?.client?.id !== id) setMatterId(null);
                  }} />
                <ActionButton label="Criar cliente rápido" secondary compact disabled={busy} onPress={() => { setClientId(null); setMatterId(null); setNewMatterTitle(""); setCreatingMatter(false); setNewClientName(""); setCreatingClient(true); }} />
              </>}
              {creatingMatter ? <View style={styles.tight}>
                <Text style={styles.inputLabel}>Novo assunto</Text>
                <AccessibleTextInput testID={`oab-discovery-matter-title-${item.id}`} accessibilityLabel="Nome do novo assunto"
                  value={newMatterTitle} onChangeText={setNewMatterTitle} maxLength={160} editable={!busy} style={styles.input} />
                <ActionButton label="Escolher assunto cadastrado" secondary compact disabled={busy} onPress={() => { setNewMatterTitle(""); setMatterId(null); setCreatingMatter(false); }} />
              </View> : <>
                <RelationPicker testID={`oab-discovery-matter-${item.id}`} label="Assunto (opcional)" emptyLabel="Sem assunto por enquanto"
                  selectedId={matterId} options={availableMatters.map((matter) => ({ id: matter.id, label: matter.title, detail: matter.client?.displayName ?? undefined }))}
                  disabled={busy} onSelect={(id) => {
                    setMatterId(id);
                    const linked = matters.find((matter) => matter.id === id)?.client;
                    if (linked) { setClientId(linked.id); setNewClientName(""); setCreatingClient(false); }
                  }} />
                <ActionButton label="Criar assunto rápido" secondary compact disabled={busy || (!clientId && !(creatingClient && newClientName.trim()))}
                  accessibilityHint="Para criar assunto, escolha ou crie primeiro um cliente."
                  onPress={() => { setMatterId(null); setNewMatterTitle(""); setCreatingMatter(true); }} />
              </>}
              {inferredClient ? <Text style={styles.small}>Este assunto já pertence a {inferredClient.displayName}; esse cliente será mantido no processo.</Text> : null}
              <Text style={styles.small}>{matterId || (creatingMatter && newMatterTitle.trim())
                ? "O processo será organizado dentro do assunto e cliente escolhidos."
                : clientId || (creatingClient && newClientName.trim())
                  ? "O processo será ligado diretamente ao cliente; você pode criar ou escolher um assunto também."
                  : "Você também pode cadastrar o processo sem vínculo e organizar depois."}</Text>
              <ActionButton testID={`oab-discovery-resolve-${item.id}`} label={busy ? "Salvando…" : "Salvar e concluir triagem"}
                disabled={busy || blocked || (creatingClient && !newClientName.trim()) || (creatingMatter && !newMatterTitle.trim())}
                accessibilityHint="Cadastra o processo ou reutiliza a ficha existente e salva os vínculos escolhidos."
                onPress={() => void submit(item)} />
              <ActionButton label="Deixar pendente" secondary compact disabled={busy} onPress={() => setActiveId(null)} />
            </View> : null}
            <ActionButton testID={`oab-discovery-dismiss-${item.id}`} label="Ignorar este resultado" secondary compact disabled={busy || blocked}
              onPress={() => void discard(item)} />
          </> : null}
        </View>;
      })}
      {blocked ? <Text style={styles.small}>Conclua ou descarte o cadastro de processo que já está aberto antes de organizar a fila.</Text> : null}
      {issue ? <Text accessibilityLiveRegion="assertive" role="alert" style={styles.error}>{issue}</Text> : null}
      {notice ? <Text accessibilityLiveRegion="polite" style={{ ...styles.small, color: colors.green }}>{notice}</Text> : null}
    </Card>
  </View>;
}

const queueStyles = {
  item: { gap: 8, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.line },
  status: { color: colors.green, fontSize: 13, fontWeight: "700" as const },
};
