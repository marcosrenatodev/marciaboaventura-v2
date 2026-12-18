import { PermanentDeleteAction } from "@/components/PermanentDeleteAction";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions, type TextInputInstance, type ViewInstance } from "react-native";
import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { BrowseToolbar } from "@/components/BrowseToolbar";
import { FormDrawer } from "@/components/FormDrawer";
import { SkeletonGroup, SkeletonLines } from "@/components/Skeleton";
import { ActionButton, Card, Heading } from "@/components/Ui";
import { normalizeWorkspaceSearch, relationSearchKey } from "@/search";
import { colors, radii, space, styles } from "@/theme";
import { useWorkspaceSearchNavigation } from "@/WorkspaceSearchNavigation";
import type { ClientItem, useWorkData } from "@/work-api";

type WorkData = ReturnType<typeof useWorkData>;

export function ClientAvatar({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const initials = [words[0], words.length > 1 ? words.at(-1) : ""].map(word => Array.from(word ?? "")[0] ?? "").join("");
  return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={directoryStyles.avatar}>
    <Text style={directoryStyles.initials}>{initials.toLocaleUpperCase("pt-BR")}</Text>
  </View>;
}

export function ClientDirectoryRow({ client, summary, onOpen }: {
  client: Pick<ClientItem, "displayName"> & Partial<Pick<ClientItem, "email" | "phone" | "status">>;
  summary?: string;
  onOpen: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const contact = [client.phone, client.email].filter(Boolean).join(" · ");
  return <Card style={directoryStyles.listCard}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Abrir ficha de ${client.displayName}`}
      accessibilityHint={[contact, summary, client.status === "archived" && "Arquivado"].filter(Boolean).join(" · ") || undefined}
      onPress={onOpen} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => [directoryStyles.rowLink, focused && styles.focused, pressed && styles.pressed]}>
      <ClientAvatar name={client.displayName} />
      <View style={[styles.flexible, directoryStyles.rowContent]}>
        <Text style={styles.strong}>{client.displayName}</Text>
        {contact ? <Text style={styles.small}>{contact}</Text> : null}
        {summary ? <Text style={directoryStyles.metadata}>{summary}</Text> : null}
      </View>
      <Ionicons accessible={false} name="chevron-forward" size={20} color={colors.wine} />
    </Pressable>
  </Card>;
}

function ClientRowAction({ label, icon, onPress, disabled }: {
  label: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void; disabled?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} accessibilityState={{ disabled }}
    onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({ pressed }) => [directoryStyles.iconAction, focused && styles.focused, pressed && styles.pressed]}>
    <Ionicons accessible={false} name={icon} size={20} color={colors.wine} />
  </Pressable>;
}

export function ClientDirectory({
  visible, api, query, onQueryChange, statusFilter, onStatusFilterChange, results, extraCount, remoteWaiting,
  filters, renderSummary, directory,
}: {
  results: React.ReactNode; extraCount: number; remoteWaiting: boolean;
  visible: boolean; api: WorkData; query: string; onQueryChange: (value: string) => void;
  statusFilter: "active" | "archived"; onStatusFilterChange: (status: "active" | "archived") => void;
  filters: ReactNode;
  renderSummary?: (client: ClientItem) => ReactNode;
  directory?: {
    selected?: ClientItem;
    reviewing: boolean;
    onOpen: (id: string) => void;
    onBack: () => void;
    summarize: (id: string) => string;
    overview: ReactNode;
  };
}) {
  const { width } = useWindowDimensions();
  const compactCollection = width < 480;
  const router = useRouter();
  const { expanded, setExpanded } = useWorkspaceSearchNavigation();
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
    && relationSearchKey(client.displayName, client.email, client.phone, client.phone?.replace(/\D/g, "")).includes(normalizedQuery));
  const hasDraft = Boolean(editingId || name.trim() || email.trim() || phone.trim());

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
    void operation.then((created) => {
      resetForm();
      setFormOpen(false);
      setMessage(editingId ? "Alterações do cliente salvas." : "Cliente cadastrado.");
      if (created && directory) directory.onOpen(created.id);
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

  const editClient = (client: ClientItem) => {
    if (editingId !== client.id && hasDraft) {
      setMessage("Há um rascunho de cliente. Continue ou descarte-o antes de editar outro.");
      return;
    }
    if (editingId !== client.id) {
      setEditingId(client.id);
      setEditingVersion(client.updatedAt);
      setName(client.displayName);
      setEmail(client.email ?? "");
      setPhone(client.phone ?? "");
    }
    setIssue(""); setMessage(""); setConfirmDiscard(false); setFormOpen(true);
  };
  const openForm = () => {
    setFormOpen(open => !open);
    setConfirmDiscard(false);
    setIssue("");
  };
  const archiveAction = (client: ClientItem) => client.status === "archived"
    ? <ClientRowAction icon="refresh-outline" label={`Reativar cliente: ${client.displayName}`} disabled={saving} onPress={() => changeStatus(client, "active")} />
    : <ClientRowAction icon="archive-outline" label={`Arquivar cliente: ${client.displayName}`} disabled={saving}
      onPress={() => { setPendingArchive(client.id); setIssue(""); setMessage(""); }} />;
  const archiveConfirmation = (client: ClientItem) => pendingArchive === client.id ? <View style={styles.tight}>
    <Text style={styles.small}>O cadastro ficará arquivado. Os vínculos existentes serão mantidos.</Text>
    <ActionButton label={`Confirmar arquivamento do cliente: ${client.displayName}`} disabled={saving} onPress={() => changeStatus(client, "archived")} />
    <ActionButton label="Cancelar arquivamento do cliente" secondary disabled={saving} onPress={() => setPendingArchive(null)} />
  </View> : null;
  const deleteAction = (client: ClientItem) => client.status === "archived" && api.sessionInfo?.tenant.role === "owner"
    ? <PermanentDeleteAction kind="cliente" name={client.displayName} version={client.updatedAt}
      remove={(version) => api.permanentlyDeleteRecord("clients", client.id, version)}
      onDeleted={() => { directory?.onBack(); setMessage("Cliente excluído definitivamente."); }} />
    : null;
  const newClientButton = <ActionButton ref={formTrigger} icon={directory ? "person-add-outline" : undefined}
    label={editingId ? "Continuar edição do cliente" : hasDraft ? "Continuar cadastro do cliente" : "Novo cliente"}
    disabled={saving || !api.sessionInfo} onPress={openForm} />;
  const clientFooter = confirmDiscard ? <View style={styles.actionRow}>
    <ActionButton label="Continuar preenchendo cliente" secondary disabled={saving} onPress={() => setConfirmDiscard(false)} />
    <ActionButton label={editingId ? "Descartar alterações do cliente" : "Descartar cadastro do cliente"} disabled={saving}
      onPress={() => { resetForm(); setFormOpen(false); }} />
  </View> : <View style={styles.actionRow}>
    <ActionButton label="Cancelar" secondary disabled={saving} onPress={() => setConfirmDiscard(true)} />
    <ActionButton label={saving ? "Salvando…" : editingId ? "Salvar alterações do cliente" : "Cadastrar cliente"} disabled={saving} onPress={saveClient} />
  </View>;
  return <>
    {directory?.reviewing ? <View style={directoryStyles.toolbar}>
      <ActionButton label="Voltar para clientes" icon="arrow-back-outline" secondary compact onPress={() => {
        setPendingArchive(null); setIssue(""); setMessage(""); directory.onBack();
      }} />
      {directory.selected ? <View style={styles.actionRow}>
        {hasDraft ? newClientButton : directory.selected.status === "active"
          ? <ActionButton label="Editar cliente" icon="create-outline" secondary compact onPress={() => editClient(directory.selected!)} /> : null}
        {archiveAction(directory.selected)}
      </View> : null}
    </View> : <View style={directoryStyles.toolbar}>
      <Text style={styles.small}>{api.sessionInfo ? `${filteredClients.length + extraCount} ${filteredClients.length + extraCount === 1 ? "cliente" : "clientes"}` : ""}</Text>
      {newClientButton}
    </View>}
    <FormDrawer size="compact" visible={visible && formOpen} title={editingId ? "Editar cliente" : "Novo cliente"} testID="client-dialog" closeLabel="Fechar formulário de cliente"
      initialFocusRef={nameInput}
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
    {message ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{message}</Text> : null}
    {issue && !formOpen ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{issue}</Text> : null}
    {directory?.reviewing ? <>
      {directory.selected ? <>{archiveConfirmation(directory.selected)}{deleteAction(directory.selected)}</> : null}
      {directory.overview}
    </> : <>
      <BrowseToolbar label="Buscar clientes por nome, e-mail ou telefone" query={query} onQueryChange={onQueryChange}
        placeholder="Buscar por nome, e-mail ou telefone" clearLabel="Limpar busca de clientes">
        {filters}
      </BrowseToolbar>
      {api.loading ? <SkeletonGroup label="Carregando clientes do escritório">
        <SkeletonLines count={3} />
      </SkeletonGroup> : null}
      {api.issue ? <Card><Heading>Não foi possível carregar</Heading>
        <Text accessibilityLiveRegion="assertive" style={styles.text}>{api.issue}</Text>
        <ActionButton label="Tentar novamente" secondary onPress={() => void api.refresh()} />
      </Card> : null}
      {api.sessionInfo && !api.loading && !api.issue && !remoteWaiting && filteredClients.length + extraCount === 0 ? <Card>
        <Heading>{query ? "Nenhum cliente encontrado" : statusFilter === "archived" ? "Nenhum cliente arquivado" : "Nenhum cliente ativo"}</Heading>
        <Text style={styles.text}>{query ? "Experimente outro nome ou contato." : statusFilter === "archived" ? "Os clientes arquivados aparecerão aqui." : "Use Novo cliente para cadastrar um contato."}</Text>
      </Card> : null}
      {api.sessionInfo && filteredClients.map((client) => directory
        ? <ClientDirectoryRow key={client.id} client={client} summary={directory.summarize(client.id)}
            onOpen={() => directory.onOpen(client.id)} />
        : <Card key={client.id} style={directoryStyles.listCard}>
          <View style={[directoryStyles.row, compactCollection && directoryStyles.wrap]}>
            <ClientAvatar name={client.displayName} />
            <Pressable style={[styles.flexible, directoryStyles.summary]} accessibilityRole="button"
              accessibilityLabel={`Resumo do cliente: ${client.displayName}`} accessibilityState={{ expanded: expanded === client.id }}
              onPress={() => setExpanded(expanded === client.id ? null : client.id)}>
              <Text style={styles.strong}>{client.displayName}</Text>
              {client.email ? <Text style={styles.small}>{client.email}</Text> : null}
              {client.phone ? <Text style={styles.small}>{client.phone}</Text> : null}
              <Text style={styles.small}>{expanded === client.id ? "Fechar resumo" : "Ver resumo"}</Text>
            </Pressable>
            <View style={[styles.actionRow, compactCollection && directoryStyles.actionsMobile]}>
              {api.canManageFinance ? <ClientRowAction icon="cash-outline" label={`Ver financeiro: ${client.displayName}`}
                onPress={() => router.push({ pathname: "/financeiro", params: { clientId: client.id } })} /> : null}
              {client.status === "active" ? <ClientRowAction icon="create-outline" label={`Editar cliente: ${client.displayName}`}
                onPress={() => editClient(client)} /> : null}
              {archiveAction(client)}
            </View>
          </View>
          {expanded === client.id ? renderSummary?.(client) : null}
          {archiveConfirmation(client)}
          {deleteAction(client)}
        </Card>)}
      {results}
    </>}
  </>;
}

const directoryStyles = StyleSheet.create({
  toolbar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  listCard: { padding: space.xs },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  rowLink: { flexDirection: "row", alignItems: "center", minHeight: 64, padding: space.sm, gap: space.sm, borderRadius: radii.button, borderWidth: 2, borderColor: "transparent" },
  rowContent: { minWidth: 0, gap: space.xxs },
  avatar: { width: 44, height: 44, borderRadius: radii.card, alignItems: "center", justifyContent: "center", backgroundColor: colors.wineWash },
  initials: { ...styles.strong, color: colors.wine },
  metadata: { ...styles.small, color: colors.wine },
  summary: { minHeight: 48, justifyContent: "center", paddingVertical: space.xs },
  wrap: { flexWrap: "wrap" },
  actionsMobile: { width: "100%", justifyContent: "flex-end" },
  iconAction: { width: 48, height: 48, borderRadius: radii.button, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "transparent" },
});
