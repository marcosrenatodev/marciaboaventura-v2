import { DjenPublicationDetailsSchema } from "../../../packages/contracts/src/index";

export const privateMcpRefreshTokenTtlSeconds = 60 * 60 * 24 * 90;

export function privateMcpRefreshTokenPolicy(grantType: string, requestedScopes: readonly string[]) {
  if (grantType === "refresh_token" && requestedScopes.includes("offline_access")) return { refreshTokenIdleTTL: privateMcpRefreshTokenTtlSeconds };
  if (grantType !== "authorization_code") return undefined;
  return { refreshTokenTTL: requestedScopes.includes("offline_access") ? privateMcpRefreshTokenTtlSeconds : 0 };
}

export function privateMcpConsentDisplayScopes(
  requestedScopes: readonly string[],
  supportedScopes: readonly string[],
  requiredScope: string,
): string[] {
  const supported = new Set(supportedScopes);
  return [...new Set([requiredScope, ...requestedScopes.filter((scope) => supported.has(scope))])];
}

export function privateMcpValidateConsentScopes(
  displayedScopes: readonly string[],
  submittedScopes: readonly string[],
  supportedScopes: readonly string[],
  requiredScope: string,
): { ok: true; scopes: string[] } | { ok: false; reason: "scope_mismatch" | "required_scope_missing" } {
  const displayed = new Set(displayedScopes);
  const supported = new Set(supportedScopes);
  const uniqueSubmitted = new Set(submittedScopes);
  if (uniqueSubmitted.size !== submittedScopes.length
    || submittedScopes.some((scope) => !displayed.has(scope) || !supported.has(scope))) {
    return { ok: false, reason: "scope_mismatch" };
  }
  if (!uniqueSubmitted.has(requiredScope)) return { ok: false, reason: "required_scope_missing" };
  return { ok: true, scopes: [...submittedScopes] };
}

export type PrivateMcpProposalState = {
  approved_at: string | null;
  approved_by_user_id: string | null;
  denied_at: string | null;
  used_at: string | null;
  expires_at: string;
  requires_app_approval?: number;
};

export function privateMcpProposalExecutionError(
  proposal: PrivateMcpProposalState,
  actorUserId: string,
  now: string,
): string | null {
  if (proposal.denied_at) return proposal.approved_at ? "proposal_approval_revoked_in_app" : "proposal_was_denied_in_app";
  if (proposal.used_at) return "proposal_already_used";
  if (proposal.expires_at <= now) return "proposal_expired_prepare_again";
  if (proposal.requires_app_approval === 0) return null;
  if (!proposal.approved_at) return "app_approval_required_open_approval_url";
  if (proposal.approved_by_user_id !== actorUserId) return "proposal_approved_by_another_user";
  return null;
}

export function privateMcpDeadlineProposalOperation(expectedUpdatedAt: string | null): "deadline.create" | "deadline.update" {
  return expectedUpdatedAt === null ? "deadline.create" : "deadline.update";
}

type PrivateMcpAuditExpectation = { entityType: string; action: string };

export function privateMcpAuditExpectation(kind: "office" | "deadline", operation: string): PrivateMcpAuditExpectation | null {
  if (kind === "deadline") {
    if (operation !== "deadline.create" && operation !== "deadline.update") return null;
    return { entityType: "task", action: operation === "deadline.create" ? "created" : "updated" };
  }
  const [domain, actionName] = operation.split(".");
  if (!domain || !actionName) return null;
  const entityType = domain === "case" ? "court_case" : domain;
  const action = actionName === "create" ? "created"
    : actionName === "update" ? "updated"
      : ["archive", "restore", "change_status", "cancel"].includes(actionName) ? "status_changed" : null;
  return action ? { entityType, action } : null;
}

export type PrivateMcpExecutionResult =
  | { state: "running"; operation: string }
  | { state: "completed"; operation: string; proof: "response" | "audit"; completedAt: string }
  | { state: "failed"; operation: string; status: number; error: string }
  | { state: "uncertain"; operation: string; error: string };

