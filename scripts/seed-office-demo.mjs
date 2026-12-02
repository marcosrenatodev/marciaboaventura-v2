// Generates SQL for a demo database already bootstrapped with this synthetic owner.
// Run with an optional reference date (YYYY-MM-DD) to reproduce the same dates.
const base = process.argv[2] ?? new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
const anchor = new Date(base + "T12:00:00.000Z");
if (!/^\d{4}-\d{2}-\d{2}$/.test(base) || !Number.isFinite(+anchor) || anchor.toISOString().slice(0, 10) !== base) {
  throw new Error("Informe uma data de referência válida no formato AAAA-MM-DD.");
}

const at = (days, hour = 14) => {
  const date = new Date(anchor);
  date.setUTCDate(date.getUTCDate() + days);
  date.setUTCHours(hour);
  return date.toISOString();
};
const day = (days) => at(days).slice(0, 10);
const owner = "staging@marcia.example";
const ownerFilter = `FROM tenant_memberships m JOIN user u ON u.id = m.user_id
  WHERE m.role = 'owner' AND u.email = '${owner}'`;
const tenant = { sql: `(SELECT CASE WHEN COUNT(*) = 1 THEN MIN(m.tenant_id) END ${ownerFilter})` };
const actor = { sql: `(SELECT CASE WHEN COUNT(*) = 1 THEN MIN(m.user_id) END ${ownerFilter})` };
const literal = (value) => {
  if (value === null) return "NULL";
  if (typeof value === "number") return String(value);
  if (typeof value === "object") return value.sql;
  return "'" + value.replaceAll("'", "''") + "'";
};
const statements = ["-- Massa inteiramente fictícia. Destino exclusivo: desenvolvimento ou staging."];
function insert(table, fields) {
  const row = { tenant_id: tenant, ...fields };
  statements.push(`INSERT INTO ${table} (${Object.keys(row).join(", ")}) VALUES (${Object.values(row).map(literal).join(", ")}) ON CONFLICT DO NOTHING;`);
}
function owned(createdAt, updatedAt = createdAt) {
  return { created_at: createdAt, updated_at: updatedAt, created_by_user_id: actor, updated_by_user_id: actor };
}

const clients = [
  "Helena Vale Sereno", "Rafael Ponte Clara", "Ateliê Horizonte de Cedro Ltda.",
  "Camila Prado do Sol", "Marina Campo Dourado", "Oficina Rota de Pinhais Ltda.",
  "Lucas Brisa Nova", "Bianca Serra do Lago",
];
const dockets = [
  ["Revisão de contrato de locação", 0, "TJPR", "Curitiba", "Procedimento comum cível", ["Distribuição por sorteio", "Juntada de contestação", "Intimação para manifestação"]],
  ["Cobrança de parcelas em atraso", 1, "TJSP", "Campinas", "Procedimento comum cível", ["Distribuição por sorteio", "Expedição de carta de citação", "Juntada de comprovante de entrega"]],
  ["Cumprimento de acordo comercial", 2, "TJSC", "Joinville", "Cumprimento de sentença", ["Distribuição por dependência", "Juntada de comprovante de pagamento", "Conclusos para decisão"]],
  ["Restituição de valor de compra", 3, "TJRS", "Porto Alegre", "Procedimento do juizado especial cível", ["Distribuição", "Designada audiência de conciliação", "Expedição de intimação"]],
  ["Revisão de benefício previdenciário", 4, "TRF4", "Londrina", "Procedimento do juizado especial federal", ["Distribuição", "Juntada de documentos", "Designada perícia"]],
  ["Diferenças de verbas trabalhistas", 5, "TRT9", "Maringá", "Reclamação trabalhista", ["Distribuição", "Designada audiência inicial", "Juntada de defesa"]],
  ["Reparo de imóvel locado", 0, "TJPR", "São José dos Pinhais", "Procedimento comum cível", ["Distribuição", "Juntada de laudo", "Conclusos para despacho"]],
  ["Contestação de cobrança indevida", 6, "TJMG", "Belo Horizonte", "Procedimento comum cível", ["Distribuição", "Citação eletrônica confirmada"]],
  ["Acordo de prestação de serviços", 2, "TJSC", "Florianópolis", "Homologação de transação extrajudicial", ["Distribuição", "Acordo homologado", "Arquivamento definitivo"]],
  ["Análise inicial de contrato", null, "TJPR", "Curitiba", "Procedimento comum cível", []],
];
const clientId = (index) => `demo-client-${index + 1}`;
clients.forEach((name, index) => insert("clients", {
  client_id: clientId(index), display_name: `${name} · fictício`, email: `cliente${index + 1}@marcia.example`,
  ...owned(at(-70)),
}));

