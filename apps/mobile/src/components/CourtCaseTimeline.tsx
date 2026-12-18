import { useStartTask } from "@/WorkspaceSearchNavigation";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Fragment, useCallback, useEffect, useRef, useState, type PropsWithChildren, type ReactNode, type RefObject } from "react";
import { Linking, Pressable, StyleSheet, Text, View, type ViewInstance } from "react-native";
import { useRouter } from "expo-router";
import { isValidCnjCaseNumber } from "@marcia/contracts";
import { ActionButton, Card, Heading } from "@/components/Ui";
import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { CourtDeadlineDrawer } from "@/components/CourtDeadlineDrawer";
import { Skeleton, SkeletonGroup, SkeletonLines } from "@/components/Skeleton";
import { isoDateToInput } from "@/zoned-time";
import { TimelineEntry } from "@/components/TimelineEntry";
import { colors, styles } from "@/theme";
import { WorkApiError, type useWorkData } from "@/work-api";

type WorkData = ReturnType<typeof useWorkData>;
type Movements = Awaited<ReturnType<WorkData["loadCourtMovements"]>>;
type Publications = Awaited<ReturnType<WorkData["loadCourtPublications"]>>;
type Publication = Publications["items"][number];
type Notes = Awaited<ReturnType<WorkData["loadCourtCaseNotes"]>>;
type TimelineEvent =
  | { kind: "movements"; id: string; day: string; time: string; item: Movements["items"][number] }
  | { kind: "publications"; id: string; day: string; time: string; item: Publications["items"][number] }
  | { kind: "notes"; id: string; day: string; time: string; item: Notes["items"][number] };

const filters = [
  { key: "all", label: "Tudo" },
  { key: "movements", label: "Andamentos" },
  { key: "publications", label: "Publicações" },
  { key: "notes", label: "Anotações" },
] as const;
const pageSize = 20;
const dayFormatter = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "UTC" });
const localDayFormatter = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" });

