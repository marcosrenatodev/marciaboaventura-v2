import { useMemo, useRef, useState } from "react";
import { Text, View, type ViewInstance } from "react-native";
import { formatCnjCaseNumber } from "@marcia/contracts";
import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { ActionButton, Heading } from "@/components/Ui";
import { DjenRecipientPicker, matchDjenClient, type DjenRecipient } from "@/components/DjenRecipientPicker";
import { FormDrawer } from "@/components/FormDrawer";
import { ClientPicker, RelationPicker } from "@/components/RelationPicker";
import { CourtCaseAssignmentPicker, type CourtAssignmentDraft } from "@/components/CourtCaseAssignmentPicker";
import type { ClientItem, CourtCaseAssignment, CourtCaseDiscovery, CourtCaseDiscoveryResolution, MatterItem, OfficeMember } from "@/work-api";
import { colors, space, styles } from "@/theme";

export type CourtCaseDiscoveryTarget = {
  id: string;
  caseNumber: string;
  tribunalCode: string;
  availableOn: string;
  status: "pending" | "linked" | "dismissed";
  updatedAt: string;
  existingCaseId: string | null;
  recipients?: DjenRecipient[];
};

type DiscoveryDraft = {
  clientId: string | null;
  newClientName: string;
  creatingClient: boolean;
  matterId: string | null;
  newMatterTitle: string;
  creatingMatter: boolean;
  assignment?: CourtAssignmentDraft;
};

type QueueProps = {
  searchItems: CourtCaseDiscoveryTarget[];
  clients: ClientItem[];
  matters: MatterItem[];
  officeMembers: OfficeMember[];
  currentUserId: string | null;
  loadAssignments: (caseId: string) => Promise<CourtCaseAssignment>;
  blocked: boolean;
  loadPending: () => Promise<CourtCaseDiscovery[]>;
  resolve: (id: string, input: CourtCaseDiscoveryResolution) => Promise<unknown>;
  dismiss: (id: string, expectedUpdatedAt: string) => Promise<void>;
};

