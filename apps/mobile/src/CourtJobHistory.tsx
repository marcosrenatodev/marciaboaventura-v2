import { useState } from "react";
import { Text, View } from "react-native";
import type { CourtJobEventSchema, CourtJobKeySchema } from "@marcia/contracts";
import type { z } from "zod";
import { ActionButton, Card, ChoiceButton, Heading } from "@/components/Ui";
import { styles } from "@/theme";

type Event = z.infer<typeof CourtJobEventSchema>;
type Job = z.infer<typeof CourtJobKeySchema>;

export const courtJobNames: Record<Job, string> = {
  datajud_movements: "DataJud · Andamentos",
  djen_publications: "DJEN · Publicações por processo",
  djen_oab: "DJEN · Busca por OAB",
};

const outcomeLabels: Record<Event["outcome"], string> = {
  ok: "Resposta recebida",
  empty: "Sem itens aproveitáveis",
  rate_limited: "Limite da fonte atingido",
  source_unavailable: "Fonte indisponível",
  invalid_response: "Resposta fora do formato esperado",
  timeout: "Tempo limite excedido",
  network_error: "Falha de conexão com a fonte",
};

function Details({ event }: { event: Event }) {
  const response = Object.fromEntries(Object.entries({
    httpStatus: event.httpStatus,
    resultado: event.outcome,
    itensRecebidos: event.response.received,
    itensAceitos: event.response.accepted,
    itensOmitidos: event.response.omitted,
    totalInformadoPelaFonte: event.response.reportedTotal,
    aguardarSegundos: event.response.retryAfterSeconds,
    amostra: event.response.sample.length ? event.response.sample.map((item) => ({
      tribunal: item.tribunal, data: item.date, codigoMovimento: item.movementCode,
    })) : null,
  }).filter(([, value]) => value !== null));
  return <View style={styles.tight}>
    <Text style={styles.strong}>Requisição</Text>
    <Text selectable style={styles.small}>{event.method} {event.endpoint ?? "· Envio não iniciado"}</Text>
    <Text selectable style={styles.small}>Ambiente: {event.environment} · ID: {event.id}</Text>
    <Text style={styles.strong}>Resumo da resposta</Text>
    <Text selectable style={styles.small}>{JSON.stringify(response, null, 2)}</Text>
  </View>;
}

export function CourtJobHistory({ events }: { events: Event[] }) {
  const [job, setJob] = useState<Job | null>(null);
  const [failuresOnly, setFailuresOnly] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const filtered = events.filter((event) => (!job || event.job === job) &&
    (!failuresOnly || (event.outcome !== "ok" && event.outcome !== "empty")));

  return <Card>
    <Heading>Histórico técnico</Heading>
    <Text style={styles.small}>Até 50 tentativas dos últimos 14 dias. As respostas são exibidas como resumo, sem credenciais, números de processos, OAB ou teor jurídico.</Text>
    <View style={styles.actionRow}>
      <ChoiceButton label="Todas as fontes" variant="segment" selected={!job} onPress={() => setJob(null)} />
      {(Object.keys(courtJobNames) as Job[]).map((key) => <ChoiceButton key={key} label={courtJobNames[key]} variant="segment"
        selected={job === key} onPress={() => setJob(key)} />)}
      <ChoiceButton role="checkbox" label="Somente falhas" variant="segment" selected={failuresOnly} onPress={() => setFailuresOnly(!failuresOnly)} />
    </View>
    {!filtered.length ? <Text style={styles.small}>{events.length ? "Nenhuma tentativa corresponde aos filtros." : "Nenhuma tentativa registrada desde a ativação do histórico."}</Text> : null}
    {filtered.map((event) => {
      const expanded = expandedId === event.id;
      return <View key={event.id} style={styles.tight}>
        <Text style={styles.strong}>{courtJobNames[event.job]}</Text>
        <Text style={styles.text}>{outcomeLabels[event.outcome]} · {event.httpStatus ? `HTTP ${event.httpStatus}` : "Sem código HTTP"} · {event.durationMs} ms</Text>
        <Text style={styles.small}>{new Date(event.startedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {event.trigger === "automatic" ? "Automática" : "Manual"}</Text>
        <ActionButton label={expanded ? "Recolher detalhes" : "Ver requisição e resposta"} secondary compact expanded={expanded}
          onPress={() => setExpandedId(expanded ? null : event.id)} />
        {expanded ? <Details event={event} /> : null}
      </View>;
    })}
  </Card>;
}
