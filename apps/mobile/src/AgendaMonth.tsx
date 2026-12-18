import { useAgendaWindow } from "@/use-agenda-window";
import { useMemo, useState } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import { ActionButton, Card } from "@/components/Ui";
import type { AppointmentItem, TaskItem } from "@/work-api";
import { colors, desktopWidth, monthGrid, space, styles } from "@/theme";

type CalendarEvent =
  | { kind: "task"; id: string; title: string; status: string; context: string; fromDjen: boolean; sourceCase?: string }
  | { kind: "appointment"; context?: string; id: string; title: string; startsAt: string; endsAt: string; timezone: string; location: string | null };

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function dateKeyAtTimeZone(value: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function dateKeyAtDeviceTimeZone(value: Date) {
  return dateKeyAtTimeZone(value, Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo");
}

function dateFromKey(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year!, month! - 1, day!);
}

function monthStartFromKey(value: string) {
  const date = dateFromKey(value);
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function monthTitle(value: Date) {
  const title = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(value);
  return title.charAt(0).toLocaleUpperCase("pt-BR") + title.slice(1);
}

function fullDayLabel(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone, dateStyle: "full" }).format(dateFromKey(value));
}

function meetingHours(start: string, end: string, timeZone: string) {
  const first = new Date(start);
  const last = new Date(end);
  const overnight = dateKeyAtTimeZone(first, timeZone) !== dateKeyAtTimeZone(last, timeZone);
  const time = new Intl.DateTimeFormat("pt-BR", {
    timeZone, hour: "2-digit", minute: "2-digit", ...(overnight ? { day: "2-digit", month: "2-digit" } : {}),
  });
  return time.format(first) + " – " + time.format(last);
}

function dayCountLabel(taskCount: number, appointmentCount: number) {
  const tasks = taskCount === 0 ? "nenhuma tarefa" : `${taskCount} ${taskCount === 1 ? "tarefa" : "tarefas"}`;
  const appointments = appointmentCount === 0
    ? "nenhum compromisso"
    : `${appointmentCount} ${appointmentCount === 1 ? "compromisso" : "compromissos"}`;
  return `${tasks} e ${appointments}`;
}

