import Ionicons from "@expo/vector-icons/Ionicons";
import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { TourAnchor } from "@/TourAnchors";
import { useRouter } from "expo-router";
import { useCallback, useRef, useState, type ComponentProps } from "react";
import { Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { ActionButton, Card, Heading, Screen, TaskList } from "@/components/Ui";
import { Skeleton, SkeletonGroup, SkeletonLines } from "@/components/Skeleton";
import { amountToReceive, appointments, formatMoney, useDemo } from "@/demo";
import { useAuth } from "@/auth";
import { useWorkData } from "@/work-api";
import { colors, desktopWidth, styles, todayStyles } from "@/theme";
import { isoDateToInput } from "@/zoned-time";
import { useOfficeSearch, type OfficeMatch } from "@/use-office-search";
import { useAgendaWindow } from "@/use-agenda-window";
import { formatOpenTaskCount } from "@/open-task-count";
import { useLinkSearch } from "@/use-link-search";
import { normalizeWorkspaceSearch, relationSearchKey } from "@/search";
import { useWorkspaceSearchNavigation } from "@/WorkspaceSearchNavigation";

function dateKeyInTimeZone(value: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function activityDate(value?: string | null) {
  if (!value) return "Sem data";
  return value.length === 10 ? isoDateToInput(value)
    : new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export default function TodayScreen() {
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const now = new Date();
  const userTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";
  const dateLabel = new Intl.DateTimeFormat("pt-BR", { timeZone: userTimeZone, weekday: "long", day: "numeric", month: "long" }).format(now);
  const hour = now.getHours();
  const greeting = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  const contentWidth = width >= desktopWidth ? width - 256 : width;
  const showColumns = fontScale <= 1.2 && contentWidth >= 820;
  const showMetricsRow = fontScale <= 1.2 && contentWidth >= 660;
  const { reviewSeen, setReviewSeen, tasks: demoTasks } = useDemo();
  const { demoMode } = useAuth();
  const api = useWorkData();
  const links = useLinkSearch(api.clients, api.matters, api.courtCases);
  const { requestSearch, setExpanded } = useWorkspaceSearchNavigation();
  const [workspaceSearch, setWorkspaceSearch] = useState("");
  const [workspaceSearchFocused, setWorkspaceSearchFocused] = useState(false);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [openIssue, setOpenIssue] = useState("");
  const opening = useRef(0);
  const remote = useOfficeSearch(workspaceSearch, "find", includeArchived);
  const openActivity = useCallback((type: "task" | "appointment", id: string) => {
    requestSearch("agenda", workspaceSearch);
    router.push({ pathname: "/agenda", params: { view: type === "task" ? "tasks" : "calendar", item: id } });
  }, [requestSearch, router, workspaceSearch]);
  const openEntry = useCallback((id: string) => {
    requestSearch("finance", workspaceSearch);
    router.push({ pathname: "/financeiro", params: { entryId: id } });
  }, [requestSearch, router, workspaceSearch]);
  const openRecord = useCallback(async (item: OfficeMatch) => {
    const token = ++opening.current;
    setOpenIssue("");
    if (item.type === "case") {
      router.push({ pathname: "/processo/[id]", params: { id: item.id } });
      return;
    }
    if (item.type === "task" || item.type === "appointment") {
      openActivity(item.type, item.id);
      return;
    }
    if (item.type === "financial") return openEntry(item.id);
    if (item.type === "document") {
      router.push({ pathname: "/arquivos", params: { item: item.id } });
      return;
    }
    if (item.type === "client") {
      router.push({ pathname: "/clientes", params: { id: item.id } });
      return;
    }
    const current = api.matters.find(matter => matter.id === item.id);
    try {
      const status = current?.status ?? await api.fetchRecord("matter", item.id);
      if (token !== opening.current) return;
      setExpanded(item.id);
      requestSearch("matters", current ? workspaceSearch : item.title, status === "archived");
      router.push("/processos");
    } catch {
      if (token === opening.current) setOpenIssue("Este cadastro não está disponível. Tente abrir novamente.");
    }
  }, [api, openActivity, openEntry, requestSearch, router, setExpanded, workspaceSearch]);
  const todayKey = dateKeyInTimeZone(now, userTimeZone);
  const day = useAgendaWindow("today", todayKey, !demoMode);
  if (!demoMode) {
    const todayAppointments = day.data?.appointments ?? [];
    const openTasks = day.data?.tasks ?? [];
    const totals = day.data?.summary;
    const openTaskCount = totals?.openTasks ?? 0;
    const meetingCount = totals?.appointments ?? 0;
    const overdueIncomeCount = totals?.overdue ?? 0;
    const toReceive = totals?.income;
    const timeLabel = new Intl.DateTimeFormat("pt-BR", { timeZone: userTimeZone, hour: "2-digit", minute: "2-digit" });
    const openAgenda = () => { requestSearch("agenda", ""); router.push({ pathname: "/agenda", params: { view: "calendar", day: todayKey } }); };
    const openTasksView = () => {
      requestSearch("agenda", "");
      router.push({ pathname: "/agenda", params: { view: "tasks", status: "open" } });
    };
    const openFinance = () => { requestSearch("finance", ""); router.push({ pathname: "/financeiro", params: { outstanding: "income" } }); };
    const openContent = () => router.push("/conteudo");
    const displayName = typeof api.sessionInfo?.user.name === "string" ? api.sessionInfo.user.name.split(" ")[0] : "Márcia";
    const normalizedQuery = normalizeWorkspaceSearch(workspaceSearch);
    const local = normalizedQuery.length < 2 ? [] : [
      ...api.courtCases.filter((item) => (includeArchived || item.status === "active") && links.caseKey(item).includes(normalizedQuery)).slice(0, 3).map((item) => ({
        id: `case-${item.id}`, kind: "Processo", title: item.label || item.caseNumber || item.courtName,
        detail: [item.caseNumber, item.courtName, item.jurisdiction].filter(Boolean).join(" · "),
        open: () => void openRecord({ type: "case", id: item.id, title: item.label || item.caseNumber || item.courtName, detail: "", archived: item.status === "archived" }),
      })),
      ...api.matters.filter((item) => (includeArchived || item.status === "active") && normalizeWorkspaceSearch(`${item.title} ${item.description ?? ""} ${item.client?.displayName ?? ""}`).includes(normalizedQuery)).slice(0, 3).map((item) => ({
        id: `matter-${item.id}`, kind: "Assunto", title: item.title,
        detail: item.client?.displayName ? `Cliente: ${item.client.displayName}` : "Sem cliente vinculado",
        open: () => void openRecord({ type: "matter", id: item.id, title: item.title, detail: "", archived: item.status === "archived" }),
      })),
      ...api.clients.filter((item) => (includeArchived || item.status === "active") && normalizeWorkspaceSearch(`${item.displayName} ${item.email ?? ""} ${item.phone ?? ""}`).includes(normalizedQuery)).slice(0, 3).map((item) => ({
        id: `client-${item.id}`, kind: "Cliente", title: item.displayName,
        detail: item.email || item.phone || "Contato sem e-mail ou telefone",
        open: () => void openRecord({ type: "client", id: item.id, title: item.displayName, detail: "", archived: item.status === "archived" }),
      })),
      ...api.tasks.filter((item) => relationSearchKey(item.title, item.contextLabel).includes(normalizedQuery)).slice(0, 3).map((item) => ({
        id: `task-${item.id}`, kind: "Tarefa", title: item.title,
        detail: [activityDate(item.scheduledOn), item.taskTime, item.status === "done" ? "Concluída" : item.status === "cancelled" ? "Cancelada" : "Em aberto", item.contextLabel].filter(Boolean).join(" · "),
        open: () => openActivity("task", item.id),
      })),
      ...api.appointments.filter((item) => relationSearchKey(item.title, item.location, item.contextLabel).includes(normalizedQuery)).slice(0, 3).map((item) => ({
        id: `appointment-${item.id}`, kind: "Compromisso", title: item.title,
        detail: [activityDate(item.startsAt), item.status === "cancelled" ? "Cancelado" : "Agendado", item.contextLabel, item.location].filter(Boolean).join(" · "),
        open: () => openActivity("appointment", item.id),
      })),
      ...api.financialEntries.filter((item) => links.financeKey(item).includes(normalizedQuery)).slice(0, 3).map((item) => ({
        id: `financial-${item.id}`, kind: item.kind === "income" ? "Receita" : "Despesa", title: item.description,
        detail: links.financeLabel(item) || (item.category ? `Categoria: ${item.category}` : item.status === "paid" ? "Recebida/paga" : "Lançamento sem categoria"),
        open: () => openEntry(item.id),
      })),
    ];
    const kinds = { case: "Processo", client: "Cliente", matter: "Assunto", task: "Tarefa", appointment: "Compromisso", document: "Arquivo" };
    const localIds = new Set(local.map(item => item.id));
    const matches = [...local, ...remote.items
      .filter(item => !localIds.has(item.type + "-" + item.id))
      .map(item => ({
        id: item.type + "-" + item.id, kind: item.type === "financial" ? item.entryKind === "income" ? "Receita" : "Despesa" : kinds[item.type], title: item.title,
        detail: [item.type === "task" || item.type === "appointment" ? activityDate(item.activityAt) : null, item.detail, item.archived && "Arquivado"].filter(Boolean).join(" · "),
        open: () => void openRecord(item),
      }))];
    const rank = (title: string) => {
      const text = normalizeWorkspaceSearch(title);
      return text === normalizedQuery ? 0 : text.startsWith(normalizedQuery) ? 1 : 2;
    };
    matches.sort((a, b) => rank(a.title) - rank(b.title));
    return <Screen eyebrow={dateLabel} title={`${greeting}, ${displayName}`} subtitle="O que precisa da sua atenção hoje." tourScreenId="today"
      headerAction={
        <TourAnchor id="today.new-task">
          <ActionButton label="Nova tarefa" icon="add" accessibilityHint="Abre a Agenda para registrar um próximo passo de trabalho." onPress={() => router.push({ pathname: "/agenda", params: { quick: "task" } })} />
        </TourAnchor>
      }>
      {api.loading && api.sessionInfo ? <Text accessibilityLiveRegion="polite" style={styles.small}>Atualizando dados do escritório…</Text> : null}
      {api.issue ? <Card><Heading>Conexão pendente</Heading><Text accessibilityLiveRegion="assertive" style={styles.text}>{api.issue}</Text><ActionButton label="Tentar novamente" secondary onPress={() => void api.refresh()} /></Card> : null}
      {api.loading && !api.sessionInfo && !api.issue ? <TodayLoading showMetricsRow={showMetricsRow} showColumns={showColumns} /> : null}
      {api.sessionInfo ? <>
        <View testID="today-quick-actions" style={styles.tight}>
          <Text accessibilityRole="header" style={styles.eyebrow}>Ações rápidas</Text>
          <ScrollView horizontal accessibilityLabel="Ações rápidas. Deslize para ver mais opções." showsHorizontalScrollIndicator={false} style={todayStyles.shortcuts} contentContainerStyle={todayStyles.shortcutTrack}>
            <TodayAction icon="folder-open-outline" label="Novo processo" onPress={() => router.push({ pathname: "/processos", params: { quick: "case" } })} />
            <TodayAction icon="add-circle-outline" label="Registrar receita" onPress={() => router.push({ pathname: "/financeiro", params: { quick: "income" } })} />
            <TodayAction icon="remove-circle-outline" label="Lançar despesa" onPress={() => router.push({ pathname: "/financeiro", params: { quick: "expense" } })} />
            <TodayAction icon="megaphone-outline" label="Criar rascunho para redes sociais" onPress={openContent} />
          </ScrollView>
          {width < 640 ? <Text style={[styles.small, todayStyles.shortcutHint]}>Deslize para ver mais</Text> : null}
        </View>
        {day.pending ? <TodayLoading showMetricsRow={showMetricsRow} showColumns={showColumns} /> : null}
        {day.failed ? <Card><Text accessibilityLiveRegion="assertive" style={styles.error}>Não foi possível atualizar os indicadores do dia.</Text>
          <ActionButton label="Atualizar indicadores" secondary onPress={day.retry} /></Card> : null}
        {totals ? <View style={showMetricsRow ? todayStyles.metrics : styles.stack}>
          <TodayMetric inRow={showMetricsRow} label="Tarefas em aberto" value={String(openTaskCount)} icon="list-outline"
            description={openTaskCount ? formatOpenTaskCount(openTaskCount) : "Tudo em dia"} action="Abrir tarefas" onPress={openTasksView} />
          <TodayMetric inRow={showMetricsRow} label="Compromissos hoje" value={String(meetingCount)} icon="calendar-outline"
            description={todayAppointments.length ? "No fuso deste aparelho" : "Agenda livre"} action="Abrir agenda" onPress={openAgenda} />
          <TodayMetric inRow={showMetricsRow} label="Previsto a receber" value={toReceive == null ? "Indisponível" : formatMoney(toReceive)} icon="wallet-outline"
            description={overdueIncomeCount === 0 ? "Valores previstos" : overdueIncomeCount === 1 ? "1 lançamento vencido" : `${overdueIncomeCount} lançamentos vencidos`}
            warning={overdueIncomeCount > 0} action="Ver financeiro" onPress={openFinance} />
        </View> : null}
        <Card>
          <Heading>Buscar no escritório</Heading>
          <Text style={styles.small}>Clientes, assuntos, processos, tarefas, compromissos, arquivos e financeiro.</Text>
          <View style={[todayStyles.search, workspaceSearchFocused && styles.focused]}>
            <Ionicons accessible={false} name="search-outline" size={18} color={colors.muted} />
            <AccessibleTextInput accessibilityLabel="Buscar clientes, assuntos, processos, tarefas, compromissos ou lançamentos financeiros"
              placeholder="Nome, processo ou palavra-chave" placeholderTextColor={colors.muted}
              onFocus={() => setWorkspaceSearchFocused(true)} onBlur={() => setWorkspaceSearchFocused(false)}
              value={workspaceSearch} onChangeText={text => { opening.current++; setOpenIssue(""); setWorkspaceSearch(text); }} autoCorrect={false} autoComplete="off" returnKeyType="search" maxLength={120} style={[styles.input, styles.flexible, todayStyles.searchInput]} />
          </View>
          {workspaceSearch.trim().length > 0 && workspaceSearch.trim().length < 2 ? <Text style={styles.small}>Digite pelo menos duas letras.</Text> : null}
          {normalizedQuery.length >= 2 ? <View style={styles.tight}>
            <ActionButton compact secondary label={includeArchived ? "Somente ativos" : "Incluir arquivados"}
              onPress={() => setIncludeArchived(!includeArchived)} />
            {remote.pending ? <Text accessibilityLiveRegion="polite" style={styles.small}>Buscando no acervo…</Text> : null}
            {remote.failed ? <ActionButton compact secondary label="Busca parcial · tentar novamente" onPress={remote.retry} /> : null}
            {openIssue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{openIssue}</Text> : null}
          </View> : null}
          {normalizedQuery.length >= 2 && !remote.pending && !remote.failed && matches.length === 0 ? <Text style={styles.text}>Nenhum resultado nos registros carregados.</Text> : null}
          {matches.map((match) => <View key={match.id} style={styles.tight}>
            <Text style={styles.eyebrow}>{match.kind}</Text>
            <Text style={styles.strong}>{match.title}</Text>
            {match.detail ? <Text style={styles.small}>{match.detail}</Text> : null}
            <ActionButton label={`Abrir ${match.kind.toLocaleLowerCase("pt-BR")}: ${match.title}`} secondary onPress={match.open} />
          </View>)}
          {remote.loadMore ? <ActionButton secondary label="Mais resultados do acervo" disabled={remote.pending} onPress={remote.loadMore} /> : null}
          {normalizedQuery.length >= 2 ? <Text style={styles.small}>Processos na visão {api.courtCaseScope === "all" ? "do escritório" : api.courtCaseScope === "mine" ? "Meus processos" : "Processos em que trabalho"}.</Text> : null}
        </Card>
        {day.data?.pendingReviews?.length ? <Card style={styles.priority}>
          <Heading>Publicações para conferir</Heading>
          <Text style={styles.small}>DJEN · até três processos ativos com pendências salvas no escritório. Confira a fonte oficial para verificar prazos.</Text>
          {day.data.pendingReviews.map(review => <View key={review.caseId} style={styles.tight}>
            <Text style={styles.strong}>{review.title}</Text>
            <Text style={styles.small}>Última consulta com estes dados em {new Date(review.lastSeenAt).toLocaleString("pt-BR")}</Text>
            <ActionButton compact secondary label={review.count === 1 ? "Conferir 1 publicação" : `Conferir ${review.count} publicações`}
              accessibilityHint={`Abre as publicações de ${review.title}.`}
              onPress={() => router.push({ pathname: "/processo/[id]", params: { id: review.caseId, pending: "1" } })} />
          </View>)}
        </Card> : null}
        {totals ? <View style={showColumns ? styles.columns : styles.stack}>
          <Card style={showColumns ? todayStyles.appointmentColumn : undefined}>
            <Heading>Compromissos de hoje</Heading>
            <Text style={styles.small}>Horários no fuso deste aparelho. Em audiências, confira a fonte oficial.</Text>
            {todayAppointments.length === 0 ? <TodayEmpty icon="calendar-outline" title="Nenhum compromisso hoje" description="Use a Agenda para organizar seu dia." />
              : todayAppointments.slice(0, 5).map((appointment) => <View key={appointment.id} style={todayStyles.appointmentRow}>
                <Text style={todayStyles.appointmentTime}>{timeLabel.format(new Date(appointment.startsAt))}</Text>
                <View style={todayStyles.eventDot} />
                <View style={[styles.flexible, styles.tight]}>
                  <Text style={styles.strong}>{appointment.title}</Text>
                  <Text style={styles.small}>Término às {timeLabel.format(new Date(appointment.endsAt))}{appointment.timezone !== userTimeZone ? " · origem em " + appointment.timezone : ""}</Text>
                  {appointment.contextLabel ? <Text style={styles.small}>{appointment.contextLabel}</Text> : null}
                  {appointment.location ? <Text style={styles.small}>{appointment.location}</Text> : null}
                </View>
              </View>)}
            {meetingCount > 5 ? <TodayAction label="Ver todos os compromissos de hoje" onPress={openAgenda} /> : null}
          </Card>
          <Card style={showColumns ? styles.flexible : undefined}>
            <Heading>Próximas tarefas</Heading>
            <Text style={styles.small}>Tarefas organizam o trabalho. Confira os prazos processuais na fonte oficial.</Text>
            {openTasks.length === 0 ? <TodayEmpty icon="checkmark-circle-outline" title="Tudo em dia" description="Nenhuma tarefa em aberto." /> : openTasks.map((task) => {
              const context = [task.taskTime, task.contextLabel || (task.deadlineSource ? "Prazo confirmado · DJEN" : "Escritório")].filter(Boolean).join(" · ");
              const overdue = Boolean(task.scheduledOn && task.scheduledOn < todayKey);
              const taskDate = task.scheduledOn ? isoDateToInput(task.scheduledOn) : null;
              const taskStatus = task.status === "in_progress" ? "Em andamento" : "A fazer";
              return <View key={task.id} style={todayStyles.taskRow}>
                <Ionicons accessible={false} name={task.status === "in_progress" ? "time-outline" : "ellipse-outline"} size={19} color={colors.muted} />
                <View style={[styles.flexible, styles.tight]}>
                  <Text style={styles.strong}>{task.title}</Text>
                  <Text style={styles.small}>{context}</Text>
                  <Text style={[styles.small, overdue && todayStyles.warning]}>{taskStatus} · {taskDate ? `${task.deadlineSource ? overdue ? "Vencimento registrado já passou · confira" : "Vencimento registrado" : overdue ? "Tarefa atrasada" : "Organizada para"} ${taskDate}` : "Sem data de organização"}</Text>
                </View>
              </View>;
            })}
            {openTaskCount > 5 ? <TodayAction label={`Ver todas as ${openTaskCount} tarefas`} onPress={openTasksView} /> : null}
          </Card>
        </View> : null}
      </> : null}
    </Screen>;
  }
  return (
    <Screen eyebrow={dateLabel} title={`${greeting}, Márcia`} subtitle="O que precisa da sua atenção hoje." tourScreenId="today"
      headerAction={<ActionButton label="Nova tarefa" icon="add" onPress={() => router.push({ pathname: "/agenda", params: { quick: "task" } })} />}>
      <View testID="today-quick-actions" style={styles.tight}>
        <Text accessibilityRole="header" style={styles.eyebrow}>Ações rápidas · demonstração</Text>
        <ScrollView horizontal accessibilityLabel="Ações rápidas de demonstração. Deslize para ver mais opções." showsHorizontalScrollIndicator={false} style={todayStyles.shortcuts} contentContainerStyle={todayStyles.shortcutTrack}>
          <TodayAction icon="folder-open-outline" label="Novo processo" onPress={() => router.push({ pathname: "/processos", params: { quick: "case" } })} />
          <TodayAction icon="add-circle-outline" label="Registrar receita" onPress={() => router.push({ pathname: "/financeiro", params: { quick: "income" } })} />
          <TodayAction icon="remove-circle-outline" label="Lançar despesa" onPress={() => router.push({ pathname: "/financeiro", params: { quick: "expense" } })} />
          <TodayAction icon="megaphone-outline" label="Criar rascunho para redes sociais" onPress={() => router.push("/conteudo")} />
        </ScrollView>
        {width < 640 ? <Text style={[styles.small, todayStyles.shortcutHint]}>Deslize para ver mais</Text> : null}
      </View>
      <View style={showMetricsRow ? todayStyles.metrics : styles.stack}>
        <TodayMetric inRow={showMetricsRow} label="Tarefas em aberto" value={String(demoTasks.filter((task) => !task.done).length)} icon="list-outline"
          description={demoTasks.filter((task) => !task.done).length ? "Exemplos para organizar o dia" : "Tudo em dia"} action="Abrir tarefas" onPress={() => router.push({ pathname: "/agenda", params: { view: "tasks" } })} />
        <TodayMetric inRow={showMetricsRow} label="Compromissos hoje" value={String(appointments.length)} icon="calendar-outline"
          description="Horários fictícios nesta sessão" action="Abrir agenda" onPress={() => router.push("/agenda")} />
        <TodayMetric inRow={showMetricsRow} label="Previsto a receber" value={formatMoney(amountToReceive)} icon="wallet-outline"
          description="Valor fictício · sem conta conectada" action="Ver financeiro" onPress={() => router.push("/financeiro")} />
      </View>
      <Card>
        <Heading>Buscar no escritório</Heading>
        <Text style={styles.small}>A demonstração usa somente exemplos fictícios desta sessão.</Text>
        <ActionButton label="Buscar assuntos e processos de exemplo" secondary onPress={() => router.push("/processos")} />
      </Card>
      <View style={showColumns ? styles.columns : styles.stack}>
        <Card style={showColumns ? todayStyles.appointmentColumn : undefined}>
          <Heading>Compromissos de hoje</Heading>
          <Text style={styles.small}>Horários inventados para explorar a tela.</Text>
          {appointments.map((appointment) => <View key={appointment.time} style={todayStyles.appointmentRow}>
            <Text style={todayStyles.appointmentTime}>{appointment.time}</Text><View style={todayStyles.eventDot} />
            <View style={[styles.flexible, styles.tight]}><Text style={styles.strong}>{appointment.title}</Text><Text style={styles.small}>{appointment.detail}</Text></View>
          </View>)}
          <ActionButton label="Abrir agenda" secondary onPress={() => router.push("/agenda")} />
        </Card>
        <Card style={showColumns ? styles.flexible : undefined}>
          <Heading>Próximas tarefas</Heading>
          <Text style={styles.small}>Conclua um exemplo e desfaça quando quiser.</Text>
          <TaskList />
        </Card>
      </View>
      <Card style={styles.priority}>
        <Text style={styles.eyebrow}>CENÁRIO DE REVISÃO · DEMONSTRAÇÃO</Text>
        <Heading>{reviewSeen ? "Você conheceu o fluxo de revisão" : "1 revisão para experimentar"}</Heading>
        <Text style={styles.text}>{reviewSeen
          ? "Exemplo visto. Nenhum prazo foi confirmado e nenhuma providência foi registrada em um processo real."
          : "Confira a origem de uma comunicação antes de decidir o próximo passo. Nenhum tribunal foi consultado."}</Text>
        {reviewSeen
          ? <ActionButton label="Recomeçar este exemplo" secondary onPress={() => setReviewSeen(false)} />
          : <ActionButton label="Entender a revisão" onPress={() => router.push("/revisao")} />}
      </Card>
      <Card>
        <Heading>Conteúdo informativo</Heading>
        <Text style={styles.small}>Prepare um texto, revise e compartilhe manualmente quando estiver pronto.</Text>
        <ActionButton label="Criar rascunho para redes sociais" secondary onPress={() => router.push("/conteudo")} />
      </Card>
    </Screen>
  );
}

function TodayLoading({ showMetricsRow, showColumns }: { showMetricsRow: boolean; showColumns: boolean }) {
  return <SkeletonGroup label="Carregando os dados de Hoje" testID="today-first-load-skeleton">
    <View style={showMetricsRow ? todayStyles.metrics : styles.stack}>
      {[0, 1, 2].map((item) => <Card key={item} style={showMetricsRow ? todayStyles.metricInRow : undefined}>
        <Skeleton width="56%" height={13} />
        <Skeleton width="38%" height={38} />
        <Skeleton width="72%" height={14} />
        <Skeleton width="44%" height={36} radius="pill" />
      </Card>)}
    </View>
    <Card>
      <Skeleton width="40%" height={20} />
      <SkeletonLines count={1} />
      <Skeleton height={52} radius="card" />
    </Card>
    <View style={showColumns ? styles.columns : styles.stack}>
      {[0, 1].map((item) => <Card key={item} style={showColumns ? styles.flexible : undefined}>
        <Skeleton width="58%" height={21} />
        <SkeletonLines count={2} />
        {[0, 1, 2].map((row) => <View key={row} style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          {item === 0 ? <Skeleton width={44} height={20} /> : null}
          <Skeleton height={48} radius="card" style={{ flex: 1 }} />
        </View>)}
      </Card>)}
    </View>
  </SkeletonGroup>;
}

type TodayIcon = ComponentProps<typeof Ionicons>["name"];

function TodayAction({ label, onPress, icon }: { label: string; onPress: () => void; icon?: TodayIcon }) {
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="button" onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({ pressed, hovered }) => [todayStyles.action, icon && todayStyles.shortcut, (pressed || hovered) && todayStyles.actionActive, focused && styles.focused]}>
    {icon ? <Ionicons accessible={false} name={icon} size={18} color={colors.wine} /> : null}
    <Text style={todayStyles.actionLabel}>{label}</Text>
  </Pressable>;
}

function TodayMetric({ inRow, label, value, icon, description, warning, action, onPress }: {
  inRow: boolean; label: string; value: string; icon: TodayIcon; description: string; warning?: boolean; action: string; onPress: () => void;
}) {
  return <Card style={[todayStyles.metric, inRow && todayStyles.metricInRow]}>
    <View style={todayStyles.metricHeader}>
      <Text style={[styles.eyebrow, styles.flexible, todayStyles.metricLabel]}>{label}</Text>
      <View style={todayStyles.iconBox}><Ionicons accessible={false} name={icon} size={19} color={colors.wine} /></View>
    </View>
    <Text style={todayStyles.metricValue}>{value}</Text>
    <Text style={[styles.small, warning && todayStyles.warning]}>{description}</Text>
    <TodayAction label={action} onPress={onPress} />
  </Card>;
}

function TodayEmpty({ icon, title, description }: { icon: TodayIcon; title: string; description: string }) {
  return <View style={todayStyles.empty}>
    <View style={todayStyles.iconBox}><Ionicons accessible={false} name={icon} size={19} color={colors.wine} /></View>
    <Heading compact>{title}</Heading>
    <Text style={styles.small}>{description}</Text>
  </View>;
}