export function privateMcpStoredExecutionResult(value: string | null | undefined): PrivateMcpExecutionResult | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const result = parsed as Record<string, unknown>;
    if (typeof result.operation !== "string") return null;
    if (result.state === "running") return { state: "running", operation: result.operation };
    if (result.state === "completed" && (result.proof === "response" || result.proof === "audit") && typeof result.completedAt === "string") {
      return { state: "completed", operation: result.operation, proof: result.proof, completedAt: result.completedAt };
    }
    if (result.state === "failed" && Number.isInteger(result.status) && typeof result.error === "string") {
      return { state: "failed", operation: result.operation, status: Number(result.status), error: result.error };
    }
    if (result.state === "uncertain" && typeof result.error === "string") {
      return { state: "uncertain", operation: result.operation, error: result.error };
    }
    return null;
  } catch { return null; }
}

export function privateMcpConfirmationOutcome(result: PrivateMcpExecutionResult, recovered: boolean) {
  if (result.state === "completed") {
    return {
      ok: true,
      status: 200,
      result: {
        state: "completed",
        operation: result.operation,
        recovered,
        message: recovered ? "A alteração foi confirmada no app e recuperada com segurança." : "A aplicação confirmou a alteração. Consulte a lista correspondente para conferir os dados salvos.",
      },
    };
  }
  if (result.state === "failed") return { ok: false, status: result.status, error: result.error, operation: result.operation };
  return {
    ok: false,
    error: "write_outcome_uncertain_do_not_retry",
    operation: result.operation,
    mayHaveCommitted: true,
    message: "A gravação pode ter ocorrido, mas não foi possível comprová-la. Esta proposta não será executada novamente. Atualize e confira o registro no app antes de preparar outra tentativa.",
  };
}

export function privateMcpSearchResult(kind: "clients" | "matters" | "tasks" | "appointments" | "financial_entries", item: {
  id: string; title: string; detail: string; archived: boolean; activityAt?: string; entryKind?: string;
}) {
  return {
    id: item.id,
    title: item.title,
    ...(kind === "clients" ? {} : { detail: item.detail }),
    archived: item.archived,
    ...(item.activityAt ? { activityAt: item.activityAt } : {}),
    ...(item.entryKind ? { entryKind: item.entryKind } : {}),
  };
}

const privateMcpPreviewFieldLabels: Record<string, string> = {
  displayName: "Nome",
  email: "E-mail",
  phone: "Telefone",
  title: "Título",
  description: "Descrição",
  courtName: "Tribunal",
  jurisdiction: "Jurisdição",
  caseNumber: "Número do processo",
  label: "Identificação",
  status: "Situação",
  scheduledOn: "Data",
  taskTime: "Horário",
  notes: "Observações",
  startsAt: "Início",
  endsAt: "Término",
  timezone: "Fuso horário",
  location: "Local",
  kind: "Tipo",
  amountCents: "Valor",
  currency: "Moeda",
  dueOn: "Vencimento",
  occurredAt: "Data da ocorrência",
  category: "Categoria",
  baseOn: "Data-base indicada pela advogada",
  updatedAt: "Última atualização",
};

const privateMcpPreviewSupportedInputKeys = new Set([
  ...Object.keys(privateMcpPreviewFieldLabels),
  "clientId", "matterId", "caseId", "assignment", "origin", "expectedUpdatedAt",
]);

export function privateMcpPreviewUnsupportedKeys(data: Record<string, unknown>): string[] {
  const unsupported = Object.keys(data).filter((key) => !privateMcpPreviewSupportedInputKeys.has(key));
  const nestedKeys: Record<string, ReadonlySet<string>> = {
    assignment: new Set(["leadUserId", "collaboratorUserIds"]),
    origin: new Set(["caseId", "sourceHash"]),
  };
  for (const [parentKey, allowed] of Object.entries(nestedKeys)) {
    const value = data[parentKey];
    if (value === undefined || value === null) continue;
    if (typeof value !== "object" || Array.isArray(value)) {
      unsupported.push(parentKey);
      continue;
    }
    for (const key of Object.keys(value)) if (!allowed.has(key)) unsupported.push(`${parentKey}.${key}`);
  }
  return unsupported;
}

