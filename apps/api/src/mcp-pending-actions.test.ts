import { describe, expect, it } from "vitest";
import { McpPendingActionsResponseSchema } from "../../../packages/contracts/src/index";
import {
  privateMcpOperationPreviewStatus,
  privateMcpDeadlineSourceDetails,
  privateMcpDeadlineProposalOperation,
  privateMcpDeadlineProposalState,
  privateMcpDeletedAtPredicate,
  privateMcpPreviewUnsupportedKeys,
  privateMcpAuditExpectation,
  privateMcpConfirmationOutcome,
  privateMcpConsentDisplayScopes,
  privateMcpValidateConsentScopes,
  privateMcpProposalExecutionError,
  privateMcpSearchResult,
  privateMcpRefreshTokenPolicy,
  privateMcpRefreshTokenTtlSeconds,
} from "./mcp-pure";
import { officeMcpMutationInputSchema } from "./mcp-inputs";

const now = "2026-12-16T12:00:00.000Z";
const expectedUpdatedAt = "2026-12-15T12:00:00.000Z";

describe("MCP OAuth refresh policy", () => {
  it("issues a bounded refresh grant only when offline_access was explicitly requested", () => {
    expect(privateMcpRefreshTokenPolicy("authorization_code", ["office:connect", "offline_access"])).toEqual({
      refreshTokenTTL: 90 * 24 * 60 * 60,
    });
    expect(privateMcpRefreshTokenTtlSeconds).toBe(90 * 24 * 60 * 60);
    expect(privateMcpRefreshTokenPolicy("authorization_code", ["office:connect", "cases:read"])).toEqual({ refreshTokenTTL: 0 });
    expect(privateMcpRefreshTokenPolicy("refresh_token", ["office:connect", "offline_access"])).toEqual({ refreshTokenIdleTTL: privateMcpRefreshTokenTtlSeconds });
    expect(privateMcpRefreshTokenPolicy("refresh_token", ["office:connect"])).toBeUndefined();
  });
});

describe("MCP entity soft-delete predicates", () => {
  it("uses client status rather than a missing deleted_at column", () => {
    expect(privateMcpDeletedAtPredicate("clients")).toBe("");
    expect(privateMcpDeletedAtPredicate("matters")).toBe("AND deleted_at IS NULL");
    expect(privateMcpDeletedAtPredicate("financial_entries")).toBe("AND deleted_at IS NULL");
  });
});

describe("MCP OAuth consent scope boundaries", () => {
  const supported = ["office:connect", "cases:read", "finance:read", "offline_access"];

  it("always displays the required connection scope and only distinct supported requests", () => {
    expect(privateMcpConsentDisplayScopes(
      ["cases:read", "unknown:scope", "cases:read", "offline_access"],
      supported,
      "office:connect",
    )).toEqual(["office:connect", "cases:read", "offline_access"]);
  });

  it("accepts an explicit subset of the scopes the consent page displayed", () => {
    expect(privateMcpValidateConsentScopes(
      ["office:connect", "cases:read", "finance:read", "offline_access"],
      ["office:connect", "cases:read"],
      supported,
      "office:connect",
    )).toEqual({ ok: true, scopes: ["office:connect", "cases:read"] });
  });

  it.each([
    { label: "omitted required scope", displayed: ["office:connect", "cases:read"], submitted: ["cases:read"], reason: "required_scope_missing" },
    { label: "scope not shown", displayed: ["office:connect", "cases:read"], submitted: ["office:connect", "finance:read"], reason: "scope_mismatch" },
    { label: "unsupported scope", displayed: ["office:connect", "cases:read"], submitted: ["office:connect", "unknown:scope"], reason: "scope_mismatch" },
    { label: "duplicate scope", displayed: ["office:connect", "cases:read"], submitted: ["office:connect", "cases:read", "cases:read"], reason: "scope_mismatch" },
  ] as const)("rejects $label", ({ displayed, submitted, reason }) => {
    expect(privateMcpValidateConsentScopes(displayed, submitted, supported, "office:connect")).toEqual({ ok: false, reason });
  });
});

