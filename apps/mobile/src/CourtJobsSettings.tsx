import { useEffect, useRef, useState } from "react";
import { Switch, Text, View } from "react-native";
import { CourtPollingScheduleSchema, CourtPollingZones, ScheduledCourtJobKeySchema } from "@marcia/contracts";
import type { z } from "zod";
import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { ActionButton, Card, ChoiceButton, Heading, Screen } from "@/components/Ui";
import { SkeletonGroup, SkeletonLines } from "@/components/Skeleton";
import { colors, styles } from "@/theme";
import { useWorkData } from "@/work-api";
import { CourtJobHistory, courtJobNames } from "@/CourtJobHistory";

type Schedule = z.infer<typeof CourtPollingScheduleSchema>;
type Overview = Awaited<ReturnType<ReturnType<typeof useWorkData>["loadCourtJobsOverview"]>>;
type Settings = NonNullable<Overview["jobs"][number]["polling"]>;
type Job = z.infer<typeof ScheduledCourtJobKeySchema>;
const defaultSchedule: Schedule = { weekdays: [1, 2, 3, 4, 5], time: "08:00", timeZone: "America/Sao_Paulo" };
const days = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const zoneNames: Record<Schedule["timeZone"], string> = {
  "America/Sao_Paulo": "Brasília / São Paulo",
  "America/Noronha": "Fernando de Noronha",
  "America/Manaus": "Manaus",
  "America/Rio_Branco": "Rio Branco",
};
const outcomes = {
  items_returned: "Andamentos recebidos",
  empty_unconfirmed: "A fonte não retornou andamentos",
  rate_limited: "Limite da fonte atingido",
  source_error: "Falha na consulta",
  skipped: "Processo deixou de ser elegível",
};

function statusLabel(settings: Settings) {
  if (!settings.enabled) return "Desativada";
  if (!settings.schedule) return "Aguardando configuração dos dias e horário";
  if (!settings.schedulerAvailable) return "Preferência salva. Agendador indisponível neste ambiente.";
  if (!settings.providerAvailable) return "Aguardando configuração da fonte";
  return settings.windowOpen ? "Janela de hoje aberta" : "Aguardando a próxima janela";
}

