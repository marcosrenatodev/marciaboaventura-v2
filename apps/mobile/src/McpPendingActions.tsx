import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { ActionButton, Card, Heading, Screen } from "@/components/Ui";
import { SkeletonGroup, SkeletonLines } from "@/components/Skeleton";
import { useWorkData, type McpPendingAction } from "@/work-api";
import { colors, styles } from "@/theme";

const labels: Record<string, string> = {
  "Adicionar ao Google Agenda": "Adicionar ao Google Agenda",
  "Total de registros": "Total de registros", Registros: "Registros",
  displayName: "Nome do cliente", email: "E-mail", phone: "Telefone", title: "Título", description: "Descrição",
  createdAt: "Criado em", updatedAt: "Última atualização", clientName: "Cliente", caseLabel: "Processo", contextLabel: "Vínculo",
  courtName: "Tribunal", jurisdiction: "Jurisdição", caseNumber: "Número do processo", label: "Identificação",
  scheduledOn: "Data para organizar", taskTime: "Horário", startsAt: "Início", endsAt: "Término", timezone: "Fuso horário",
  location: "Local", notes: "Observação", kind: "Tipo", amountCents: "Valor", currency: "Moeda", dueOn: "Vencimento",
  occurredAt: "Data da ocorrência", capturedAt: "Capturada em", firstSeenAt: "Capturada em", category: "Categoria", status: "Situação", baseOn: "Data-base confirmada",
  confirmed: "Advogada confirmou os dados", confirmation: "Confirmação necessária", case_number: "Processo", court_name: "Tribunal",
  tribunal_code: "Tribunal da publicação", communication_type: "Tipo de comunicação", communicationType: "Tipo de comunicação",
  available_on: "Disponibilizada em", availableOn: "Disponibilizada em", tribunal: "Tribunal da publicação", name: "Fonte",
  source: "Origem", sourceEnvironment: "Ambiente da origem",
  sourceUpdatedAt: "Fonte atualizada em",
  movementTitle: "Ato vinculado", movementSequence: "Sequência do ato", movementDate: "Data do ato",
  documentType: "Tipo de documento", courtUnit: "Unidade judiciária",
  client: "Cliente vinculado", matter: "Assunto vinculado", case: "Processo vinculado",
  Nome: "Nome", "E-mail": "E-mail", Telefone: "Telefone", Título: "Título", Descrição: "Descrição",
  Tribunal: "Tribunal", Jurisdição: "Jurisdição", "Número do processo": "Número do processo", Identificação: "Identificação",
  Data: "Data", Horário: "Horário", Início: "Início", Término: "Término", "Fuso horário": "Fuso horário",
  Local: "Local", Observações: "Observações", Tipo: "Tipo", Valor: "Valor", Moeda: "Moeda", Vencimento: "Vencimento",
  "Data da ocorrência": "Data da ocorrência", Categoria: "Categoria", Situação: "Situação",
  "Data-base indicada pela advogada": "Data-base indicada pela advogada", "Última atualização": "Última atualização",
  Cliente: "Cliente", Assunto: "Assunto", Processo: "Processo", Responsável: "Responsável",
  Colaboradores: "Colaboradores", "Vínculos atuais": "Vínculos atuais",
  fonte: "Fonte", disponibilizadaEm: "Disponibilizada em", recebidaEm: "Recebida em",
};

const operationNames: Record<string, string> = {
  "client.create": "Cadastrar cliente", "client.update": "Editar cliente", "client.archive": "Arquivar cliente", "client.restore": "Reativar cliente",
  "matter.create": "Cadastrar assunto", "matter.update": "Editar assunto", "matter.archive": "Arquivar assunto", "matter.restore": "Reativar assunto",
  "case.create": "Cadastrar processo", "case.update": "Editar processo", "case.archive": "Arquivar processo", "case.restore": "Reativar processo",
  "task.create": "Criar tarefa", "task.update": "Editar tarefa", "task.change_status": "Alterar situação da tarefa",
  "appointment.create": "Criar compromisso", "appointment.update": "Editar compromisso", "appointment.cancel": "Cancelar compromisso", "appointment.restore": "Reativar compromisso",
  "financial_entry.create": "Criar lançamento financeiro", "financial_entry.update": "Editar lançamento financeiro",
  "financial_entry.cancel": "Cancelar lançamento financeiro", "financial_entry.change_status": "Alterar situação financeira",
  "deadline.create": "Criar prazo informado pela advogada", "deadline.update": "Atualizar prazo confirmado pela advogada",
};