const mutationCases: Array<{ operation: string; input: Record<string, unknown>; effect: Record<string, unknown> }> = [
  { operation: "client.create", input: { operation: "client.create", data: { displayName: "Pessoa sintética", email: "pessoa@example.test", phone: "000000000" } }, effect: { displayName: "Pessoa sintética", email: "pessoa@example.test", phone: "000000000" } },
  { operation: "client.update", input: { operation: "client.update", id: "client-1", data: { expectedUpdatedAt, displayName: "Nome atualizado" } }, effect: { expectedUpdatedAt, displayName: "Nome atualizado" } },
  { operation: "matter.create", input: { operation: "matter.create", data: { title: "Assunto sintético", description: null, clientId: null } }, effect: { title: "Assunto sintético", description: null, clientId: null } },
  { operation: "matter.update", input: { operation: "matter.update", id: "matter-1", data: { expectedUpdatedAt, title: "Assunto atualizado", clientId: null } }, effect: { expectedUpdatedAt, title: "Assunto atualizado", clientId: null } },
  { operation: "case.create", input: { operation: "case.create", data: { matterId: null, clientId: null, assignment: { leadUserId: null, collaboratorUserIds: [] }, courtName: "Tribunal sintético", jurisdiction: null, caseNumber: null, label: "Caso fictício" } }, effect: { matterId: null, clientId: null, assignment: { leadUserId: null, collaboratorUserIds: [] }, courtName: "Tribunal sintético", jurisdiction: null, caseNumber: null, label: "Caso fictício" } },
  { operation: "case.update", input: { operation: "case.update", id: "case-1", data: { expectedUpdatedAt, matterId: null, clientId: null, courtName: "Tribunal atualizado", jurisdiction: null, caseNumber: null, label: "Caso atualizado" } }, effect: { expectedUpdatedAt, matterId: null, clientId: null, courtName: "Tribunal atualizado", jurisdiction: null, caseNumber: null, label: "Caso atualizado" } },
  { operation: "task.create", input: { operation: "task.create", data: { title: "Tarefa sintética", clientId: null, matterId: null, caseId: null, notes: null, scheduledOn: null, taskTime: null, status: "todo", origin: { caseId: "case-1", sourceHash: "SYNTHETIC_HASH_001" } } }, effect: { title: "Tarefa sintética", clientId: null, matterId: null, caseId: null, notes: null, scheduledOn: null, taskTime: null, status: "todo", origin: { caseId: "case-1", sourceHash: "SYNTHETIC_HASH_001" } } },
  { operation: "task.update", input: { operation: "task.update", id: "task-1", data: { expectedUpdatedAt, title: "Tarefa atualizada", matterId: null, notes: null, scheduledOn: null, taskTime: null } }, effect: { expectedUpdatedAt, title: "Tarefa atualizada", matterId: null, notes: null, scheduledOn: null, taskTime: null } },
  { operation: "appointment.create", input: { operation: "appointment.create", data: { title: "Compromisso sintético", clientId: null, matterId: null, caseId: null, startsAt: "2026-12-17T13:00:00.000Z", endsAt: "2026-12-17T14:00:00.000Z", timezone: "America/Sao_Paulo", location: null, notes: null } }, effect: { title: "Compromisso sintético", clientId: null, matterId: null, caseId: null, startsAt: "2026-12-17T13:00:00.000Z", endsAt: "2026-12-17T14:00:00.000Z", timezone: "America/Sao_Paulo", location: null, notes: null } },
  { operation: "appointment.update", input: { operation: "appointment.update", id: "appointment-1", data: { expectedUpdatedAt, title: "Compromisso atualizado", clientId: null, matterId: null, caseId: null, startsAt: "2026-12-17T13:00:00.000Z", endsAt: "2026-12-17T14:00:00.000Z", location: null, notes: null } }, effect: { expectedUpdatedAt, title: "Compromisso atualizado", clientId: null, matterId: null, caseId: null, startsAt: "2026-12-17T13:00:00.000Z", endsAt: "2026-12-17T14:00:00.000Z", location: null, notes: null } },
  { operation: "financial_entry.create", input: { operation: "financial_entry.create", data: { matterId: null, caseId: null, clientId: null, kind: "income", description: "Honorários sintéticos", amountCents: 12500, currency: "BRL", dueOn: "2026-12-20", occurredAt: null, timezone: "America/Sao_Paulo", category: "Honorários" } }, effect: { matterId: null, caseId: null, clientId: null, kind: "income", description: "Honorários sintéticos", amountCents: 12500, currency: "BRL", dueOn: "2026-12-20", occurredAt: null, timezone: "America/Sao_Paulo", category: "Honorários" } },
  { operation: "financial_entry.update", input: { operation: "financial_entry.update", id: "entry-1", data: { expectedUpdatedAt, kind: "expense", description: "Despesa sintética", amountCents: 5400, dueOn: null, category: null, matterId: null, caseId: null, clientId: null } }, effect: { expectedUpdatedAt, kind: "expense", description: "Despesa sintética", amountCents: 5400, dueOn: null, category: null, matterId: null, caseId: null, clientId: null } },
];

