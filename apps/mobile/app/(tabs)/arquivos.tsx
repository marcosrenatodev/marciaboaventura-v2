import { BrowseToolbar } from "@/components/BrowseToolbar";
import { normalizeWorkspaceSearch, relationSearchKey } from "@/search";
import { useWorkspaceSearchNavigation, type TaskLink } from "@/WorkspaceSearchNavigation";
import { AgendaContextPicker } from "@/components/TaskContext";
import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { TourAnchor } from "@/TourAnchors";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewInstance } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { openGooglePdfPicker } from "@/google-picker";
import { ActionButton, Card, Heading, Screen } from "@/components/Ui";
import { FormDrawer } from "@/components/FormDrawer";
import { Skeleton, SkeletonGroup, SkeletonLines } from "@/components/Skeleton";
import { useAuth } from "@/auth";
import { useWorkData, WorkApiError } from "@/work-api";
import { colors, desktopWidth, radii, space, styles } from "@/theme";
import { DocumentConsentText } from "@marcia/contracts";

const maxDocumentBytes = 10 * 1024 * 1024;
type DriveFolder = { id: string; name: string };
type SelectedDriveFile = { provider: "google_drive" | "microsoft_graph"; id: string; name: string };
const formatBytes = (bytes: number) => bytes < 1024 * 1024
  ? `${Math.max(1, Math.round(bytes / 1024))} KB`
  : `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;

export default function DocumentsScreen() {
  const { width, fontScale } = useWindowDimensions();
  const { demoMode, session } = useAuth();
  const api = useWorkData();
  const router = useRouter();
  const { draft, item, origin } = useLocalSearchParams<{ draft?: string; item?: string; origin?: string }>();
  const itemId = typeof item === "string" && item ? item : undefined;
  const loadDocuments = api.loadDocuments;
  const loadIntegrationSettings = api.loadIntegrationSettings;
  const sessionTenantId = api.sessionInfo?.tenant.id ?? null;
  const signerProfileName = typeof api.sessionInfo?.user.name === "string" ? api.sessionInfo.user.name : "";
  const loadedTenantId = useRef<string | null>(null);
  const [loadedTenantKey, setLoadedTenantKey] = useState<string | null>(null);
  const documentFormTrigger = useRef<ViewInstance | null>(null);
  const showDocumentGrid = width >= desktopWidth && fontScale <= 1.2;
  const [documents, setDocuments] = useState<Awaited<ReturnType<typeof api.loadDocuments>>["items"]>([]);
  const documentVersion = useRef(0);
  const [cursor, setCursor] = useState<string | null>(null);
  const [documentQuery, setDocumentQuery] = useState("");
  const showAllDocuments = () => {
    setDocumentQuery("");
    router.setParams({ item: undefined, origin: undefined });
  };
  const [showCloud, setShowCloud] = useState(false);
  const [documentFormOpen, setDocumentFormOpen] = useState(false);
  const [formNavigationVersion, setFormNavigationVersion] = useState(0);
  const [selectedFile, setSelectedFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [selectedDriveFile, setSelectedDriveFile] = useState<SelectedDriveFile | null>(null);
  const canImport = api.sessionInfo?.tenant.role === "owner";
  const choosingCloud = canImport && documentFormOpen && showCloud && !selectedFile && !selectedDriveFile;
  const [displayName, setDisplayName] = useState("");
  const [documentLink, setDocumentLink] = useState<TaskLink>({ matterId: null });
  const [linkPending, setLinkPending] = useState(false);
  const clearDocumentLink = () => { setDocumentLink({ matterId: null }); setLinkPending(false); };
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loadingState, setLoading] = useState(false);
  const loading = loadingState || Boolean(!demoMode && session && sessionTenantId && loadedTenantKey !== sessionTenantId);
  const [saving, setSaving] = useState(false);
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);
  const [pendingArchiveId, setPendingArchiveId] = useState<string | null>(null);
  const [openSigningDocumentId, setOpenSigningDocumentId] = useState<string | null>(null);
  const [signingRecords, setSigningRecords] = useState<Record<string, Awaited<ReturnType<typeof api.loadDocumentSigningRecords>>["items"]>>({});
  const [signingConfirmName, setSigningConfirmName] = useState("");
  const [signingConsentAccepted, setSigningConsentAccepted] = useState(false);
  const [signingDocumentId, setSigningDocumentId] = useState<string | null>(null);
  const [issue, setIssue] = useState("");
  const [message, setMessage] = useState("");
  const [integrationState, setIntegrationState] = useState<{ tenantId: string; value: Awaited<ReturnType<typeof api.loadIntegrationSettings>> } | null>(null);
  const integrationRequestVersion = useRef(0);
  const integrationSettings = integrationState?.tenantId === sessionTenantId ? integrationState.value : null;
  const [integrationIssue, setIntegrationIssue] = useState<{ tenantId: string; disabled: boolean } | null>(null);
  const integrationLoadFailed = integrationIssue?.tenantId === sessionTenantId;
  const integrationsLoaded = Boolean(integrationSettings || integrationLoadFailed);
  const [driveFiles, setDriveFiles] = useState<Awaited<ReturnType<typeof api.loadMicrosoftDriveFiles>>["items"]>([]);
  const [driveFolderStack, setDriveFolderStack] = useState<DriveFolder[]>([]);
  const [drivePageToken, setDrivePageToken] = useState<string | null>(null);
  const [driveFilter, setDriveFilter] = useState("");
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveImportingId, setDriveImportingId] = useState<string | null>(null);
  const [driveOpened, setDriveOpened] = useState(false);
  const [driveTenantId, setDriveTenantId] = useState<string | null>(null);

  const resetDocumentDraft = () => {
    setDocumentFormOpen(false); setShowCloud(false);
    setSelectedFile(null); setSelectedDriveFile(null); setDisplayName("");
    clearDocumentLink();
    setDriveFiles([]); setDriveFolderStack([]); setDrivePageToken(null); setDriveFilter("");
    setDriveOpened(false); setDriveTenantId(sessionTenantId);
  };

  const load = useCallback(async (after?: string) => {
    const version = ++documentVersion.current;
    if (demoMode || !session || !sessionTenantId) {
      loadedTenantId.current = null;
      setLoadedTenantKey(null);
      setDocuments([]); setSelectedFile(null); setDisplayName(""); clearDocumentLink();
      setSelectedDriveFile(null); setDocumentFormOpen(false);
      setSigningRecords({}); setOpenSigningDocumentId(null); setSigningConfirmName(""); setSigningConsentAccepted(false);
      setDriveFiles([]); setDriveFolderStack([]); setDrivePageToken(null); setDriveFilter(""); setDriveOpened(false); setDriveTenantId(null);
      setLoading(false);
      return;
    }
    if (loadedTenantId.current !== sessionTenantId) {
      loadedTenantId.current = sessionTenantId;
      setLoadedTenantKey(sessionTenantId);
      setDocuments([]); setSelectedFile(null); setDisplayName(""); clearDocumentLink();
      setSelectedDriveFile(null); setDocumentFormOpen(false);
      setSigningRecords({}); setOpenSigningDocumentId(null); setSigningConfirmName(""); setSigningConsentAccepted(false);
      setDriveFiles([]); setDriveFolderStack([]); setDrivePageToken(null); setDriveFilter(""); setDriveOpened(false); setDriveTenantId(null);
    }
    setLoading(true);
    setIssue("");
    try {
      const page = await loadDocuments(includeArchived || !!itemId, after, itemId ? { field: "itemId", id: itemId } : undefined);
      if (documentVersion.current !== version) return;
      setDocuments(current => after
        ? [...new Map([...current, ...page.items].map(item => [item.id, item])).values()]
        : page.items);
      setCursor(page.nextCursor ?? null);
    } catch (error) {
      if (version === documentVersion.current) setIssue(error instanceof Error ? error.message : "Não foi possível carregar os documentos.");
    } finally { if (version === documentVersion.current) setLoading(false); }
  }, [loadDocuments, demoMode, includeArchived, itemId, session, sessionTenantId]);

  useEffect(() => { void Promise.resolve().then(() => load()); }, [load]);

  const retryIntegrationSettings = useCallback(async () => {
    if (!choosingCloud || demoMode || !session || !sessionTenantId) return;
    const requestVersion = ++integrationRequestVersion.current;
    setIntegrationState(null);
    setIntegrationIssue(null);
    try {
      const value = await loadIntegrationSettings();
      if (integrationRequestVersion.current === requestVersion) setIntegrationState({ tenantId: sessionTenantId, value });
    } catch (error) {
      if (integrationRequestVersion.current === requestVersion) {
        setIntegrationIssue({ tenantId: sessionTenantId, disabled: error instanceof WorkApiError && error.code === "integration_settings_disabled" });
      }
    }
  }, [choosingCloud, loadIntegrationSettings, demoMode, session, sessionTenantId]);

  useFocusEffect(useCallback(() => {
    void retryIntegrationSettings();
    return () => { integrationRequestVersion.current += 1; };
  }, [retryIntegrationSettings]));

  const selectPdf = async () => {
    setIssue(""); setMessage("");
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true, multiple: false });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset) { setIssue("O seletor não retornou um arquivo."); return; }
      if (!asset.name.toLowerCase().endsWith(".pdf") || (asset.mimeType && asset.mimeType !== "application/pdf" && asset.mimeType !== "application/octet-stream")) {
        setIssue("Escolha um arquivo PDF."); return;
      }
      if (asset.size !== undefined && asset.size > maxDocumentBytes) {
        setIssue("O PDF precisa ter até 10 MB."); return;
      }
      setSelectedFile(asset);
      setSelectedDriveFile(null);
      setDisplayName(asset.name.replace(/\.pdf$/i, ""));
    } catch {
      setIssue("Não foi possível abrir os arquivos. Tente novamente.");
    }
  };

  const loadDriveFolder = async (folderId: string | null, pageToken: string | null = null, append = false) => {
    if (driveTenantId !== sessionTenantId) setDriveFolderStack([]);
    setDriveLoading(true); setIssue("");
    try {
      const result = await api.loadMicrosoftDriveFiles(folderId, pageToken);
      setDriveFiles((current) => append ? [...current, ...result.items] : result.items);
      setDrivePageToken(result.nextPageToken);
      setDriveOpened(true);
      if (sessionTenantId) setDriveTenantId(sessionTenantId);
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível abrir o OneDrive.");
    } finally { setDriveLoading(false); }
  };

  const importCloudFile = async () => {
    if (!selectedDriveFile || driveImportingId) return;
    const { provider, id, name } = selectedDriveFile;
    setDriveImportingId(id); setIssue(""); setMessage("");
    try {
      const item = await api.importCloudDriveFile(provider, id, documentLink, displayName);
      documentVersion.current += 1;
      setLoading(false);
      if (itemId) showAllDocuments();
      setDocuments(current => [{ ...item, contextLabel: documentLink.contextLabel }, ...current.filter(document => document.id !== item.id)]);
      setMessage(`“${name}” foi copiado para o cofre privado do escritório.`);
      resetDocumentDraft();
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível importar este PDF.");
    } finally { setDriveImportingId(null); }
  };

  const selectFromGoogleDrive = async () => {
    if (driveImportingId) return;
    setIssue(""); setMessage("");
    try {
      const pickerSession = await api.loadGooglePickerSession();
      await openGooglePdfPicker(pickerSession, (file) => {
        setSelectedDriveFile({ provider: "google_drive", id: file.id, name: file.name || "PDF do Google Drive" });
        setDisplayName(file.name?.replace(/\.pdf$/i, "") ?? "");
      });
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível abrir o Google Drive.");
    }
  };

  const visibleDriveFiles = useMemo(() => {
    const query = normalizeWorkspaceSearch(driveFilter);
    return driveTenantId === sessionTenantId
      ? driveFiles.filter((item) => !query || normalizeWorkspaceSearch(item.name).includes(query))
      : [];
  }, [driveFiles, driveFilter, driveTenantId, sessionTenantId]);
  const driveActive = driveOpened && driveTenantId === sessionTenantId;
  const hasDocumentDraft = Boolean(selectedFile || selectedDriveFile || displayName.trim() || documentLink.caseId || documentLink.matterId || documentLink.clientId || driveActive);
  const { pendingDocumentRef } = useWorkspaceSearchNavigation();
  const consumedDraft = useRef("");
  useFocusEffect(useCallback(() => {
    if (!draft || !sessionTenantId || loadedTenantKey !== sessionTenantId || consumedDraft.current === draft) return;
    consumedDraft.current = draft;
    const request = pendingDocumentRef.current;
    if (request?.key !== draft) {
      setIssue("O atalho expirou. Escolha o vínculo novamente ao adicionar o PDF.");
      return;
    }
    pendingDocumentRef.current = null;
    if (hasDocumentDraft) {
      setIssue("Há um PDF em preparação. Continue ou descarte o rascunho antes de usar outro atalho.");
      return;
    }
    setDocumentLink(request.link);
    setDocumentFormOpen(true);
    setMessage(""); setIssue("");
  }, [draft, sessionTenantId, loadedTenantKey, hasDocumentDraft, pendingDocumentRef]));
  const openDocumentForm = () => {
    setDocumentFormOpen(true);
    setIssue(""); setMessage("");
    setFormNavigationVersion((version) => version + 1);
  };
  const closeDocumentForm = () => { setDocumentFormOpen(false); setLinkPending(false); };

  const upload = async () => {
    if (!selectedFile || saving) return;
    setSaving(true); setIssue(""); setMessage("");
    try {
      const item = await api.uploadDocument(selectedFile, displayName, documentLink);
      documentVersion.current += 1;
      setLoading(false);
      if (itemId) showAllDocuments();
      setDocuments(current => [{ ...item, contextLabel: documentLink.contextLabel }, ...current.filter(document => document.id !== item.id)]);
      setMessage("PDF enviado e protegido no cofre do escritório.");
      resetDocumentDraft();
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível guardar este documento.");
    } finally { setSaving(false); }
  };

  const shareDocument = async (documentId: string, fileName: string) => {
    if (activeDocumentId) return;
    setActiveDocumentId(documentId); setIssue(""); setMessage("");
    let temporaryFile: File | null = null;
    try {
      const bytes = await api.downloadDocument(documentId);
      if (Platform.OS === "web") {
        const objectUrl = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
        const link = document.createElement("a");
        link.href = objectUrl; link.download = fileName; link.rel = "noopener";
        document.body.append(link); link.click(); link.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        setMessage("Download do PDF iniciado.");
      } else {
        temporaryFile = new File(Paths.cache, `marcia-${documentId}.pdf`);
        temporaryFile.create({ intermediates: true, overwrite: true });
        await temporaryFile.write(bytes);
        if (!(await Sharing.isAvailableAsync())) throw new Error("O compartilhamento de arquivos não está disponível neste dispositivo.");
        await Sharing.shareAsync(temporaryFile.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Compartilhar documento" });
        setMessage("Compartilhamento concluído. O arquivo temporário será removido do cache do app.");
      }
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível baixar ou compartilhar o PDF.");
    } finally {
      if (temporaryFile?.exists) temporaryFile.delete();
      setActiveDocumentId(null);
    }
  };

  const changeStatus = async (documentId: string, status: "ready" | "archived", expectedUpdatedAt: string) => {
    setActiveDocumentId(documentId); setIssue(""); setMessage("");
    try {
      const result = await api.setDocumentStatus(documentId, status, expectedUpdatedAt);
      documentVersion.current += 1;
      setLoading(false);
      setPendingArchiveId(null);
      setDocuments(current => current.flatMap(item => {
        if (item.id !== documentId || item.updatedAt > result.updatedAt) return [item];
        return !itemId && !includeArchived && result.status === "archived" ? [] : [{ ...item, ...result }];
      }));
      setMessage(status === "archived" ? "Documento arquivado. O histórico permanece acessível." : "Documento restaurado para a lista ativa.");
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível atualizar este documento.");
    } finally { setActiveDocumentId(null); }
  };

  const openSigningRecords = async (documentId: string) => {
    if (openSigningDocumentId === documentId) {
      setOpenSigningDocumentId(null);
      setSigningConsentAccepted(false);
      return;
    }
    setIssue(""); setMessage("");
    try {
      const records = await api.loadDocumentSigningRecords(documentId);
      setSigningRecords((current) => ({ ...current, [documentId]: records.items }));
      setSigningConfirmName("");
      setSigningConsentAccepted(false);
      setOpenSigningDocumentId(documentId);
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível carregar o registro deste documento.");
    }
  };

  const signDocumentElectronically = async (documentId: string) => {
    if (!signingConsentAccepted || signingDocumentId) return;
    setSigningDocumentId(documentId); setIssue(""); setMessage("");
    try {
      const item = await api.createDocumentSigningRecord(documentId, signingConfirmName);
      setSigningRecords((current) => ({ ...current, [documentId]: [item, ...(current[documentId] ?? [])] }));
      setSigningConsentAccepted(false);
      setMessage("Assinatura eletrônica registrada. O comprovante está vinculado ao hash do PDF.");
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível registrar a assinatura eletrônica.");
    } finally { setSigningDocumentId(null); }
  };

  const exportSigningReceipt = async (record: Awaited<ReturnType<typeof api.loadDocumentSigningRecords>>["items"][number], documentName: string) => {
    setIssue(""); setMessage("");
    let temporaryFile: File | null = null;
    try {
      const receiptFileName = `comprovante-assinatura-${record.id}.json`;
      const contents = JSON.stringify({
        type: "marcia.electronic-signature.receipt",
        exportVersion: 1,
        documentName,
        receipt: record,
        verification: {
          algorithm: "SHA-256",
          input: "UTF-8 do valor exato de receipt.canonicalPayload",
          expectedDigest: "receipt.receiptSha256",
          limitation: "A assinatura eletrônica simples do aplicativo não é ICP-Brasil/PAdES, assinatura criptográfica do signatário ou carimbo de tempo confiável. O destinatário pode exigir outro método.",
        },
      }, null, 2);
      if (Platform.OS === "web") {
        const objectUrl = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = objectUrl; link.download = receiptFileName; link.rel = "noopener";
        document.body.append(link); link.click(); link.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      } else {
        temporaryFile = new File(Paths.cache, receiptFileName);
        temporaryFile.create({ intermediates: true, overwrite: true });
        await temporaryFile.write(contents);
        if (!(await Sharing.isAvailableAsync())) throw new Error("O compartilhamento não está disponível neste dispositivo.");
        await Sharing.shareAsync(temporaryFile.uri, { mimeType: "application/json", UTI: "public.json", dialogTitle: "Compartilhar recibo" });
      }
      setMessage("Recibo exportado. Ele inclui dados da conta; compartilhe somente com quem deve receber.");
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível exportar o recibo.");
    } finally {
      if (temporaryFile?.exists) temporaryFile.delete();
    }
  };

  const documentContext = useMemo(() => {
    const clients = new Map(api.clients.map(item => [item.id, item.displayName]));
    const matters = new Map(api.matters.map(item => [item.id, item]));
    return (item: typeof documents[number]) => {
      if (item.contextLabel) return item.contextLabel;
      if (item.clientId) return clients.get(item.clientId) ?? "Cliente vinculado";
      if (item.matterId) {
        const matter = matters.get(item.matterId);
        return matter ? [matter.title, matter.client?.displayName].filter(Boolean).join(" · ") : "Assunto vinculado";
      }
      return null;
    };
  }, [api.clients, api.matters]);
  const casesById = useMemo(() => new Map(api.courtCases.map(item => [item.id, item])), [api.courtCases]);
  const documentNeedle = normalizeWorkspaceSearch(documentQuery);
  const visibleDocuments = useMemo(() => itemId ? documents.filter(doc => doc.id === itemId) : !documentNeedle ? documents : documents.filter(item => {
    const linked = item.caseId ? casesById.get(item.caseId) : null;
    return relationSearchKey(item.fileName, documentContext(item), linked?.label, linked?.courtName, linked?.caseNumber).includes(documentNeedle);
  }), [casesById, documentContext, documents, documentNeedle, itemId]);

  const documentSourceForm = <FormDrawer visible={documentFormOpen} title="Adicionar documento" testID="documents-source-form"
    waitStatus={saving || driveImportingId ? { title: "Guardando PDF…", detail: "Aguarde a confirmação." } : undefined}
    footer={issue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{issue}</Text> : undefined}
    closeLabel="Fechar formulário de documento" returnFocusRef={documentFormTrigger} onClose={closeDocumentForm}>
    <Card>
      <Text style={styles.eyebrow}>1 · ESCOLHA A ORIGEM</Text>
      <Text style={styles.small}>Escolha de onde vem o PDF. O app guarda uma cópia privada; o arquivo original continua na origem. Limite: 10 MB.</Text>
      <TourAnchor id="files.choose-pdf">
        <ActionButton label={selectedFile ? "Escolher outro PDF" : "Escolher PDF do dispositivo"} secondary
          onPress={() => void selectPdf()} disabled={saving || Boolean(driveImportingId) || Boolean(selectedDriveFile)} />
      </TourAnchor>
      {canImport && !selectedFile && !selectedDriveFile ? <ActionButton secondary icon="cloud-outline"
        label={showCloud ? "Fechar opções da nuvem" : "Importar do Google Drive ou OneDrive"}
        expanded={showCloud} onPress={() => setShowCloud(value => !value)} /> : null}
      {selectedFile ? <View style={styles.tight}>
        <Text style={styles.strong}>{selectedFile.name} · {selectedFile.size ? formatBytes(selectedFile.size) : "tamanho conferido no envio"}</Text>
        <AccessibleTextInput accessibilityLabel="Nome do documento" placeholder="Nome fácil de reconhecer" placeholderTextColor={colors.muted}
          value={displayName} onChangeText={setDisplayName} maxLength={175} style={styles.input} />
      </View> : null}
    </Card>

    {choosingCloud && !integrationsLoaded ? <Text accessibilityLiveRegion="polite" style={styles.small}>Verificando contas conectadas…</Text> : null}
    {choosingCloud && integrationSettings ? <>
    <Card>
      <Heading>Google Drive</Heading>
      <Text style={styles.small}>O Google Drive original não será alterado.</Text>
    {integrationSettings.googleDrive.refreshState === "uncertain" ? <Text accessibilityLiveRegion="polite" style={styles.small}>Reconecte esta conta em Configurações → Integrações.</Text>
        : integrationSettings?.googleDrive.refreshState === "pending" ? <View style={styles.tight}><Text style={styles.small}>Atualização da conexão em andamento.</Text><ActionButton label="Atualizar status do Google Drive" secondary onPress={() => void retryIntegrationSettings()} /></View>
        : integrationSettings?.googleDrive.connectionStatus === "connected" ? Platform.OS === "web"
          ? <ActionButton label="Escolher PDF no Google Drive" onPress={() => void selectFromGoogleDrive()} disabled={Boolean(selectedFile) || Boolean(selectedDriveFile) || Boolean(driveImportingId)} />
          : <Text style={styles.small}>No celular, use “Escolher PDF do dispositivo”: se o Google Drive estiver disponível no seletor de arquivos do aparelho, você pode escolher o PDF por lá.</Text>
        : <Text style={styles.small}>Google Drive desconectado.</Text>}
    </Card>

    <Card>
      <Heading>Microsoft OneDrive</Heading>
      <Text style={styles.small}>Apenas leitura: a importação cria uma cópia privada do PDF.</Text>
    {integrationSettings.microsoftGraph.refreshState === "uncertain" ? <Text accessibilityLiveRegion="polite" style={styles.small}>Reconecte esta conta em Configurações → Integrações.</Text>
        : integrationSettings?.microsoftGraph.refreshState === "pending" ? <View style={styles.tight}><Text style={styles.small}>Atualização da conexão em andamento.</Text><ActionButton label="Atualizar status do OneDrive" secondary onPress={() => void retryIntegrationSettings()} /></View>
        : integrationSettings?.microsoftGraph.connectionStatus === "connected" ? <>
          <ActionButton label={driveLoading ? "Abrindo OneDrive…" : driveActive ? "Atualizar arquivos do OneDrive" : "Abrir arquivos do OneDrive"}
            secondary onPress={() => void loadDriveFolder(driveActive ? driveFolderStack.at(-1)?.id ?? null : null)}
            disabled={driveLoading || Boolean(driveImportingId) || Boolean(selectedFile)} />
          {driveActive ? <View style={styles.tight}>
            {driveFolderStack.length > 0 ? <ActionButton label={`Voltar para ${driveFolderStack.length > 1 ? driveFolderStack.at(-2)!.name : "Meus arquivos"}`} secondary onPress={() => {
              const parent = driveFolderStack.slice(0, -1);
              setDriveFolderStack(parent);
              void loadDriveFolder(parent.at(-1)?.id ?? null);
            }} disabled={driveLoading} /> : null}
            <AccessibleTextInput accessibilityLabel="Filtrar PDFs e pastas nesta tela do OneDrive" placeholder="Filtrar esta pasta" placeholderTextColor={colors.muted}
              value={driveFilter} onChangeText={setDriveFilter} maxLength={100} style={styles.input} />
            {visibleDriveFiles.map((item) => item.folder
              ? <ActionButton key={item.id} label={`Abrir pasta: ${item.name}`} secondary onPress={() => {
                setDriveFolderStack((current) => [...current, { id: item.id, name: item.name }]);
                setDriveFilter("");
                void loadDriveFolder(item.id);
              }} disabled={driveLoading || Boolean(driveImportingId)} />
              : <View key={item.id} style={styles.tight}>
                <Text style={styles.strong}>{item.name}{item.size !== null ? ` · ${formatBytes(item.size)}` : ""}</Text>
                <ActionButton label={`Selecionar PDF: ${item.name}`} secondary
                  onPress={() => {
                    setSelectedDriveFile({ provider: "microsoft_graph", id: item.id, name: item.name });
                    setDisplayName(item.name.replace(/\.pdf$/i, ""));
                  }}
                  disabled={driveLoading || Boolean(driveImportingId) || Boolean(selectedFile)} />
              </View>)}
            {visibleDriveFiles.length === 0 ? <Text style={styles.small}>Nenhum PDF ou pasta nesta lista corresponde ao filtro.</Text> : null}
            {drivePageToken ? <ActionButton label={driveLoading ? "Carregando…" : "Carregar mais arquivos"} secondary
              onPress={() => void loadDriveFolder(driveFolderStack.at(-1)?.id ?? null, drivePageToken, true)} disabled={driveLoading} /> : null}
          </View> : null}
        </> : <Text style={styles.small}>OneDrive desconectado.</Text>}
    </Card>

    {integrationSettings.googleDrive.connectionStatus !== "connected" || integrationSettings.microsoftGraph.connectionStatus !== "connected"
      ? <Text style={styles.small}>Conecte as contas em Configurações → Integrações.</Text> : null}
    </> : null}
    {choosingCloud && integrationLoadFailed ? <Card testID="documents-integration-issue">
      {integrationIssue?.disabled ? <Text accessibilityLiveRegion="polite" style={styles.small}>A importação da nuvem está desativada. Você pode escolher um PDF do dispositivo.</Text> : <>
        <Text accessibilityLiveRegion="assertive" style={styles.small}>Não foi possível verificar o estado das conexões. Tente novamente antes de usar Google Drive ou OneDrive.</Text>
        <ActionButton label="Tentar verificar conexões" secondary onPress={() => void retryIntegrationSettings()} />
      </>}
    </Card> : null}

    {selectedDriveFile ? <Card testID="selected-cloud-document">
      <Heading>PDF selecionado</Heading>
      <Text style={styles.eyebrow}>{selectedDriveFile.provider === "google_drive" ? "GOOGLE DRIVE" : "MICROSOFT ONEDRIVE"}</Text>
      <Text style={styles.strong}>{selectedDriveFile.name}</Text>
      <AccessibleTextInput accessibilityLabel="Nome do documento" placeholder="Nome fácil de reconhecer" placeholderTextColor={colors.muted}
        value={displayName} onChangeText={setDisplayName} maxLength={175} style={styles.input} />
      <Text style={styles.small}>Confira o arquivo e o vínculo antes de guardar a cópia.</Text>
    </Card> : null}

    {selectedFile || selectedDriveFile || documentLink.caseId || documentLink.clientId || documentLink.matterId ? <Card>
      <AgendaContextPicker entry="documento" value={documentLink} onPending={setLinkPending}
        disabled={saving || Boolean(driveImportingId)} onChange={setDocumentLink} />
      {!selectedFile && !selectedDriveFile ? <ActionButton secondary label="Descartar rascunho do documento" onPress={resetDocumentDraft} /> : null}
      {linkPending ? <Text style={styles.small}>Escolha um resultado ou limpe a busca antes de guardar.</Text> : null}
      {selectedFile ? <View style={styles.tight}>
        <ActionButton label={saving ? "Enviando PDF…" : "Guardar documento"} onPress={() => void upload()} disabled={saving || linkPending} />
        <ActionButton label="Cancelar seleção do PDF" secondary onPress={() => { setSelectedFile(null); setDisplayName(""); clearDocumentLink(); }} disabled={saving} />
      </View> : null}
      {selectedDriveFile ? <View style={styles.tight}>
        <ActionButton label={driveImportingId ? "Importando PDF…" : "Importar PDF para o cofre"} onPress={() => void importCloudFile()} disabled={Boolean(driveImportingId) || linkPending} />
        <ActionButton label="Cancelar seleção do arquivo do Drive" secondary onPress={() => { setSelectedDriveFile(null); setDisplayName(""); clearDocumentLink(); }} disabled={Boolean(driveImportingId)} />
      </View> : null}
    </Card> : null}
  </FormDrawer>;

  if (demoMode) return <Screen eyebrow="Cofre" title="Arquivos" subtitle="Arquivos do escritório, organizados com segurança." tourScreenId="files">
    <Card><Heading>Entre para guardar documentos</Heading><Text style={styles.text}>A demonstração não envia, armazena nem compartilha arquivos. Entre na conta do escritório para usar o cofre privado.</Text></Card>
  </Screen>;

  return <Screen eyebrow="Cofre" title="Arquivos" subtitle="Encontre seus PDFs pelo nome, cliente, assunto ou processo." tourScreenId="files"
    scrollToTop={formNavigationVersion}
    headerAction={<TourAnchor id="files.add-document"><ActionButton ref={documentFormTrigger}
      label={documentFormOpen ? "Fechar formulário de documento" : hasDocumentDraft ? "Continuar adição de documento" : "Adicionar documento"}
      accessibilityHint={documentFormOpen ? "Fecha as opções e mantém o rascunho para continuar depois." : "Abre as opções para escolher um PDF do aparelho ou de uma conta conectada."}
      secondary={documentFormOpen} disabled={saving || Boolean(driveImportingId)}
      onPress={() => documentFormOpen ? closeDocumentForm() : openDocumentForm()} /></TourAnchor>}>
    {!documentFormOpen && (issue || (api.issue && !api.sessionInfo)) ? <Card testID="documents-issue"><Heading>Não foi possível concluir</Heading><Text accessibilityLiveRegion="assertive" style={styles.error}>{issue || api.issue}</Text><ActionButton label="Tentar novamente" secondary onPress={() => issue ? void load() : void api.refresh()} /></Card> : null}
    {message ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{message}</Text> : null}
    {documentSourceForm}
    <Card>
      <View style={[documentStyles.toolbar, width < 640 && documentStyles.toolbarCompact]}>
        <View style={[styles.flexible, width < 640 && documentStyles.toolbarTitleCompact]}>
          <Heading compact>Arquivos do escritório</Heading>
          {itemId ? <Text style={styles.small}>{origin === "record" ? "Arquivo selecionado na ficha" : "Arquivo selecionado em Hoje"}</Text> : !loading && !issue && !api.issue && api.sessionInfo ? <Text style={styles.small}>{documents.length} {documents.length === 1 ? "arquivo" : "arquivos"} {includeArchived ? "na lista" : "ativos"}</Text> : null}
        </View>
        <View style={[documentStyles.toolbarActions, width < 640 && documentStyles.toolbarActionsCompact]}>
          {itemId ? <ActionButton compact secondary label="Ver todos os arquivos" onPress={showAllDocuments} />
            : <ActionButton compact label={includeArchived ? "Ocultar documentos arquivados" : "Mostrar documentos arquivados"} secondary disabled={loading || !!activeDocumentId || saving || !!driveImportingId} onPress={() => setIncludeArchived((value) => !value)} />}
          <ActionButton compact icon="refresh-outline" label="Atualizar" accessibilityLabel="Atualizar lista de documentos" secondary onPress={() => void load()} disabled={loading} />
        </View>
      </View>
      {(loading || (api.loading && !api.sessionInfo)) && documents.length > 0 ? <Text accessibilityLiveRegion="polite" style={styles.small}>Atualizando documentos…</Text> : null}
      {(loading || (api.loading && !api.sessionInfo)) && documents.length === 0 ? <SkeletonGroup testID="documents-first-load-skeleton" label="Carregando documentos do escritório">
        {[0, 1].map((item) => <View key={item} style={documentStyles.documentCard}>
          <Skeleton width="44%" height={16} /><Skeleton width="72%" height={22} /><SkeletonLines count={1} />
          <View style={{ flexDirection: "row", gap: space.xs }}><Skeleton width="46%" height={44} radius="card" /><Skeleton width="46%" height={44} radius="card" /></View>
        </View>)}
      </SkeletonGroup> : null}
      {!loading && !(api.loading && !api.sessionInfo) && !issue && !api.issue && documents.length === 0 ? <View style={styles.tight}>
        <Heading>Nenhum documento nesta lista</Heading>
        <Text style={styles.text}>{itemId ? "Este arquivo não está disponível." : includeArchived ? "Ainda não há documentos disponíveis." : "Seus PDFs aparecerão aqui. Use Adicionar documento para guardar um arquivo do aparelho ou de uma conta conectada."}</Text>
      </View> : null}
    </Card>
    {!itemId && documents.length > 0 ? <BrowseToolbar label="Buscar arquivos" clearLabel="Limpar busca de arquivos"
      query={documentQuery} onQueryChange={setDocumentQuery} placeholder="Buscar por arquivo, cliente, assunto ou processo" /> : null}
    {!itemId && documentNeedle && documents.length > 0 && !visibleDocuments.length ? <Text style={styles.small}>Nenhum arquivo encontrado nesta lista.</Text> : null}
    <View style={showDocumentGrid ? documentStyles.grid : styles.stack}>
    {visibleDocuments.map((item) => {
      const linkedCase = item.caseId ? casesById.get(item.caseId) : null;
      const context = documentContext(item) ?? linkedCase?.label ?? linkedCase?.courtName;
      const currentUserId = typeof api.sessionInfo?.user.id === "string" ? api.sessionInfo.user.id : null;
      const ownSigningRecord = currentUserId !== null && (signingRecords[item.id] ?? []).some((record) => record.signerUserId === currentUserId);
      return <Card key={item.id} style={[documentStyles.documentCard, showDocumentGrid && documentStyles.gridCard]}>
        <View style={documentStyles.fileHeading}>
          <View style={documentStyles.fileIcon}><Ionicons accessible={false} name="document-text-outline" size={23} color={colors.wine} /></View>
          <View style={styles.flexible}>
            <Text style={styles.badge}>{item.status === "archived" ? "Arquivado" : "Disponível"} · {formatBytes(item.byteSize)}</Text>
            <Heading compact>{item.fileName}</Heading>
          </View>
        </View>
        <Text style={styles.small}>Adicionado em {new Date(item.createdAt).toLocaleDateString("pt-BR")}{context ? ` · ${context}` : item.caseId ? " · Processo fora da lista atual" : " · Sem vínculo"}</Text>
        <View style={documentStyles.actions}>
          <View style={documentStyles.actionItem}><ActionButton compact icon="download-outline" label={activeDocumentId === item.id ? "Preparando documento…" : "Baixar / compartilhar"} accessibilityLabel={`Baixar / compartilhar documento: ${item.fileName}`} onPress={() => void shareDocument(item.id, item.fileName)} disabled={Boolean(activeDocumentId)} /></View>
          <View style={documentStyles.actionItem}><ActionButton compact secondary icon="create-outline" label={openSigningDocumentId === item.id ? "Fechar assinaturas" : item.status === "ready" ? "Assinar eletronicamente" : "Ver assinaturas"}
          accessibilityLabel={`${openSigningDocumentId === item.id ? "Fechar assinaturas" : item.status === "ready" ? "Assinar eletronicamente" : "Ver assinaturas"}: ${item.fileName}`}
          onPress={() => void openSigningRecords(item.id)} disabled={Boolean(signingDocumentId)} /></View>
        </View>
        {openSigningDocumentId === item.id ? <View style={styles.tight}>
          <Heading>Assinatura eletrônica simples</Heading>
          <Text style={styles.small}>A assinatura usa sua conta autenticada, nome confirmado, consentimento e hash desta versão do PDF. O original fica intacto. Não é assinatura ICP-Brasil/PAdES nem substitui uma exigência do tribunal; confirme se o destinatário aceita este método.</Text>
          {(signingRecords[item.id] ?? []).map((record) => <View key={record.id} style={styles.tight}>
            <Text style={styles.strong}>Assinatura de {record.signerName} ({record.signerEmail}) · {new Date(record.consentedAt).toLocaleString("pt-BR")}</Text>
            <Text style={styles.small}>Nome confirmado: {record.confirmedName}</Text>
            <Text style={styles.small}>Consentimento ({record.consentVersion}): {record.consentText}</Text>
            <Text style={styles.small}>Arquivo (SHA-256): {record.documentSha256}</Text>
            <Text selectable style={styles.small}>Comprovante (SHA-256): {record.receiptSha256}</Text>
            <ActionButton label="Baixar / compartilhar comprovante" accessibilityLabel={`Baixar / compartilhar comprovante: ${item.fileName}`} secondary onPress={() => void exportSigningReceipt(record, item.fileName)} />
          </View>)}
          {(signingRecords[item.id] ?? []).length === 0 ? <Text style={styles.small}>Nenhuma assinatura foi registrada para este arquivo.</Text> : null}
          {item.status === "ready" && !ownSigningRecord ? <View style={styles.tight}>
            <Text style={styles.small}>{DocumentConsentText}</Text>
            <Text style={styles.small}>Para confirmar, digite o nome do perfil autenticado: {signerProfileName || "nome não disponível"}.</Text>
            <AccessibleTextInput accessibilityLabel="Digite seu nome como aparece na conta do escritório" placeholder="Seu nome completo" placeholderTextColor={colors.muted}
              value={signingConfirmName} onChangeText={setSigningConfirmName} maxLength={120} style={styles.input} />
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: signingConsentAccepted }} onPress={() => setSigningConsentAccepted((checked) => !checked)}
              style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Text style={styles.strong}>{signingConsentAccepted ? "☑" : "☐"}</Text>
              <Text style={styles.small}>Li a declaração e quero assinar esta versão do PDF eletronicamente.</Text>
            </Pressable>
            <ActionButton label={signingDocumentId === item.id ? "Assinando…" : "Confirmar assinatura"}
              onPress={() => void signDocumentElectronically(item.id)} disabled={!signingConsentAccepted || !signingConfirmName.trim() || Boolean(signingDocumentId)} />
          </View> : item.status === "ready"
            ? <Text style={styles.small}>Sua assinatura para esta versão do PDF já está registrada.</Text>
            : <Text style={styles.small}>O documento está arquivado. As assinaturas existentes continuam disponíveis, mas não é possível criar outra.</Text>}
        </View> : null}
        {item.status === "ready" ? <>
          <ActionButton compact label={`Arquivar documento: ${item.fileName}`} icon="archive-outline" secondary onPress={() => setPendingArchiveId(item.id)} disabled={Boolean(activeDocumentId)} />
          {pendingArchiveId === item.id ? <View style={styles.tight}>
            <Text style={styles.small}>O arquivo continuará guardado e poderá ser restaurado. Confirma o arquivamento?</Text>
            <ActionButton label="Confirmar arquivamento" onPress={() => void changeStatus(item.id, "archived", item.updatedAt)} disabled={activeDocumentId === item.id} />
            <ActionButton label="Cancelar arquivamento" secondary onPress={() => setPendingArchiveId(null)} />
          </View> : null}
        </> : <ActionButton compact label={`Restaurar documento: ${item.fileName}`} icon="refresh-outline" secondary onPress={() => void changeStatus(item.id, "ready", item.updatedAt)} disabled={Boolean(activeDocumentId)} />}
      </Card>;
    })}
    </View>
    {!itemId && cursor ? <ActionButton label={loading ? "Carregando arquivos…" : documentNeedle ? "Buscar nos próximos arquivos" : "Carregar mais arquivos"}
      secondary disabled={loading || !!activeDocumentId || saving || !!driveImportingId} onPress={() => void load(cursor)} /> : null}
  </Screen>;
}

const documentStyles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", alignItems: "stretch", gap: space.md },
  documentCard: { gap: space.sm },
  gridCard: { flexBasis: "47%", flexGrow: 1, minWidth: 320, maxWidth: "100%" },
  toolbar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.xs },
  toolbarCompact: { flexDirection: "column", alignItems: "stretch" },
  toolbarTitleCompact: { width: "100%" },
  toolbarActions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.xs },
  toolbarActionsCompact: { width: "100%", justifyContent: "flex-start" },
  fileHeading: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  fileIcon: { width: 44, height: 44, borderRadius: radii.button, backgroundColor: colors.wineWash, alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  actionItem: { flexGrow: 1, flexBasis: 210, minWidth: 160 },
});