export function CourtCaseDiscoveryQueue({ searchItems, clients, matters, officeMembers, currentUserId, loadAssignments, blocked, loadPending, resolve, dismiss }: QueueProps) {
  const [persisted, setPersisted] = useState<CourtCaseDiscovery[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState(() => new Map<string, DiscoveryDraft>());
  const triggers = useRef(new Map<string, ViewInstance>());
  const returnFocusRef = useRef<ViewInstance | null>(null);
  const pendingTrigger = useRef<ViewInstance | null>(null);
  const drawerBack = useRef<ViewInstance | null>(null);
  const [saveIssue, setSaveIssue] = useState("");
  const [clientId, setClientId] = useState<string | null>(null);
  const [creatingClient, setCreatingClient] = useState(false);
  const [newClientName, setNewClientName] = useState("");
  const [newMatterTitle, setNewMatterTitle] = useState("");
  const [matterId, setMatterId] = useState<string | null>(null);
  const [creatingMatter, setCreatingMatter] = useState(false);
  const [assignmentDraft, setAssignmentDraft] = useState<CourtAssignmentDraft>({ leadUserId: null, collaboratorUserIds: [] });
  const [assignmentLoading, setAssignmentLoading] = useState(false);
  const [assignmentIssue, setAssignmentIssue] = useState("");
  const [assignmentReady, setAssignmentReady] = useState(false);
  const assignmentLoadRequestId = useRef(0);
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
    for (const item of searchItems) {
      if (finishedIds.has(item.id)) continue;
      const saved = merged.get(item.id);
      merged.set(item.id, saved && saved.updatedAt > item.updatedAt ? { ...saved, recipients: item.recipients } : item);
    }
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

  async function reloadAssignment(item: CourtCaseDiscoveryTarget) {
    if (!item.existingCaseId) return;
    const requestId = ++assignmentLoadRequestId.current;
    setAssignmentLoading(true);
    setAssignmentIssue("");
    setAssignmentReady(false);
    try {
      const snapshot = await loadAssignments(item.existingCaseId);
      if (requestId !== assignmentLoadRequestId.current) return;
      setAssignmentDraft({ leadUserId: snapshot.leadUserId, collaboratorUserIds: snapshot.collaborators.map((member) => member.userId) });
      setAssignmentReady(true);
    } catch (error) {
      if (requestId !== assignmentLoadRequestId.current) return;
      setAssignmentIssue(error instanceof Error ? error.message : "Não foi possível carregar a equipe atual do processo.");
    } finally {
      if (requestId === assignmentLoadRequestId.current) setAssignmentLoading(false);
    }
  }

  async function begin(item: CourtCaseDiscoveryTarget) {
    returnFocusRef.current = triggers.current.get(item.id) ?? pendingTrigger.current;
    setActiveId(item.id);
    const draft = drafts.get(item.id);
    setSaveIssue(""); setIssue(""); setNotice("");
    setClientId(draft?.clientId ?? null); setNewClientName(draft?.newClientName ?? ""); setCreatingClient(draft?.creatingClient ?? false);
    setMatterId(draft?.matterId ?? null); setNewMatterTitle(draft?.newMatterTitle ?? ""); setCreatingMatter(draft?.creatingMatter ?? false);
    setAssignmentIssue("");
    setAssignmentDraft(draft?.assignment ?? { leadUserId: currentUserId && officeMembers.some((member) => member.userId === currentUserId) ? currentUserId : null, collaboratorUserIds: [] });
    if (item.existingCaseId && !draft?.assignment) await reloadAssignment(item);
    else setAssignmentReady(true);
  }

  async function submit(item: CourtCaseDiscoveryTarget, advance = false) {
    if (busyId || blocked || !assignmentReady) return;
    setBusyId(item.id); setSaveIssue(""); setNotice("");
    const payload: CourtCaseDiscoveryResolution = {
      expectedUpdatedAt: item.updatedAt,
      assignment: assignmentDraft,
      ...(creatingClient && newClientName.trim() ? { newClientName: newClientName.trim() } : clientId ? { clientId } : {}),
      ...(creatingMatter && newMatterTitle.trim() ? { newMatterTitle: newMatterTitle.trim() } : matterId ? { matterId } : {}),
    };
    try {
      await resolve(item.id, payload);
      setFinishedIds((current) => new Set(current).add(item.id));
      setPersisted((items) => items.filter((saved) => saved.id !== item.id));
      setDrafts((current) => {
        const next = new Map(current);
        next.delete(item.id);
        return next;
      });
      returnFocusRef.current = pendingTrigger.current;
      setActiveId(null); setClientId(null); setMatterId(null); setNewClientName(""); setNewMatterTitle(""); setCreatingClient(false); setCreatingMatter(false);
      setAssignmentReady(false); setAssignmentIssue("");
      if (advance && nextPending) void begin(nextPending);
      setNotice(item.existingCaseId
        ? `Resultado ligado ao processo já cadastrado ${formatCnjCaseNumber(item.caseNumber)}.`
        : `Processo ${formatCnjCaseNumber(item.caseNumber)} cadastrado e ligado à ficha.`);
    } catch (error) {
      setSaveIssue(error instanceof Error ? error.message : "Não foi possível concluir esta triagem.");
    } finally { setBusyId(null); }
  }

  async function discard(item: CourtCaseDiscoveryTarget) {
    if (busyId || blocked) return;
    setBusyId(item.id); setIssue(""); setNotice("");
    try {
      await dismiss(item.id, item.updatedAt);
      setFinishedIds((current) => new Set(current).add(item.id));
      setPersisted((items) => items.filter((saved) => saved.id !== item.id));
      setDrafts((current) => {
        const next = new Map(current);
        next.delete(item.id);
        return next;
      });
      setNotice(`Resultado ${formatCnjCaseNumber(item.caseNumber)} removido da fila. O processo não foi apagado.`);
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível retirar este resultado da fila.");
    } finally { setBusyId(null); }
  }

  const activeItem = pendingTargets.find((item) => item.id === activeId);
  const busy = Boolean(activeItem && busyId === activeItem.id);
  const selectedMatter = matters.find((matter) => matter.id === matterId);
  const selectedClientId = creatingClient && newClientName.trim() ? null : clientId;
  const availableMatters = matters.filter((matter) => (matter.status !== "archived" || matter.id === matterId)
    && (!selectedClientId || !matter.client || matter.client.id === selectedClientId));
  const inferredClient = selectedMatter?.client ?? null;
  const pendingCount = pendingTargets.filter((item) => item.status === "pending").length;
  const nextPending = pendingTargets.slice(pendingTargets.findIndex(item => item.id === activeId) + 1)
    .find(item => item.status === "pending");
  const saveDisabled = busy || blocked || assignmentLoading || !assignmentReady || officeMembers.length === 0
    || (creatingClient && !newClientName.trim()) || (creatingMatter && !newMatterTitle.trim());
  const close = () => {
    if (busy || !activeItem) return;
    setDrafts((current) => new Map(current).set(activeItem.id, {
      clientId, newClientName, creatingClient, matterId, newMatterTitle, creatingMatter,
      assignment: assignmentReady ? assignmentDraft : undefined,
    }));
    assignmentLoadRequestId.current += 1;
    setAssignmentLoading(false);
    setActiveId(null);
  };

  return <View style={styles.stack} testID="oab-discovery-triage">
    <View style={styles.tight}>
      <View style={queueStyles.row}>
        <Heading>Processos encontrados</Heading>
        <ActionButton ref={pendingTrigger} testID="oab-discovery-load-pending" label={loading ? "Abrindo pendências…" : loaded ? `Atualizar pendências (${pendingCount})` : "Ver pendências salvas"}
          secondary compact disabled={loading || Boolean(busyId)} onPress={() => void load()} />
      </View>
      {loaded ? <Text style={styles.small}>{pendingCount} {pendingCount === 1 ? "resultado pendente" : "resultados pendentes"} nesta fila.</Text> : null}
      {issue ? <Text accessibilityLiveRegion="assertive" role="alert" style={styles.error}>{issue}</Text> : null}
      {notice ? <Text accessibilityLiveRegion="polite" style={{ ...styles.small, color: colors.green }}>{notice}</Text> : null}
      {pendingTargets.map((item) => <View key={item.id} testID={`oab-discovery-item-${item.id}`} style={queueStyles.row}>
        <View style={queueStyles.identity}>
          <Text style={styles.strong}>{item.tribunalCode} · {formatCnjCaseNumber(item.caseNumber)}</Text>
          <Text style={styles.small}>Publicação de {item.availableOn.split("-").reverse().join("/")}{item.existingCaseId ? " · já cadastrado" : ""}</Text>
        </View>
        {item.status === "pending" ? <View style={styles.actionRow}>
          <ActionButton ref={(view) => { if (view) triggers.current.set(item.id, view); else triggers.current.delete(item.id); }}
            testID={`oab-discovery-open-${item.id}`} label={drafts.has(item.id) ? "Continuar cadastro" : item.existingCaseId ? "Revisar vínculo existente" : "Organizar este processo"}
            secondary compact disabled={Boolean(busyId) || blocked} onPress={() => void begin(item)} />
          <ActionButton testID={`oab-discovery-dismiss-${item.id}`} label="Ignorar este resultado" secondary compact disabled={Boolean(busyId) || blocked}
            onPress={() => void discard(item)} />
        </View> : <Text style={styles.small}>{item.status === "linked" ? "Já triado" : "Ignorado"}</Text>}
      </View>)}
      {blocked ? <Text style={styles.small}>Conclua ou feche o cadastro em andamento para organizar um resultado.</Text> : null}
    </View>
    <FormDrawer pageKey={activeItem?.id} visible={Boolean(activeItem)} title={activeItem ? `Organizar ${formatCnjCaseNumber(activeItem.caseNumber)}` : "Organizar processo"}
      testID="oab-discovery-organize-dialog" closeLabel="Fechar pré-cadastro" onClose={close}
      initialFocusRef={drawerBack} returnFocusRef={returnFocusRef}
      footer={activeItem ? <View style={styles.actionRow}>
        <ActionButton ref={drawerBack} label="Voltar aos resultados" secondary disabled={busy} onPress={close} />
        <ActionButton testID={`oab-discovery-resolve-${activeItem.id}`} label={busy ? "Salvando…" : "Salvar e concluir triagem"}
          disabled={saveDisabled} secondary={Boolean(nextPending)}
          accessibilityHint="Cadastra o processo ou reutiliza a ficha existente e salva os vínculos escolhidos."
          onPress={() => void submit(activeItem)} />
        {nextPending ? <ActionButton label="Salvar e ir ao próximo" disabled={saveDisabled}
          onPress={() => void submit(activeItem, true)} /> : null}
      </View> : undefined}>
      {activeItem ? <View key={activeItem.id} style={styles.stack}>
        {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
        <Text style={styles.small}>{activeItem.tribunalCode} · Publicação de {activeItem.availableOn.split("-").reverse().join("/")}</Text>
        {saveIssue ? <Text accessibilityLiveRegion="assertive" role="alert" style={styles.error}>{saveIssue}</Text> : null}
        {activeItem.existingCaseId ? <Text style={styles.small}>A ficha existente será reutilizada; não será criado um processo duplicado.</Text> : null}
        <DjenRecipientPicker caseNumber={activeItem.caseNumber} initialRecipients={activeItem.recipients} disabled={busy || blocked}
          onSelect={(name) => {
            const matched = matchDjenClient(clients, name);
            setClientId(matched?.id ?? null);
            if (!matched || selectedMatter?.client?.id !== matched.id) setMatterId(null);
            setNewClientName(matched ? "" : name);
            setCreatingClient(!matched);
          }} />
        {creatingClient ? <View style={styles.tight}>
          <Text style={styles.inputLabel}>Novo cliente</Text>
          <AccessibleTextInput testID={`oab-discovery-client-name-${activeItem.id}`} accessibilityLabel="Nome do novo cliente"
            value={newClientName} onChangeText={setNewClientName} maxLength={160} editable={!busy} style={styles.input} />
          <ActionButton label="Escolher cliente cadastrado" secondary compact disabled={busy} onPress={() => { setNewClientName(""); setClientId(null); setCreatingClient(false); }} />
        </View> : <>
          <ClientPicker testID={`oab-discovery-client-${activeItem.id}`} label="Cliente (opcional)" emptyLabel="Sem cliente por enquanto"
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
          <AccessibleTextInput testID={`oab-discovery-matter-title-${activeItem.id}`} accessibilityLabel="Nome do novo assunto"
            value={newMatterTitle} onChangeText={setNewMatterTitle} maxLength={160} editable={!busy} style={styles.input} />
          <ActionButton label="Escolher assunto cadastrado" secondary compact disabled={busy} onPress={() => { setNewMatterTitle(""); setMatterId(null); setCreatingMatter(false); }} />
        </View> : <>
          <RelationPicker testID={`oab-discovery-matter-${activeItem.id}`} label="Assunto (opcional)" emptyLabel="Sem assunto por enquanto"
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
        <CourtCaseAssignmentPicker testID={`oab-discovery-assignment-${activeItem.id}`} members={officeMembers} value={assignmentDraft}
          onChange={setAssignmentDraft} disabled={busy || blocked || assignmentLoading}
          loading={assignmentLoading} issue={assignmentIssue || null}
          onRetry={activeItem.existingCaseId ? () => void reloadAssignment(activeItem) : undefined} />
      </View> : null}
    </FormDrawer>
  </View>;
}

const queueStyles = {
  row: { flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "space-between" as const,
    flexWrap: "wrap" as const, gap: space.sm, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.line },
  identity: { flexGrow: 1, flexShrink: 1, gap: space.xs },
};