dockets.forEach(([title, client, court, city, caseClass, movements], index) => {
  const num = index + 1;
  const matterId = index < 9 && index !== 7 ? `demo-matter-${num}` : null;
  const caseId = `demo-case-${num}`;
  const relatedClient = client === null ? null : clientId(client);
  const archived = index === 8;
  const first = -48 + index * 2;
  if (matterId) {
    insert("matters", { matter_id: matterId, title, ...owned(at(first - 1)) });
    insert("matter_clients", { matter_id: matterId, client_id: relatedClient, created_at: at(first - 1) });
  }
  insert("court_cases", {
    case_id: caseId, matter_id: matterId, court_name: court, jurisdiction: city,
    case_number: `DEMO-${String(num).padStart(4, "0")}`, label: title + " · fictício",
    status: archived ? "archived" : "active", ...owned(at(first), archived ? at(-4) : at(first)),
  });
  if (relatedClient) insert("court_case_clients", {
    case_id: caseId, client_id: relatedClient, created_at: at(first), created_by_user_id: actor,
  });
  movements.forEach((movement, position) => insert("court_movements", {
    case_id: caseId, source_hash: `demo-movement-${num}-event-${position + 1}`, source: "DataJud/CNJ",
    movement_name: movement + " · simulado", source_date: at(first + position * 10, 15),
    grade: "G1", first_seen_at: at(-1), last_seen_at: at(-1),
  }));
  if (!movements.length) return;
  const lastMovement = first + (movements.length - 1) * 10;
  insert("court_movement_syncs", {
    case_id: caseId, status: "items_returned", tribunal_code: court, checked_at: at(-1),
    source_updated_at: at(lastMovement, 15), returned_count: movements.length,
    warning_code: "coverage_unverified", checked_by_user_id: actor,
  });
  if (archived) return;
  const publicationHash = `demo-djen-publication-${num}`;
  const available = index < 3 ? -3 + index : lastMovement + 1;
  const mentionedStart = index === 0 ? day(1) : null;
  const reviewed = index % 3 === 1;
  insert("court_publications", {
    case_id: caseId, source_hash: publicationHash, source_environment: "homologation", tribunal_code: court,
    communication_type: "Intimação", available_on: day(available), first_seen_at: at(0, 12), last_seen_at: at(0, 12),
    mentioned_deadline_start_on: mentionedStart, mentioned_deadline_early_read: 0, deadline_source_inactive: 0,
    details_json: JSON.stringify({
      movement: { title: movements.at(-1), sequence: String(num * 10), occurredOn: day(lastMovement) },
      courtUnit: `Unidade simulada de ${city}`, caseClass, documentType: "Intimação",
      excerpt: "Publicação fictícia para demonstração. " + (mentionedStart
        ? "Solicita manifestação sobre os documentos juntados. A data indicada é ilustrativa."
        : "Dê-se ciência do andamento descrito. A equipe deve conferir a próxima providência."),
    }),
  });
  insert("court_publication_syncs", {
    case_id: caseId, status: "items_returned", source_environment: "homologation", checked_at: at(0, 12),
    returned_count: 1, warning_code: "coverage_unverified", checked_by_user_id: actor,
  });
  insert("court_publication_reviews", {
    case_id: caseId, source_hash: publicationHash, status: reviewed ? "reviewed" : "pending",
    reviewed_at: reviewed ? at(0, 13) : null, reviewed_by_user_id: reviewed ? actor : null,
    updated_at: at(0, 13), updated_by_user_id: actor,
  });
  insert("court_case_notes", {
    case_id: caseId, note_id: `demo-note-${num}`, created_at: at(0, 13), created_by_user_id: actor,
    body: "Nota fictícia do escritório. " + [
      "Comparar a contestação com o contrato e separar os anexos para revisão.",
      "Conferir o comprovante de entrega antes de atualizar o cliente.",
      "Conciliar os comprovantes com o acordo e preparar resumo interno.",
    ][index % 3],
  });
  if (index >= 5) return;
  insert("tasks", {
    task_id: `demo-task-${num}`, matter_id: matterId,
    title: ["Revisar minuta de manifestação", "Conferir comprovante de entrega", "Conferir parcelas do acordo", "Preparar proposta de conciliação", "Organizar documentação para perícia"][index],
    status: ["in_progress", "done", "todo", "todo", "todo"][index], scheduled_on: day(index - 1), ...owned(at(-5)),
  });
  if (index === 3 || index === 4) insert("appointments", {
    appointment_id: `demo-appointment-${num}`, matter_id: matterId, case_id: caseId,
    title: index === 3 ? "Audiência de conciliação · simulação" : "Preparação para perícia · simulação",
    starts_at: at(index, 16), ends_at: at(index, 17), timezone: "America/Sao_Paulo", location: "Sala virtual fictícia",
    ...owned(at(-5)),
  });
  insert("financial_entries", {
    entry_id: `demo-finance-${num}`, matter_id: matterId, case_id: caseId,
    kind: index % 2 === 0 ? "income" : "expense", description: index % 2 === 0 ? "Honorários contratuais · simulação" : "Despesas do processo · simulação",
    amount_cents: [185000, 12840, 240000, 39760, 98000][index], status: index < 2 ? "paid" : "planned",
    due_on: day(index - 1), occurred_at: index < 2 ? at(index - 1) : null, ...owned(at(-5)),
  });
});

console.log(statements.join("\n"));