export function privateMcpDeletedAtPredicate(table: string): string {
  // Clients use `status` for archiving and have no deleted_at column.
  return table === "clients" ? "" : "AND deleted_at IS NULL";
}

export function privateMcpDeadlineSourceDetails(detailsJson: unknown): Record<string, string> | null {
  if (typeof detailsJson !== "string" || detailsJson.length > 16_384) return null;
  let raw: unknown;
  try { raw = JSON.parse(detailsJson); } catch { return null; }
  const parsed = DjenPublicationDetailsSchema.safeParse(raw);
  if (!parsed.success || !parsed.data.movement) return null;

  const safeText = (value: string | undefined, limit: number) => value
    ?.normalize("NFC")
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit)
    .replace(/[\uD800-\uDBFF]$/u, "")
    .trimEnd();
  const movementTitle = safeText(parsed.data.movement.title, 180);
  if (!movementTitle) return null;

  const documentType = safeText(parsed.data.documentType, 100);
  const courtUnit = safeText(parsed.data.courtUnit, 120);
  return {
    movementTitle,
    movementSequence: parsed.data.movement.sequence,
    movementDate: parsed.data.movement.occurredOn,
    ...(documentType ? { documentType } : {}),
    ...(courtUnit ? { courtUnit } : {}),
  };
}

export function privateMcpPresentFields(data: Record<string, unknown>): Record<string, unknown> {
  const presented: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    const label = privateMcpPreviewFieldLabels[key];
    if (!label || value === undefined) continue;
    presented[label] = privateMcpDisplayValue(key, value);
  }
  return presented;
}

export function privateMcpDeadlineProposalState(
  existing: { title: string; baseOn: string | null; dueOn: string | null; status: string; updatedAt: string } | null,
  expectedUpdatedAt: string | null,
): { ok: true; record?: Record<string, unknown> } | { ok: false; error: string } {
  if (expectedUpdatedAt === null) {
    return existing
      ? { ok: false, error: "deadline_already_exists_review_or_update" }
      : { ok: true };
  }
  if (!existing) return { ok: false, error: "deadline_not_found_refresh_before_preparing" };
  if (existing.updatedAt !== expectedUpdatedAt) return { ok: false, error: "deadline_changed_refresh_before_preparing" };
  if (!["todo", "in_progress"].includes(existing.status)) return { ok: false, error: "deadline_not_editable" };
  if (!existing.baseOn || !existing.dueOn) return { ok: false, error: "deadline_record_incomplete" };
  return {
    ok: true,
    record: privateMcpPresentFields({
      title: existing.title,
      baseOn: existing.baseOn,
      dueOn: existing.dueOn,
      status: existing.status,
    }),
  };
}

function privateMcpDisplayValue(key: string, value: unknown): unknown {
  if (key === "amountCents" && typeof value === "number" && Number.isSafeInteger(value)) {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value / 100);
  }
  if (key === "status" && typeof value === "string") {
    return ({ active: "Ativo", archived: "Arquivado", todo: "A fazer", in_progress: "Em andamento", done: "Concluído", cancelled: "Cancelado", scheduled: "Agendado", planned: "Previsto", paid: "Pago" } as Record<string, string>)[value] ?? value;
  }
  if (key === "kind" && typeof value === "string") return value === "income" ? "Receita" : value === "expense" ? "Despesa" : value;
  if (key === "currency" && value === "BRL") return "Real (BRL)";
  if (key === "timezone" && value === "America/Sao_Paulo") return "Horário de Brasília";
  return value;
}

export function privateMcpOperationPreviewStatus(operation: string): string | undefined {
  return ({
    "client.archive": "archived",
    "client.restore": "active",
    "matter.archive": "archived",
    "matter.restore": "active",
    "case.archive": "archived",
    "case.restore": "active",
    "appointment.cancel": "cancelled",
    "appointment.restore": "scheduled",
    "financial_entry.cancel": "cancelled",
  } as Record<string, string>)[operation];
}