const ignoredKeys = new Set(["id", "tenantId", "tenant_id", "caseId", "clientId", "matterId", "proposalId", "publicationHash", "sourceHash", "expectedUpdatedAt", "officialUrl"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function brDate(value: string) {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(date);
}

function displayValue(key: string, value: unknown): string | null {
  if (value === null) return "Não informado";
  if (typeof value === "boolean") return value ? "Sim" : "Não";
  if (key === "amountCents" && typeof value === "number") return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value / 100);
  if (typeof value === "string" && ["startsAt", "endsAt", "occurredAt", "scheduledOn", "dueOn", "baseOn", "available_on", "availableOn", "movementDate", "capturedAt", "firstSeenAt", "lastObservedAt", "sourceUpdatedAt", "createdAt", "updatedAt", "Início", "Término", "Data", "Vencimento", "Data da ocorrência", "Data-base indicada pela advogada", "Última atualização", "disponibilizadaEm", "recebidaEm"].includes(key)) return brDate(value);
  if (key === "kind" && value === "income") return "Receita";
  if (key === "kind" && value === "expense") return "Despesa";
  if (key === "status" && typeof value === "string") return ({ todo: "A fazer", in_progress: "Em andamento", done: "Concluída", cancelled: "Cancelada", planned: "Previsto", paid: "Pago", active: "Ativo", archived: "Arquivado", scheduled: "Agendado" } as Record<string, string>)[value] ?? value;
  if (Array.isArray(value)) return value.every((item) => ["string", "number", "boolean"].includes(typeof item) || item === null)
    ? value.map((item) => item === null ? "Não informado" : String(item)).join(", ") || "Nenhum"
    : null;
  if (isRecord(value)) return null;
  return String(value);
}

function readPreview(action: McpPendingAction) {
  const preview = action.preview ?? {};
  const record = isRecord(preview.record) ? preview.record : null;
  const proposed = isRecord(preview.proposed) ? preview.proposed : null;
  const source = isRecord(preview.source) ? preview.source : null;
  const links = Array.isArray(preview.links) ? preview.links.filter((item) => isRecord(item) && typeof item.label === "string") as Record<string, unknown>[] : [];
  const sections = [
    ...(record ? [{ title: "Como está hoje", values: record }] : []),
    ...(proposed ? [{ title: "O que será alterado", values: proposed }] : []),
    ...(source ? [{ title: "Publicação de origem", values: source }] : []),
  ];
  let hasUnreviewable = false;
  const visibleSections = sections.map((section) => {
    const entries = Object.entries(section.values).flatMap(([key, value]) => {
      if (ignoredKeys.has(key)) return [];
      if (key === "operation" || key === "links" || key === "record" || key === "proposed" || key === "source") return [];
      const label = labels[key];
      if (!label) {
        hasUnreviewable = true;
        return [];
      }
      const renderedValue = displayValue(key, value);
      if (renderedValue === null) {
        hasUnreviewable = true;
        return [];
      }
      return [[label, renderedValue] as const];
    });
    return { ...section, entries };
  }).filter((section) => section.entries.length > 0);
  const hasOpaqueReferences = ["clientId", "matterId", "caseId"].some((key) =>
    (proposed && proposed[key]) || (record && record[key]),
  ) && links.length === 0;
  if (hasOpaqueReferences || visibleSections.length === 0) hasUnreviewable = true;
  const alreadyPresented = new Set<string>();
  for (const section of [proposed, record]) {
    if (!section) continue;
    for (const key of ["Cliente", "Assunto", "Processo"]) {
      const value = section[key];
      if (typeof value === "string" && value !== "Sem vínculo") alreadyPresented.add(value);
    }
  }
  return { sections: visibleSections, links: links.filter((link) => !alreadyPresented.has(String(link.label))), hasUnreviewable };
}

function actionExpiry(expiresAt: string, now: number) {
  const remaining = new Date(expiresAt).getTime() - now;
  if (remaining <= 0) return "Expirada";
  const minutes = Math.max(1, Math.ceil(remaining / 60_000));
  return `Expira em ${minutes} min`;
}

export function McpPendingActions({ onBack }: { onBack: () => void }) {
  const { loadMcpPendingActions, decideMcpPendingAction } = useWorkData();
  const [items, setItems] = useState<McpPendingAction[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const [requestKey, setRequestKey] = useState(0);
  const [loadedRequestKey, setLoadedRequestKey] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const decisionInFlight = useRef(false);
  const loading = loadedRequestKey !== requestKey;
  const reload = useCallback(() => {
    setIssue("");
    setRequestKey((value) => value + 1);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    const currentRequestKey = requestKey;
    loadMcpPendingActions().then((next) => {
      if (active) setItems(next);
    }).catch((error: unknown) => {
      if (active) {
        setItems([]);
        setIssue(error instanceof Error ? error.message : "Não foi possível carregar os pedidos.");
      }
    }).finally(() => { if (active) setLoadedRequestKey(currentRequestKey); });
    return () => { active = false; };
  }, [loadMcpPendingActions, requestKey]);

  async function decide(action: McpPendingAction, decision: "approve" | "deny" | "revoke") {
    if (decisionInFlight.current || busyId || loading || issue || Date.parse(action.expiresAt) <= now) return;
    if (decision === "approve" && readPreview(action).hasUnreviewable) return;
    decisionInFlight.current = true;
    setBusyId(action.proposalId);
    setIssue("");
    setNotice("");
    try {
      await decideMcpPendingAction(action.proposalId, decision);
      setItems((current) => decision === "approve"
        ? current.map((item) => item.proposalId === action.proposalId ? { ...item, status: "approved" } : item)
        : current.map((item) => item.proposalId === action.proposalId
          ? { ...item, status: "denied", preview: null, finishedAt: new Date().toISOString() }
          : item));
      setNotice(decision === "approve"
        ? "Autorização registrada. Volte à conversa do ChatGPT para concluir a ação. Nada foi gravado ainda."
        : decision === "revoke"
          ? "Autorização cancelada antes da execução. Nenhuma alteração foi feita no escritório."
          : "Pedido recusado. Nenhuma alteração foi feita no escritório.");
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível registrar sua decisão.");
    } finally {
      decisionInFlight.current = false;
      setBusyId(null);
    }
  }

  const empty = !loading && !issue && items.length === 0;
  return <Screen eyebrow="Integração" title="Pedidos do ChatGPT" subtitle="Acompanhe as solicitações e o histórico recente de alterações no escritório."
    headerAction={<ActionButton label="Voltar para configurações" icon="arrow-back-outline" compact secondary onPress={onBack} />}>
    <Card>
      <Heading>Aprovação de remoções em massa</Heading>
      <Text style={styles.text}>Confira os registros antes de aprovar. A autorização vale por até cinco minutos e o ChatGPT conclui a ação depois da aprovação.</Text>
    </Card>
    {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
    {issue ? <View style={{ gap: 8 }}>
      <Text accessibilityLiveRegion="assertive" style={styles.error}>{issue}</Text>
      {!loading ? <ActionButton label="Tentar novamente" secondary icon="refresh-outline" onPress={reload} /> : null}
    </View> : null}
    {loading ? <Card><SkeletonGroup label="Carregando pedidos"><SkeletonLines count={4} /></SkeletonGroup></Card> : null}
    {empty ? <Card>
      <Heading>Nenhuma atividade recente</Heading>
      <Text style={styles.text}>Alterações concluídas e pedidos que precisam de aprovação aparecem aqui.</Text>
      <ActionButton label="Atualizar pedidos" secondary icon="refresh-outline" onPress={reload} />
    </Card> : null}
    {items.map((action) => {
      const title = action.operation === "bulk.remove" ? "Remover registros em massa" : operationNames[action.operation] ?? (action.proposalKind === "deadline" ? "Criar prazo" : "Alterar registro do escritório");
      if (action.status !== "pending" && action.status !== "approved") {
        const outcome = action.status === "completed" ? "Concluída"
          : action.status === "denied" ? "Recusada ou revogada"
          : action.status === "failed" ? "Falhou" : "Resultado ainda não confirmado";
        return <Card key={action.proposalId} testID={`mcp-proposal-${action.proposalId}`}>
          <Heading compact>{title}</Heading>
          <Text style={styles.small}>{action.tenantLabel}</Text>
          <Text style={styles.text}>{outcome} · {brDate(action.finishedAt ?? action.createdAt)}</Text>
        </Card>;
      }
      const preview = readPreview(action);
      const approved = action.status === "approved";
      const expired = Date.parse(action.expiresAt) <= now;
      return <Card key={action.proposalId} testID={`mcp-proposal-${action.proposalId}`}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Heading compact>{title}</Heading>
            <Text style={styles.small}>{action.tenantLabel}</Text>
            <Text style={approved ? styles.notice : styles.small}>{approved ? "Autorizada no app · aguardando execução pelo ChatGPT" : `Solicitada em ${brDate(action.createdAt)}`}</Text>
          </View>
          <Text accessibilityLabel="Prazo de validade" style={{ color: expired ? colors.error : colors.muted, fontSize: 12 }}>{expired ? "Expirada" : actionExpiry(action.expiresAt, now)}</Text>
        </View>
        {preview.sections.map((section) => <View key={section.title} style={{ gap: 8, marginTop: 18 }}>
          <Text style={styles.strong}>{section.title}</Text>
          {section.entries.map(([label, value]) => <View key={label} style={{ gap: 2 }}>
            <Text style={styles.small}>{label}</Text>
            <Text selectable style={styles.text}>{value}</Text>
          </View>)}
        </View>)}
        {preview.links.map((link, index) => <Text key={`${String(link.type)}-${index}`} style={styles.text}>
          {typeof link.type === "string" ? `${link.type}: ` : "Vínculo: "}{String(link.label)}
        </Text>)}
        {expired ? <Text accessibilityLiveRegion="polite" style={styles.error}>Esta proposta expirou. Atualize os pedidos e prepare uma nova alteração no ChatGPT.</Text> : null}
        {preview.hasUnreviewable ? <Text accessibilityLiveRegion="assertive" style={styles.error}>Esta prévia tem dados que a tela não consegue conferir com segurança. Não autorize; abra a ficha no app ou prepare uma proposta mais simples.</Text> : null}
        {!approved ? <View style={styles.actionRow}>
          <ActionButton label={busyId === action.proposalId ? "Registrando autorização…" : "Autorizar esta ação"} icon="checkmark-circle-outline" disabled={Boolean(busyId) || loading || Boolean(issue) || expired || preview.hasUnreviewable}
            onPress={() => { void decide(action, "approve"); }} />
          <ActionButton label={busyId === action.proposalId ? "Registrando decisão…" : "Recusar"} secondary icon="close-circle-outline" disabled={Boolean(busyId) || loading || Boolean(issue) || expired} onPress={() => { void decide(action, "deny"); }} />
        </View> : <View style={styles.actionRow}>
          <ActionButton label={busyId === action.proposalId ? "Cancelando autorização…" : "Cancelar autorização"} secondary disabled={Boolean(busyId) || loading || Boolean(issue) || expired} onPress={() => { void decide(action, "revoke"); }} />
        </View>}
      </Card>;
    })}
    {!loading && items.length > 0 ? <ActionButton label="Atualizar pedidos" secondary icon="refresh-outline" disabled={Boolean(busyId)} onPress={reload} /> : null}
    <Text style={styles.small}>Se você não iniciou este pedido, recuse. A ferramenta não faz exclusão definitiva nem confirma prazos judiciais automaticamente.</Text>
  </Screen>;
}