export function CourtJobsSettings({ onBack }: { onBack: () => void }) {
  const { loadCourtJobsOverview, saveCourtPollingSettings } = useWorkData();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [jobs, setJobs] = useState<Overview["jobs"]>([]);
  const [events, setEvents] = useState<Overview["events"]>([]);
  const [selectedJob, setSelectedJob] = useState<Job>("datajud_movements");
  const selectedJobRef = useRef<Job>("datajud_movements");
  const [view, setView] = useState<"agenda" | "history">("agenda");
  const [schedule, setSchedule] = useState<Schedule>(defaultSchedule);
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const [loadVersion, setLoadVersion] = useState(0);
  const [discard, setDiscard] = useState(false);
  const validated = CourtPollingScheduleSchema.safeParse(schedule);
  const savedSchedule = settings?.schedule ?? defaultSchedule;
  const dirty = !!settings && (enabled !== settings.enabled || JSON.stringify(schedule) !== JSON.stringify(savedSchedule));

  useEffect(() => {
    let active = true;
    loadCourtJobsOverview().then(({ jobs, events }) => {
      if (!active) return;
      const value = jobs.find((entry) => entry.id === selectedJobRef.current)?.polling ?? null;
      if (!value) throw new Error("A API não informou o agendamento selecionado.");
      setSettings(value);
      setJobs(jobs);
      setEvents(events);
      setSchedule(value.schedule ?? defaultSchedule);
      setEnabled(value.enabled);
    }).catch((error: unknown) => {
      if (active) setIssue(error instanceof Error ? error.message : "Não foi possível carregar a agenda.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loadCourtJobsOverview, loadVersion]);

  function selectJob(job: Job) {
    if (job === selectedJob || dirty || saving) return;
    const value = jobs.find((entry) => entry.id === job)?.polling;
    if (!value) return;
    selectedJobRef.current = job;
    setSelectedJob(job);
    setSettings(value);
    setSchedule(value.schedule ?? defaultSchedule);
    setEnabled(value.enabled);
    setNotice("");
    setIssue("");
  }

  function changeSchedule(update: Partial<Schedule>) {
    setSchedule((previous) => ({ ...previous, ...update }));
    setNotice("");
    setIssue("");
  }

  async function save() {
    if (saving || !validated.success) return;
    setSaving(true);
    setIssue("");
    setNotice("");
    try {
      const result = await saveCourtPollingSettings({ job: selectedJob, enabled, schedule: validated.data });
      setSettings(result);
      setJobs((current) => current.map((entry) => entry.id === selectedJob ? { ...entry, polling: result } : entry));
      setSchedule(result.schedule ?? defaultSchedule);
      setNotice("Agenda salva.");
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível salvar a agenda.");
    } finally { setSaving(false); }
  }

  return <Screen eyebrow="Operação" title="Central de automações" subtitle="Configure horários e acompanhe as requisições do escritório." tourScreenId="cases"
    headerAction={<ActionButton label="Voltar para processos" icon="arrow-back-outline" compact secondary
      onPress={() => { if (dirty) setDiscard(true); else onBack(); }} disabled={saving} />}>
    {discard ? <Card>
      <Text style={styles.strong}>Descartar as alterações da agenda?</Text>
      <View style={styles.actionRow}>
        <ActionButton label="Continuar editando" secondary onPress={() => setDiscard(false)} />
        <ActionButton label="Descartar e voltar" secondary onPress={onBack} />
      </View>
    </Card> : null}
    {loading ? <Card><SkeletonGroup label="Carregando agenda"><SkeletonLines count={3} /></SkeletonGroup></Card> : null}
    {issue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{issue}</Text> : null}
    {!loading && !settings ? <ActionButton label="Tentar carregar novamente" onPress={() => {
      setIssue(""); setLoading(true); setLoadVersion((value) => value + 1);
    }} /> : null}
    {settings ? <View style={styles.actionRow}>
      <ChoiceButton label="Agendamentos" selected={view === "agenda"} variant="segment" onPress={() => setView("agenda")} />
      <ChoiceButton label="Histórico técnico" selected={view === "history"} variant="segment" onPress={() => setView("history")} />
      <ActionButton label="Atualizar status" secondary compact disabled={saving || dirty || loading} onPress={() => {
        setIssue(""); setLoading(true); setLoadVersion((value) => value + 1);
      }} />
    </View> : null}
    {settings && view === "history" ? <CourtJobHistory events={events} /> : null}
    {settings && view === "agenda" ? <>
      <Card>
        <Heading>Consultas do escritório</Heading>
        {jobs.map((job) => <View key={job.id} style={styles.tight}>
          <Text style={styles.strong}>{courtJobNames[job.id]}</Text>
          <Text style={styles.small}>{job.polling ? statusLabel(job.polling) : job.available ? "Disponível para consulta manual" : "Consulta manual indisponível"}</Text>
        </View>)}
      </Card>
      <Card>
        <Heading>Job em edição</Heading>
        <View style={styles.actionRow}>
          {ScheduledCourtJobKeySchema.options.map((job) => <ChoiceButton key={job} label={courtJobNames[job]}
            variant="segment" selected={selectedJob === job} onPress={() => selectJob(job)} />)}
        </View>
        {dirty ? <Text style={styles.small}>Salve ou desfaça as alterações para trocar de job.</Text> : null}
        <Text accessibilityLiveRegion="polite" style={styles.strong}>{statusLabel(settings)}</Text>
        {!settings.schedulerAvailable ? <Text style={styles.small}>Você pode preparar a agenda. As consultas só começam quando o agendador estiver disponível.</Text> : null}
        {!settings.providerAvailable ? <Text style={styles.small}>{selectedJob === "datajud_movements"
          ? "O DataJud ainda precisa ser configurado neste ambiente." : "O DJEN de produção ainda precisa ser configurado neste ambiente."}</Text> : null}
        {settings.nextWindowOn && settings.schedule ? <Text style={styles.text}>
          Próxima janela: {settings.nextWindowOn.split("-").reverse().join("/")} às {settings.schedule.time}.
        </Text> : null}
        <Text style={styles.text}>{settings.lastRunAt ? `Última tentativa: ${new Date(settings.lastRunAt).toLocaleString("pt-BR", {
          dateStyle: "short", timeStyle: "short", timeZone: settings.schedule?.timeZone ?? defaultSchedule.timeZone,
        })} · ${settings.lastOutcome ? outcomes[settings.lastOutcome] : ""}` : "Nenhuma execução automática registrada."}</Text>
      </Card>
      <Card>
        <Heading>Agenda do escritório</Heading>
        <View style={styles.actionRow}>
          <Text style={styles.strong}>Consultar automaticamente</Text>
          <Switch accessibilityLabel="Consultar automaticamente" value={enabled}
            disabled={saving || (!settings.providerAvailable && !enabled)}
            onValueChange={(value) => { setEnabled(value); setNotice(""); setIssue(""); }}
            trackColor={{ false: colors.line, true: colors.gold }} />
        </View>
        <Text style={styles.inputLabel}>Dias de consulta</Text>
        <View style={styles.actionRow}>
          {days.map((day, index) => {
            const selected = schedule.weekdays.includes(index + 1);
            return <ChoiceButton key={day} label={day} selected={selected} role="checkbox" variant="segment" onPress={() => {
              if (!saving) changeSchedule({ weekdays: (selected ? schedule.weekdays.filter((value) => value !== index + 1)
                : [...schedule.weekdays, index + 1]).sort((a, b) => a - b) });
            }} />;
          })}
        </View>
        <Text style={styles.inputLabel}>A partir de que horas?</Text>
        <AccessibleTextInput accessibilityLabel="Horário inicial em horas e minutos" style={styles.input} placeholder="08:00"
          value={schedule.time} onChangeText={(time) => changeSchedule({ time })} editable={!saving} maxLength={5} />
        {schedule.time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(schedule.time) ? <Text style={styles.error}>Use HH:MM, por exemplo 08:00.</Text> : null}
        <Text style={styles.inputLabel}>Fuso horário</Text>
        <View style={styles.actionRow}>
          {CourtPollingZones.map((timeZone) => <ChoiceButton key={timeZone} label={zoneNames[timeZone]} selected={schedule.timeZone === timeZone}
            variant="segment" onPress={() => { if (!saving) changeSchedule({ timeZone }); }} />)}
        </View>
        <Text style={styles.small}>Nos dias escolhidos, as consultas começam no horário salvo. DataJud e DJEN dividem a fila de uma consulta a cada 10 minutos. Cada fonte consulta um processo elegível no máximo uma vez a cada 24 horas.</Text>
        {!schedule.weekdays.length ? <Text style={styles.error}>Escolha pelo menos um dia.</Text> : null}
        <ActionButton label={saving ? "Salvando agenda…" : "Salvar agenda"} disabled={saving || !validated.success || (!dirty && !!settings.schedule)} onPress={() => void save()} />
        {dirty ? <ActionButton label="Desfazer alterações" secondary disabled={saving} onPress={() => {
          setSchedule(savedSchedule); setEnabled(settings.enabled); setIssue(""); setNotice("");
        }} /> : null}
        {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
      </Card>
      <Text style={styles.small}>A busca por OAB permanece manual. As consultas automáticas do DJEN usam os números dos processos cadastrados.</Text>
    </> : null}
  </Screen>;
}
