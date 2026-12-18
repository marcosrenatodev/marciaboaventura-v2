import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { TourAnchor } from "@/TourAnchors";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Switch, Text, View, type TextInputInstance, type ViewInstance } from "react-native";
import { ActionButton, Card, Heading, Screen, TaskList } from "@/components/Ui";
import { FormDrawer } from "@/components/FormDrawer";
import { Skeleton, SkeletonGroup, SkeletonLines } from "@/components/Skeleton";
import { appointments } from "@/demo";
import { useAuth } from "@/auth";
import { useWorkData } from "@/work-api";
import { interval, useAgendaList } from "@/use-agenda-window";
import { AgendaMonth } from "@/AgendaMonth";
import { DateField } from "@/components/DateField";
import { colors, styles } from "@/theme";
import { normalizeWorkspaceSearch, relationSearchKey } from "@/search";
import { BrowseToolbar } from "@/components/BrowseToolbar";
import { AgendaContextPicker, TaskOrigin } from "@/components/TaskContext";
import { useWorkspaceSearchNavigation, type TaskLink } from "@/WorkspaceSearchNavigation";
import { dateInputToIso, isoDateToInput, zonedInstantToInputs, zonedInputsToInstant } from "@/zoned-time";

type AgendaView = "calendar" | "tasks";
type CalendarTarget = { kind: "task" | "appointment"; id: string };

function deviceTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";
}

function taskRank(status?: string) {
  return status === "in_progress" ? 0 : status === "todo" ? 1 : status === "done" ? 2 : 3;
}

function formatAgendaTime(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 4);
  return digits.length > 2 ? digits.slice(0, 2) + ":" + digits.slice(2) : digits;
}

