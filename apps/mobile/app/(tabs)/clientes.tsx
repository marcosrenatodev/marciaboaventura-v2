import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useAuth } from "@/auth";
import { BrowseToolbar } from "@/components/BrowseToolbar";
import { ClientAvatar, ClientDirectory, ClientDirectoryRow } from "@/components/ClientDirectory";
import { RecordDocuments } from "@/components/RecordDocuments";
import { SkeletonGroup, SkeletonLines } from "@/components/Skeleton";
import { ActionButton, Card, Heading, Screen } from "@/components/Ui";
import { normalizeWorkspaceSearch, relationSearchKey } from "@/search";
import { colors, desktopWidth, headingFont, radii, space, styles } from "@/theme";
import { useOfficeSearch } from "@/use-office-search";
import { useStartAppointment, useStartDocument, useStartTask, useWorkspaceSearchNavigation } from "@/WorkspaceSearchNavigation";
import { useWorkData, type ClientOverview, type ClientOverviewSection } from "@/work-api";
import { isoDateToInput } from "@/zoned-time";

const demoClients = [
  { id: "demo-ipe", displayName: "Oficina Ipê", email: "oficina.ipe@example.com", matters: ["Revisão de contrato"], task: "Conferir a minuta", next: "Conversa sobre a minuta" },
  { id: "demo-horizonte", displayName: "Instituto Horizonte", email: "instituto.horizonte@example.com", matters: ["Organização de documentos", "Revisão de estatuto"], task: "Separar documentos da reunião", next: "Reunião de acompanhamento" },
  { id: "demo-aurora", displayName: "Editora Aurora", email: "editora.aurora@example.com", matters: [], task: "", next: "" },
];

const dateAndTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const quantity = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const displayDate = (date: string) => date.length === 10 ? isoDateToInput(date) : dateAndTime.format(new Date(date));

export default function ClientsScreen() {
  const { demoMode } = useAuth();
  return demoMode ? <ClientDemonstration /> : <ConnectedClients />;
}

