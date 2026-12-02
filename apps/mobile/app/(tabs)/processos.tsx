import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { CourtPicker } from "@/components/CourtPicker";
import { RelationPicker } from "@/components/RelationPicker";
import { BrowseToolbar } from "@/components/BrowseToolbar";
import { DjenDiscoveryPanel } from "@/components/DjenDiscoveryPanel";
import { CourtCaseTimeline } from "@/components/CourtCaseTimeline";
import { FormDrawer } from "@/components/FormDrawer";
import { Skeleton, SkeletonGroup, SkeletonLines } from "@/components/Skeleton";
import { findCourtRegistration } from "@/court-portal-options";
import Ionicons from "@expo/vector-icons/Ionicons";
import { TourAnchor } from "@/TourAnchors";
import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from "expo-router";
import { Linking, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type TextInputInstance, type ViewInstance } from "react-native";
import { ActionButton, Card, ChoiceButton, Heading, Screen } from "@/components/Ui";
import { matters } from "@/demo";
import { useAuth } from "@/auth";
import { useWorkData } from "@/work-api";
import { bodyFont, colors, headingFont, radii, shadows, space, styles } from "@/theme";
import { IntegrationsSettings } from "@/IntegrationsSettings";
import { CourtJobsSettings } from "@/CourtJobsSettings";
import { normalizeWorkspaceSearch } from "@/search";
import { useWorkspaceSearchNavigation } from "@/WorkspaceSearchNavigation";
import { formatCnjCaseNumber, isCnjCaseNumberCandidate, isValidCnjCaseNumber } from "@marcia/contracts";

type CollectionStatus = "active" | "archived";
type NumberKind = "cnj" | "local";
type CollectionKey = "matters" | "courtCases" | "clients";

const TJPR_PUBLIC_CASE_LOOKUP_URL = "https://consulta.tjpr.jus.br/projudi_consulta/processo/consultaPublica.do?actionType=pesquisar";
const TJSC_PUBLIC_CASE_LOOKUP_URLS = [
  { label: "Abrir consulta pública TJSC · 1º grau", url: "https://eprocwebcon.tjsc.jus.br/consulta1g/externo_controlador.php?acao=processo_consulta_publica" },
  { label: "Abrir consulta pública TJSC · 2º grau", url: "https://eprocwebcon.tjsc.jus.br/consulta2g/externo_controlador.php?acao=processo_consulta_publica" },
];
const TJRS_PUBLIC_CASE_LOOKUP_URL = "https://www.tjrs.jus.br/novo/processos-e-servicos/consultas-processuais/acompanhamento-processual/";
const TRF4_PUBLIC_CASE_LOOKUP_URL = "https://www.trf4.jus.br/trf4/controlador.php?acao=principal";

function isTjprCourt(courtName: string, jurisdiction: string | null | undefined): boolean {
  return /\btjpr\b|parana/.test(normalizeWorkspaceSearch(`${courtName} ${jurisdiction ?? ""}`));
}

type CourtCaseLookupLink = { label: string; url: string };

function courtCaseLookupLinks(courtName: string, jurisdiction: string | null | undefined): CourtCaseLookupLink[] {
  const identity = normalizeWorkspaceSearch(`${courtName} ${jurisdiction ?? ""}`);
  if (isTjprCourt(courtName, jurisdiction)) return [{ label: "Abrir consulta pública TJPR (Projudi)", url: TJPR_PUBLIC_CASE_LOOKUP_URL }];
  if (/\btjsc\b|santa catarina/.test(identity)) return TJSC_PUBLIC_CASE_LOOKUP_URLS;
  if (/\btjrs\b|rio grande do sul/.test(identity)) return [{ label: "Abrir consulta pública TJRS", url: TJRS_PUBLIC_CASE_LOOKUP_URL }];
  if (/\btrf\s*4\b|tribunal regional federal.{0,24}4|\bjf(?:pr|rs|sc)\b/.test(identity)) {
    return [{ label: "Abrir consulta pública TRF4/JF4", url: TRF4_PUBLIC_CASE_LOOKUP_URL }];
  }
  return [];
}