describe("MCP mutation preview coverage", () => {
  it.each(mutationCases)("validates and presents all effect fields for $operation", ({ input, effect }) => {
    expect(officeMcpMutationInputSchema.safeParse(input).success).toBe(true);
    expect(privateMcpPreviewUnsupportedKeys(effect)).toEqual([]);
  });

  it.each([
    ["client.archive", "archived"], ["client.restore", "active"],
    ["matter.archive", "archived"], ["matter.restore", "active"],
    ["case.archive", "archived"], ["case.restore", "active"],
    ["appointment.cancel", "cancelled"], ["appointment.restore", "scheduled"],
    ["financial_entry.cancel", "cancelled"],
  ])("shows the future status for %s", (operation, status) => {
    expect(privateMcpOperationPreviewStatus(operation)).toBe(status);
    expect(privateMcpPreviewUnsupportedKeys({ status })).toEqual([]);
  });

  it.each([
    { operation: "task.change_status", status: "done", id: "task-1", expectedUpdatedAt },
    { operation: "financial_entry.change_status", status: "paid", id: "entry-1", expectedUpdatedAt },
  ])("presents the explicit status change for $operation", (input) => {
    expect(officeMcpMutationInputSchema.safeParse(input).success).toBe(true);
    expect(privateMcpPreviewUnsupportedKeys({ status: input.status })).toEqual([]);
  });

  it("fails closed if a later schema adds a field without a presentation", () => {
    expect(privateMcpPreviewUnsupportedKeys({ displayName: "Nome sintético", futureField: "não pode ficar oculto" })).toEqual(["futureField"]);
    expect(privateMcpPreviewUnsupportedKeys({ assignment: { leadUserId: null, futureRole: "unknown" } })).toEqual(["assignment.futureRole"]);
  });
});