function ConnectedClients() {
  const api = useWorkData();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { searchQueries, setSearchQuery, collectionStatus, setCollectionStatus } = useWorkspaceSearchNavigation();
  const query = searchQueries.clients;
  const status = collectionStatus.clients;
  const tenant = api.sessionInfo?.tenant.id;
  const identity = api.sessionInfo?.user.id;
  const [retry, setRetry] = useState(0);
  const key = id && tenant && identity ? JSON.stringify([tenant, identity, id, retry]) : "";
  const { loadClientOverview } = api;
  const [loadingState, setLoadingState] = useState<{ key: string; overview?: ClientOverview; failed?: boolean }>();
  const result = loadingState?.key === key ? loadingState : undefined;
  const overview = result?.overview;
  const client = id && tenant ? api.clients.find(item => item.id === id) ?? overview?.client : undefined;
  const remote = useOfficeSearch(!id && api.clients.length >= 100 ? query : "", "find", status === "archived", "client");
  const needle = normalizeWorkspaceSearch(query);
  const shownClients = new Set(api.clients.filter(item => item.status === status
    && relationSearchKey(item.displayName, item.email, item.phone, item.phone?.replace(/\D/g, "")).includes(needle)).map(item => item.id));
  const extras = remote.items.filter(item => !shownClients.has(item.id));
  const indicators = useClientIndicators(api);

  useFocusEffect(useCallback(() => {
    if (!id || !key) return;
    let current = true;
    void loadClientOverview(id).then(
      record => { if (current) setLoadingState({ key, overview: record }); },
      () => { if (current) setLoadingState({ key, failed: true }); },
    );
    return () => { current = false; };
  }, [id, key, loadClientOverview]));

  const open = (clientId: string) => router.push({ pathname: "/clientes", params: { id: clientId } });
  const close = () => router.setParams({ id: undefined });
  const setStatus = (value: "active" | "archived") => setCollectionStatus(previous => ({ ...previous, clients: value }));

  return <Screen title={id ? client?.displayName ?? "Ficha do cliente" : "Clientes"}
    subtitle={!id ? "Encontre um contato e acompanhe o trabalho do escritório." : undefined}
    scrollToTop={id ? 1 : 2}>
    <ClientDirectory key={JSON.stringify([tenant, identity])} visible api={api} query={query} onQueryChange={value => setSearchQuery("clients", value)}
      statusFilter={status} onStatusFilterChange={setStatus} remoteWaiting={remote.pending || remote.failed}
      extraCount={extras.length} filters={<View style={styles.actionRow}>
        <ActionButton compact label="Ativos" secondary={status !== "active"} selected={status === "active"} onPress={() => setStatus("active")} />
        <ActionButton compact label="Arquivados" secondary={status !== "archived"} selected={status === "archived"} onPress={() => setStatus("archived")} />
      </View>}
      results={<>
        {extras.map(item => <ClientDirectoryRow key={item.id} client={{ displayName: item.title }} summary={item.detail} onOpen={() => open(item.id)} />)}
        {api.clients.length >= 100 && !query.trim() ? <Text style={styles.small}>Use a busca para encontrar outros clientes do escritório.</Text> : null}
        {remote.pending ? <Text accessibilityLiveRegion="polite" style={styles.small}>Buscando outros clientes…</Text> : null}
        {remote.failed ? <ActionButton label="Tentar buscar novamente" secondary compact onPress={remote.retry} /> : null}
        {remote.loadMore ? <ActionButton label="Mais resultados" secondary compact disabled={remote.pending} onPress={remote.loadMore} /> : null}
      </>}
      directory={{
        selected: client, reviewing: Boolean(id), onOpen: open, onBack: close,
        summarize: clientId => indicators.get(clientId) ?? "",
        overview: overview && client ? <ClientFile key={key} overview={{ ...overview, client }} />
          : result?.failed || api.issue ? <Card>
            <Heading>Não foi possível abrir a ficha</Heading>
            <Text accessibilityLiveRegion="assertive" style={styles.text}>Confira a conexão e tente novamente.</Text>
            <ActionButton label="Tentar novamente" secondary onPress={() => { setLoadingState(undefined); setRetry(value => value + 1); if (api.issue) void api.refresh(); }} />
          </Card> : <SkeletonGroup label="Carregando ficha do cliente"><SkeletonLines count={5} /></SkeletonGroup>,
      }} />
  </Screen>;
}

function useClientIndicators({ matters, courtCases, appointments }: ReturnType<typeof useWorkData>) {
  const [now] = useState(Date.now);
  return useMemo(() => {
    const relatedMatters = new Map(matters.map(item => [item.id, item.client?.id]));
    const caseOwners = new Map(courtCases.map(item => [item.id, item.clientId ?? (item.matterId ? relatedMatters.get(item.matterId) : null)]));
    const counts = new Map<string, { matters: number; cases: number; next?: { date: string; title: string } }>();
    const forClient = (id: string) => {
      const row = counts.get(id) ?? { matters: 0, cases: 0 };
      counts.set(id, row);
      return row;
    };
    for (const matter of matters) if (matter.status === "active" && matter.client) forClient(matter.client.id).matters++;
    for (const item of courtCases) {
      const owner = caseOwners.get(item.id);
      if (item.status === "active" && owner) forClient(owner).cases++;
    }
    for (const item of appointments) {
      if (item.status !== "scheduled" || Date.parse(item.endsAt) <= now) continue;
      const owner = item.clientId ?? (item.caseId ? caseOwners.get(item.caseId) : item.matterId ? relatedMatters.get(item.matterId) : undefined);
      if (!owner) continue;
      const row = forClient(owner);
      if (!row.next || Date.parse(item.startsAt) < Date.parse(row.next.date)) row.next = { date: item.startsAt, title: item.title };
    }
    return new Map(Array.from(counts, ([id, row]) => [id, [
      row.matters > 0 && quantity(row.matters, "assunto ativo", "assuntos ativos"),
      row.cases > 0 && quantity(row.cases, "processo visível", "processos visíveis"),
      row.next && `${displayDate(row.next.date)} · ${row.next.title}`,
    ].filter(Boolean).join(" · ")]));
  }, [matters, courtCases, appointments, now]);
}