function timelineDate(value: string) {
  if (value.length === 10) return { day: value, time: "" };
  const date = new Date(value);
  const parts = Object.fromEntries(localDayFormatter.formatToParts(date).map(({ type, value: part }) => [type, part]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: date.toISOString() };
}

function failureMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function syncSummary(sync: Movements["sync"] | Publications["sync"]) {
  switch (sync.status) {
    case "items_returned": return `${sync.returnedCount} retornado(s). Cobertura parcial ou não verificada.`;
    case "empty_unconfirmed": return "A fonte não retornou itens nesta consulta.";
    case "source_error": return "A consulta falhou. O histórico salvo foi preservado.";
    case "rate_limited": return "Limite de consultas atingido. Tente mais tarde.";
    case "unsupported_tribunal": return "Tribunal sem consulta integrada.";
    case "process_number_required": return "Informe um número CNJ válido.";
    case "provider_disabled": return "Consulta desativada.";
    case "not_checked": return "Nenhuma consulta realizada.";
  }
}

export function CourtCaseTimeline({ api, courtCase, children, originTaskId, pendingOnly = false }: PropsWithChildren<{
  pendingOnly?: boolean;
  originTaskId?: string;
  api: WorkData;
  courtCase: WorkData["courtCases"][number];
}>) {
  const { loadCourtMovements, loadCourtPublications, loadCourtCaseNotes } = api;
  const focused = Boolean(originTaskId || pendingOnly);
  const id = courtCase.id;
  const router = useRouter();
  const startTask = useStartTask();
  const deadlineTrigger = useRef<ViewInstance>(null);
  const [deadlineDraft, setDeadlineDraft] = useState<Publication | null>(null);
  const [deadlineOpen, setDeadlineOpen] = useState(false);
  const [movements, setMovements] = useState<Movements | null>(null);
  const [publications, setPublications] = useState<Publications | null>(null);
  const [notes, setNotes] = useState<Notes["items"]>([]);
  const [filter, setFilter] = useState<typeof filters[number]["key"]>("all");
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showNote, setShowNote] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState("");
  const [timelineActionsBusy, setTimelineActionsBusy] = useState(false);
  const [loadIssues, setLoadIssues] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [issue, setIssue] = useState("");
  const working = useRef(false);
  const mounted = useRef(false);
  const active = courtCase.status === "active";
  const owner = api.sessionInfo?.tenant.role === "owner";
  const validNumber = Boolean(courtCase.caseNumber && isValidCnjCaseNumber(courtCase.caseNumber));
  const canQueryMovements = Boolean(movements?.providerEnabled && movements.tribunalCode && movements.sync.status !== "unsupported_tribunal");
  const canQueryPublications = Boolean(publications?.providerEnabled);

  const run = useCallback(async (label: string, action: () => Promise<void>, lockTimelineActions = false) => {
    if (working.current) return;
    working.current = true;
    setBusy(label);
    if (lockTimelineActions) setTimelineActionsBusy(true);
    setIssue("");
    setNotice("");
    try { await action(); }
    catch (error) {
      if (mounted.current) setIssue(failureMessage(error, "Não foi possível concluir esta ação."));
    } finally {
      working.current = false;
      if (lockTimelineActions && mounted.current) setTimelineActionsBusy(false);
      if (mounted.current) setBusy("");
    }
  }, []);

  const load = useCallback(async () => {
    if (originTaskId || pendingOnly) {
      const source = await loadCourtPublications(id, undefined, originTaskId, pendingOnly);
      if (!mounted.current) return;
      setPublications(source);
      setExpanded(source.items.length ? "publication:" + source.items[0]!.sourceHash : null);
      setHistoryLoaded(true);
      return;
    }
    const [movementResult, publicationResult, noteResult] = await Promise.allSettled([
      loadCourtMovements(id), loadCourtPublications(id), loadCourtCaseNotes(id),
    ]);
    if (!mounted.current) return;
    const failed: string[] = [];
    if (movementResult.status === "fulfilled") setMovements(movementResult.value);
    else failed.push("andamentos");
    if (publicationResult.status === "fulfilled") setPublications(publicationResult.value);
    else failed.push("publicações");
    if (noteResult.status === "fulfilled") setNotes(noteResult.value.items);
    else failed.push("anotações");
    setLoadIssues(failed);
    setHistoryLoaded(true);
  }, [id, originTaskId, pendingOnly, loadCourtMovements, loadCourtPublications, loadCourtCaseNotes]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return run("Carregando histórico…", load);
    });
    return () => { cancelled = true; };
  }, [load, run]);

  const sync = () => run("Consultando processo…", async () => {
    const failures: string[] = [];
    // DJEN goes first so a confirmed publication is available even if DataJud fails later.
    if (canQueryPublications) {
      try {
        const result = await api.syncCourtPublications(id);
        if (!mounted.current) return;
        setPublications(result);
        if (publications && publications.items.length > result.items.length && result.nextCursor) {
          setNotice("Histórico atualizado. Use Carregar mais publicações salvas para voltar aos itens anteriores.");
        }
      } catch (error) {
        if (!mounted.current) return;
        failures.push(failureMessage(error, "Não foi possível consultar o DJEN."));
        if (error instanceof WorkApiError && [401, 403, 429].includes(error.status)) {
          setIssue(failures.join(" "));
          return;
        }
      }
    }
    if (canQueryMovements) {
      if (canQueryPublications) {
        setBusy("Aguardando intervalo entre consultas…");
        await new Promise<void>((resolve) => setTimeout(resolve, 10_000));
      }
      if (!mounted.current) return;
      setBusy("Consultando andamentos…");
      try {
        const result = await api.syncCourtMovements(id);
        if (mounted.current) setMovements(result);
      } catch (error) {
        failures.push(failureMessage(error, "Não foi possível consultar os andamentos."));
      }
    }
    if (mounted.current && failures.length) setIssue(failures.join(" "));
  }, true);

  const saveNote = () => run("Salvando anotação…", async () => {
    const note = await api.createCourtCaseNote(id, body);
    setNotes((current) => [note, ...current.filter((item) => item.id !== note.id)]);
    setBody("");
    setShowNote(false);
    setNotice("Anotação salva no histórico do processo.");
  }, true);

  const reviewPublication = (item: Publications["items"][number]) => run("Salvando conferência…", async () => {
    const status = item.review.status === "reviewed" ? "pending" : "reviewed";
    const review = await api.setCourtPublicationReview(id, item.sourceHash, status, item.review.updatedAt);
    setPublications((current) => current ? {
      ...current,
      items: current.items.map((candidate) => candidate.sourceHash === item.sourceHash ? { ...candidate, review } : candidate),
    } : current);
    setNotice(status === "reviewed" ? "Marcada como conferida internamente." : "Publicação devolvida para conferência interna.");
  }, true);

  const cursor = publications?.nextCursor;
  const loadMore = () => {
    if (!cursor) return;
    void run("Carregando mais publicações…", async () => {
      const next = await loadCourtPublications(id, cursor, undefined, pendingOnly);
      setPublications((current) => {
        if (!current || current.nextCursor !== cursor) return current;
        const seen = new Set(current.items.map((item) => item.sourceHash));
        return { ...next, items: [...current.items, ...next.items.filter((item) => !seen.has(item.sourceHash))] };
      });
      setVisibleCount((count) => count + pageSize);
    });
  };

  const events: TimelineEvent[] = [
    ...(movements?.items ?? []).map((item) => ({ kind: "movements" as const, id: `movement:${item.sourceHash}`, ...timelineDate(item.sourceDate), item })),
    ...(publications?.items ?? []).map((item) => ({ kind: "publications" as const, id: `publication:${item.sourceHash}`, day: item.availableOn ?? "", time: "", item })),
    ...notes.map((item) => ({ kind: "notes" as const, id: `note:${item.id}`, ...timelineDate(item.createdAt), item })),
  ];
  const canLoadPublications = Boolean(cursor && (filter === "all" || filter === "publications"));
  const oldestPublicationDay = canLoadPublications ? publications?.items.at(-1)?.availableOn : null;
  const matching = events.filter((event) =>
    (filter === "all" || event.kind === filter) && (!oldestPublicationDay || event.day >= oldestPublicationDay))
    .sort((a, b) => b.day.localeCompare(a.day) || b.time.localeCompare(a.time) || b.id.localeCompare(a.id));
  const visible = matching.slice(0, visibleCount);

  const openOfficial = (url: string) => {
    void Linking.openURL(url).catch(() => setIssue("Não foi possível abrir o endereço oficial."));
  };

  function openDeadline(item: Publication) {
    if (deadlineDraft && deadlineDraft.sourceHash !== item.sourceHash) {
      setIssue("Já existe um rascunho de prazo. Continue ou descarte o rascunho antes de abrir outro.");
      return;
    }
    if (!deadlineDraft) setDeadlineDraft(item);
    setIssue("");
    setDeadlineOpen(true);
  }

  function clearDeadlineDraft() {
    setDeadlineOpen(false);
    setDeadlineDraft(null);
    requestAnimationFrame(() => deadlineTrigger.current?.focus?.());
  }

  return <Card>
    <Heading>{pendingOnly ? "Publicações para conferir" : originTaskId ? "Publicação de origem" : "Linha do tempo do processo"}</Heading>
    {focused ? <ActionButton label="Ver histórico completo" secondary disabled={Boolean(busy || deadlineDraft)}
      onPress={() => router.setParams({ task: undefined, pending: undefined })} /> : null}
    {deadlineDraft ? <CourtDeadlineDrawer publication={deadlineDraft} visible={deadlineOpen} active={active}
      returnFocusRef={deadlineTrigger} onClose={() => setDeadlineOpen(false)} onDiscard={clearDeadlineDraft}
      onSave={async (input) => {
        const saved = await api.saveCourtPublicationDeadline(id, deadlineDraft.sourceHash, input);
        setPublications((current) => current ? {
          ...current, items: current.items.map((item) => item.sourceHash === deadlineDraft.sourceHash
            ? { ...item, agendaDeadline: saved } : item),
        } : current);
        clearDeadlineDraft();
        setNotice(`Prazo registrado na Agenda para ${isoDateToInput(saved.dueOn)}.`);
      }} /> : null}
    {deadlineDraft && !deadlineOpen ? <ActionButton label="Continuar rascunho de prazo" secondary
      onPress={() => setDeadlineOpen(true)} /> : null}
    <View style={timelineStyles.actions}>
      {!focused && owner && active && validNumber && (canQueryPublications || canQueryMovements) ? <ActionButton
        label={canQueryPublications && canQueryMovements ? "Consultar DJEN e DataJud"
          : canQueryPublications ? "Buscar publicações no DJEN" : "Buscar andamentos no DataJud"}
        accessibilityHint="Consulta publicações no DJEN e/ou andamentos no DataJud para este processo salvo."
        disabled={Boolean(busy)} onPress={() => void sync()} /> : null}
      {!focused && active ? <ActionButton label={showNote ? "Recolher anotação" : "Nova anotação"} secondary expanded={showNote}
        disabled={Boolean(busy)} onPress={() => setShowNote(!showNote)} /> : null}
    </View>
    {!historyLoaded && !issue ? <SkeletonGroup label="Carregando histórico do processo" testID="court-timeline-skeleton">
      {[0, 1, 2].map((item) => <View key={item} style={styles.tight}>
        <Skeleton width="42%" height={16} />
        <SkeletonLines count={2} />
      </View>)}
    </SkeletonGroup> : null}
    {busy && historyLoaded ? <Text accessibilityLiveRegion="polite" style={styles.small}>Atualizando histórico salvo…</Text> : null}
    {issue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{issue}</Text> : null}
    {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
    {loadIssues.length ? <Text style={styles.error}>Não foi possível carregar {loadIssues.join(", ")}.</Text> : null}
    {issue || loadIssues.length ? <ActionButton label="Recarregar histórico salvo" secondary disabled={Boolean(busy)}
      onPress={() => void run("Carregando histórico…", load)} /> : null}
    <View style={styles.tight} accessibilityLiveRegion="polite">
      {movements ? <SourceStatus name="DataJud/CNJ" enabled={canQueryMovements} sync={movements.sync} /> : null}
      {publications ? <SourceStatus name="DJEN" enabled={canQueryPublications} sync={publications.sync} /> : null}
    </View>
    {!active ? <Text style={styles.small}>Processo arquivado. Histórico disponível para leitura.</Text> : null}
    {showNote && active ? <View style={styles.tight}>
      <AccessibleTextInput accessibilityLabel="Nova anotação interna do processo"
        placeholder="Registre uma ligação, orientação ou providência…" placeholderTextColor={colors.muted}
        value={body} onChangeText={setBody} editable={!busy} maxLength={8000}
        multiline textAlignVertical="top" style={[styles.input, timelineStyles.noteInput]} />
      <Text style={styles.small}>Registro interno do escritório · {body.length}/8000 caracteres.</Text>
      <ActionButton label="Adicionar anotação ao histórico" disabled={Boolean(busy) || !body.trim()} onPress={() => void saveNote()} />
    </View> : null}

    {!focused ? <View style={timelineStyles.actions} accessibilityLabel="Filtrar histórico">
      {filters.map(({ key, label }) => <ActionButton key={key} compact secondary={filter !== key}
        label={label} accessibilityLabel={filter === key ? `${label}, filtro ativo` : label}
        onPress={() => { setFilter(key); setVisibleCount(pageSize); }} />)}
    </View> : null}
    {visible.map((event, index) => {
      const newDay = index === 0 || visible[index - 1]?.day !== event.day;
      return <Fragment key={event.id}>
        {newDay ? <Text accessibilityRole="header" style={styles.strong}>
          {event.day ? dayFormatter.format(new Date(`${event.day}T12:00:00Z`)) : "Data não informada"}
        </Text> : null}
        <TimelineEventRow event={event} expanded={expanded === event.id}
          last={visible[index + 1]?.day !== event.day}
          toggle={() => setExpanded((current) => current === event.id ? null : event.id)}
          active={active} busy={timelineActionsBusy} openOfficial={openOfficial} reviewPublication={reviewPublication}
          onTask={(origin) => startTask({ caseId: id, courtCase, origin })}
          onDeadline={openDeadline} deadlineTrigger={deadlineTrigger}
          onAgenda={(day) => router.push({ pathname: "/agenda", params: { day } })} />
      </Fragment>;
    })}
    {historyLoaded && !visible.length && !busy && !loadIssues.length ? <Text style={styles.small}>{originTaskId
      ? "A publicação desta atividade não está disponível no histórico salvo deste processo." : pendingOnly ? "Nenhuma publicação salva aguarda conferência neste processo." : "Nenhum evento salvo para este filtro."}</Text> : null}
    {visible.length < matching.length ? <ActionButton label="Mostrar mais eventos" secondary
      onPress={() => setVisibleCount((count) => count + pageSize)} />
      : canLoadPublications ? <ActionButton label="Carregar mais publicações salvas" secondary disabled={Boolean(busy)} onPress={loadMore} /> : null}
    <Text style={styles.small}>Confira os registros oficiais para confirmar ciência e prazos.</Text>
    {publications ? <ActionButton label="Abrir consulta oficial do DJEN" secondary onPress={() => openOfficial(publications.sourceUrl)} /> : null}
    {children}
  </Card>;
}