describe("MCP deadline source preview", () => {
  it("identifies the act, sequence, movement date, document type, and court unit without copying the source excerpt", () => {
    const details = privateMcpDeadlineSourceDetails(JSON.stringify({
      movement: { title: "EXPEDIÇÃO DE AGENDAR EXAME DE DNA", sequence: "42", occurredOn: "2026-12-15" },
      documentType: "Intimação",
      courtUnit: "Vara de Família Sintética",
      excerpt: "Texto extenso da publicação não deve ser copiado para a autorização.",
    }));
    if (!details) throw new Error("Expected synthetic movement details to be readable.");

    expect(details).toEqual({
      movementTitle: "EXPEDIÇÃO DE AGENDAR EXAME DE DNA",
      movementSequence: "42",
      movementDate: "2026-12-15",
      documentType: "Intimação",
      courtUnit: "Vara de Família Sintética",
    });
    const source: Record<string, string> = {
      source: "DJEN",
      tribunal: "TJ-SINTÉTICO",
      communicationType: "Intimação",
      availableOn: "2026-12-16",
      ...details,
    };
    const preview = {
      proposed: { title: "Prazo informado pela advogada", baseOn: "2026-12-15", dueOn: "2026-12-22" },
      source,
      links: [{ type: "processo", label: "Processo sintético" }],
    };
    expect(JSON.stringify(preview).length).toBeLessThan(12_000);
    expect(JSON.stringify(preview)).not.toContain("Texto extenso da publicação");
    expect(preview.source.movementDate).toBe("2026-12-15");
    expect(preview.source.availableOn).toBe("2026-12-16");
    expect(preview.source.movementDate).not.toBe(preview.source.availableOn);
  });

  it("sanitizes and bounds displayed text, and fails closed when the act is unavailable", () => {
    const safe = privateMcpDeadlineSourceDetails(JSON.stringify({
      movement: { title: `\u0000${"A".repeat(239)}`, sequence: "42", occurredOn: "2026-12-15" },
      documentType: "Intimação",
      courtUnit: "Vara Sintética",
    }));
    expect(safe?.movementTitle).toHaveLength(180);
    expect(safe?.movementTitle).not.toContain("\u0000");
    expect(privateMcpDeadlineSourceDetails("not json")).toBeNull();
    expect(privateMcpDeadlineSourceDetails(JSON.stringify({ documentType: "Intimação" }))).toBeNull();
    expect(privateMcpDeadlineSourceDetails(" ".repeat(16_385))).toBeNull();
  });

  it("blocks duplicate creation and only previews an editable current deadline at its expected version", () => {
    const existing = {
      title: "Prazo atualmente salvo",
      baseOn: "2026-12-10",
      dueOn: "2026-12-17",
      status: "todo",
      updatedAt: expectedUpdatedAt,
    };
    expect(privateMcpDeadlineProposalState(null, null)).toEqual({ ok: true });
    expect(privateMcpDeadlineProposalState(existing, null)).toEqual({ ok: false, error: "deadline_already_exists_review_or_update" });
    expect(privateMcpDeadlineProposalState(null, expectedUpdatedAt)).toEqual({ ok: false, error: "deadline_not_found_refresh_before_preparing" });
    expect(privateMcpDeadlineProposalState({ ...existing, updatedAt: now }, expectedUpdatedAt)).toEqual({ ok: false, error: "deadline_changed_refresh_before_preparing" });
    expect(privateMcpDeadlineProposalState({ ...existing, status: "done" }, expectedUpdatedAt)).toEqual({ ok: false, error: "deadline_not_editable" });
    expect(privateMcpDeadlineProposalState(existing, expectedUpdatedAt)).toEqual({
      ok: true,
      record: {
        Título: "Prazo atualmente salvo",
        "Data-base indicada pela advogada": "2026-12-10",
        Vencimento: "2026-12-17",
        Situação: "A fazer",
      },
    });
  });
});

describe("MCP app approval barrier", () => {
  const base = {
    approved_at: null as string | null,
    approved_by_user_id: null as string | null,
    denied_at: null as string | null,
    used_at: null as string | null,
    expires_at: "2026-12-16T12:05:00.000Z",
  };

  it("rejects a confirmation call without app approval; chat text is not server-verifiable", () => {
    expect(privateMcpProposalExecutionError(base, "user-a", now)).toBe("app_approval_required_open_approval_url");
  });

  it("rejects a decision made by another user, including a different office member", () => {
    expect(privateMcpProposalExecutionError({ ...base, approved_at: now, approved_by_user_id: "user-b" }, "user-a", now)).toBe("proposal_approved_by_another_user");
  });

  it("rejects denied, expired and already consumed proposals", () => {
    expect(privateMcpProposalExecutionError({ ...base, denied_at: now }, "user-a", now)).toBe("proposal_was_denied_in_app");
    expect(privateMcpProposalExecutionError({ ...base, approved_at: now, approved_by_user_id: "user-a", denied_at: now }, "user-a", now)).toBe("proposal_approval_revoked_in_app");
    expect(privateMcpProposalExecutionError({ ...base, expires_at: "2026-12-16T11:59:59.000Z" }, "user-a", now)).toBe("proposal_expired_prepare_again");
    expect(privateMcpProposalExecutionError({ ...base, used_at: now }, "user-a", now)).toBe("proposal_already_used");
  });

  it("accepts only a live app approval from the same user as the MCP grant", () => {
    expect(privateMcpProposalExecutionError({ ...base, approved_at: now, approved_by_user_id: "user-a" }, "user-a", now)).toBeNull();
  });
});