function ClientFile({ overview }: { overview: ClientOverview }) {
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const { canManageFinance, fetchRecord, matters } = useWorkData();
  const { requestSearch, setExpanded } = useWorkspaceSearchNavigation();
  const startTask = useStartTask();
  const startAppointment = useStartAppointment();
  const startDocument = useStartDocument();
  const [issue, setIssue] = useState("");
  const [opening, setOpening] = useState(false);
  const { client } = overview;
  const context = { clientId: client.id, contextLabel: client.displayName, fromClientFile: true };
  const next = overview.appointments.items[0];
  const twoColumns = fontScale <= 1.2 && width >= desktopWidth + 110;

  const openMatter = async (item: ClientOverview["matters"]["items"][number]) => {
    setOpening(true);
    setIssue("");
    try {
      const status = matters.find(matter => matter.id === item.id)?.status ?? await fetchRecord("matter", item.id);
      requestSearch("matters", item.title, status === "archived");
      setExpanded(item.id);
      router.push("/processos");
    } catch {
      setIssue("Não foi possível abrir o assunto. Tente novamente.");
    } finally {
      setOpening(false);
    }
  };
  return <View style={styles.stack}>
    <Card>
      <View style={fileStyles.identity}>
        <ClientAvatar name={client.displayName} />
        <View style={[styles.flexible, styles.tight]}>
          <Heading compact>Contato</Heading>
          {client.email ? <Text selectable style={styles.text}>{client.email}</Text> : null}
          {client.phone ? <Text selectable style={styles.text}>{client.phone}</Text> : null}
          {!client.email && !client.phone ? <Text style={styles.small}>Nenhum contato cadastrado.</Text> : null}
        </View>
        {client.status === "archived" ? <Text style={styles.badge}>Arquivado</Text> : null}
      </View>
      <View style={fileStyles.metrics}>
        <Metric icon="briefcase-outline" value={overview.matters.active} label="Assuntos ativos" />
        <Metric icon="folder-open-outline" value={overview.cases.active} label="Processos ativos" />
        <Metric icon="checkbox-outline" value={overview.tasks.total} label="Tarefas em aberto" />
      </View>
    </Card>
    {client.status === "active" || canManageFinance ? <View style={styles.actionRow}>
      {client.status === "active" ? <>
        <ActionButton compact label="Nova tarefa" icon="checkbox-outline" onPress={() => startTask(context)} />
        <ActionButton compact secondary label="Novo compromisso" icon="calendar-outline" onPress={() => startAppointment(context)} />
        <ActionButton compact secondary label="Guardar PDF" icon="document-outline" onPress={() => startDocument(context)} />
      </> : null}
      {canManageFinance ? <ActionButton compact secondary label="Ver financeiro" icon="wallet-outline"
        onPress={() => router.push({ pathname: "/financeiro", params: { clientId: client.id } })} /> : null}
    </View> : null}
    {next?.date ? <Card style={fileStyles.highlight}>
      <Text style={styles.eyebrow}>Próximo compromisso</Text>
      <Heading compact>{next.title}</Heading>
      <Text style={styles.text}>{[displayDate(next.date), next.detail].filter(Boolean).join(" · ")}</Text>
      <View style={styles.actionRow}><ActionButton compact secondary label="Abrir na Agenda" icon="calendar-outline"
        onPress={() => router.push({ pathname: "/agenda", params: { view: "calendar", item: next.id, from: "client" } })} /></View>
    </Card> : null}
    {issue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{issue}</Text> : null}
    <View style={twoColumns ? fileStyles.columns : styles.stack}>
      <View style={[styles.stack, twoColumns && styles.flexible]}>
        <OverviewSection clientId={client.id} section="cases" title="Processos" empty="Nenhum processo vinculado." group={overview.cases}
          icon="folder-open-outline" onOpen={item => router.push({ pathname: "/processo/[id]", params: { id: item.id } })} />
        <OverviewSection clientId={client.id} section="matters" title="Assuntos" empty="Nenhum assunto vinculado." group={overview.matters}
          icon="briefcase-outline" disabled={opening} onOpen={item => void openMatter(item)} />
      </View>
      <View style={[styles.stack, twoColumns && styles.flexible]}>
        <OverviewSection clientId={client.id} section="tasks" title="Tarefas em aberto" empty="Nenhuma tarefa em aberto." group={overview.tasks}
          icon="checkbox-outline" onOpen={item => router.push({ pathname: "/agenda", params: { view: "tasks", item: item.id, from: "client" } })} />
        <OverviewSection clientId={client.id} section="appointments" title="Compromissos" empty="Nenhum compromisso agendado." group={overview.appointments}
          icon="calendar-outline" onOpen={item => router.push({ pathname: "/agenda", params: { view: "calendar", item: item.id, from: "client" } })} />
        <Card><Heading compact>Documentos</Heading><RecordDocuments type="client" id={client.id} /></Card>
      </View>
    </View>
  </View>;
}