export function AgendaMonth({ tasks, appointments, enabled = true, loading, issue, initialLoading = false, initialDay, onOpenPublication, onCreateTaskForDay, onCreateAppointmentForDay }: {
  enabled?: boolean;
  tasks: TaskItem[];
  appointments: AppointmentItem[];
  loading: boolean;
  issue: string | null;
  initialLoading?: boolean;
  initialDay?: string;
  onOpenPublication: (caseId: string, taskId: string) => void;
  onCreateTaskForDay: (isoDate: string) => void;
  onCreateAppointmentForDay: (isoDate: string) => void;
}) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";
  const todayKey = dateKeyAtTimeZone(new Date(), timeZone);
  const [selectedDay, setSelectedDay] = useState(initialDay ?? todayKey);
  const [month, setMonth] = useState(() => monthStartFromKey(initialDay ?? todayKey));
  const [focusedDay, setFocusedDay] = useState<string | null>(null);

  const days = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const sundayOffset = first.getDay();
    const gridStart = new Date(first.getFullYear(), first.getMonth(), 1 - sundayOffset);
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + index);
      return { date, key: dateKeyAtDeviceTimeZone(date), inMonth: date.getMonth() === month.getMonth() };
    });
  }, [month]);

  const window = useAgendaWindow("calendar", days[0]!.key, enabled && (tasks.length >= 100 || appointments.length >= 100));
  const eventsByDay = useMemo(() => {
    const result = new Map<string, CalendarEvent[]>();
    const addEvent = (key: string, event: CalendarEvent) => result.set(key, [...(result.get(key) ?? []), event]);
    for (const task of window.data?.tasks ?? tasks) {
      if (task.scheduledOn && task.status !== "cancelled") {
        addEvent(task.scheduledOn, { kind: "task", id: task.id, title: task.title, status: task.status ?? "todo", context: [task.taskTime, task.contextLabel].filter(Boolean).join(" · "), fromDjen: Boolean(task.deadlineSource),
          sourceCase: task.deadlineSource?.caseId ?? task.origin?.caseId });
      }
    }
    for (const appointment of window.data?.appointments ?? appointments) {
      if (appointment.status === "cancelled") continue;
      const start = Date.parse(appointment.startsAt);
      const end = Date.parse(appointment.endsAt);
      for (const { date, key } of days) {
        const tomorrow = new Date(date);
        tomorrow.setDate(date.getDate() + 1);
        if (start < tomorrow.getTime() && end > date.getTime()) addEvent(key, {
          kind: "appointment", context: appointment.contextLabel, id: appointment.id, title: appointment.title,
          startsAt: appointment.startsAt, endsAt: appointment.endsAt, timezone: appointment.timezone, location: appointment.location ?? null,
        });
      }
    }
    for (const events of result.values()) events.sort((a, b) => a.kind === "appointment" && b.kind === "appointment"
      ? Date.parse(a.startsAt) - Date.parse(b.startsAt) : 0);
    return result;
  }, [appointments, tasks, days, window.data]);

  const selectedEvents = eventsByDay.get(selectedDay) ?? [];
  const { width } = useWindowDimensions();
  const desktop = width >= desktopWidth;
  const selectedDateLabel = fullDayLabel(selectedDay, timeZone);
  const previousMonth = () => setMonth((value) => new Date(value.getFullYear(), value.getMonth() - 1, 1));
  const nextMonth = () => setMonth((value) => new Date(value.getFullYear(), value.getMonth() + 1, 1));
  const goToToday = () => { setSelectedDay(todayKey); setMonth(monthStartFromKey(todayKey)); };

  return <View style={[desktop ? styles.columns : styles.stack, agendaMonth.layout]}>
    <Card style={[agendaMonth.calendarCard, desktop && agendaMonth.calendarDesktop]}>
      <View style={styles.tight}>
        <Text accessibilityRole="header" style={styles.heading}>Calendário mensal</Text>
        <Text style={styles.small}>Tarefas e compromissos para organizar a rotina. Não calcula nem confirma prazos judiciais.</Text>
      </View>
      <View style={monthGrid.navigation}>
        <Pressable accessibilityRole="button" accessibilityLabel="Mês anterior" onPress={previousMonth}
          style={({ pressed }) => [monthGrid.arrowButton, pressed && styles.pressed]}>
          <Text accessible={false} style={monthGrid.arrow}>‹</Text>
        </Pressable>
        <Text testID="agenda-month-title" accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.strong, monthGrid.title]}>{monthTitle(month)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Mês seguinte" onPress={nextMonth}
          style={({ pressed }) => [monthGrid.arrowButton, pressed && styles.pressed]}>
          <Text accessible={false} style={monthGrid.arrow}>›</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Voltar para hoje" onPress={goToToday}
          style={({ pressed }) => [calendarStyles.todayButton, pressed && styles.pressed]}>
          <Text style={calendarStyles.todayLabel}>Hoje</Text>
        </Pressable>
      </View>
      <View accessibilityRole="list" style={monthGrid.grid}>
        <View style={monthGrid.row}>{WEEKDAYS.map((weekday) => <Text key={weekday} style={monthGrid.weekday}>{weekday}</Text>)}</View>
        {Array.from({ length: days.length / 7 }, (_, week) => <View key={week} style={monthGrid.row}>{days.slice(week * 7, week * 7 + 7).map(({ date, key, inMonth }) => {
          const dayEvents = eventsByDay.get(key) ?? [];
          const taskCount = dayEvents.filter((event) => event.kind === "task").length;
          const appointmentCount = dayEvents.length - taskCount;
          const selected = key === selectedDay;
          const accessibilityLabel = `${fullDayLabel(key, timeZone)}, ${dayCountLabel(taskCount, appointmentCount)}`;
          return <Pressable key={key} testID={selected ? "agenda-selected-day" : undefined} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
            accessibilityState={{ selected }} onPress={() => {
              setSelectedDay(key);
              if (!inMonth) setMonth(new Date(date.getFullYear(), date.getMonth(), 1));
            }} onFocus={() => setFocusedDay(key)} onBlur={() => setFocusedDay((value) => value === key ? null : value)}
            style={({ pressed }) => [monthGrid.day, selected && monthGrid.selected,
              focusedDay === key && calendarStyles.focusedDay, pressed && styles.pressed]}>
            <Text style={[monthGrid.number, selected && monthGrid.selectedNumber, !inMonth && monthGrid.outside]}>{date.getDate()}</Text>
            <Text style={[calendarStyles.dayCount, selected && monthGrid.selectedNumber]}>{dayEvents.length ? dayEvents.length : " "}</Text>
          </Pressable>;
        })}</View>)}
      </View>
    </Card>
    <Card style={[agendaMonth.dayCard, desktop && agendaMonth.dayDesktop]}>
      <View style={styles.tight}>
        <Text accessibilityRole="header" style={styles.heading}>{selectedDay === todayKey ? "Hoje" : "Dia selecionado"}</Text>
        <Text style={styles.small}>{selectedDateLabel}</Text>
      </View>
      <View style={[styles.actionRow, !desktop && styles.stack]}>
        <ActionButton label="Criar tarefa" accessibilityLabel="Criar tarefa para este dia" accessibilityHint={`Para ${selectedDateLabel}.`}
          compact secondary onPress={() => onCreateTaskForDay(selectedDay)} />
        <ActionButton label="Criar compromisso" accessibilityLabel="Criar compromisso para este dia" accessibilityHint={`Para ${selectedDateLabel}.`}
          compact secondary onPress={() => onCreateAppointmentForDay(selectedDay)} />
      </View>
      {initialLoading ? <Text accessibilityLiveRegion="polite" style={styles.small}>Carregando tarefas e compromissos…</Text>
        : loading ? <Text accessibilityLiveRegion="polite" style={styles.small}>Atualizando agenda…</Text> : null}
      {issue ? <Text accessibilityLiveRegion="assertive" style={styles.small}>A agenda não pôde ser atualizada. Confira a conexão antes de considerar este dia vazio.</Text> : null}
      {window.pending ? <Text style={styles.small}>Atualizando mês…</Text> : null}
      {window.failed ? <View><Text style={styles.error}>Este mês está incompleto.</Text>
        <ActionButton secondary label="Atualizar mês" onPress={window.retry} /></View> : null}
      {!window.pending && !window.failed && !initialLoading && !loading && !issue && selectedEvents.length === 0
        ? <Text style={styles.small}>Nada organizado para este dia. Tarefas sem data aparecem na aba Tarefas.</Text> : null}
      {selectedEvents.map((event) => <View key={`${event.kind}:${event.id}`} testID={`agenda-calendar-event-${event.kind}-${event.id}`} style={calendarStyles.event}>
        <Text style={styles.eyebrow}>{event.kind === "task" ? event.fromDjen ? "PRAZO CONFERIDO · DJEN" : "TAREFA" : "COMPROMISSO"}</Text>
        <Text style={styles.strong}>{event.title}</Text>
        {event.context ? <Text style={styles.small}>{event.context}</Text> : null}
        {event.kind === "task" ? <Text style={styles.small}>
          {event.status === "done" ? "Concluída · organização de trabalho" : event.status === "in_progress" ? "Em andamento · organização de trabalho" : "A fazer · organização de trabalho"}
        </Text> : <>
          <Text style={styles.small}>{meetingHours(event.startsAt, event.endsAt, timeZone)}
            {event.timezone !== timeZone ? " · fuso de origem " + event.timezone : ""} · lembrete de trabalho</Text>
          {event.location ? <Text style={styles.small}>{event.location}</Text> : null}
        </>}
        {event.kind === "task" && event.sourceCase ? <ActionButton compact secondary label="Ver publicação de origem"
          onPress={() => onOpenPublication(event.sourceCase!, event.id)} /> : null}
      </View>)}
    </Card>
  </View>;
}

const agendaMonth = {
  layout: { alignItems: "stretch" as const, gap: space.md },
  calendarCard: { minWidth: 0 as const },
  calendarDesktop: { flex: 1.15 as const },
  dayCard: { minWidth: 0 as const },
  dayDesktop: { flex: 0.85 as const },
};

const calendarStyles = {
  focusedDay: { borderColor: colors.focus },
  dayCount: { minHeight: 12, color: colors.wine, fontSize: 10, fontWeight: "700" as const, lineHeight: 12 },
  todayButton: { minWidth: 52, minHeight: 44, paddingHorizontal: 10, alignItems: "center" as const, justifyContent: "center" as const, borderRadius: 12, backgroundColor: colors.wineWash },
  todayLabel: { color: colors.wine, fontSize: 14, fontWeight: "700" as const },
  event: { gap: 4, padding: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.paper },
};