describe("MCP confirmation replay safety", () => {
  it.each([
    ["office", "client.create", "client", "created"],
    ["office", "client.update", "client", "updated"],
    ["office", "client.archive", "client", "status_changed"],
    ["office", "client.restore", "client", "status_changed"],
    ["office", "matter.create", "matter", "created"],
    ["office", "matter.update", "matter", "updated"],
    ["office", "matter.archive", "matter", "status_changed"],
    ["office", "matter.restore", "matter", "status_changed"],
    ["office", "case.create", "court_case", "created"],
    ["office", "case.update", "court_case", "updated"],
    ["office", "case.archive", "court_case", "status_changed"],
    ["office", "case.restore", "court_case", "status_changed"],
    ["office", "task.create", "task", "created"],
    ["office", "task.update", "task", "updated"],
    ["office", "task.change_status", "task", "status_changed"],
    ["office", "appointment.create", "appointment", "created"],
    ["office", "appointment.update", "appointment", "updated"],
    ["office", "appointment.cancel", "appointment", "status_changed"],
    ["office", "appointment.restore", "appointment", "status_changed"],
    ["office", "financial_entry.create", "financial_entry", "created"],
    ["office", "financial_entry.update", "financial_entry", "updated"],
    ["office", "financial_entry.cancel", "financial_entry", "status_changed"],
    ["office", "financial_entry.change_status", "financial_entry", "status_changed"],
    ["deadline", "deadline.create", "task", "created"],
    ["deadline", "deadline.update", "task", "updated"],
  ] as const)("requires a matching audit for %s/%s", (kind, operation, entityType, action) => {
    expect(privateMcpAuditExpectation(kind, operation)).toEqual({ entityType, action });
  });

  it("distinguishes deadline create from update without changing the wire operation", () => {
    expect(privateMcpDeadlineProposalOperation(null)).toBe("deadline.create");
    expect(privateMcpDeadlineProposalOperation(expectedUpdatedAt)).toBe("deadline.update");
  });

  it("never turns an unproven or failed write into success on a retry", () => {
    const uncertain = privateMcpConfirmationOutcome({
      state: "uncertain", operation: "client.create", error: "write_outcome_uncertain_do_not_retry",
    }, true);
    const failed = privateMcpConfirmationOutcome({
      state: "failed", operation: "client.create", status: 409, error: "conflict",
    }, true);

    expect(uncertain.ok).toBe(false);
    expect(uncertain.error).toBe("write_outcome_uncertain_do_not_retry");
    expect(uncertain.mayHaveCommitted).toBe(true);
    expect(uncertain.message).toMatch(/não será executada novamente/);
    expect(failed.ok).toBe(false);
    expect(failed.error).toBe("conflict");
    expect(failed.status).toBe(409);
  });

  it("returns a minimal recovered confirmation rather than replaying saved payload or result data", () => {
    const completed = privateMcpConfirmationOutcome({
      state: "completed", operation: "deadline.update", proof: "audit", completedAt: now,
    }, true);

    expect(completed).toMatchObject({
      ok: true,
      result: { state: "completed", operation: "deadline.update", recovered: true },
    });
    expect(JSON.stringify(completed)).not.toContain("payload_json");
  });
});

describe("MCP pending-actions response contract", () => {
  const item = {
    proposalId: "00000000-0000-4000-8000-000000000001",
    tenantId: "tenant-synthetic",
    tenantLabel: "Seu escritório",
    proposalKind: "office" as const,
    operation: "client.create",
    preview: { proposed: { Nome: "Pessoa sintética" } },
    createdAt: now,
    expiresAt: "2026-12-16T12:05:00.000Z",
    status: "pending" as const,
  };

  it("accepts readable approved/pending previews without exposing payloads", () => {
    expect(McpPendingActionsResponseSchema.safeParse({ items: [item, { ...item, status: "approved" }] }).success).toBe(true);
    expect(McpPendingActionsResponseSchema.safeParse({ items: [{ ...item, payload_json: "secret" }] }).success).toBe(false);
  });
});

describe("MCP search result privacy", () => {
  it("never returns client e-mail or phone from the workspace search detail", () => {
    const result = privateMcpSearchResult("clients", {
      id: "synthetic-client-id",
      title: "Pessoa Sintética",
      detail: "pessoa@example.test · (41) 99999-0000",
      archived: false,
    });
    expect(result).toEqual({ id: "synthetic-client-id", title: "Pessoa Sintética", archived: false });
    expect(JSON.stringify(result)).not.toMatch(/pessoa@example\.test|99999-0000/);
  });
});