function Metric({ icon, value, label }: { icon: keyof typeof Ionicons.glyphMap; value: number; label: string }) {
  return <View style={fileStyles.metric}>
    <Ionicons accessible={false} name={icon} size={18} color={colors.wine} />
    <Text style={fileStyles.figure}>{value}</Text>
    <Text style={styles.small}>{label}</Text>
  </View>;
}

type OverviewRecord = ClientOverview["matters"]["items"][number];

function OverviewSection({ clientId, section, title, icon, empty, group, onOpen, disabled }: {
  clientId: string; section: ClientOverviewSection; title: string; icon: keyof typeof Ionicons.glyphMap;
  empty: string; group: ClientOverview["matters"]; onOpen: (item: OverviewRecord) => void; disabled?: boolean;
}) {
  const { loadClientOverviewPage } = useWorkData();
  const [expanded, setExpanded] = useState(false);
  const [nextPage, setNextPage] = useState<{
    base: typeof group;
    items: OverviewRecord[];
    offset: number;
    total: number;
  }>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  // A refreshed initial page supersedes any pages collected before it.
  const extra = nextPage?.base === group ? nextPage : undefined;
  const offset = extra?.offset ?? group.items.length;
  const total = extra?.total ?? group.total;
  const items = expanded ? [...group.items, ...(extra?.items ?? [])] : group.items.slice(0, 4);

  const loadMore = async () => {
    if (loading) return;
    setLoading(true);
    setFailed(false);
    try {
      const page = await loadClientOverviewPage(clientId, section, offset);
      const seen = new Set([...group.items, ...(extra?.items ?? [])].map(item => item.id));
      setNextPage({
        base: group,
        items: [...(extra?.items ?? []), ...page.items.filter(item => !seen.has(item.id))],
        offset: offset + page.items.length,
        total: page.total,
      });
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  return <Card>
    <Heading compact>{title}</Heading>
    {items.map(item => <OverviewRow key={item.id} item={item} icon={icon} disabled={disabled} onOpen={() => onOpen(item)} />)}
    {!items.length ? <Text style={styles.small}>{empty}</Text> : null}
    {!expanded && group.items.length > 4 ? <ActionButton compact secondary expanded={false}
      label={section === "tasks" ? "Mais tarefas" : `Mais ${title.toLocaleLowerCase("pt-BR")}`}
      onPress={() => setExpanded(true)} /> : null}
    {expanded && offset < total ? <ActionButton compact secondary disabled={loading || disabled}
      label={loading ? "Carregando…" : failed ? "Tentar carregar novamente" : "Carregar mais"}
      accessibilityLabel={loading ? "Carregando registros" : `Carregar mais ${section === "tasks" ? "tarefas" : title.toLocaleLowerCase("pt-BR")}`}
      onPress={() => void loadMore()} /> : null}
    {expanded && failed ? <Text accessibilityLiveRegion="assertive" style={styles.error}>Não foi possível carregar a próxima página.</Text> : null}
    {expanded ? <ActionButton compact secondary label="Mostrar menos" expanded onPress={() => setExpanded(false)} /> : null}
  </Card>;
}

function OverviewRow({ item, icon, onOpen, disabled }: {
  item: OverviewRecord; icon: keyof typeof Ionicons.glyphMap; onOpen: () => void; disabled?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const description = [item.detail, item.date && displayDate(item.date), item.archived && "Arquivado"].filter(Boolean).join(" · ");
  return <Pressable accessibilityRole="button" accessibilityLabel={item.title} accessibilityHint={description || undefined}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onOpen}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({ pressed }) => [fileStyles.link, focused && styles.focused, pressed && styles.pressed]}>
    <Ionicons accessible={false} name={icon} size={17} color={colors.wine} />
    <View style={styles.flexible}>
      <Text style={styles.strong}>{item.title}</Text>
      {description ? <Text style={styles.small}>{description}</Text> : null}
    </View>
    <Ionicons accessible={false} name="chevron-forward" size={16} color={colors.wine} />
  </Pressable>;
}

function ClientDemonstration() {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string>();
  const selected = demoClients.find(client => client.id === selectedId);
  const matching = demoClients.filter(client => relationSearchKey(client.displayName, client.email).includes(normalizeWorkspaceSearch(query)));
  return <Screen title={selected?.displayName ?? "Clientes"} eyebrow="Demonstração" scrollToTop={selected ? 1 : 2}
    subtitle={selected ? undefined : "Explore as fichas dos clientes de exemplo."}>
    {selected ? <>
      <View style={styles.actionRow}><ActionButton compact secondary label="Voltar para clientes" icon="arrow-back-outline" onPress={() => setSelectedId(undefined)} /></View>
      <Card>
        <View style={fileStyles.identity}><ClientAvatar name={selected.displayName} />
          <View style={styles.flexible}><Heading compact>Contato</Heading><Text selectable style={styles.text}>{selected.email}</Text></View>
        </View>
        <View style={fileStyles.metrics}>
          <Metric icon="briefcase-outline" value={selected.matters.length} label="Assuntos ativos" />
          <Metric icon="folder-open-outline" value={0} label="Processos ativos" />
          <Metric icon="checkbox-outline" value={Number(Boolean(selected.task))} label="Tarefas em aberto" />
        </View>
      </Card>
      {selected.next ? <Card style={fileStyles.highlight}><Text style={styles.eyebrow}>Próximo compromisso</Text><Heading compact>{selected.next}</Heading></Card> : null}
      <Card><Heading compact>Assuntos</Heading>{selected.matters.length ? selected.matters.map(title => <Text key={title} style={styles.text}>{title}</Text>) : <Text style={styles.small}>Nenhum assunto vinculado.</Text>}</Card>
      <Card><Heading compact>Tarefas em aberto</Heading><Text style={styles.text}>{selected.task || "Nenhuma tarefa em aberto."}</Text></Card>
    </> : <>
      <BrowseToolbar label="Buscar clientes de exemplo" clearLabel="Limpar busca de clientes" placeholder="Buscar por nome ou e-mail"
        query={query} onQueryChange={setQuery} />
      {matching.map(client => <ClientDirectoryRow key={client.id} client={client}
        summary={[quantity(client.matters.length, "assunto", "assuntos"), client.next].filter(Boolean).join(" · ")}
        onOpen={() => setSelectedId(client.id)} />)}
      {!matching.length ? <Card><Heading compact>Nenhum cliente encontrado</Heading></Card> : null}
    </>}
  </Screen>;
}

const fileStyles = StyleSheet.create({
  identity: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space.md },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  metric: { flexGrow: 1, flexBasis: 90, minWidth: 0, borderRadius: radii.button, padding: space.sm, gap: space.xxs, backgroundColor: colors.canvas },
  figure: { fontFamily: headingFont, fontSize: 24, color: colors.wine },
  highlight: { backgroundColor: colors.goldWash },
  link: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 48, padding: space.xs,
    borderWidth: 1, borderColor: colors.line, borderRadius: radii.button },
  columns: { flexDirection: "row", alignItems: "flex-start", gap: space.md },
});