export default function MattersScreen() {
  const { width } = useWindowDimensions();
  const compactCollection = width < 480;
  const router = useRouter();
  const params = useLocalSearchParams<{ quick?: string | string[] }>();
  const quickAction = Array.isArray(params.quick) ? params.quick[0] : params.quick;
  const { demoMode } = useAuth();
  const { searchQueries, processesView, setSearchQuery, setProcessesView, showCourtCaseList } = useWorkspaceSearchNavigation();
  const courtPickerTrigger = useRef<ViewInstance>(null);
  const matterNameInput = useRef<TextInputInstance>(null);
  const caseFormTrigger = useRef<ViewInstance>(null);
  const matterFormTrigger = useRef<ViewInstance>(null);
  const [demoQuery, setDemoQuery] = useState("");
  const activeView = !demoMode && quickAction === "case" ? "courtCases" : processesView;
  const query = demoMode ? demoQuery : searchQueries[activeView];
  const updateQuery = (value: string) => demoMode ? setDemoQuery(value) : setSearchQuery(activeView, value);
  const [title, setTitle] = useState("");
  const [matterFormOpen, setMatterFormOpen] = useState(false);
  const [confirmDiscardMatter, setConfirmDiscardMatter] = useState(false);
  const [integrationsView, setIntegrationsView] = useState(false);
  const [courtJobsView, setCourtJobsView] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [matterMessage, setMatterMessage] = useState("");
  const [formIssue, setFormIssue] = useState("");
  const [saving, setSaving] = useState(false);
  const [courtName, setCourtName] = useState("");
  const [jurisdiction, setJurisdiction] = useState("");
  const [courtSelectionPending, setCourtSelectionPending] = useState(false);
  const [caseNumber, setCaseNumber] = useState("");
  const [numberKind, setNumberKind] = useState<NumberKind>("cnj");
  const [caseLabel, setCaseLabel] = useState("");
  const [selectedMatterId, setSelectedMatterId] = useState<string | null>(null);
  const [selectedCaseClientId, setSelectedCaseClientId] = useState<string | null>(null);
  const [caseIssue, setCaseIssue] = useState("");
  const [caseMessage, setCaseMessage] = useState("");
  const [caseFormOpen, setCaseFormOpen] = useState(false);
  const [creatingCaseClient, setCreatingCaseClient] = useState(false);
  const [newCaseClientName, setNewCaseClientName] = useState("");
  const [caseClientIssue, setCaseClientIssue] = useState("");
  const [caseClientMessage, setCaseClientMessage] = useState("");
  const [savingCaseClient, setSavingCaseClient] = useState(false);
  const [oabSearchOpen, setOabSearchOpen] = useState(false);
  const [confirmDiscardCase, setConfirmDiscardCase] = useState(false);
  const [formNavigationVersion, setFormNavigationVersion] = useState(0);
  const [savingCase, setSavingCase] = useState(false);
  const [focused, setFocused] = useState(false);
  const [editingMatterId, setEditingMatterId] = useState<string | null>(null);
  const [editingMatterVersion, setEditingMatterVersion] = useState<string | null>(null);
  const [editingCaseId, setEditingCaseId] = useState<string | null>(null);
  const [editingCaseVersion, setEditingCaseVersion] = useState<string | null>(null);
  const [pendingArchive, setPendingArchive] = useState<{ entity: "matter" | "court-case"; id: string } | null>(null);
  const [collectionStatus, setCollectionStatus] = useState<Record<"matters" | "courtCases" | "clients", CollectionStatus>>({
    matters: "active", courtCases: "active", clients: "active",
  });
  const [statusMessage, setStatusMessage] = useState("");
  const [statusSaving, setStatusSaving] = useState(false);
  const api = useWorkData();
  const hasLoadedWorkspace = Boolean(api.sessionInfo);
  const isCaseFormOpen = caseFormOpen || (!demoMode && quickAction === "case");
  useFocusEffect(useCallback(() => () => setOabSearchOpen(false), []));
  useEffect(() => {
    if (Platform.OS !== "web" || demoMode || activeView !== "matters" || !matterFormOpen) return;
    const frame = requestAnimationFrame(() => matterNameInput.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [activeView, demoMode, matterFormOpen]);
  const clearQuickAction = () => {
    if (quickAction === "case") router.setParams({ quick: undefined });
  };
  const openCaseForm = () => {
    setCaseFormOpen(true);
    setConfirmDiscardCase(false);
    setCaseIssue("");
    setCaseMessage("");
    setFormNavigationVersion((version) => version + 1);
  };
  const discardCaseDraft = () => {
    if (savingCaseClient) return;
    setCourtName(""); setJurisdiction(""); setCourtSelectionPending(false); setCaseNumber(""); setNumberKind("cnj"); setCaseLabel(""); setSelectedMatterId(null); setSelectedCaseClientId(null);
    setCreatingCaseClient(false); setNewCaseClientName(""); setCaseClientIssue(""); setCaseClientMessage("");
    setEditingCaseId(null); setEditingCaseVersion(null); setCaseIssue(""); setCaseFormOpen(false); setConfirmDiscardCase(false);
    clearQuickAction();
  };
  const openMatterForm = () => {
    setMatterFormOpen(true);
    setConfirmDiscardMatter(false);
    setFormIssue("");
    setMatterMessage("");
    setFormNavigationVersion((version) => version + 1);
  };
  const discardMatterDraft = () => {
    setTitle(""); setSelectedClientId(null); setEditingMatterId(null); setEditingMatterVersion(null);
    setFormIssue(""); setMatterFormOpen(false); setConfirmDiscardMatter(false);
  };
  if (!demoMode) {
    const invalidCnjNumber = numberKind === "cnj" && isCnjCaseNumberCandidate(caseNumber) && !isValidCnjCaseNumber(caseNumber);
    const normalizedQuery = normalizeWorkspaceSearch(query);
    const filteredApi = api.matters.filter((matter) => matter.status === collectionStatus.matters
      && normalizeWorkspaceSearch(`${matter.title} ${matter.client?.displayName ?? ""}`).includes(normalizedQuery));
    const filteredCases = api.courtCases.filter((courtCase) => courtCase.status === collectionStatus.courtCases && normalizeWorkspaceSearch([
      courtCase.courtName, findCourtRegistration(courtCase.courtName)?.code ?? "", courtCase.jurisdiction ?? "", courtCase.caseNumber ?? "", courtCase.label ?? "",
      api.matters.find((matter) => matter.id === courtCase.matterId)?.title ?? "",
      api.clients.find((client) => client.id === courtCase.clientId)?.displayName ?? "",
    ].join(" ")).includes(normalizedQuery));
    const hasCaseDraft = Boolean(editingCaseId || courtName.trim() || jurisdiction.trim() || caseNumber.trim() || caseLabel.trim() || selectedMatterId || selectedCaseClientId || newCaseClientName.trim());
    const saveCase = () => {
      if (savingCase || savingCaseClient) return;
      if (courtSelectionPending) { setCaseIssue("Confirme o tribunal na lista ou pressione Escape para manter a seleção atual."); return; }
      if (!courtName.trim()) { setCaseIssue("Selecione um tribunal ou informe o nome em Outro tribunal."); return; }
      if (invalidCnjNumber) { setCaseIssue("Revise os 20 dígitos do número CNJ: o dígito verificador não confere."); return; }
      if (numberKind === "cnj" && caseNumber.trim() && !isValidCnjCaseNumber(caseNumber)) {
        setCaseIssue("Complete os 20 dígitos do CNJ ou selecione Identificador local.");
        return;
      }
      if (editingCaseId && !api.courtCases.some((item) => item.id === editingCaseId && item.status !== "archived")) {
        setCaseIssue("Esse processo não está mais ativo. Atualize a lista antes de editar."); return;
      }
      if (editingCaseId && !editingCaseVersion) { setCaseIssue("Feche e abra novamente esta edição para conferir a versão atual."); return; }
      setSavingCase(true); setCaseIssue(""); setCaseMessage("");
      const input = { matterId: selectedMatterId, clientId: selectedCaseClientId, courtName, jurisdiction, caseNumber, label: caseLabel };
      const wasEditing = Boolean(editingCaseId);
      const operation = editingCaseId && editingCaseVersion
        ? api.updateCourtCase(editingCaseId, input, editingCaseVersion)
        : api.createCourtCase(input);
      void operation.then(() => {
        setCourtName(""); setJurisdiction(""); setCourtSelectionPending(false); setCaseNumber(""); setNumberKind("cnj"); setCaseLabel(""); setSelectedMatterId(null); setSelectedCaseClientId(null);
        setEditingCaseId(null); setEditingCaseVersion(null); setCaseFormOpen(false); setConfirmDiscardCase(false); clearQuickAction();
        setCaseMessage(wasEditing ? "Alterações do processo salvas. Nenhum tribunal foi consultado."
          : "Processo cadastrado pela API. Nenhum tribunal foi consultado.");
      }, (error: unknown) => setCaseIssue(error instanceof Error ? error.message : "Não foi possível cadastrar o processo.")).finally(() => setSavingCase(false));
    };
    const caseFormFooter = confirmDiscardCase
      ? <View style={styles.actionRow}>
        <ActionButton label={editingCaseId ? "Descartar alterações do processo" : "Descartar cadastro do processo"} disabled={savingCase || savingCaseClient} onPress={discardCaseDraft} />
        <ActionButton label="Continuar preenchendo processo" secondary disabled={savingCase || savingCaseClient} onPress={() => setConfirmDiscardCase(false)} />
      </View>
      : <View style={styles.actionRow}>
        <ActionButton label="Cancelar" secondary disabled={savingCase || savingCaseClient} onPress={() => setConfirmDiscardCase(true)} />
        <ActionButton label={savingCase ? "Salvando…" : editingCaseId ? "Salvar alterações do processo" : "Cadastrar processo"}
          disabled={savingCase || savingCaseClient || courtSelectionPending} onPress={saveCase} />
      </View>;
    const saveCaseClient = async () => {
      if (savingCaseClient) return;
      if (!newCaseClientName.trim()) { setCaseClientIssue("Informe o nome do cliente."); return; }
      setSavingCaseClient(true); setCaseClientIssue(""); setCaseClientMessage("");
      try {
        const client = await api.createClient({ displayName: newCaseClientName, email: null, phone: null });
        if (!client) {
          setCaseClientIssue("A sessão mudou durante o salvamento. Confira a lista de clientes antes de tentar novamente.");
          return;
        }
        setSelectedCaseClientId(client.id);
        setCreatingCaseClient(false);
        setNewCaseClientName("");
        setCaseClientMessage("Cliente cadastrado e vinculado ao processo.");
      } catch (error) {
        setCaseClientIssue(error instanceof Error ? error.message : "Não foi possível cadastrar o cliente.");
      } finally {
        setSavingCaseClient(false);
      }
    };
    const saveMatter = () => {
      if (!title.trim() || saving) { setFormIssue("Informe um nome para o assunto."); return; }
      if (editingMatterId && !api.matters.some((matter) => matter.id === editingMatterId && matter.status !== "archived")) {
        setFormIssue("Esse assunto não está mais ativo. Atualize a lista antes de editar."); return;
      }
      if (editingMatterId && !editingMatterVersion) { setFormIssue("Feche e abra novamente esta edição para conferir a versão atual."); return; }
      setSaving(true); setFormIssue(""); setMatterMessage("");
      const operation = editingMatterId && editingMatterVersion
        ? api.updateMatter(editingMatterId, title, selectedClientId, editingMatterVersion)
        : api.createMatter(title, selectedClientId);
      void operation.then(() => {
        setTitle(""); setSelectedClientId(null); setEditingMatterId(null); setEditingMatterVersion(null); setMatterFormOpen(false); setConfirmDiscardMatter(false);
        setMatterMessage(editingMatterId ? "Alterações do assunto salvas." : "Assunto cadastrado pela API.");
      }, (error: unknown) => setFormIssue(error instanceof Error ? error.message : "Não foi possível cadastrar.")).finally(() => setSaving(false));
    };
    const matterFormFooter = confirmDiscardMatter
      ? <View style={styles.actionRow}>
        <ActionButton label="Continuar preenchendo assunto" secondary disabled={saving} onPress={() => setConfirmDiscardMatter(false)} />
        <ActionButton label={editingMatterId ? "Descartar alterações do assunto" : "Descartar cadastro do assunto"} disabled={saving} onPress={discardMatterDraft} />
      </View>
      : <View style={styles.actionRow}>
        <ActionButton label="Cancelar" secondary disabled={saving} onPress={() => setConfirmDiscardMatter(true)} />
        <ActionButton label={saving ? "Salvando…" : editingMatterId ? "Salvar alterações do assunto" : "Cadastrar assunto"} disabled={saving} onPress={saveMatter} />
      </View>;
    const caseForm = isCaseFormOpen ? <View testID="court-case-form" style={styles.stack}>
      <CourtPicker courtName={courtName} jurisdiction={jurisdiction} triggerRef={courtPickerTrigger} disabled={savingCase}
        onPendingChange={setCourtSelectionPending} onSelect={(name, region) => {
        setCourtName(name);
        setJurisdiction(region);
        setCaseIssue("");
      }} />
      <Text style={styles.inputLabel}>Região ou comarca <Text style={styles.small}>(opcional)</Text></Text>
      <AccessibleTextInput testID="court-jurisdiction-input" accessibilityLabel="Estado ou região do processo" placeholder="Ex.: Curitiba" placeholderTextColor={colors.muted}
        value={jurisdiction} onChangeText={(value) => { setJurisdiction(value); setCaseIssue(""); }} editable={!savingCase} maxLength={120} style={styles.input} />
      <View style={styles.actionRow}>
        {(["cnj", "local"] as const).map((kind) => <ChoiceButton key={kind} label={kind === "cnj" ? "Número CNJ" : "Identificador local"}
          variant="segment" selected={numberKind === kind} onPress={() => {
            if (savingCase) return;
            setNumberKind(kind);
            if (kind === "cnj") setCaseNumber((value) => formatCnjCaseNumber(value));
            setCaseIssue("");
          }} />)}
      </View>
      <Text style={styles.inputLabel}>{numberKind === "cnj" ? "Número CNJ" : "Identificador local"} <Text style={styles.small}>(opcional)</Text></Text>
      <AccessibleTextInput testID="court-number-input" accessibilityLabel={numberKind === "cnj" ? "Número CNJ" : "Identificador local"}
        placeholder={numberKind === "cnj" ? "0000000-00.0000.0.00.0000" : "Ex.: PROTOCOLO-1234"} placeholderTextColor={colors.muted}
        value={caseNumber} onChangeText={(value) => { setCaseNumber(numberKind === "cnj" ? formatCnjCaseNumber(value) : value); setCaseIssue(""); }}
        editable={!savingCase} maxLength={80} style={[styles.input, invalidCnjNumber && { borderColor: colors.error }]} />
      {invalidCnjNumber ? <Text accessibilityLiveRegion="assertive" style={[styles.small, { color: colors.error }]}>O dígito verificador não confere. Revise os 20 dígitos antes de salvar.</Text> : null}
      <Text style={styles.inputLabel}>Identificação curta <Text style={styles.small}>(opcional)</Text></Text>
      <AccessibleTextInput accessibilityLabel="Identificação curta, opcional" placeholder="Ex.: Revisional · Ana Paula" placeholderTextColor={colors.muted}
        value={caseLabel} onChangeText={(value) => { setCaseLabel(value); setCaseIssue(""); }} editable={!savingCase} maxLength={160} style={styles.input} />
      <RelationPicker testID="court-case-client-picker" label="Cliente (opcional)" emptyLabel="Sem cliente vinculado"
        selectedId={selectedCaseClientId} options={api.clients.filter((client) => client.status !== "archived" || client.id === selectedCaseClientId)
          .map((client) => ({ id: client.id, label: client.displayName, detail: client.status === "archived" ? "Cliente arquivado · vínculo existente" : undefined }))}
        actionLabel="Cadastrar cliente" onAction={() => { setCreatingCaseClient(true); setCaseClientIssue(""); setCaseClientMessage(""); }}
        disabled={savingCase || savingCaseClient || Boolean(api.matters.find((matter) => matter.id === selectedMatterId)?.client?.id)}
        onSelect={(id) => {
          setSelectedCaseClientId(id);
          if (id && api.matters.find((matter) => matter.id === selectedMatterId)?.client?.id !== id) setSelectedMatterId(null);
          setCaseIssue(""); setCaseClientMessage("");
        }} />
      {creatingCaseClient ? <Card><View style={styles.stack} testID="court-case-new-client-form">
        <Text style={styles.inputLabel}>Novo cliente</Text>
        <AccessibleTextInput testID="court-case-new-client-name" accessibilityLabel="Nome do novo cliente" placeholder="Nome do cliente"
          placeholderTextColor={colors.muted} value={newCaseClientName} onChangeText={(value) => { setNewCaseClientName(value); setCaseClientIssue(""); }}
          editable={!savingCaseClient} maxLength={160} style={styles.input} />
        <Text style={styles.small}>O cadastro do cliente é salvo agora; você pode completar os contatos depois em Clientes. O processo só será salvo ao concluir este formulário.</Text>
        {caseClientIssue ? <Text accessibilityLiveRegion="assertive" role={Platform.OS === "web" ? "alert" : undefined} style={styles.error}>{caseClientIssue}</Text> : null}
        <View style={styles.actionRow}>
          <ActionButton testID="court-case-new-client-save" label={savingCaseClient ? "Salvando cliente…" : "Salvar e vincular cliente"}
            secondary compact disabled={savingCaseClient || savingCase} onPress={() => void saveCaseClient()} />
          <ActionButton label="Fechar cadastro" secondary compact disabled={savingCaseClient} onPress={() => setCreatingCaseClient(false)} />
        </View>
      </View></Card> : null}
      {caseClientMessage ? <Text accessibilityLiveRegion="polite" style={styles.small}>{caseClientMessage}</Text> : null}
      {api.matters.find((matter) => matter.id === selectedMatterId)?.client ? <Text style={styles.small}>O cliente vem do assunto selecionado. Para trocar o cliente, escolha outro assunto ou remova o assunto.</Text> : null}
      <RelationPicker testID="court-case-matter-picker" label="Assunto (opcional)" emptyLabel="Sem assunto vinculado"
        selectedId={selectedMatterId} options={api.matters.filter((matter) => matter.status !== "archived" || matter.id === selectedMatterId)
          .map((matter) => ({ id: matter.id, label: matter.title, detail: matter.status === "archived" ? "Assunto arquivado · vínculo existente" : matter.client?.displayName ?? undefined }))}
        disabled={savingCase} onSelect={(id) => {
          setSelectedMatterId(id);
          const linkedClientId = api.matters.find((matter) => matter.id === id)?.client?.id;
          if (linkedClientId) setSelectedCaseClientId(linkedClientId);
          setCaseIssue("");
        }} />
      {api.matters.filter((matter) => matter.status !== "archived").length === 0 && !api.loading ? <Text style={styles.small}>Cadastre um assunto acima para vinculá-lo aqui.</Text> : null}
      {caseIssue ? <Text accessibilityLiveRegion="assertive" role={Platform.OS === "web" ? "alert" : undefined} style={styles.error}>{caseIssue}</Text> : null}
      {confirmDiscardCase ? <View style={styles.tight}>
        <Text accessibilityLiveRegion="assertive" style={styles.small}>{editingCaseId
          ? "Descartar as alterações deste formulário? O processo salvo continuará sem mudanças."
          : "Descartar este cadastro? Os campos preenchidos serão apagados; nada foi salvo no escritório ainda."}</Text>
      </View> : null}
    </View> : null;
    if (courtJobsView && api.sessionInfo?.tenant.role === "owner") return <CourtJobsSettings onBack={() => setCourtJobsView(false)} />;
    if (integrationsView) return <IntegrationsSettings onBack={() => setIntegrationsView(false)} onCourtJobs={() => {
      setIntegrationsView(false);
      setCourtJobsView(true);
    }} />;
    const isCaseView = activeView === "courtCases";
    const isClientView = activeView === "clients";
    const viewNavigationKey = activeView === "courtCases" ? 1 : activeView === "matters" ? 2 : 3;
    const titleLabel = isCaseView ? "Processos" : isClientView ? "Clientes" : "Assuntos";
    const initialWorkspaceLoad = api.loading && !hasLoadedWorkspace;
    const headerAction = isClientView ? undefined : isCaseView
      ? <TourAnchor id="cases.new-process">
        <ActionButton label={isCaseFormOpen ? "Fechar formulário de processo" : editingCaseId ? "Continuar edição do processo" : hasCaseDraft ? "Continuar cadastro do processo" : "Novo processo"}
          accessibilityHint={isCaseFormOpen ? "Fecha o formulário mantendo os campos preenchidos para continuar depois." : "Abre o cadastro de processo no início da tela."}
          ref={caseFormTrigger} secondary={isCaseFormOpen} disabled={savingCase || saving} onPress={() => {
            if (isCaseFormOpen) { setCaseFormOpen(false); setConfirmDiscardCase(false); clearQuickAction(); }
            else openCaseForm();
          }} />
      </TourAnchor>
      : <TourAnchor id="matters.new-matter">
        <ActionButton label={matterFormOpen ? "Fechar formulário de assunto" : editingMatterId ? "Continuar edição do assunto" : title.trim() || selectedClientId ? "Continuar cadastro do assunto" : "Novo assunto"}
          accessibilityHint={matterFormOpen ? "Fecha o formulário mantendo os campos preenchidos para continuar depois." : "Abre o cadastro de assunto no início da tela."}
          ref={matterFormTrigger} secondary={matterFormOpen} disabled={savingCase || saving} onPress={() => {
            if (matterFormOpen) { setMatterFormOpen(false); setConfirmDiscardMatter(false); }
            else openMatterForm();
          }} />
      </TourAnchor>;
    return <Screen eyebrow="Acervo" title="Processos, assuntos e clientes" subtitle="Um processo pode se ligar a um assunto; o assunto, a um cliente."
      scrollToTop={formNavigationVersion * 4 + viewNavigationKey} tourScreenId="cases">
      <CollectionNavigation selected={activeView} counts={api.sessionInfo ? { courtCases: api.courtCases.filter((item) => item.status === "active").length,
        matters: api.matters.filter((item) => item.status === "active").length, clients: api.clients.filter((item) => item.status === "active").length } : undefined} onSelect={(view) => {
        if (savingCase || saving) return;
        if (view !== "courtCases") { clearQuickAction(); setOabSearchOpen(false); }
        setProcessesView(view);
      }} />
      {!isClientView ? <View style={processStyles.collectionSummary}>
        <Text style={styles.small}>{api.sessionInfo ? `${isCaseView ? filteredCases.length : filteredApi.length} ${titleLabel.toLocaleLowerCase("pt-BR")}` : ""}</Text>
        {headerAction}
      </View> : null}
      {isClientView ? <TourAnchor id="cases.return-to-matters">
        <ActionButton label="Voltar para processos" secondary onPress={showCourtCaseList} />
      </TourAnchor> : null}
      <View style={isClientView ? undefined : { display: "none" }}>
        <ClientDirectory visible={isClientView} api={api} query={searchQueries.clients} onQueryChange={(value) => setSearchQuery("clients", value)}
          statusFilter={collectionStatus.clients} onStatusFilterChange={(value) => setCollectionStatus((current) => ({ ...current, clients: value }))} />
      </View>
      {!isClientView && isCaseView && caseMessage ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{caseMessage}</Text> : null}
      {!isClientView && !isCaseView && matterMessage ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{matterMessage}</Text> : null}
      {!isClientView ? <BrowseToolbar query={query} onQueryChange={updateQuery}
        label={isCaseView ? "Buscar processos cadastrados" : "Buscar assuntos cadastrados"}
        clearLabel={isCaseView ? "Limpar busca de processos" : "Limpar busca de assuntos"}
        placeholder={isCaseView ? "Buscar por número, nome, tribunal ou assunto" : "Buscar por nome ou cliente"}>
        <CollectionStatusFilter label={isCaseView ? "processos" : "assuntos"}
          selected={collectionStatus[isCaseView ? "courtCases" : "matters"]}
          activeCount={(isCaseView ? api.courtCases : api.matters).filter((item) => item.status === "active").length}
          archivedCount={(isCaseView ? api.courtCases : api.matters).filter((item) => item.status === "archived").length}
          onSelect={(status) => setCollectionStatus((current) => ({ ...current, [isCaseView ? "courtCases" : "matters"]: status }))} />
      </BrowseToolbar> : null}
      {isCaseView && query && api.courtCasesNextCursor ? <View style={styles.tight}>
          <Text accessibilityLiveRegion="polite" style={styles.small}>A busca considera apenas os {api.courtCases.length} processos carregados; há outros registros para consultar.</Text>
          <ActionButton label={api.courtCasesLoading ? "Ampliando busca…" : "Ampliar busca carregando processos"} secondary disabled={api.courtCasesLoading} onPress={() => void api.loadMoreCourtCases()} />
        </View> : null}
      {isCaseView && !isCaseFormOpen && (oabSearchOpen || api.sessionInfo?.tenant.role === "owner") ? (
        <ActionButton label={oabSearchOpen ? "Fechar busca por OAB" : "Encontrar processos por OAB"} secondary
          onPress={() => setOabSearchOpen(!oabSearchOpen)} />
      ) : null}
      {isCaseView && oabSearchOpen ? <View style={isCaseFormOpen ? { display: "none" } : undefined}>
        <DjenDiscoveryPanel search={api.discoverCourtCases} selectionBlocked={hasCaseDraft}
          profileOab={api.sessionInfo?.professionalOab ?? null} onOpenProfile={() => {
            setOabSearchOpen(false);
            router.push("/seguranca");
          }}
          clients={api.clients} matters={api.matters}
          loadPending={api.loadCourtCaseDiscoveries} resolve={api.resolveCourtCaseDiscovery} dismiss={api.dismissCourtCaseDiscovery}
          existingNumbers={new Set(api.courtCases.flatMap((item) => item.caseNumber ? [item.caseNumber.replace(/\D/g, "")] : []))}
          />
      </View> : null}
      {isCaseView ? <FormDrawer visible={isCaseFormOpen} title={editingCaseId ? "Editar processo" : "Novo processo"} testID="court-case-dialog"
        waitStatus={savingCase && !editingCaseId ? { title: "Cadastrando processo…", detail: "Aguardando a confirmação do servidor." } : undefined}
        returnFocusRef={caseFormTrigger} initialFocusRef={courtPickerTrigger} onClose={() => {
          if (savingCase || savingCaseClient) return;
          setCaseFormOpen(false); setCourtSelectionPending(false); setConfirmDiscardCase(false); clearQuickAction();
        }}
        footer={isCaseFormOpen ? caseFormFooter : undefined}>{caseForm}</FormDrawer> : null}
      {!isClientView && !isCaseView ? <FormDrawer visible={matterFormOpen} title={editingMatterId ? "Editar assunto" : "Novo assunto"} testID="matter-dialog"
        returnFocusRef={matterFormTrigger} onClose={() => { setMatterFormOpen(false); setConfirmDiscardMatter(false); }} footer={matterFormOpen ? matterFormFooter : undefined}>
        {matterFormOpen ? <View testID="matter-form"><Card>
        {formIssue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{formIssue}</Text> : null}
        <AccessibleTextInput testID="matter-name-input" ref={matterNameInput} accessibilityLabel="Nome do assunto" placeholder="Ex.: Organização de documentos" placeholderTextColor={colors.muted}
          value={title} onChangeText={(value) => { setTitle(value); setFormIssue(""); }} editable={!saving} maxLength={160} style={styles.input} />
        <Text style={styles.small}>Vincule um cliente se este assunto for de uma pessoa cadastrada.</Text>
        <RelationPicker testID="matter-client-picker" label="Cliente vinculado (opcional)" emptyLabel="Sem cliente vinculado"
          selectedId={selectedClientId} options={api.clients.filter((client) => client.status === "active" || client.id === selectedClientId)
            .map((client) => ({ id: client.id, label: client.displayName, detail: client.status === "archived" ? "Cliente arquivado · vínculo existente" : client.email ?? client.phone ?? undefined }))}
          disabled={saving} onSelect={setSelectedClientId} />
        {api.clients.filter((client) => client.status === "active").length === 0 && !api.loading ? <Text style={styles.small}>Cadastre um cliente no diretório para vinculá-lo.</Text> : null}
        {confirmDiscardMatter ? <View style={styles.tight}>
          <Text accessibilityLiveRegion="assertive" style={styles.small}>{editingMatterId
            ? "Descartar as alterações deste formulário? O assunto salvo continuará sem mudanças."
            : "Descartar este cadastro? Os campos preenchidos serão apagados; nada foi salvo no escritório ainda."}</Text>
          <ActionButton label={editingMatterId ? "Descartar alterações do assunto" : "Descartar cadastro do assunto"} disabled={saving} onPress={discardMatterDraft} />
          <ActionButton label="Continuar preenchendo assunto" secondary disabled={saving} onPress={() => setConfirmDiscardMatter(false)} />
        </View> : null}
      </Card></View> : null}
      </FormDrawer> : null}
      {initialWorkspaceLoad ? <SkeletonGroup label={"Carregando " + titleLabel.toLocaleLowerCase("pt-BR")} testID="process-collection-skeleton">
        {[0, 1, 2].map((item) => <View key={item} style={styles.card}>
          <Skeleton width="46%" height={20} />
          <SkeletonLines count={2} />
        </View>)}
      </SkeletonGroup> : null}
      {!isClientView ? <ApiStatus loading={api.loading && hasLoadedWorkspace} issue={api.issue} empty={false} emptyText="" onRetry={() => void api.refresh()} /> : null}
      {isCaseView && hasLoadedWorkspace && filteredCases.length === 0 ? <Card><Heading>Sem processos</Heading><Text style={styles.text}>{query
        ? api.courtCasesNextCursor ? "Nenhum processo correspondente entre os processos carregados. Há mais registros para consultar." : "Nenhum processo corresponde à busca."
        : "Ainda não há processos cadastrados."}</Text></Card> : null}
      {!isClientView && !isCaseView && hasLoadedWorkspace && filteredApi.length === 0 ? <Card><Heading>Sem assuntos</Heading><Text style={styles.text}>{query ? "Nenhum assunto corresponde à busca." : "Ainda não há assuntos cadastrados."}</Text></Card> : null}
      {!isClientView && !isCaseView && api.sessionInfo && filteredApi.map((matter) => <Card key={matter.id} style={processStyles.listCard}>
        <View style={processStyles.collectionCardRow}>
          <View style={processStyles.caseIcon}><Ionicons accessible={false} name="briefcase-outline" size={18} color={colors.wine} /></View>
          <View style={styles.flexible}>
            <Heading compact numberOfLines={2}>{matter.title}</Heading>
            <Text style={processStyles.rowMeta}>{matter.client?.displayName || "Sem cliente vinculado"}{matter.client?.status === "archived" ? " · cliente arquivado" : ""}{matter.status === "archived" ? " · Arquivado" : ""}</Text>
            {matter.description ? <Text style={styles.text}>{matter.description}</Text> : null}
          </View>
          <View style={[processStyles.rowActions, compactCollection && processStyles.rowActionsMobile]}>
          {matter.status !== "archived" ? <CompactRowAction icon="create-outline" label={`Editar assunto: ${matter.title}`} onPress={() => {
          if (editingMatterId === matter.id) { openMatterForm(); return; }
          if (editingMatterId || title.trim() || selectedClientId) {
            setMatterMessage("Há um rascunho de assunto. Continue ou descarte-o antes de editar outro."); return;
          }
          setEditingMatterId(matter.id); setEditingMatterVersion(matter.updatedAt); setTitle(matter.title); setSelectedClientId(matter.client?.id ?? null); setFormIssue(""); setMatterMessage(""); setMatterFormOpen(true);
        }} /> : null}
        {matter.status === "archived"
          ? <CompactRowAction icon="refresh-outline" label={`Reativar assunto: ${matter.title}`} disabled={statusSaving} onPress={() => {
            setStatusSaving(true); setStatusMessage("");
            void api.setMatterStatus(matter.id, "active", matter.updatedAt).then(() => { setCollectionStatus((current) => ({ ...current, matters: "active" })); setStatusMessage(`Assunto reativado: ${matter.title}.`); },
              (error: unknown) => setStatusMessage(error instanceof Error ? error.message : "Não foi possível reativar o assunto.")).finally(() => setStatusSaving(false));
          }} />
          : <CompactRowAction icon="archive-outline" label={`Arquivar assunto: ${matter.title}`} disabled={statusSaving} onPress={() => { setPendingArchive({ entity: "matter", id: matter.id }); setStatusMessage(""); }} />}
          </View>
        </View>
        {pendingArchive?.entity === "matter" && pendingArchive.id === matter.id ? <View style={styles.tight}>
          <Text accessibilityLiveRegion="polite" style={styles.small}>O assunto ficará arquivado. O histórico e as tarefas vinculadas continuarão visíveis. Confirma?</Text>
          <ActionButton label={`Confirmar arquivamento do assunto: ${matter.title}`} disabled={statusSaving} onPress={() => {
            setStatusSaving(true); setStatusMessage("");
            void api.setMatterStatus(matter.id, "archived", matter.updatedAt).then(() => { setCollectionStatus((current) => ({ ...current, matters: "archived" })); setPendingArchive(null); setStatusMessage(`Assunto arquivado: ${matter.title}.`); },
              (error: unknown) => setStatusMessage(error instanceof Error ? error.message : "Não foi possível arquivar o assunto.")).finally(() => setStatusSaving(false));
          }} />
          <ActionButton label="Cancelar arquivamento do assunto" secondary disabled={statusSaving} onPress={() => setPendingArchive(null)} />
        </View> : null}
      </Card>)}
      {isCaseView && api.sessionInfo && filteredCases.map((courtCase) => {
        const linkedMatter = api.matters.find((matter) => matter.id === courtCase.matterId);
        const caseTitle = courtCase.label || courtCase.caseNumber || courtCase.courtName;
        const court = findCourtRegistration(courtCase.courtName);
        return <Card key={courtCase.id} style={processStyles.listCard}>
          <View style={processStyles.collectionCardRow}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Abrir ficha do processo: ${caseTitle}`}
              onPress={() => router.push({ pathname: "/processo/[id]", params: { id: courtCase.id } } as unknown as Href)}
              style={({ pressed }) => [processStyles.caseRow, styles.flexible, pressed && processStyles.caseRowPressed]}>
              <View style={processStyles.caseIcon}><Text style={processStyles.caseIconText}>{court?.code ?? courtCase.courtName.split(" ")[0]?.slice(0, 5).toUpperCase()}</Text></View>
              <View style={styles.flexible}>
                <Text accessibilityRole="header" style={processStyles.rowTitle} numberOfLines={2}>{caseTitle}</Text>
                {courtCase.caseNumber ? <Text style={processStyles.rowNumber} numberOfLines={1}>{courtCase.caseNumber}</Text> : null}
              <Text style={processStyles.rowMeta} numberOfLines={1}>{[
                courtCase.jurisdiction,
                linkedMatter?.title,
                courtCase.clientId && linkedMatter?.client?.id !== courtCase.clientId ? api.clients.find((client) => client.id === courtCase.clientId)?.displayName : null,
              ].filter(Boolean).join(" · ") || "Sem cliente ou assunto vinculado"}</Text>
              </View>
              <Text style={processStyles.chevron}>›</Text>
            </Pressable>
            <View style={[processStyles.rowActions, compactCollection && processStyles.rowActionsMobile]}>
          {courtCase.status !== "archived" ? <CompactRowAction icon="create-outline" label={`Editar processo: ${courtCase.label || courtCase.courtName}`} onPress={() => {
            if (editingCaseId === courtCase.id) { openCaseForm(); return; }
            if (hasCaseDraft) { setCaseMessage("Há um rascunho de processo. Continue ou descarte-o antes de editar outro."); return; }
            setEditingCaseId(courtCase.id); setCourtName(courtCase.courtName); setJurisdiction(courtCase.jurisdiction ?? ""); setCourtSelectionPending(false);
            setCaseNumber(courtCase.caseNumber ?? ""); setNumberKind(!courtCase.caseNumber || isCnjCaseNumberCandidate(courtCase.caseNumber) ? "cnj" : "local");
            setCaseLabel(courtCase.label ?? ""); setSelectedMatterId(courtCase.matterId ?? null); setSelectedCaseClientId(courtCase.clientId ?? null);
            setEditingCaseVersion(courtCase.updatedAt); setCaseIssue(""); openCaseForm();
          }} /> : null}
          {courtCase.status === "archived"
            ? <CompactRowAction icon="refresh-outline" label={`Reativar processo: ${courtCase.label || courtCase.courtName}`} disabled={statusSaving} onPress={() => {
              setStatusSaving(true); setStatusMessage("");
              void api.setCourtCaseStatus(courtCase.id, "active", courtCase.updatedAt).then(() => { setCollectionStatus((current) => ({ ...current, courtCases: "active" })); setStatusMessage(`Processo reativado: ${courtCase.label || courtCase.courtName}.`); },
                (error: unknown) => setStatusMessage(error instanceof Error ? error.message : "Não foi possível reativar o processo.")).finally(() => setStatusSaving(false));
            }} />
            : <CompactRowAction icon="archive-outline" label={`Arquivar processo: ${courtCase.label || courtCase.courtName}`} disabled={statusSaving} onPress={() => { setPendingArchive({ entity: "court-case", id: courtCase.id }); setStatusMessage(""); }} />}
            </View>
          </View>
          {pendingArchive?.entity === "court-case" && pendingArchive.id === courtCase.id ? <View style={styles.tight}>
            <Text accessibilityLiveRegion="polite" style={styles.small}>O processo ficará arquivado e continuará disponível no histórico. Confirma?</Text>
            <ActionButton label={`Confirmar arquivamento do processo: ${courtCase.label || courtCase.courtName}`} disabled={statusSaving} onPress={() => {
              setStatusSaving(true); setStatusMessage("");
              void api.setCourtCaseStatus(courtCase.id, "archived", courtCase.updatedAt).then(() => { setCollectionStatus((current) => ({ ...current, courtCases: "archived" })); setPendingArchive(null); setStatusMessage(`Processo arquivado: ${courtCase.label || courtCase.courtName}.`); },
                (error: unknown) => setStatusMessage(error instanceof Error ? error.message : "Não foi possível arquivar o processo.")).finally(() => setStatusSaving(false));
            }} />
            <ActionButton label="Cancelar arquivamento do processo" secondary disabled={statusSaving} onPress={() => setPendingArchive(null)} />
          </View> : null}
        </Card>;
      })}
      {isCaseView && api.sessionInfo && api.courtCasesNextCursor ? <Card>
        <Text style={styles.small}>{query
          ? `A busca considera os ${api.courtCases.length} processos já carregados. Carregue mais para ampliar a busca.`
          : `Você carregou ${api.courtCases.length} processos. Há mais registros nesta lista.`}</Text>
        {api.courtCasesIssue ? <Text accessibilityLiveRegion="assertive" style={styles.small}>{api.courtCasesIssue}</Text> : null}
        <ActionButton label={api.courtCasesLoading ? "Carregando processos…" : api.courtCasesIssue ? "Tentar carregar mais processos" : "Carregar mais processos"}
          secondary disabled={api.courtCasesLoading} onPress={() => void api.loadMoreCourtCases()} />
      </Card> : null}
      {!isClientView && statusMessage ? <Text accessibilityLiveRegion="polite" style={styles.small}>{statusMessage}</Text> : null}
      {isCaseView && api.sessionInfo?.tenant.role === "owner" ? <ActionButton label="Central de automações" secondary compact
        onPress={() => setCourtJobsView(true)} /> : null}
      {!isClientView && api.sessionInfo?.tenant.role === "owner" ? <ActionButton label="Configurações de integrações" secondary onPress={() => setIntegrationsView(true)} /> : null}
    </Screen>;
  }
  const filtered = matters.filter((matter) => normalizeWorkspaceSearch(`${matter.title} ${matter.label}`).includes(normalizeWorkspaceSearch(query)));
  return (
    <Screen title="Seus assuntos" subtitle="Encontre o próximo passo sem perder o contexto." tourScreenId="cases">
      <View style={styles.tight}>
        <Text style={styles.strong}>Buscar nos exemplos</Text>
        <AccessibleTextInput accessibilityLabel="Buscar um assunto fictício" placeholder="Ex.: contrato ou documentos"
          placeholderTextColor={colors.muted} value={query} onChangeText={updateQuery}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          style={[styles.input, focused && styles.focused]} autoCorrect={false} returnKeyType="search" maxLength={100} />
        <Text style={styles.small}>Use somente palavras de exemplo. Não digite dados de clientes.</Text>
      </View>
      <Text accessibilityLiveRegion="polite" style={styles.small}>{filtered.length} {filtered.length === 1 ? "assunto fictício encontrado" : "assuntos fictícios encontrados"}</Text>
      {filtered.map((matter) => <Card key={matter.id}>
        <Text style={styles.badge}>{matter.label}</Text>
        <Heading>{matter.title}</Heading>
        <Text style={styles.text}>Próximo passo: {matter.nextStep}.</Text>
        <Text style={styles.small}>Origem: demonstração local. Sem número de processo, tribunal ou andamento judicial.</Text>
      </Card>)}
      {filtered.length === 0 && <Card><Heading>Nenhum exemplo encontrado</Heading><Text style={styles.text}>Tente “contrato”, “documentos” ou apague a busca.</Text></Card>}
    </Screen>
  );
}

function ApiStatus({ loading, issue, empty, emptyText, onRetry }: { loading: boolean; issue: string | null; empty: boolean; emptyText: string; onRetry: () => void }) {
  if (loading) return <Text accessibilityLiveRegion="polite" style={styles.small}>Atualizando registros do escritório…</Text>;
  if (issue) return <Card><Heading>Não foi possível carregar</Heading><Text accessibilityLiveRegion="assertive" style={styles.text}>{issue}</Text><ActionButton label="Tentar novamente" secondary onPress={onRetry} /></Card>;
  if (empty) return <Card><Heading>Lista vazia</Heading><Text style={styles.text}>{emptyText}</Text></Card>;
  return null;
}

function CollectionNavigation({ selected, counts, onSelect }: { selected: CollectionKey; counts?: Record<CollectionKey, number>; onSelect: (view: CollectionKey) => void }) {
  const { width } = useWindowDimensions();
  const narrow = width <= 400;
  const tabs = [
    { id: "courtCases", label: "Processos", icon: "folder-open-outline" },
    { id: "matters", label: "Assuntos", icon: "briefcase-outline" },
    { id: "clients", label: "Clientes", icon: "people-outline" },
  ] as const;
  return <View accessibilityRole="tablist" aria-label="Coleções do escritório" style={[processStyles.statusFilter, processStyles.collectionNavigation]}>
    {tabs.map((tab) => <CollectionTab key={tab.id} {...tab} narrow={narrow} count={counts?.[tab.id]} selected={selected === tab.id} onPress={() => onSelect(tab.id)} />)}
  </View>;
}

function CollectionTab({ id, label, icon, count, narrow, selected, onPress }: {
  id: string; label: string; icon: keyof typeof Ionicons.glyphMap; count?: number; narrow: boolean; selected: boolean; onPress: () => void;
}) {
  const [focused, setFocused] = useState(false);
  return <Pressable testID={`process-collection-${id}`} accessibilityRole="tab" accessibilityLabel={label}
    accessibilityState={{ selected }} aria-selected={selected} onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({ pressed }) => [processStyles.statusFilterTab, narrow && processStyles.collectionTabNarrow,
      selected && processStyles.statusFilterTabSelected, focused && styles.focused, pressed && styles.pressed]}>
    {!narrow ? <Ionicons accessible={false} name={icon} size={16} color={selected ? colors.wine : colors.muted} /> : null}
    <Text style={[processStyles.statusFilterLabel, selected && processStyles.statusFilterLabelSelected]}>{label}</Text>
    {count !== undefined ? <Text style={processStyles.statusFilterCount}>{count}</Text> : null}
  </Pressable>;
}

function CollectionStatusFilter({ label, selected, activeCount, archivedCount, onSelect }: {
  label: string; selected: CollectionStatus; activeCount: number; archivedCount: number; onSelect: (status: CollectionStatus) => void;
}) {
  return <View accessibilityRole="tablist" aria-label={`Status dos ${label}`} style={processStyles.statusFilter}>
    <StatusFilterTab label="Ativos" count={activeCount} selected={selected === "active"} onPress={() => onSelect("active")} />
    <StatusFilterTab label="Arquivados" count={archivedCount} selected={selected === "archived"} onPress={() => onSelect("archived")} />
  </View>;
}

function StatusFilterTab({ label, count, selected, onPress }: { label: string; count: number; selected: boolean; onPress: () => void }) {
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected }} aria-selected={selected} onPress={onPress}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({ pressed }) => [processStyles.statusFilterTab, selected && processStyles.statusFilterTabSelected, focused && styles.focused, pressed && processStyles.caseRowPressed]}>
    <Text style={[processStyles.statusFilterLabel, selected && processStyles.statusFilterLabelSelected]}>{label}</Text>
    <Text style={[processStyles.statusFilterCount, selected && processStyles.statusFilterLabelSelected]}>{count}</Text>
  </Pressable>;
}

function CompactRowAction({ label, icon, onPress, disabled = false }: { label: string; icon: string; onPress: () => void; disabled?: boolean }) {
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({ pressed }) => [processStyles.rowAction, focused && styles.focused, pressed && processStyles.caseRowPressed, disabled && { opacity: 0.45 }]}>
    <Ionicons accessible={false} name={icon as keyof typeof Ionicons.glyphMap} size={20} color={colors.wine} />
  </Pressable>;
}

type WorkData = ReturnType<typeof useWorkData>;

export function CourtCaseDetailScreen({ id }: { id: string }) {
  const api = useWorkData();
  const { sessionInfo, loadCourtCase } = api;
  const router = useRouter();
  const listedCase = api.courtCases.find((item) => item.id === id);
  const [loadResult, setLoadResult] = useState<{ id: string; item?: WorkData["courtCases"][number]; issue?: string } | null>(null);
  const loadedCase = loadResult?.id === id ? loadResult.item ?? null : null;
  const loadIssue = loadResult?.id === id ? loadResult.issue ?? "" : "";
  const loading = Boolean(sessionInfo && !listedCase && loadResult?.id !== id);
  const courtCase = listedCase ?? loadedCase;
  const goBack = () => router.canGoBack() ? router.back() : router.replace("/processos");

  useEffect(() => {
    if (listedCase || !sessionInfo || loadResult?.id === id) return;
    let cancelled = false;
    void loadCourtCase(id).then((item) => {
      if (!cancelled) setLoadResult({ id, item });
    }, (error: unknown) => {
      if (!cancelled) setLoadResult({ id, issue: error instanceof Error ? error.message : "Não foi possível abrir este processo." });
    });
    return () => { cancelled = true; };
  }, [id, listedCase, loadCourtCase, loadResult?.id, sessionInfo]);

  const title = courtCase?.label || courtCase?.caseNumber || courtCase?.courtName || "Ficha do processo";
  const links = courtCase ? courtCaseLookupLinks(courtCase.courtName, courtCase.jurisdiction) : [];
  const linkedMatter = courtCase?.matterId ? api.matters.find((item) => item.id === courtCase.matterId) : null;
  const linkedClient = courtCase?.clientId ? api.clients.find((item) => item.id === courtCase.clientId) : null;

  return <Screen eyebrow="Acervo" title="Ficha do processo" subtitle="Confira os dados e a origem de cada registro." workspaceNavigation
    headerAction={<ActionButton label="Voltar para processos" icon="arrow-back-outline" secondary compact onPress={goBack} />}>
    {loading && !courtCase ? <Card><SkeletonGroup label="Carregando processo" testID="case-detail-skeleton"><Skeleton width="24%" height={14} /><Skeleton width="58%" height={28} /><SkeletonLines count={2} /></SkeletonGroup></Card> : null}
    {loadIssue && !courtCase ? <Card><Heading>Processo indisponível</Heading><Text accessibilityLiveRegion="assertive" style={styles.text}>{loadIssue}</Text><ActionButton label="Voltar para processos" secondary onPress={goBack} /></Card> : null}
    {!loading && !loadIssue && !courtCase ? <Card><Heading>Processo não encontrado</Heading><Text style={styles.text}>Confira se ele ainda está no escritório.</Text></Card> : null}
    {courtCase ? <>
      <Card testID="court-case-detail" style={processStyles.caseHero}>
        <Text style={processStyles.heroEyebrow}>{courtCase.courtName}{courtCase.jurisdiction ? ` · ${courtCase.jurisdiction}` : ""}</Text>
        <Text accessibilityRole="header" style={processStyles.heroTitle}>{title}</Text>
        {courtCase.caseNumber && courtCase.caseNumber !== title ? <Text selectable style={processStyles.heroText}>{courtCase.caseNumber}</Text> : null}
        <Text style={processStyles.heroText}>{courtCase.status === "archived" ? "Arquivado" : "Ativo"}
          {linkedClient ? ` · Cliente: ${linkedClient.displayName}` : " · Sem cliente"}
          {linkedMatter ? ` · Assunto: ${linkedMatter.title}` : " · Sem assunto"}</Text>
        {links.length ? <CourtCaseLookupShortcuts links={links} caseAccessibleName={title} textStyle={processStyles.heroText} /> : <Text style={processStyles.heroText}>A consulta deste tribunal deve ser feita no portal oficial indicado pelo próprio tribunal.</Text>}
      </Card>
      <CourtCaseTimeline key={courtCase.id + ":" + courtCase.caseNumber} api={api} courtCase={courtCase}>
        <CourtAlertsPanel courtCase={courtCase} />
      </CourtCaseTimeline>
    </> : null}
  </Screen>;
}

type CourtAlertGuide = {
  description: string;
  links: CourtCaseLookupLink[];
};

function courtAlertGuide(courtName: string, jurisdiction: string | null | undefined): CourtAlertGuide {
  const identity = normalizeWorkspaceSearch(`${courtName} ${jurisdiction ?? ""}`);
  if (/\btjsc\b|santa catarina/.test(identity)) {
    return {
      description: "No eproc/TJSC, cadastre um e-mail no perfil e ative “Receber prazos por email?”. O tribunal informa que os avisos cobrem eventos lançados com prazo quando a advogada está associada ao processo. O e-mail é informativo e não substitui a conferência no eproc e no DJEN. Este app não recebe nem confirma esses e-mails.",
      links: [
        { label: "Abrir eproc TJSC · 1º grau", url: "https://eproc1g.tjsc.jus.br/eproc/" },
        { label: "Abrir eproc TJSC · 2º grau", url: "https://eproc2g.tjsc.jus.br/eproc/" },
      ],
    };
  }
  if (/\btrf\s?4\b|tribunal regional federal.{0,16}4/.test(identity)) {
    return {
      description: "O TRF4 oferece o Sob Medida para cadastrar processos manualmente ou pela OAB e enviar avisos por e-mail. O cadastro é feito no serviço oficial; as fontes consultadas não documentam API/webhook para trazer esses avisos ao app. A entrega de e-mail pode falhar. Confira sempre no portal do tribunal.",
      links: [{ label: "Ver instruções do TRF4 Sob Medida", url: "https://www.trf4.jus.br/trf4/controlador.php?acao=pagina_visualizar&id_pagina=84" }],
    };
  }
  if (/\btjpr\b|parana/.test(identity)) {
    return {
      description: "A Resolução TJPR 532/2026 prevê consulta automatizada sem login para movimentações públicas pelo SCMPP, mas o manual técnico ainda descreve um acesso legado. O app mantém a atualização automática desligada até o TJPR confirmar o contrato técnico atual. O SCMPP também não substitui avisos de publicação nem o DJEN.",
      links: [{ label: "Abrir portal do TJPR", url: "https://www.tjpr.jus.br/" }],
    };
  }
  if (/\btjrs\b|rio grande do sul/.test(identity)) {
    return {
      description: "Segundo a FAQ oficial, o TJRS Push é gratuito e envia por e-mail movimentações do dia anterior dos processos cadastrados, em geral na manhã seguinte, salvo exceções. O limite publicado é de 300 processos por pessoa e pode mudar. O TJRS classifica o serviço como meramente informativo, sem caráter oficial, e orienta advogados a usar o Portal do Processo Eletrônico para acompanhar processos de 1º e 2º graus. O cadastro (que pede CPF, e-mail e senha) é feito diretamente no TJRS; este app não recebe os avisos nem guarda essa senha. Confira também no tribunal e no DJEN.",
      links: [
        { label: "Abrir TJRS Push (serviço de e-mail)", url: "https://www.tjrs.jus.br/proc/sistema_push/" },
        { label: "Ler FAQ oficial do TJRS Push", url: "https://www.tjrs.jus.br/proc/sistema_push/faq.php" },
      ],
    };
  }
  return {
    description: "O canal de alerta deste tribunal ainda não foi validado para integração com o app. Use a conta e o portal oficiais do tribunal para ativar notificações. O app não lê sua caixa de e-mail nem informa que está monitorando o processo.",
    links: [{ label: "Ver comunicações no portal oficial do CNJ", url: "https://www.cnj.jus.br/jus-br/" }],
  };
}

function CourtCaseLookupShortcuts({ links, caseAccessibleName, textStyle }: { links: CourtCaseLookupLink[]; caseAccessibleName: string; textStyle?: object }) {
  const [issue, setIssue] = useState("");
  return <View style={styles.tight}>
    {links.map((link) => <ActionButton key={link.url} label={link.label} accessibilityLabel={`${link.label}: ${caseAccessibleName}`} gold onPress={() => {
      setIssue("");
      void Linking.openURL(link.url).catch(() => setIssue("Não foi possível abrir a consulta oficial. Tente novamente pelo navegador."));
    }} />)}
    <Text style={[styles.small, textStyle]}>Consulta manual no portal oficial. O app não envia o número do processo nem importa o resultado.</Text>
    {issue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{issue}</Text> : null}
  </View>;
}

const processStyles = StyleSheet.create({
  statusFilter: { flexDirection: "row", flexWrap: "wrap", padding: space.xxs, borderWidth: 1, borderColor: colors.line,
    borderRadius: radii.card, backgroundColor: colors.canvas },
  collectionNavigation: { alignSelf: "flex-start", maxWidth: "100%" },
  collectionTabNarrow: { paddingHorizontal: space.xs, gap: space.xxs },
  collectionSummary: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm, flexWrap: "wrap" },
  statusFilterTab: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.xs,
    paddingHorizontal: space.sm, borderRadius: radii.button, borderWidth: 2, borderColor: "transparent" },
  statusFilterTabSelected: { backgroundColor: colors.paper, ...shadows.soft },
  statusFilterLabel: { color: colors.muted, fontFamily: bodyFont, fontSize: 14, fontWeight: "700" },
  statusFilterCount: { minWidth: 17, color: colors.wine, fontSize: 11, fontWeight: "700", textAlign: "center", backgroundColor: colors.wineWash,
    borderRadius: radii.control, paddingHorizontal: space.xxs },
  statusFilterLabelSelected: { color: colors.wine },
  collectionCardRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  rowActions: { flexDirection: "row", gap: 6, alignItems: "center" },
  rowActionsMobile: { alignSelf: "flex-end", justifyContent: "flex-end" },
  rowAction: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: radii.button, borderWidth: 2, borderColor: "transparent" },
  listCard: { paddingVertical: space.sm, paddingHorizontal: space.md, gap: space.xs, marginBottom: -space.sm },
  caseRow: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: space.sm },
  rowTitle: { color: colors.ink, fontFamily: bodyFont, fontSize: 15, fontWeight: "600" },
  rowNumber: { color: colors.muted, fontFamily: bodyFont, fontSize: 14, fontVariant: ["tabular-nums"] },
  rowMeta: { color: colors.muted, fontFamily: bodyFont, fontSize: 12, lineHeight: 17 },
  caseRowPressed: { opacity: 0.78 },
  caseIcon: { width: 44, height: 44, borderRadius: radii.card, alignItems: "center", justifyContent: "center", backgroundColor: colors.wineWash },
  caseIconText: { color: colors.wine, fontFamily: headingFont, fontSize: 13 },
  chevron: { color: colors.muted, fontSize: 28, paddingHorizontal: 4 },
  caseHero: { backgroundColor: colors.rail, borderColor: colors.rail, shadowOpacity: 0 },
  heroEyebrow: { color: colors.railGold, fontSize: 13, fontWeight: "600" },
  heroTitle: { color: colors.railText, fontFamily: headingFont, fontSize: 27, lineHeight: 34 },
  heroText: { color: colors.railText },
});

function CourtAlertsPanel({ courtCase }: { courtCase: WorkData["courtCases"][number] }) {
  const [expanded, setExpanded] = useState(false);
  const [issue, setIssue] = useState("");
  const guide = courtAlertGuide(courtCase.courtName, courtCase.jurisdiction);
  const caseAccessibleName = courtCase.label || courtCase.caseNumber || courtCase.courtName;
  return <View style={styles.tight}>
    <ActionButton label={expanded ? "Fechar instruções de alertas oficiais" : "Como receber alertas deste tribunal"}
      accessibilityLabel={`${expanded ? "Fechar instruções de alertas oficiais" : "Como receber alertas deste tribunal"}: ${caseAccessibleName}`}
      accessibilityHint="Mostra como configurar alertas no sistema oficial e informa se este app está conectado."
      secondary onPress={() => { setExpanded((current) => !current); setIssue(""); }} />
    {expanded ? <View testID="official-alerts-guide" style={styles.tight}>
      <Text style={styles.badge}>Configuração feita no tribunal · sem sincronização de e-mail com o app</Text>
      <Text style={styles.text}>{guide.description}</Text>
      {guide.links.map((link) => <ActionButton key={link.url} label={link.label} secondary onPress={() => {
        void Linking.openURL(link.url).catch(() => setIssue("Não foi possível abrir a página oficial. Tente novamente pelo navegador."));
      }} />)}
      <ActionButton label="Abrir comunicações do CNJ (Jus.br)" secondary onPress={() => {
        void Linking.openURL("https://www.cnj.jus.br/jus-br/").catch(() => setIssue("Não foi possível abrir a página oficial do CNJ."));
      }} />
      {issue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{issue}</Text> : null}
    </View> : null}
  </View>;
}

function ClientDirectory({ visible, api, query, onQueryChange, statusFilter, onStatusFilterChange }: {
  visible: boolean; api: WorkData; query: string; onQueryChange: (value: string) => void;
  statusFilter: CollectionStatus; onStatusFilterChange: (status: CollectionStatus) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingVersion, setEditingVersion] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [pendingArchive, setPendingArchive] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [issue, setIssue] = useState("");
  const [message, setMessage] = useState("");
  const nameInput = useRef<TextInputInstance>(null);
  const formTrigger = useRef<ViewInstance>(null);
  const normalizedQuery = normalizeWorkspaceSearch(query);
  const filteredClients = api.clients.filter((client) => client.status === statusFilter
    && normalizeWorkspaceSearch(`${client.displayName} ${client.email ?? ""} ${client.phone ?? ""}`).includes(normalizedQuery));
  const hasDraft = Boolean(editingId || name.trim() || email.trim() || phone.trim());

  useEffect(() => {
    if (Platform.OS !== "web" || !visible || !formOpen) return;
    const frame = requestAnimationFrame(() => nameInput.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [formOpen, visible]);

  const resetForm = () => {
    setName(""); setEmail(""); setPhone(""); setEditingId(null); setEditingVersion(null); setIssue(""); setConfirmDiscard(false);
  };

  const saveClient = () => {
    if (!name.trim()) { setIssue("Informe o nome do cliente."); return; }
    if (saving) return;
    if (editingId && !editingVersion) { setIssue("Feche e abra novamente esta edição para conferir a versão atual."); return; }
    setSaving(true); setIssue(""); setMessage("");
    const input = { displayName: name, email: email || null, phone: phone || null };
    const operation = editingId && editingVersion
      ? api.updateClient(editingId, input, editingVersion)
      : api.createClient(input);
    void operation.then(() => {
      const wasEditing = Boolean(editingId);
      resetForm(); setFormOpen(false); setMessage(wasEditing ? "Alterações do cliente salvas." : "Cliente cadastrado.");
    }, (error: unknown) => setIssue(error instanceof Error ? error.message : "Não foi possível salvar o cliente."))
      .finally(() => setSaving(false));
  };

  const changeStatus = (client: WorkData["clients"][number], status: "active" | "archived") => {
    if (saving) return;
    setSaving(true); setIssue(""); setMessage("");
    void api.setClientStatus(client.id, status, client.updatedAt).then(() => {
      onStatusFilterChange(status);
      setPendingArchive(null); setMessage(status === "archived" ? `Cliente arquivado: ${client.displayName}.` : `Cliente reativado: ${client.displayName}.`);
    }, (error: unknown) => setIssue(error instanceof Error ? error.message : "Não foi possível alterar o status do cliente."))
      .finally(() => setSaving(false));
  };

  const clientFooter = confirmDiscard ? <View style={styles.actionRow}>
    <ActionButton label="Continuar preenchendo cliente" secondary disabled={saving} onPress={() => setConfirmDiscard(false)} />
    <ActionButton label={editingId ? "Descartar alterações do cliente" : "Descartar cadastro do cliente"} disabled={saving}
      onPress={() => { resetForm(); setFormOpen(false); }} />
  </View> : <View style={styles.actionRow}>
    <ActionButton label="Cancelar" secondary disabled={saving} onPress={() => setConfirmDiscard(true)} />
    <ActionButton label={saving ? "Salvando…" : editingId ? "Salvar alterações do cliente" : "Cadastrar cliente"} disabled={saving} onPress={saveClient} />
  </View>;
  return <>
    <View style={processStyles.collectionSummary}>
    <Text style={styles.small}>{api.sessionInfo ? `${filteredClients.length} clientes` : ""}</Text>
    <ActionButton ref={formTrigger} label={formOpen ? "Fechar formulário de cliente" : editingId ? "Continuar edição do cliente" : hasDraft ? "Continuar cadastro do cliente" : "Novo cliente"}
      secondary={formOpen} accessibilityHint={formOpen ? "Fecha o formulário mantendo os campos para continuar depois." : "Abre o cadastro de cliente antes da lista."}
      onPress={() => { setFormOpen((open) => !open); setConfirmDiscard(false); setIssue(""); }} />
    </View>
    <FormDrawer visible={visible && formOpen} title={editingId ? "Editar cliente" : "Novo cliente"} testID="client-dialog" closeLabel="Fechar formulário de cliente"
      returnFocusRef={formTrigger} onClose={() => { if (!saving) { setFormOpen(false); setConfirmDiscard(false); } }} footer={clientFooter}>
    {formOpen ? <View testID="client-form" style={styles.stack}>
      {issue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{issue}</Text> : null}
      <Text style={styles.inputLabel}>Nome</Text>
      <AccessibleTextInput testID="client-name-input" ref={nameInput} accessibilityLabel="Nome do cliente" placeholder="Nome" placeholderTextColor={colors.muted} value={name} onChangeText={(value) => { setName(value); setIssue(""); }} maxLength={160} style={styles.input} />
      <Text style={styles.inputLabel}>E-mail <Text style={styles.small}>(opcional)</Text></Text>
      <AccessibleTextInput testID="client-email-input" accessibilityLabel="E-mail do cliente, opcional" placeholder="E-mail (opcional)" placeholderTextColor={colors.muted} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={254} style={styles.input} />
      <Text style={styles.inputLabel}>Telefone <Text style={styles.small}>(opcional)</Text></Text>
      <AccessibleTextInput testID="client-phone-input" accessibilityLabel="Telefone do cliente, opcional" placeholder="Telefone (opcional)" placeholderTextColor={colors.muted} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={40} style={styles.input} />
      {confirmDiscard ? <View style={styles.tight}>
        <Text accessibilityLiveRegion="assertive" style={styles.small}>{editingId
          ? "Descartar as alterações deste formulário? O cadastro salvo continuará sem mudanças."
          : "Descartar este cadastro? Os campos preenchidos serão apagados; nada foi salvo no escritório ainda."}</Text>
      </View> : null}
    </View> : null}
    </FormDrawer>
    <BrowseToolbar label="Buscar clientes por nome, e-mail ou telefone" query={query} onQueryChange={onQueryChange}
      placeholder="Buscar por nome, e-mail ou telefone" clearLabel="Limpar busca de clientes">
      <CollectionStatusFilter label="clientes" selected={statusFilter}
      activeCount={api.clients.filter((client) => client.status === "active").length}
      archivedCount={api.clients.filter((client) => client.status === "archived").length} onSelect={onStatusFilterChange} />
    </BrowseToolbar>
    <ApiStatus loading={api.loading} issue={api.issue} empty={false} emptyText="" onRetry={() => void api.refresh()} />
    {api.sessionInfo && !api.loading && !api.issue && filteredClients.length === 0 ? <Card>
      <Heading>{query ? "Nenhum cliente encontrado" : "Diretório vazio"}</Heading>
      <Text style={styles.text}>{query ? "Nenhum cadastro corresponde à busca." : "Cadastre o primeiro cliente pelo botão Novo cliente acima."}</Text>
    </Card> : null}
    {api.sessionInfo && filteredClients.map((client) => <Card key={client.id} style={processStyles.listCard}>
      <View style={processStyles.collectionCardRow}>
        <View style={processStyles.caseIcon}><Ionicons accessible={false} name="person-outline" size={18} color={colors.wine} /></View>
        <View style={styles.flexible}>
          <Text style={processStyles.rowTitle} numberOfLines={2}>{client.displayName}</Text>
          {client.email ? <Text style={processStyles.rowMeta} numberOfLines={1}>{client.email}</Text> : null}
          {client.phone ? <Text style={processStyles.rowMeta} numberOfLines={1}>{client.phone}</Text> : null}
        </View>
        <View style={processStyles.rowActions}>
      {client.status === "active" ? <CompactRowAction icon="create-outline" label={`Editar cliente: ${client.displayName}`} onPress={() => {
        if (editingId === client.id) { setFormOpen(true); setIssue(""); setMessage(""); return; }
        if (hasDraft) { setMessage("Há um rascunho de cliente. Continue ou descarte-o antes de editar outro."); return; }
        setEditingId(client.id); setEditingVersion(client.updatedAt); setName(client.displayName); setEmail(client.email ?? ""); setPhone(client.phone ?? ""); setIssue(""); setMessage(""); setConfirmDiscard(false); setFormOpen(true);
      }} /> : null}
      {client.status === "archived"
        ? <CompactRowAction icon="refresh-outline" label={`Reativar cliente: ${client.displayName}`} disabled={saving} onPress={() => changeStatus(client, "active")} />
        : <CompactRowAction icon="archive-outline" label={`Arquivar cliente: ${client.displayName}`} disabled={saving} onPress={() => { setPendingArchive(client.id); setIssue(""); setMessage(""); }} />}
        </View>
      </View>
      {pendingArchive === client.id ? <View style={styles.tight}>
        <Text style={styles.small}>O cadastro ficará arquivado e continuará disponível nos assuntos já vinculados. Confirma?</Text>
        <ActionButton label={`Confirmar arquivamento do cliente: ${client.displayName}`} disabled={saving} onPress={() => changeStatus(client, "archived")} />
        <ActionButton label="Cancelar arquivamento do cliente" secondary disabled={saving} onPress={() => setPendingArchive(null)} />
      </View> : null}
    </Card>)}
    {message ? <Text accessibilityLiveRegion="polite" style={styles.small}>{message}</Text> : null}
    {issue && !formOpen ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{issue}</Text> : null}
  </>;
}