function SourceStatus({ name, enabled, sync }: { name: string; enabled: boolean; sync: Movements["sync"] | Publications["sync"] }) {
  const detail = sync.status === "not_checked" && !enabled ? "Consulta indisponível neste processo." : syncSummary(sync);
  const timestamp = sync.checkedAt ? ` Última consulta em ${new Date(sync.checkedAt).toLocaleString("pt-BR")}.` : "";
  return <Text style={styles.small}><Text style={styles.strong}>{name}</Text> · {detail}{timestamp}</Text>;
}

function TimelineEventRow({ event, expanded, last, toggle, active, busy, openOfficial, reviewPublication, onTask, onDeadline, deadlineTrigger, onAgenda }: {
  event: TimelineEvent;
  expanded: boolean;
  last: boolean;
  toggle: () => void;
  active: boolean;
  busy: boolean;
  openOfficial: (url: string) => void;
  reviewPublication: (item: Publication) => Promise<void>;
  onTask: (item: Publication) => void;
  onDeadline: (item: Publication) => void;
  deadlineTrigger: RefObject<ViewInstance | null>;
  onAgenda: (day: string) => void;
}) {
  let source: string;
  let title: string;
  let detail: ReactNode;
  if (event.kind === "notes") {
    source = "Escritório · Anotação";
    title = event.item.body;
    detail = <Text selectable style={styles.text}>{title}</Text>;
  } else if (event.kind === "movements") {
    source = "DataJud/CNJ · Andamento";
    title = event.item.name;
    detail = <>
      <Text selectable style={styles.text}>{title}</Text>
      {event.item.code || event.item.grade ? <Text style={styles.small}>{[event.item.code && `Código ${event.item.code}`, event.item.grade].filter(Boolean).join(" · ")}</Text> : null}
      <Text style={styles.small}>Recebido pelo app em {new Date(event.item.firstSeenAt).toLocaleString("pt-BR")}.</Text>
    </>;
  } else {
    const item = event.item;
    const reviewed = item.review.status === "reviewed";
    const details = item.details;
    const movement = details?.movement;
    source = ["DJEN", item.tribunalCode, movement && item.communicationType, item.environment === "homologation" ? "Homologação" : null].filter(Boolean).join(" · ");
    title = movement?.title || item.communicationType || "Publicação";
    detail = <>
      {movement ? <Text style={styles.small}>Movimento citado · seq. {movement.sequence} · {isoDateToInput(movement.occurredOn)}</Text> : null}
      {details?.courtUnit ? <Text style={styles.small}>Órgão · {details.courtUnit}</Text> : null}
      {details?.caseClass ? <Text style={styles.small}>Classe · {details.caseClass}</Text> : null}
      {details?.documentType ? <Text style={styles.small}>Tipo de documento · {details.documentType}</Text> : null}
      {details?.communicationNumber ? <Text style={styles.small}>Nº da comunicação · {details.communicationNumber}</Text> : null}
      {details?.excerpt ? <>
        <Text style={styles.eyebrow}>{details.excerptTruncated ? "Trecho da publicação" : "Texto da publicação"}</Text>
        <Text selectable style={styles.text}>{details.excerpt}{details.excerptTruncated ? "…" : ""}</Text>
      </> : <Text style={styles.small}>Texto indisponível neste registro. Confira a certidão oficial.</Text>}
      {item.availableOn ? <Text style={styles.small}>Disponibilizada no DJEN em {isoDateToInput(item.availableOn)}.</Text> : null}
      <Text style={styles.small}>Recebida pelo app em {new Date(item.firstSeenAt).toLocaleString("pt-BR")}.</Text>
      {item.deadlineMention ? <Text style={styles.small}>
        Início do prazo informado no texto: {isoDateToInput(item.deadlineMention.startOn)}.
        {item.deadlineMention.earlyReadingQualification ? " A publicação ressalva a leitura antecipada no Projudi." : ""}
      </Text> : null}
      {item.deadlineSourceInactive ? <Text style={styles.notice}>Publicação inativa ou cancelada na fonte. Confira eventual prazo já registrado.</Text> : null}
      {item.agendaDeadline ? <Text style={styles.notice}>
        {item.agendaDeadline.status === "done" ? "Prazo concluído" : item.agendaDeadline.status === "cancelled" ? "Prazo cancelado" : "Prazo registrado na Agenda"} · {isoDateToInput(item.agendaDeadline.dueOn)}
      </Text> : null}
      {item.review.reviewedAt ? <Text style={styles.small}>Conferida em {new Date(item.review.reviewedAt).toLocaleString("pt-BR")}.</Text> : null}
      <View style={timelineStyles.actions}>
        {active ? <ActionButton label={reviewed ? "Voltar para pendentes de conferência" : "Marcar publicação como conferida"}
          secondary disabled={busy || (reviewed && !item.review.updatedAt)} onPress={() => void reviewPublication(item)} /> : null}
        <ActionButton label="Abrir certidão oficial" secondary onPress={() => openOfficial(item.certificateUrl)} />
        {active && !item.deadlineSourceInactive ? <ActionButton label="Criar tarefa" secondary disabled={busy}
          onPress={() => onTask(item)} /> : null}
        {active && item.environment === "production" && !item.deadlineSourceInactive
          && (!item.agendaDeadline || ["todo", "in_progress"].includes(item.agendaDeadline.status)) ? <ActionButton
          label={item.agendaDeadline ? "Editar prazo" : "Criar prazo"} ref={deadlineTrigger} disabled={busy}
          onPress={() => onDeadline(item)} /> : null}
        {item.agendaDeadline ? <ActionButton label="Abrir Agenda" secondary onPress={() => onAgenda(item.agendaDeadline!.dueOn)} /> : null}
      </View>
    </>;
  }

  const hour = event.time ? new Date(event.time).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
  const review = event.kind === "publications" ? event.item.review.status === "reviewed" ? "Conferida" : "Pendente de conferência" : "";
  return <TimelineEntry source={source} date={[hour, review].filter(Boolean).join(" · ")} last={last}>
    <TimelineDisclosure title={title} expanded={expanded} toggle={toggle} />
    {!expanded && event.kind === "publications" && event.item.details?.movement ? <Text style={styles.small}>
      Ato citado em {isoDateToInput(event.item.details.movement.occurredOn)}
    </Text> : null}
    {!expanded && event.kind === "publications" && event.item.deadlineMention ? <Text style={styles.badge}>
      Início de prazo citado · {isoDateToInput(event.item.deadlineMention.startOn)}
    </Text> : null}
    {expanded ? <View style={styles.tight}>{detail}</View> : null}
  </TimelineEntry>;
}

function TimelineDisclosure({ title, expanded, toggle }: { title: string; expanded: boolean; toggle: () => void }) {
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityState={{ expanded }} accessibilityHint="Mostra os detalhes do evento"
      onPress={toggle} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => [timelineStyles.eventButton, focused && styles.focused, pressed && styles.pressed]}>
      <Text numberOfLines={expanded ? undefined : 2} style={[styles.strong, styles.flexible]}>{title}</Text>
      <Ionicons accessible={false} name={expanded ? "chevron-up" : "chevron-down"} size={18} color={colors.wine} />
    </Pressable>;
}

const timelineStyles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  noteInput: { minHeight: 132 },
  eventButton: { flexDirection: "row", minHeight: 48, alignItems: "center", justifyContent: "space-between", gap: 8 },
});