export default function AgendaScreen() {
  const router = useRouter();
  const openPublication = (caseId: string, taskId: string) =>
    router.push({ pathname: "/processo/[id]", params: { id: caseId, task: taskId } });
  const params = useLocalSearchParams<{ quick?: string | string[]; draft?: string; day?: string; view?: string; status?: string; item?: string; from?: string }>();
  const quickAction = Array.isArray(params.quick) ? params.quick[0] : params.quick;
  const quickTask = quickAction === "task";
  const quickAppointment = quickAction === "appointment";
  const agendaDay = typeof params.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.day)
    ? dateInputToIso(isoDateToInput(params.day)) ?? undefined : undefined;
  const searchNavigation = useWorkspaceSearchNavigation();
  const searchQuery = searchNavigation.searchQueries.agenda;
  const normalizedSearch = normalizeWorkspaceSearch(searchQuery);
  const taskTitleInput = useRef<TextInputInstance>(null);
  const appointmentTitleInput = useRef<TextInputInstance>(null);
  const taskDateInput = useRef<TextInputInstance>(null);
  const appointmentDateInput = useRef<TextInputInstance>(null);
  const formTrigger = useRef<ViewInstance>(null);
  const { demoMode } = useAuth();
  const api = useWorkData();
  const hasLoadedWorkspace = Boolean(api.sessionInfo);
  const initialWorkspaceLoad = api.loading && !hasLoadedWorkspace;
  const requestedView = params.view === "tasks" || params.view === "calendar" ? params.view : undefined;
  const [view, setView] = useState<{ tab: AgendaView; day?: string }>({ tab: quickTask ? "tasks" : "calendar", day: agendaDay });
  const setActiveView = (tab: AgendaView) => {
    setView({ tab, day: agendaDay });
    if (requestedView && requestedView !== tab) router.setParams({ view: undefined, item: undefined });
  };
  const currentView: AgendaView = quickTask ? "tasks" : quickAppointment ? "calendar" : requestedView ?? (view.day === agendaDay ? view.tab : "calendar");
  const itemId = !quickAction && typeof params.item === "string" && params.item ? params.item : undefined;
  const openOnly = !itemId && currentView === "tasks" && params.status === "open";
  const list = useAgendaList(currentView, searchQuery, openOnly, !demoMode, itemId);
  const changeSearch = (text: string) => {
    if (itemId) router.setParams({ item: undefined });
    searchNavigation.setSearchQuery("agenda", text);
  };
  const [taskFormOpen, setTaskFormOpen] = useState(false);
  const [appointmentFormOpen, setAppointmentFormOpen] = useState(false);
  const [formNavigationVersion, setFormNavigationVersion] = useState(0);
  const [title, setTitle] = useState("");
  const [taskDate, setTaskDate] = useState("");
  const [link, setLink] = useState<TaskLink>({ matterId: null });
  const [taskTime, setTaskTime] = useState("");
  const [notes, setNotes] = useState("");
  const linked = link.matterId || link.caseId || link.clientId || link.origin;
  const [appointmentTitle, setAppointmentTitle] = useState("");
  const [appointmentLink, setAppointmentLink] = useState<TaskLink>({ matterId: null });
  const [appointmentNotes, setAppointmentNotes] = useState("");
  const [appointmentDate, setAppointmentDate] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [location, setLocation] = useState("");
  const [appointmentTimeZone, setAppointmentTimeZone] = useState(deviceTimeZone);
  const [editingAppointmentId, setEditingAppointmentId] = useState<string | null>(null);
  const [editingAppointmentVersion, setEditingAppointmentVersion] = useState<string | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingTaskVersion, setEditingTaskVersion] = useState<string | null>(null);
  const [taskFormMessage, setTaskFormMessage] = useState("");
  const [appointmentFormMessage, setAppointmentFormMessage] = useState("");
  const [taskDateIssue, setTaskDateIssue] = useState("");
  const [appointmentDateIssue, setAppointmentDateIssue] = useState("");
  const [calendarConnected, setCalendarConnected] = useState(false);
  const [sendTaskToCalendar, setSendTaskToCalendar] = useState(false);
  const [sendAppointmentToCalendar, setSendAppointmentToCalendar] = useState(false);
  const [calendarRetry, setCalendarRetry] = useState<CalendarTarget | null>(null);
  const [calendarRetryBusy, setCalendarRetryBusy] = useState(false);
  const [noticeMessage, setNoticeMessage] = useState("");
  const [taskRowMessages, setTaskRowMessages] = useState<Record<string, string>>({});
  const [appointmentRowMessages, setAppointmentRowMessages] = useState<Record<string, string>>({});
  const [pendingTaskDiscard, setPendingTaskDiscard] = useState(false);
  const [pendingAppointmentDiscard, setPendingAppointmentDiscard] = useState(false);
  const [pendingAppointmentCancellationId, setPendingAppointmentCancellationId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingAppointment, setSavingAppointment] = useState(false);
  const [taskStatusSavingId, setTaskStatusSavingId] = useState<string | null>(null);
  const [appointmentStatusSavingId, setAppointmentStatusSavingId] = useState<string | null>(null);
  // Wait for the focused route to accept or reject the incoming context. The
  // drawer must not accept typing while the original link is still in transit.
  const [readyTask, setReadyTask] = useState<string>();
  const [readyAppointment, setReadyAppointment] = useState<string>();
  const isTaskFormOpen = quickTask ? !params.draft || readyTask === params.draft : taskFormOpen;
  const isAppointmentFormOpen = quickAppointment ? !params.draft || readyAppointment === params.draft : appointmentFormOpen;

  const { googleCalendarRequest } = api;
  useEffect(() => {
    if ((!isTaskFormOpen && !isAppointmentFormOpen) || demoMode || !api.sessionInfo) return;
    let active = true;
    void googleCalendarRequest<{ configured: boolean; email: string | null }>().then((status) => {
      if (active) setCalendarConnected(status.configured && Boolean(status.email));
    }, () => { if (active) setCalendarConnected(false); });
    return () => { active = false; };
  }, [api.sessionInfo, demoMode, googleCalendarRequest, isTaskFormOpen, isAppointmentFormOpen]);

  async function addSavedItemToCalendar(target: CalendarTarget, savedMessage: string) {
    try {
      await googleCalendarRequest("events", target);
      setCalendarRetry((current) => current?.id === target.id ? null : current);
      setNoticeMessage(savedMessage + " Adicionado ao Google Agenda.");
    } catch {
      setCalendarRetry(target);
      setNoticeMessage(savedMessage + " Não foi possível adicionar ao Google Agenda.");
    }
  }
  const [taskPending, setTaskPending] = useState(false);
  const [appointmentPending, setAppointmentPending] = useState(false);
  const [taskSource, setTaskSource] = useState<TaskLink | null>(null);
  const [appointmentSource, setAppointmentSource] = useState<TaskLink | null>(null);
  const [returnSource, setReturnSource] = useState<TaskLink | null>(null);
  const [taskExpired, setTaskExpired] = useState(false);
  const [appointmentExpired, setAppointmentExpired] = useState(false);
  const [conflict, setConflict] = useState("");
  const [checkIssue, setCheckIssue] = useState(false);
  const startInputRef = useRef<TextInputInstance>(null);
  const endInputRef = useRef<TextInputInstance>(null);
  const savingLock = useRef(false);
  const backToSource = () => {
    if (!returnSource) return;
    setReturnSource(null);
    if (returnSource.fromClientFile && returnSource.clientId) {
      router.navigate({ pathname: "/clientes", params: { id: returnSource.clientId } });
    } else if (returnSource.caseId) router.dismissTo({ pathname: "/processo/[id]", params: { id: returnSource.caseId } });
    else {
      searchNavigation.setProcessesView(returnSource.clientId ? "clients" : "matters");
      searchNavigation.setExpanded(returnSource.clientId || returnSource.matterId || null);
      router.navigate("/processos");
    }
  };

  const clearQuickAction = () => {
    if (quickTask || quickAppointment) router.setParams({ quick: undefined, draft: undefined });
  };
  const openTaskForm = (date?: string) => {
    if (date && (editingTaskId || title.trim() || taskDate.trim() || linked || taskTime || notes.trim())) {
      setNoticeMessage("Há um rascunho de tarefa. Continue ou descarte-o antes de criar outra para este dia.");
      return;
    }
    if (date) setTaskDate(isoDateToInput(date));
    setActiveView("tasks");
    setReturnSource(null);
    setTaskFormOpen(true);
    setAppointmentFormOpen(false); setSendAppointmentToCalendar(false);
    setPendingTaskDiscard(false);
    setTaskFormMessage("");
    setNoticeMessage("");
    setFormNavigationVersion((version) => version + 1);
  };
  const closeTaskForm = () => {
    setActiveView("tasks");
    setTaskFormOpen(false); setSendTaskToCalendar(false);
    setTaskPending(false);
    setPendingTaskDiscard(false);
    setTaskFormMessage("");
    clearQuickAction();
  };
  const discardTaskDraft = () => {
    setTaskSource(null); setTaskExpired(false); setTaskDateIssue("");
    setTitle("");
    setTaskDate("");
    setLink({ matterId: null }); setTaskTime(""); setNotes("");
    setEditingTaskId(null);
    setEditingTaskVersion(null);
    closeTaskForm();
  };
  const hasAppointmentDraft = Boolean(editingAppointmentId || appointmentTitle.trim() || appointmentDate.trim() ||
    startsAt.trim() || endsAt.trim() || location.trim() || appointmentNotes.trim() ||
    appointmentLink.caseId || appointmentLink.matterId || appointmentLink.clientId);
  const openAppointmentForm = (date?: string) => {
    if (date && hasAppointmentDraft) {
      setNoticeMessage("Há um rascunho de compromisso. Continue ou descarte-o antes de criar outro para este dia.");
      return;
    }
    if (date) setAppointmentDate(isoDateToInput(date));
    setActiveView("calendar");
    setAppointmentFormOpen(true);
    setTaskFormOpen(false); setSendTaskToCalendar(false);
    setPendingAppointmentDiscard(false);
    setAppointmentFormMessage("");
    setReturnSource(null);
    setNoticeMessage("");
    setFormNavigationVersion((version) => version + 1);
  };
  const closeAppointmentForm = () => {
    setActiveView("calendar");
    setAppointmentPending(false); setConflict(""); setCheckIssue(false);
    setAppointmentFormOpen(false); setSendAppointmentToCalendar(false);
    setPendingAppointmentDiscard(false);
    setAppointmentFormMessage("");
    if (quickAppointment) clearQuickAction();
  };
  const discardAppointmentDraft = () => {
    setAppointmentNotes(""); setAppointmentLink({ matterId: null });
    setAppointmentTitle("");
    setAppointmentDate("");
    setStartsAt("");
    setEndsAt("");
    setLocation("");
    setEditingAppointmentId(null);
    setEditingAppointmentVersion(null);
    setAppointmentTimeZone(deviceTimeZone());
    closeAppointmentForm();
    setAppointmentSource(null); setAppointmentExpired(false); setAppointmentDateIssue("");
  };
  const switchView = (view: AgendaView) => {
    setActiveView(view);
    if (view === "calendar") {
      setTaskFormOpen(false); setSendTaskToCalendar(false);
      setPendingTaskDiscard(false);
      clearQuickAction();
    } else {
      setAppointmentFormOpen(false); setSendAppointmentToCalendar(false);
      setPendingAppointmentDiscard(false);
    }
    setNoticeMessage("");
  };

  const saveTask = () => {
    if (savingLock.current) return;
    if (taskPending || taskExpired) { setTaskFormMessage("Escolha um vínculo ou confirme como deseja continuar."); return; }
    if (!title.trim() || saving) { setTaskFormMessage("Informe um título para a tarefa."); return; }
    if (editingTaskId && !editingTaskVersion) { setTaskFormMessage("Feche e abra novamente esta edição para conferir a versão atual."); return; }
    const scheduledOn = taskDate.trim() ? dateInputToIso(taskDate) : null;
    if (taskDate.trim() && !scheduledOn) { setTaskDateIssue("Informe uma data válida ou deixe o campo vazio."); taskDateInput.current?.focus(); return; }
    setTaskDateIssue("");
    if (taskTime && (!scheduledOn || !/^([01]\d|2[0-3]):[0-5]\d$/.test(taskTime))) {
      setTaskFormMessage("Para usar um horário, informe a data e a hora no formato HH:MM."); return;
    }
    const input = { title: title.trim(), scheduledOn, taskTime: taskTime || null, notes: notes.trim() || null,
      matterId: link.matterId, caseId: link.caseId ?? null, clientId: link.clientId ?? null };
    savingLock.current = true;
    setSaving(true);
    setTaskFormMessage("");
    setNoticeMessage("");
    const wasEditing = Boolean(editingTaskId);
    const operation = editingTaskId && editingTaskVersion
      ? api.updateTask(editingTaskId, { ...input, expectedUpdatedAt: editingTaskVersion })
      : api.createTask({ ...input, origin: link.origin ? { caseId: link.origin.caseId, sourceHash: link.origin.sourceHash } : undefined });
    void operation.then(async (created) => {
      setActiveView("tasks");
      setReturnSource(taskSource); setTaskSource(null);
      setTitle(""); setTaskDate(""); setLink({ matterId: null }); setTaskTime(""); setNotes(""); setEditingTaskId(null); setEditingTaskVersion(null);
      setTaskFormOpen(false); setSendTaskToCalendar(false); clearQuickAction();
      const message = wasEditing ? "Alterações da tarefa salvas." : "Tarefa cadastrada.";
      setNoticeMessage(message);
      if (created && sendTaskToCalendar && calendarConnected && scheduledOn) {
        await addSavedItemToCalendar({ kind: "task", id: created.id }, message);
      }
    }, (error: unknown) => setTaskFormMessage(error instanceof Error ? error.message : "Não foi possível salvar a tarefa."))
      .finally(() => { savingLock.current = false; setSaving(false); });
  };

  const saveAppointment = (confirmed = false) => {
    if (savingLock.current) return;
    if (appointmentPending || appointmentExpired) { setAppointmentFormMessage("Escolha um vínculo ou confirme como deseja continuar."); return; }
    if (!appointmentTitle.trim() || savingAppointment) { setAppointmentFormMessage("Informe um título para o compromisso."); return; }
    if (!dateInputToIso(appointmentDate)) { setAppointmentDateIssue("Informe uma data válida no formato DD/MM/AAAA."); appointmentDateInput.current?.focus(); return; }
    setAppointmentDateIssue("");
    const start = zonedInputsToInstant(appointmentDate, startsAt, appointmentTimeZone);
    const end = zonedInputsToInstant(appointmentDate, endsAt, appointmentTimeZone);
    const timeError = (status: "invalid" | "nonexistent" | "ambiguous") => status === "nonexistent"
      ? "Esse horário não existe no fuso escolhido por causa da mudança de relógio. Escolha outro horário."
      : status === "ambiguous" ? "Esse horário ocorre duas vezes no fuso escolhido. Escolha outro horário para evitar dúvida."
        : "Informe uma data e horários válidos.";
    if (start.status !== "ok") { setAppointmentFormMessage(startsAt ? timeError(start.status) : "Informe o horário de início."); startInputRef.current?.focus(); return; }
    if (end.status !== "ok") { setAppointmentFormMessage(endsAt ? timeError(end.status) : "Informe o horário de término."); endInputRef.current?.focus(); return; }
    if (Date.parse(end.iso) <= Date.parse(start.iso)) { setAppointmentFormMessage("O término precisa ser depois do início."); return; }
    if (editingAppointmentId && !editingAppointmentVersion) { setAppointmentFormMessage("Feche e abra novamente esta edição para conferir a versão atual."); return; }
    savingLock.current = true;
    setSavingAppointment(true);
    setAppointmentFormMessage("");
    setNoticeMessage("");
    const wasEditing = Boolean(editingAppointmentId);
    const { caseId, matterId, clientId } = appointmentLink;
    // Older records can contain both IDs. Keep them until a replacement is chosen.
    const context = editingAppointmentId && caseId && matterId ? {} : {
      caseId: caseId ?? null, matterId, clientId: clientId ?? null,
    };
    const fields = { ...context, title: appointmentTitle.trim(), startsAt: start.iso, endsAt: end.iso,
      location: location.trim() || null, notes: appointmentNotes.trim() || null };
    const submit = async () => {
      if (!confirmed) {
        const overlaps = api.appointments.some(item => item.id !== editingAppointmentId && item.status === "scheduled" &&
          Date.parse(item.startsAt) < Date.parse(end.iso) && Date.parse(item.endsAt) > Date.parse(start.iso));
        let busy = overlaps;
        if (!busy && api.appointments.length >= 100) {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 10000);
          try {
            const page = await api.readAgenda({ mode: "conflicts", ...interval(dateInputToIso(appointmentDate)!, 1),
              startsAt: start.iso, endsAt: end.iso, exceptId: editingAppointmentId ?? undefined }, controller.signal);
            busy = !!page.appointments.length;
          } catch {
            setCheckIssue(true);
            return;
          } finally { clearTimeout(timeout); }
        }
        if (busy) { setConflict("Já há um compromisso nesse horário."); return; }
      }
      const created = editingAppointmentId && editingAppointmentVersion
        ? await api.updateAppointment(editingAppointmentId, fields, editingAppointmentVersion)
        : await api.createAppointment({ ...fields, timezone: appointmentTimeZone });
      setReturnSource(appointmentSource);
      discardAppointmentDraft();
      const message = wasEditing ? "Alterações do compromisso salvas." : "Compromisso cadastrado no escritório.";
      setNoticeMessage(message);
      if (created && sendAppointmentToCalendar && calendarConnected) {
        await addSavedItemToCalendar({ kind: "appointment", id: created.id }, message);
      }
    };
    void submit().catch((error: unknown) => setAppointmentFormMessage(error instanceof Error ? error.message : "Não foi possível salvar o compromisso."))
      .finally(() => { savingLock.current = false; setSavingAppointment(false); });
  };

  const changeTaskStatus = (taskId: string, status: "todo" | "done", updatedAt: string) => {
    if (taskStatusSavingId) return;
    setTaskStatusSavingId(taskId);
    setTaskRowMessages((current) => ({ ...current, [taskId]: "" }));
    void api.setTaskStatus(taskId, status, updatedAt).then(() => {
      setTaskRowMessages((current) => ({ ...current, [taskId]: "Tarefa atualizada." }));
    }, (error: unknown) => {
      setTaskRowMessages((current) => ({ ...current, [taskId]: error instanceof Error ? error.message : "Não foi possível atualizar a tarefa." }));
    }).finally(() => setTaskStatusSavingId(null));
  };
  const changeAppointmentStatus = (appointmentId: string, updatedAt: string) => {
    if (appointmentStatusSavingId) return;
    setAppointmentStatusSavingId(appointmentId);
    setAppointmentRowMessages((current) => ({ ...current, [appointmentId]: "" }));
    void api.cancelAppointment(appointmentId, updatedAt).then(() => {
      setAppointmentRowMessages((current) => ({ ...current, [appointmentId]: "Compromisso cancelado." }));
      setPendingAppointmentCancellationId(null);
    }, (error: unknown) => {
      setAppointmentRowMessages((current) => ({ ...current, [appointmentId]: error instanceof Error ? error.message : "Não foi possível cancelar o compromisso." }));
    }).finally(() => setAppointmentStatusSavingId(null));
  };

  const orderedTasks = useMemo(() => [...api.tasks].sort((left, right) => {
    const rank = taskRank(left.status) - taskRank(right.status);
    if (rank) return rank;
    return (left.scheduledOn ?? "9999-12-31").localeCompare(right.scheduledOn ?? "9999-12-31") || (left.taskTime ?? "99").localeCompare(right.taskTime ?? "99") || left.title.localeCompare(right.title, "pt-BR");
  }), [api.tasks]);
  const searchedAppointments = useMemo(() => list.page?.appointments ?? api.appointments.filter((item) => itemId ? item.id === itemId : !normalizedSearch ||
    relationSearchKey(item.title, item.location, item.contextLabel).includes(normalizedSearch))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)), [api.appointments, normalizedSearch, list.page, itemId]);
  const searchedTasks = list.page?.tasks ?? orderedTasks.filter(task => itemId ? task.id === itemId :
    (!openOnly || task.status === "todo" || task.status === "in_progress") &&
    (!normalizedSearch || relationSearchKey(task.title, task.contextLabel).includes(normalizedSearch)));
  const paging = list.pending ? <Text style={styles.small} accessibilityLiveRegion="polite">Buscando na agenda…</Text>
    : list.failed ? <View style={styles.tight}><Text style={styles.error} accessibilityLiveRegion="assertive">Não foi possível consultar a lista completa.</Text>
      <ActionButton secondary label="Tentar carregar a lista novamente" onPress={list.retry} /></View>
    : list.more ? <ActionButton secondary label={currentView === "tasks" ? "Ver mais tarefas" : "Ver mais compromissos"} onPress={list.more} /> : null;
  const hasTaskDraft = Boolean(editingTaskId || title.trim() || taskDate.trim() || linked || taskTime || notes.trim());


  const consumed = useRef<string | null>(null);
  const consumedAppointment = useRef<string | null>(null);
  const { pendingTaskRef } = searchNavigation;
  useFocusEffect(useCallback(() => {
    if (!quickTask || !params.draft || consumed.current === params.draft) return;
    consumed.current = params.draft;
    setReadyTask(params.draft);
    const request = pendingTaskRef.current;
    if (!request || request.key !== params.draft) {
      if (!hasTaskDraft) setTaskExpired(true);
      setTaskFormMessage("O contexto de origem expirou. Confira o vínculo antes de salvar.");
      return;
    }
    pendingTaskRef.current = null;
    setReturnSource(null);
    if (hasTaskDraft || saving) {
      setTaskFormMessage("Você já tinha uma tarefa em edição. Mantivemos o rascunho anterior. Salve ou descarte antes de iniciar outra pela ficha.");
      return;
    }
    setTaskSource(request.link); setTaskExpired(false);
    setLink(request.link);
    setTaskFormMessage("");
    if (request.link.origin) setTitle("Conferir publicação e definir a providência");
  }, [quickTask, params.draft, pendingTaskRef, hasTaskDraft, saving]));

  const { pendingAppointmentRef } = searchNavigation;
  useFocusEffect(useCallback(() => {
    if (!quickAppointment || !params.draft || consumedAppointment.current === params.draft) return;
    consumedAppointment.current = params.draft;
    setReadyAppointment(params.draft);
    const request = pendingAppointmentRef.current;
    if (!request || request.key !== params.draft) {
      if (!hasAppointmentDraft) setAppointmentExpired(true);
      setAppointmentFormMessage("O contexto de origem expirou. Confira o vínculo antes de salvar.");
      return;
    }
    pendingAppointmentRef.current = null;
    setReturnSource(null);
    if (hasAppointmentDraft || savingAppointment) {
      setAppointmentFormMessage("Há um compromisso em edição. Salve ou descarte antes de iniciar outro pela ficha.");
      return;
    }
    setAppointmentSource(request.link); setAppointmentExpired(false);
    setAppointmentLink(request.link);
    setAppointmentFormMessage("");
  }, [quickAppointment, params.draft, pendingAppointmentRef, hasAppointmentDraft, savingAppointment]));

  const taskForm = isTaskFormOpen ? <Card testID="agenda-task-form">
    {link.origin ? <TaskOrigin origin={link.origin} /> : null}
    <Text style={styles.small}>A data da tarefa organiza o trabalho e não confirma prazo judicial.</Text>
    <AccessibleTextInput testID="agenda-task-title-input" ref={taskTitleInput} accessibilityLabel="Título da tarefa" placeholder="Ex.: Separar documentos" placeholderTextColor={colors.muted}
      value={title} onChangeText={(value) => { setTitle(value); setTaskFormMessage(""); }} editable={!saving} maxLength={160} style={styles.input} />
    <DateField inputRef={taskDateInput} testID="agenda-task-date-input" label="Data para organizar" optional value={taskDate}
      onChangeText={(value) => { setTaskDate(value); setTaskDateIssue(""); setTaskFormMessage(""); }} disabled={saving} error={taskDateIssue} />
    <View style={styles.tight}>
      <Text style={styles.inputLabel}>Horário (opcional)</Text>
      <AccessibleTextInput accessibilityLabel="Horário da tarefa" keyboardType="number-pad" placeholder="HH:MM"
        value={taskTime} editable={!saving} maxLength={5} style={styles.input} placeholderTextColor={colors.muted}
        onChangeText={text => {
          setTaskTime(formatAgendaTime(text));
          setTaskFormMessage("");
        }} />
    </View>
    <AgendaContextPicker entry="tarefa" value={link} onPending={setTaskPending} onChange={value => { setLink(value); setTaskExpired(false); setTaskFormMessage(""); }} disabled={saving} />
    <AccessibleTextInput accessibilityLabel="Observação da tarefa" multiline placeholder="Observação (opcional)"
      placeholderTextColor={colors.muted} value={notes} onChangeText={setNotes} editable={!saving} maxLength={4000} style={styles.input} />
    {!editingTaskId && calendarConnected && dateInputToIso(taskDate) ? <View style={styles.actionRow}>
      <Switch accessibilityLabel="Adicionar tarefa ao Google Agenda" value={sendTaskToCalendar} onValueChange={setSendTaskToCalendar} disabled={saving} />
      <Text style={styles.text}>Adicionar ao Google Agenda{taskTime ? " por 30 minutos" : " como evento de dia inteiro"}</Text>
    </View> : null}
    {taskExpired ? <ActionButton compact secondary label="Continuar sem vínculo" onPress={() => {
      setTaskExpired(false); setTaskFormMessage("");
    }} /> : null}
  </Card> : null;
  const taskFormFooter = <View style={styles.tight}>
    {taskFormMessage ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{taskFormMessage}</Text> : null}
    {pendingTaskDiscard ? <>
      <Text accessibilityLiveRegion="assertive" style={styles.small}>{editingTaskId
        ? "Descartar as alterações? A tarefa já salva continuará como está."
        : "Descartar este cadastro? Os campos preenchidos serão apagados; nada foi salvo ainda."}</Text>
      <View style={styles.actionRow}>
        <ActionButton label={editingTaskId ? "Descartar alterações da tarefa" : "Descartar cadastro da tarefa"} disabled={saving} onPress={discardTaskDraft} />
        <ActionButton label="Continuar editando tarefa" secondary disabled={saving} onPress={() => setPendingTaskDiscard(false)} />
      </View>
    </> : <View style={styles.actionRow}>
      <ActionButton label={saving ? "Salvando…" : editingTaskId ? "Salvar alterações da tarefa" : "Cadastrar tarefa"} disabled={saving} onPress={saveTask} />
      <ActionButton label={editingTaskId ? "Cancelar edição da tarefa" : "Cancelar cadastro da tarefa"} secondary disabled={saving} onPress={() => setPendingTaskDiscard(true)} />
    </View>}
  </View>;

  const appointmentForm = isAppointmentFormOpen ? <Card testID="agenda-appointment-form">
    <Text style={styles.small}>Audiências e reuniões são lembretes de trabalho. Confira qualquer prazo no canal oficial.</Text>
    <AccessibleTextInput testID="agenda-appointment-title-input" ref={appointmentTitleInput} accessibilityLabel="Título do compromisso" placeholder="Ex.: Reunião de preparação" placeholderTextColor={colors.muted}
      value={appointmentTitle} onChangeText={(value) => { setAppointmentTitle(value); setAppointmentFormMessage(""); }} editable={!savingAppointment} maxLength={160} style={styles.input} />
    <DateField inputRef={appointmentDateInput} testID="agenda-appointment-date-input" label="Data do compromisso" value={appointmentDate}
      onChangeText={(value) => { setAppointmentDate(value); setConflict(""); setCheckIssue(false); setAppointmentDateIssue(""); setAppointmentFormMessage(""); }} disabled={savingAppointment} error={appointmentDateIssue} />
    <View style={styles.columns}>
      <AccessibleTextInput ref={startInputRef} testID="agenda-appointment-start-input" accessibilityLabel="Horário de início (HH:MM)" placeholder="Início · HH:MM" placeholderTextColor={colors.muted}
        value={startsAt} onChangeText={(value) => { setStartsAt(formatAgendaTime(value)); setConflict(""); setCheckIssue(false); setAppointmentFormMessage(""); }} editable={!savingAppointment} keyboardType="number-pad" maxLength={5} style={[styles.input, styles.flexible]} />
      <AccessibleTextInput ref={endInputRef} testID="agenda-appointment-end-input" accessibilityLabel="Horário de término (HH:MM)" placeholder="Término · HH:MM" placeholderTextColor={colors.muted}
        value={endsAt} onChangeText={(value) => { setEndsAt(formatAgendaTime(value)); setConflict(""); setCheckIssue(false); setAppointmentFormMessage(""); }} editable={!savingAppointment} keyboardType="number-pad" maxLength={5} style={[styles.input, styles.flexible]} />
    </View>
    <AgendaContextPicker entry="compromisso" value={appointmentLink} onPending={setAppointmentPending} onChange={value => { setAppointmentLink(value); setAppointmentExpired(false); setAppointmentFormMessage(""); }} disabled={savingAppointment} />
    <AccessibleTextInput accessibilityLabel="Local do compromisso (opcional)" placeholder="Local ou link (opcional)" placeholderTextColor={colors.muted}
      value={location} onChangeText={(value) => { setLocation(value); setAppointmentFormMessage(""); }} editable={!savingAppointment} maxLength={500} style={styles.input} />
    <AccessibleTextInput accessibilityLabel="Observações do compromisso" placeholder="Observações (opcional)" multiline
      placeholderTextColor={colors.muted} value={appointmentNotes} onChangeText={setAppointmentNotes} editable={!savingAppointment} maxLength={4000} style={styles.input} />
    <Text style={styles.small}>Fuso horário · {appointmentTimeZone}</Text>
    {!editingAppointmentId && calendarConnected ? <View style={styles.actionRow}>
      <Switch accessibilityLabel="Adicionar compromisso ao Google Agenda" value={sendAppointmentToCalendar} onValueChange={setSendAppointmentToCalendar} disabled={savingAppointment} />
      <Text style={styles.text}>Adicionar ao Google Agenda</Text>
    </View> : null}
    {appointmentExpired ? <ActionButton compact secondary label="Continuar sem vínculo" onPress={() => {
      setAppointmentExpired(false); setAppointmentFormMessage("");
    }} /> : null}
  </Card> : null;
  const appointmentFormFooter = <View style={styles.tight}>
    {appointmentFormMessage ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{appointmentFormMessage}</Text> : null}
    {pendingAppointmentDiscard ? <>
      <Text accessibilityLiveRegion="assertive" style={styles.small}>{editingAppointmentId
        ? "Descartar as alterações? O compromisso salvo continuará como está."
        : "Descartar este cadastro? Os campos preenchidos serão apagados; nada foi salvo ainda."}</Text>
      <View style={styles.actionRow}>
        <ActionButton label={editingAppointmentId ? "Descartar alterações do compromisso" : "Descartar cadastro do compromisso"} disabled={savingAppointment} onPress={discardAppointmentDraft} />
        <ActionButton label="Continuar editando compromisso" secondary disabled={savingAppointment} onPress={() => setPendingAppointmentDiscard(false)} />
      </View>
    </> : conflict || checkIssue ? <View style={styles.tight}>
      <Text accessibilityLiveRegion="assertive" style={styles.error}>{conflict || "Não foi possível conferir outros horários."}</Text>
      <View style={styles.actionRow}>
        <ActionButton compact secondary label="Rever horário" disabled={savingAppointment} onPress={() => { setConflict(""); setCheckIssue(false); startInputRef.current?.focus(); }} />
        <ActionButton compact label="Manter mesmo assim" disabled={savingAppointment} onPress={() => saveAppointment(true)} />
      </View>
    </View> : <View style={styles.actionRow}>
      <ActionButton label={savingAppointment ? "Salvando compromisso…" : editingAppointmentId ? "Salvar alterações do compromisso" : "Cadastrar compromisso"} disabled={savingAppointment} onPress={() => saveAppointment()} />
      <ActionButton label={editingAppointmentId ? "Cancelar edição do compromisso" : "Cancelar cadastro do compromisso"} secondary disabled={savingAppointment} onPress={() => setPendingAppointmentDiscard(true)} />
    </View>}
  </View>;

  if (!demoMode) return <Screen eyebrow="Organização" title="Agenda" subtitle="Compromissos e tarefas. Nada aqui confirma prazo processual." tourScreenId="calendar"
    scrollToTop={formNavigationVersion}
    headerAction={currentView === "tasks"
      ? <TourAnchor id="agenda.new-entry"><ActionButton
        testID="agenda-new-entry" label={isTaskFormOpen ? "Fechar formulário de tarefa" : editingTaskId ? "Continuar edição da tarefa" : hasTaskDraft ? "Continuar tarefa" : "Nova tarefa"}
        accessibilityHint={isTaskFormOpen ? "Fecha o formulário mantendo o rascunho para continuar depois." : "Abre o formulário para organizar um próximo passo."}
        ref={formTrigger} secondary={isTaskFormOpen} disabled={saving || savingAppointment} onPress={() => isTaskFormOpen ? closeTaskForm() : openTaskForm()} /></TourAnchor>
      : <View style={styles.actionRow}>
        <ActionButton label="Nova tarefa" compact secondary disabled={saving || savingAppointment} onPress={() => openTaskForm()} />
        <TourAnchor id="agenda.new-entry"><ActionButton
        testID="agenda-new-entry" label={isAppointmentFormOpen ? "Fechar formulário de compromisso" : editingAppointmentId ? "Continuar edição do compromisso" : hasAppointmentDraft ? "Continuar compromisso" : "Novo compromisso"}
        accessibilityHint={isAppointmentFormOpen ? "Fecha o formulário mantendo o rascunho para continuar depois." : "Abre o formulário para anotar uma audiência ou reunião."}
        ref={formTrigger} secondary={isAppointmentFormOpen} disabled={saving || savingAppointment} onPress={() => isAppointmentFormOpen ? closeAppointmentForm() : openAppointmentForm()} /></TourAnchor></View>}>

    <FormDrawer size="compact" visible={isTaskFormOpen && currentView === "tasks"} title={editingTaskId ? "Editar tarefa" : "Nova tarefa"} testID="agenda-task-dialog"
      waitStatus={saving ? { title: "Salvando tarefa…", detail: "Aguarde a confirmação." } : undefined}
      initialFocusRef={taskTitleInput}
      returnFocusRef={formTrigger} onClose={closeTaskForm} footer={isTaskFormOpen && currentView === "tasks" ? taskFormFooter : undefined}>{taskForm}</FormDrawer>
    <FormDrawer visible={isAppointmentFormOpen} title={editingAppointmentId ? "Editar compromisso" : "Novo compromisso"} testID="agenda-appointment-dialog"
      waitStatus={savingAppointment ? { title: "Salvando compromisso…", detail: "Aguarde a confirmação." } : undefined}
      initialFocusRef={appointmentTitleInput}
      returnFocusRef={formTrigger} onClose={closeAppointmentForm} footer={isAppointmentFormOpen ? appointmentFormFooter : undefined}>{appointmentForm}</FormDrawer>
    {!isAppointmentFormOpen ? <View style={styles.actionRow}>
      <ActionButton testID="agenda-view-calendar" compact label={currentView === "calendar" ? "Agenda selecionada" : "Agenda"} secondary={currentView !== "calendar"} disabled={saving || savingAppointment} onPress={() => switchView("calendar")} />
      <ActionButton testID="agenda-view-tasks" compact label={currentView === "tasks" ? "Tarefas selecionadas" : "Tarefas"} secondary={currentView !== "tasks"} disabled={saving || savingAppointment} onPress={() => switchView("tasks")} />
    </View> : null}
    {!isTaskFormOpen && !isAppointmentFormOpen ? <BrowseToolbar label="Buscar na agenda" clearLabel="Limpar busca da agenda"
      placeholder="Buscar por título, cliente, processo ou assunto" query={searchQuery} onQueryChange={changeSearch} /> : null}
    {itemId && !isTaskFormOpen && !isAppointmentFormOpen ? <View style={styles.actionRow}>
      <Text style={styles.small}>{params.from === "client"
        ? currentView === "tasks" ? "Tarefa selecionada na ficha do cliente" : "Compromisso selecionado na ficha do cliente"
        : currentView === "tasks" ? "Tarefa selecionada em Hoje" : "Compromisso selecionado em Hoje"}</Text>
      <ActionButton compact secondary label={searchQuery ? "Ver todos os resultados" : "Ver lista completa"}
        onPress={() => changeSearch(searchQuery)} />
    </View> : null}
    {noticeMessage ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{noticeMessage}</Text> : null}
    {calendarRetry ? <ActionButton label="Tentar adicionar ao Google Agenda novamente" secondary disabled={calendarRetryBusy}
      onPress={() => {
        setCalendarRetryBusy(true);
        void addSavedItemToCalendar(calendarRetry, "Registro salvo no escritório.")
          .finally(() => setCalendarRetryBusy(false));
      }} /> : null}
    {returnSource && !isAppointmentFormOpen && !isTaskFormOpen ? <ActionButton
      label="Voltar para onde estava"
      accessibilityHint="Retorna à ficha de origem."
      secondary
      onPress={backToSource}
    /> : null}
    <View style={currentView === "calendar" && !isAppointmentFormOpen && !itemId && !normalizedSearch ? undefined : { display: "none" }}>
      <AgendaMonth onOpenPublication={openPublication} enabled={currentView === "calendar" && !itemId && !normalizedSearch && !isAppointmentFormOpen} key={agendaDay ?? "today"} initialDay={agendaDay} tasks={api.tasks} appointments={api.appointments} loading={api.loading} initialLoading={initialWorkspaceLoad} issue={api.issue}
        onCreateTaskForDay={(date) => openTaskForm(date)} onCreateAppointmentForDay={(date) => openAppointmentForm(date)} />
    </View>
    {currentView === "calendar" ? <>
      <Card>
        <Heading>Compromissos</Heading>
        {initialWorkspaceLoad ? <SkeletonGroup label="Carregando compromissos" testID="agenda-appointments-skeleton">
          {[0, 1].map((item) => <View key={item} style={styles.tight}>
            <Skeleton width="60%" height={18} />
            <SkeletonLines count={2} />
          </View>)}
        </SkeletonGroup> : null}
        {api.loading && hasLoadedWorkspace ? <Text accessibilityLiveRegion="polite" style={styles.small}>Atualizando compromissos…</Text> : null}
        {api.issue ? <View style={styles.tight}><Text accessibilityLiveRegion="assertive" style={styles.text}>{api.issue}</Text><ActionButton label="Tentar novamente" secondary onPress={() => void api.refresh()} /></View> : null}
        {api.sessionInfo && !list.pending && !list.failed && hasLoadedWorkspace && searchedAppointments.length === 0 ? <Text style={styles.text}>{itemId ? "Este compromisso não está mais disponível." : searchQuery ? "Nenhum compromisso corresponde à busca." : "Nenhum compromisso cadastrado."}</Text> : null}
        {api.sessionInfo && searchedAppointments.map((appointment) => <View key={appointment.id} testID="agenda-appointment-row" style={styles.tight}>
          <Text style={styles.strong}>{appointment.title}</Text>
          <Text style={styles.small}>{new Intl.DateTimeFormat("pt-BR", { timeZone: appointment.timezone, dateStyle: "medium", timeStyle: "short" }).format(new Date(appointment.startsAt))} · {appointment.timezone}</Text>
          {appointment.contextLabel ? <Text style={styles.small}>{appointment.contextLabel}</Text> : null}
          {appointment.caseId ? <ActionButton compact secondary label="Abrir processo" onPress={() =>
            router.push({ pathname: "/processo/[id]", params: { id: appointment.caseId! } })} /> : null}
          {appointment.notes ? <Text style={styles.text}>{appointment.notes}</Text> : null}
          {appointment.location ? <Text style={styles.small}>{appointment.location}</Text> : null}
          <Text accessibilityLabel={`Status do compromisso ${appointment.title}: ${appointment.status === "cancelled" ? "Cancelado" : "Agendado"}`}
            style={styles.badge}>{appointment.status === "cancelled" ? "Cancelado" : "Agendado · lembrete de trabalho"}</Text>
          {appointmentRowMessages[appointment.id] ? <Text accessibilityLiveRegion="polite" style={styles.small}>{appointmentRowMessages[appointment.id]}</Text> : null}
          {appointment.status === "scheduled" ? <ActionButton label={`Editar compromisso: ${appointment.title}`} secondary disabled={saving || savingAppointment} onPress={() => {
            if (editingAppointmentId === appointment.id) { openAppointmentForm(); return; }
            if (hasAppointmentDraft) { setNoticeMessage("Há um rascunho de compromisso. Continue ou descarte-o antes de editar outro."); return; }
            try {
              const startInput = zonedInstantToInputs(appointment.startsAt, appointment.timezone);
              const endInput = zonedInstantToInputs(appointment.endsAt, appointment.timezone);
              if (startInput.date !== endInput.date) { setNoticeMessage("Este compromisso atravessa a meia-noite; crie uma nova versão e cancele a anterior para preservar as datas corretamente."); return; }
              setAppointmentLink({ matterId: appointment.matterId, caseId: appointment.caseId, clientId: appointment.clientId, contextLabel: appointment.contextLabel });
              setAppointmentNotes(appointment.notes ?? "");
              setEditingAppointmentId(appointment.id); setAppointmentTitle(appointment.title); setAppointmentDate(startInput.date);
              setStartsAt(startInput.time); setEndsAt(endInput.time); setLocation(appointment.location ?? "");
              setEditingAppointmentVersion(appointment.updatedAt); setAppointmentTimeZone(appointment.timezone); setAppointmentFormMessage("");
              openAppointmentForm();
            } catch {
              setNoticeMessage("Não foi possível interpretar o fuso desse compromisso. Ele continua salvo; revise o fuso na configuração do aparelho.");
            }
          }} /> : null}
          {appointment.status === "scheduled" ? pendingAppointmentCancellationId === appointment.id ? <View style={styles.tight}>
            <Text style={styles.small}>Cancelar este compromisso? Ele permanecerá no histórico.</Text>
            <ActionButton label={`Confirmar cancelamento: ${appointment.title}`} disabled={Boolean(appointmentStatusSavingId)} onPress={() => changeAppointmentStatus(appointment.id, appointment.updatedAt)} />
            <ActionButton label={`Manter compromisso: ${appointment.title}`} secondary disabled={Boolean(appointmentStatusSavingId)} onPress={() => setPendingAppointmentCancellationId(null)} />
          </View> : <ActionButton label={`Cancelar compromisso: ${appointment.title}`} secondary disabled={Boolean(appointmentStatusSavingId)} onPress={() => setPendingAppointmentCancellationId(appointment.id)} /> : null}
          <View style={styles.divider} />
        </View>)}
        {paging}
      </Card>
    </> : null}
    {currentView === "tasks" ? <>
      <Card>
        <Heading>{openOnly ? "Tarefas em aberto" : "Tarefas cadastradas"}</Heading>
        {openOnly ? <ActionButton compact secondary label="Mostrar todas as tarefas" onPress={() => router.setParams({ status: undefined })} /> : null}
        {initialWorkspaceLoad ? <SkeletonGroup label="Carregando tarefas" testID="agenda-tasks-skeleton">
          {[0, 1, 2].map((item) => <View key={item} style={styles.tight}>
            <Skeleton width="54%" height={18} />
            <SkeletonLines count={2} />
          </View>)}
        </SkeletonGroup> : null}
        {api.loading && hasLoadedWorkspace ? <Text accessibilityLiveRegion="polite" style={styles.small}>Atualizando tarefas…</Text> : null}
        {api.issue ? <View style={styles.tight}><Text accessibilityLiveRegion="assertive" style={styles.text}>{api.issue}</Text><ActionButton label="Tentar novamente" secondary onPress={() => void api.refresh()} /></View> : null}
        {api.sessionInfo && !list.pending && !list.failed && hasLoadedWorkspace && searchedTasks.length === 0 ? <Text style={styles.text}>{itemId ? "Esta tarefa não está mais disponível." : searchQuery ? "Nenhuma tarefa corresponde à busca." : openOnly ? "Nenhuma tarefa em aberto." : "Ainda não há tarefas cadastradas."}</Text> : null}
        {api.sessionInfo && searchedTasks.map((task) => {
          const context = [task.taskTime, task.contextLabel || (task.deadlineSource ? "Prazo confirmado · DJEN" : "Escritório")].filter(Boolean).join(" · ");
          const sourceCase = task.deadlineSource?.caseId ?? task.origin?.caseId;
          const taskStatusLabel = task.status === "done" ? "Concluída" : task.status === "in_progress" ? "Em andamento" : task.status === "cancelled" ? "Cancelada" : "A fazer";
          return <View key={task.id} testID="agenda-task-row" style={styles.tight}>
            <Text style={styles.strong}>{task.title}</Text>
            <Text style={styles.small}>{context}</Text>
            <Text accessibilityLabel={`Status da tarefa ${task.title}: ${taskStatusLabel}`} style={styles.small}>{taskStatusLabel}</Text>
            {task.deadlineSource && task.scheduledOn ? <>
              <Text style={styles.badge}>Prazo do escritório · DJEN</Text>
              <Text style={styles.small}>Vencimento conferido: {isoDateToInput(task.scheduledOn)} · Data base: {isoDateToInput(task.deadlineSource.baseOn)}</Text>
              <ActionButton label="Abrir ficha do processo" secondary onPress={() =>
                router.push({ pathname: "/processo/[id]", params: { id: task.deadlineSource!.caseId } })} />
            </> : <Text style={styles.small}>{task.scheduledOn ? `Organizada para ${isoDateToInput(task.scheduledOn)}` : "Sem data de organização"} · lembrete de trabalho, não prazo judicial.</Text>}
            {sourceCase ? <ActionButton compact secondary label="Ver publicação de origem" onPress={() => openPublication(sourceCase, task.id)} /> : null}
            {task.caseId && !task.deadlineSource ? <ActionButton compact secondary label="Abrir processo" onPress={() =>
              router.push({ pathname: "/processo/[id]", params: { id: task.caseId! } })} /> : null}
            {task.origin ? <TaskOrigin origin={task.origin} compact /> : null}
            {task.notes ? <Text style={styles.small} numberOfLines={3}>{task.notes}</Text> : null}
            {taskRowMessages[task.id] ? <Text accessibilityLiveRegion="polite" style={styles.small}>{taskRowMessages[task.id]}</Text> : null}
            {!task.deadlineSource && (task.status === "todo" || task.status === "in_progress") ? <ActionButton label={`Editar tarefa: ${task.title}`} secondary disabled={saving || savingAppointment} onPress={() => {
              if (editingTaskId === task.id) { openTaskForm(); return; }
              if (hasTaskDraft) { setNoticeMessage("Há um rascunho de tarefa. Continue ou descarte-o antes de editar outra."); return; }
              setEditingTaskId(task.id); setEditingTaskVersion(task.updatedAt); setTitle(task.title);
              setTaskDate(task.scheduledOn ? isoDateToInput(task.scheduledOn) : ""); setTaskTime(task.taskTime ?? ""); setNotes(task.notes ?? "");
              setLink({ matterId: task.matterId, caseId: task.caseId, clientId: task.clientId, contextLabel: task.contextLabel, origin: task.origin }); setTaskFormMessage("");
              openTaskForm();
            }} /> : null}
            {task.status !== "cancelled" ? <ActionButton label={task.status === "done" ? `Reabrir tarefa: ${task.title}` : `Concluir tarefa: ${task.title}`} secondary disabled={saving || savingAppointment || Boolean(taskStatusSavingId)} onPress={() => {
              changeTaskStatus(task.id, task.status === "done" ? "todo" : "done", task.updatedAt);
            }} /> : null}
            <View style={styles.divider} />
          </View>;
        })}
        {paging}
      </Card>
    </> : null}
  </Screen>;

  return (
    <Screen title="Agenda" subtitle="Um dia de exemplo para organizar com calma." tourScreenId="calendar">
      <Card>
        <Heading>Compromissos de exemplo</Heading>
        {appointments.map((appointment) => <View key={appointment.time} style={styles.tight}>
          <Text style={styles.time}>{appointment.time}</Text>
          <Text style={styles.strong}>{appointment.title}</Text>
          <Text style={styles.small}>{appointment.detail}</Text>
        </View>)}
        <Text style={styles.small}>Nenhum compromisso real, audiência ou prazo está cadastrado.</Text>
      </Card>
      <Card><Heading>Suas tarefas de exemplo</Heading><TaskList /></Card>
    </Screen>
  );
}
