import { handleGoogleCalendar } from "./google-calendar";
import { officeMcpBulkRemovalSchema } from "./mcp-inputs";
import { agendaFrom, foldedField, searchNeedle, workspaceSearch } from "./workspace-search";
import { expo } from "@better-auth/expo";
import { betterAuth } from "better-auth";
import { twoFactor } from "better-auth/plugins";
import { z } from "zod";
import {
  AgendaWindowRequestSchema, AgendaWindowSchema, OpaqueIdSchema,
  ClientCreateSchema,
  ClientOverviewSchema, ClientOverviewGroupSchema,
  ClientSchema,
  ClientUpdateSchema,
  CloudDriveFilesResponseSchema,
  CloudDriveImportSchema,
  CourtPublicationSchema,
  CourtPublicationDeadlineSaveSchema,
  CourtPublicationDeadlineSchema,
  CourtPublicationReviewChangeSchema,
  CourtPublicationSyncSchema,
  CourtPublicationsResponseSchema,
  CourtPollingSettingsSchema,
  CourtPollingSettingsUpdateSchema,
  CourtPollingOutcomeSchema,
  CourtPollingZones,
  CourtJobsOverviewSchema,
  ScheduledCourtJobKeySchema,
  CourtMovementSchema,
  CourtMovementsResponseSchema,
  DjenDiscoveryRequestSchema,
  DjenRecipientLookupSchema,
  DjenRecipientLookupResponseSchema,
  DjenDiscoveryResponseSchema,
  ProfessionalOabPreferenceSchema,
  AppointmentCreateSchema,
  AppointmentSchema,
  AppointmentUpdateSchema,
  CourtCaseCursorSchema,
  CourtCaseCreateSchema,
  CourtCaseScopeSchema,
  OfficeMemberSchema,
  OfficeMembersResponseSchema,
  CourtCaseAssignmentSchema,
  CourtCaseAssignmentsUpdateSchema,
  CourtCaseDiscoveryDismissSchema,
  CourtCaseDiscoveryListResponseSchema,
  CourtCaseDiscoverySchema,
  CourtCaseDiscoveryResolveResponseSchema,
  CourtCaseDiscoveryResolveSchema,
  CourtCaseListResponseSchema,
  CourtCasePageSize,
  CourtCaseNoteCreateSchema,
  CourtCaseNoteSchema,
  CourtCaseNotesResponseSchema,
  CourtCaseSchema,
  CourtCaseUpdateSchema,
  ExpectedUpdatedAtSchema,
  FinancialEntryCreateSchema,
  FinancialEntryCursorSchema,
  FinancialEntryListResponseSchema,
  FinancialEntryPageSize,
  FinancialEntrySchema,
  FinancialEntryUpdateSchema,
  FinancialSummarySchema,
  HonorariumPlanCreateSchema,
  HonorariumPlanDownPaymentUpdateSchema,
  HonorariumPlansResponseSchema,
  HonorariumInstallmentUpdateSchema,
  HonorariumPlanSchema,
  GuidedTourProgressSchema,
  GuidedTourProgressUpdateSchema,
  IntegrationSettingsSchema,
  IntegrationSettingsUpdateSchema,
  IntegrationConnectionStartSchema,
  IntegrationAuthorizationResponseSchema,
  GooglePickerSessionSchema,
  isValidCnjCaseNumber,
  formatCnjCaseNumber,
  GuidedTourScreenProgressSchema,
  GuidedTourScreenSeenUpdateSchema,
  LegalResearchCreateSchema,
  LegalResearchCursorSchema,
  LegalResearchPageSize,
  LegalResearchListStatusSchema,
  LegalResearchSchema,
  LegalResearchStatusSchema,
  LegalResearchUpdateSchema,
  ResearchSourceCatalog,
  SocialContentDraftCreateSchema,
  SocialContentDraftSchema,
  SocialContentDraftUpdateSchema,
  MatterCreateSchema,
  MatterClientSchema,
  MatterSchema,
  MatterUpdateSchema,
  McpPendingActionPreviewSchema,
  McpPendingActionDecisionResponseSchema,
  McpPendingActionsResponseSchema,
  McpConnectionsResponseSchema,
  SessionResponseSchema,
  StatusChangeSchema,
  TaskCreateSchema,
  TaskRecordSchema,
  TaskUpdateSchema,
} from "../../../packages/contracts/src/index";
import { discoverDjenCases, djenCertificateUrl, DjenProviderError, fetchDjenPublications, fetchDjenRecipients, type DjenEnvironment } from "./providers/djen";
import { handleDocuments, importPdfIntoVault } from "./documents";
import { createOfficeDataExport } from "./data-export";
import { apiRateLimitPolicies, consumeD1RateLimit } from "./rate-limit";
import { djenExternalProviderEnabled, djenGate } from "./providers/djen-gate";
import { DataJudProviderError, dataJudTribunalCodes, fetchDataJudMovements } from "./providers/datajud";
import { localPollingClock, pollingWindow, scheduleFromRow, weekdaysMask } from "./court-polling-schedule";
import { courtJobSample, monitorCourtJob, recentCourtJobEvents } from "./court-job-events";
import { projectMonthlyInstallments, saoPauloDateOnly } from "./honorarium-projection";
import { resolvePrivateMcpActor, exchangePrivateMcpToken, withPrivateMcpRefreshLease, privateMcpProviderStorage } from "./mcp-grants";
import { mcpTestHandler } from "./mcp-test";
import {
  privateMcpAuditExpectation,
  privateMcpConfirmationOutcome,
  privateMcpConsentDisplayScopes,
  privateMcpValidateConsentScopes,
  privateMcpDeadlineProposalOperation,
  privateMcpDeadlineProposalState,
  privateMcpDeadlineSourceDetails,
  privateMcpDeletedAtPredicate,
  privateMcpOperationPreviewStatus,
  privateMcpPresentFields,
  privateMcpPreviewUnsupportedKeys,
  privateMcpProposalExecutionError,
  privateMcpSearchResult,
  privateMcpStoredExecutionResult,
  type PrivateMcpExecutionResult,
} from "./mcp-pure";
import { AuthorizationError, CimdFetchError, insufficientScope, type OAuthHelpers, type OAuthResourceAuth } from "@cloudflare/workers-oauth-provider";
import {
  createOfficeMcpHttpHandler,
  createPrivateOfficeMcpProvider,
  ensureTrustedChatGptOAuthClient,
  officeMcpScopes,
  officeMcpDeadlineInputSchema,
  officeMcpMutationInputSchema,
  type OfficeMcpDeadlineInput,
  type OfficeMcpIdentity,
  type OfficeMcpMutationInput,
  type OfficeMcpServices,
  trustedChatGptOAuthClient,
} from "./mcp-private";

type Bindings = Env & {
  AUTH_BASE_URL: string;
  AUTH_SECRET: string;
  WEB_ORIGIN: string;
  AUTH_EMAIL_FROM?: string;
  PASSWORD_RESET_ENABLED?: string;
  EMAIL?: {
    send(message: { to: string; from: string; subject: string; text: string }): Promise<{ messageId: string }>;
  };
  SETUP_OWNER_TOKEN?: string;
  INTEGRATION_CREDENTIALS_KEY?: string;
  INTEGRATION_CREDENTIALS_ENABLED?: string;
  INTEGRATION_OAUTH_ENABLED?: string;
  MARCIA_E2E_OAUTH_FIXTURES?: string;
  MARCIA_E2E_OAUTH_BASE_URL?: string;
  DOCUMENTS_ENCRYPTION_KEY?: string;
  DJEN_ENABLED?: string;
  DJEN_SCHEMA_VERIFIED?: string;
  DJEN_OAB_ENABLED?: string;
  DJEN_ENVIRONMENT?: string;
  DJEN_TEST_FIXTURES?: string;
  DATAJUD_ENABLED?: string;
  DATAJUD_PUBLIC_API_KEY?: string;
  DATAJUD_TEST_FIXTURES?: string;
  COURT_SCHEDULER_ENABLED?: string;
  SERVICE_MODE?: string;
  MARCIA_E2E_AUTH_FIXTURES?: string;
  MARCIA_E2E_AUTH_CONTROL_SECRET?: string;
  GOOGLE_CALENDAR_CLIENT_ID?: string;
  GOOGLE_CALENDAR_CLIENT_SECRET?: string;
  MCP_TEST_ENABLED?: string;
  MCP_OAUTH_ENABLED?: string;
  MCP_RESOURCE_URL?: string;
  MCP_ISSUER_URL?: string;
  MCP_CIMD_ENABLED?: string;
  MCP_CHATGPT_STATIC_CLIENT_ENABLED?: string;
  OAUTH_KV?: KVNamespace;
};

// This fixture exists only inside an explicitly enabled loopback E2E Worker.
// Reset URLs are kept in isolate memory and consumed once; they are never logged or persisted.
let pendingE2ePasswordReset: { url: string; token: string; expiresAt: number } | undefined;

const apiSecurityHeaders = {
  "Content-Security-Policy": "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
} as const;
const defaultCourtBrowserUserAgent = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function courtQueryUserAgent(request?: Request): string {
  const candidate = request?.headers.get("User-Agent")?.trim() ?? "";
  return candidate.startsWith("Mozilla/") && candidate.length <= 256 && !/[\r\n]/.test(candidate) && !candidate.includes("\u0000")
    ? candidate
    : defaultCourtBrowserUserAgent;
}
const responseHeaders = {
  ...apiSecurityHeaders,
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};
const nativeOrigin = "marcia-demo://";
const setupPayloadSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(320).transform((value) => value.toLowerCase()),
  password: z.string().min(12).max(128),
  setupToken: z.string().min(32).max(512),
}).strict();

function jsonResponse(body: object, status: number, headers?: HeadersInit): Response {
  const response = new Response(JSON.stringify(body), { status, headers: responseHeaders });
  new Headers(headers).forEach((value, key) => response.headers.set(key, value));
  return response;
}

function serviceMaintenanceEnabled(env: Bindings): boolean {
  const mode = env.SERVICE_MODE?.trim();
  // Unknown non-empty values fail closed so a typo cannot silently re-enable traffic.
  return Boolean(mode && mode !== "normal");
}

function serviceMaintenanceResponse(request: Request, env: Bindings): Response {
  const pathname = new URL(request.url).pathname;
  const cors = pathname.startsWith("/api/") ? corsHeaders(request, env) : undefined;
  return secureApiResponse(jsonResponse({ error: "maintenance" }, 503, { "Retry-After": "60" }), cors);
}

function origins(env: Bindings): string[] {
  return [env.WEB_ORIGIN, nativeOrigin];
}

function isLoopbackE2eAuthFixture(env: Bindings, requestUrl: URL): boolean {
  try {
    const authUrl = new URL(env.AUTH_BASE_URL);
    return env.MARCIA_E2E_AUTH_FIXTURES === "1"
      && Boolean(env.MARCIA_E2E_AUTH_CONTROL_SECRET && env.MARCIA_E2E_AUTH_CONTROL_SECRET.length >= 32)
      && authUrl.protocol === "http:"
      && authUrl.hostname === "127.0.0.1"
      && requestUrl.protocol === "http:"
      && requestUrl.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

function corsHeaders(request: Request, env: Bindings): Headers {
  const headers = new Headers();
  const origin = request.headers.get("Origin");
  if (origin && origins(env).includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Vary", "Origin");
  }
  headers.set("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, Cookie, x-skip-bt-cookie-cache");
  headers.set("Access-Control-Expose-Headers", "Retry-After");
  headers.set("Access-Control-Max-Age", "600");
  return headers;
}

function secureApiResponse(response: Response, cors?: Headers): Response {
  if (response.status === 429 && !response.headers.has("Retry-After")) {
    const retryAfter = response.headers.get("X-Retry-After");
    if (retryAfter) response.headers.set("Retry-After", retryAfter);
  }
  response.headers.set("Cache-Control", "no-store");
  for (const [name, value] of Object.entries(apiSecurityHeaders)) response.headers.set(name, value);
  cors?.forEach((value, key) => response.headers.set(key, value));
  return response;
}

type TenantSession = {
  user: { id: string; name: string; email: string };
  tenant: { id: string; role: "owner" | "member" };
  sessionCreatedAt: string;
};
type CourtActor = { tenant: { id: string }; user: { id: string } };
type ScheduledCourtJob = z.infer<typeof ScheduledCourtJobKeySchema>;

const guidedTourId = "office_basics_v1" as const;

async function readGuidedTourProgress(env: Bindings, auth: TenantSession): Promise<Response> {
  const row = await env.DB.prepare(
    "SELECT status, step_index, updated_at FROM guided_tour_progress WHERE tenant_id = ?1 AND user_id = ?2 AND tour_id = ?3",
  ).bind(auth.tenant.id, auth.user.id, guidedTourId).first<{ status: string; step_index: number; updated_at: string }>();
  const progress = row
    ? GuidedTourProgressSchema.parse({ tourId: guidedTourId, status: row.status, stepIndex: row.step_index, updatedAt: row.updated_at })
    : GuidedTourProgressSchema.parse({ tourId: guidedTourId, status: "not_started", stepIndex: 0, updatedAt: null });
  return jsonResponse(progress, 200);
}

async function saveGuidedTourProgress(request: Request, env: Bindings, auth: TenantSession): Promise<Response> {
  const parsed = GuidedTourProgressUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  }
  const { status, stepIndex, expectedUpdatedAt } = parsed.data;
  const now = new Date(Math.max(Date.now(), expectedUpdatedAt ? Date.parse(expectedUpdatedAt) + 1 : Date.now())).toISOString();
  try {
    const result = expectedUpdatedAt === null
      ? await env.DB.prepare(
        "INSERT INTO guided_tour_progress (tenant_id, user_id, tour_id, status, step_index, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (tenant_id, user_id, tour_id) DO NOTHING",
      ).bind(auth.tenant.id, auth.user.id, guidedTourId, status, stepIndex, now).run()
      : await env.DB.prepare(
        "UPDATE guided_tour_progress SET status = ?1, step_index = ?2, updated_at = ?3 WHERE tenant_id = ?4 AND user_id = ?5 AND tour_id = ?6 AND updated_at = ?7",
      ).bind(status, stepIndex, now, auth.tenant.id, auth.user.id, guidedTourId, expectedUpdatedAt).run();
    if ((result.meta.changes ?? 0) !== 1) return jsonResponse({ error: "conflict" }, 409);
    return await readGuidedTourProgress(env, auth);
  } catch {
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

async function readGuidedTourScreenProgress(env: Bindings, auth: TenantSession): Promise<Response> {
  const rows = await env.DB.prepare(
    "SELECT screen_id FROM guided_tour_screen_progress WHERE tenant_id = ?1 AND user_id = ?2 AND tour_id = ?3 ORDER BY screen_id",
  ).bind(auth.tenant.id, auth.user.id, guidedTourId).all<{ screen_id: string }>();
  return jsonResponse(GuidedTourScreenProgressSchema.parse({
    tourId: guidedTourId,
    seenScreenIds: rows.results.map((row) => row.screen_id),
  }), 200);
}

async function markGuidedTourScreenSeen(request: Request, env: Bindings, auth: TenantSession): Promise<Response> {
  const parsed = GuidedTourScreenSeenUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  }
  try {
    await env.DB.prepare(
      "INSERT INTO guided_tour_screen_progress (tenant_id, user_id, tour_id, screen_id, seen_at) SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM guided_tour_progress WHERE tenant_id = ?1 AND user_id = ?2 AND tour_id = ?3) ON CONFLICT (tenant_id, user_id, tour_id, screen_id) DO NOTHING",
    ).bind(auth.tenant.id, auth.user.id, guidedTourId, parsed.data.screenId, new Date().toISOString()).run();
    return await readGuidedTourScreenProgress(env, auth);
  } catch {
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

function legalResearchFromRow(row: Record<string, unknown>): z.infer<typeof LegalResearchSchema> {
  return LegalResearchSchema.parse({
    id: row.research_id, tenantId: row.tenant_id, query: row.query, courtId: row.court_id,
    sourceUrl: row.source_url, createdAt: row.created_at, updatedAt: row.updated_at,
    archivedAt: row.archived_at,
  });
}

async function getLegalResearch(env: Bindings, auth: TenantSession, researchId: string): Promise<Response> {
  const row = await env.DB.prepare(`SELECT research_id, tenant_id, query, court_id, source_url, created_at, updated_at, archived_at
    FROM legal_researches WHERE tenant_id = ?1 AND research_id = ?2`)
    .bind(auth.tenant.id, researchId).first<Record<string, unknown>>();
  return row ? jsonResponse(legalResearchFromRow(row), 200) : jsonResponse({ error: "not_found" }, 404);
}

function encodeLegalResearchCursor(cursor: z.infer<typeof LegalResearchCursorSchema>): string {
  return btoa(JSON.stringify(cursor)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeLegalResearchCursor(value: string): z.infer<typeof LegalResearchCursorSchema> | null {
  if (value.length > 512 || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
    const parsed = LegalResearchCursorSchema.safeParse(JSON.parse(atob(padded)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function legalResearchIdempotencyHash(query: string, courtId: string): Promise<string> {
  const normalizedQuery = query.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
  const digest = await sha256(JSON.stringify([courtId, normalizedQuery]));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function legalResearches(request: Request, env: Bindings, auth: TenantSession): Promise<Response> {
  if (request.method === "GET") {
    const params = new URL(request.url).searchParams;
    const includeArchived = params.get("includeArchived");
    const requestedStatus = params.get("status");
    const statusResult = requestedStatus === null ? null : LegalResearchListStatusSchema.safeParse(requestedStatus);
    if ((includeArchived !== null && includeArchived !== "true" && includeArchived !== "false")
      || (statusResult !== null && !statusResult.success)
      || (includeArchived !== null && requestedStatus !== null)) {
      return jsonResponse({ error: "invalid_request" }, 400);
    }
    const status = statusResult?.success ? statusResult.data : includeArchived === "true" ? "all" : "active";
    const cursorValue = params.get("cursor");
    const cursor = cursorValue === null ? null : decodeLegalResearchCursor(cursorValue);
    if (cursorValue !== null && (!cursor || cursor.status !== status
      || (status === "active" && cursor.archiveGroup !== 0)
      || (status === "archived" && cursor.archiveGroup !== 1))) {
      return jsonResponse({ error: "invalid_request" }, 400);
    }
    const filters = ["tenant_id = ?1"];
    if (status === "active") filters.push("archived_at IS NULL");
    if (status === "archived") filters.push("archived_at IS NOT NULL");
    const bindings: Array<string | number> = [auth.tenant.id];
    const archiveGroupExpression = "CASE WHEN archived_at IS NULL THEN 0 ELSE 1 END";
    const sortColumn = status === "archived" ? "archived_at" : "created_at";
    if (cursor) {
      filters.push(`(${archiveGroupExpression} > ?2 OR (${archiveGroupExpression} = ?2 AND (${sortColumn} < ?3 OR (${sortColumn} = ?3 AND (created_at < ?4 OR (created_at = ?4 AND research_id < ?5))))))`);
      bindings.push(cursor.archiveGroup, cursor.sortAt, cursor.createdAt, cursor.researchId);
    }
    const rows = await env.DB.prepare(
      `SELECT research_id, tenant_id, query, court_id, source_url, created_at, updated_at, archived_at
       FROM legal_researches WHERE ${filters.join(" AND ")}
       ORDER BY ${archiveGroupExpression} ASC, ${sortColumn} DESC, created_at DESC, research_id DESC LIMIT ${LegalResearchPageSize + 1}`,
    ).bind(...bindings).all<Record<string, unknown>>();
    const hasMore = rows.results.length > LegalResearchPageSize;
    const pageRows = rows.results.slice(0, LegalResearchPageSize);
    const last = pageRows.at(-1);
    const nextCursor = hasMore && last ? encodeLegalResearchCursor({
      version: 1,
      status,
      archiveGroup: last.archived_at === null ? 0 : 1,
      sortAt: String(status === "archived" ? last.archived_at : last.created_at),
      createdAt: String(last.created_at),
      researchId: String(last.research_id),
    }) : null;
    return jsonResponse({ items: pageRows.map(legalResearchFromRow), nextCursor }, 200);
  }
  if (request.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, POST, OPTIONS" });

  const parsed = LegalResearchCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);

  const normalizedQuery = parsed.data.query.trim();
  const idempotencyHash = await legalResearchIdempotencyHash(normalizedQuery, parsed.data.courtId);
  const findExisting = () => env.DB.prepare(
    `SELECT research_id, tenant_id, query, court_id, source_url, created_at, updated_at, archived_at
     FROM legal_researches WHERE tenant_id = ?1 AND archived_at IS NULL
       AND (idempotency_hash = ?2 OR (idempotency_hash IS NULL AND court_id = ?3 AND lower(trim(query)) = lower(trim(?4))))
     ORDER BY created_at DESC, research_id DESC LIMIT 1`,
  ).bind(auth.tenant.id, idempotencyHash, parsed.data.courtId, normalizedQuery).first<Record<string, unknown>>();
  const existing = await findExisting();
  if (existing) return jsonResponse({ item: legalResearchFromRow(existing) }, 200);

  const id = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const now = new Date().toISOString();
  const sourceUrl = ResearchSourceCatalog[parsed.data.courtId];
  const insert = env.DB.prepare(
    "INSERT INTO legal_researches (tenant_id, research_id, query, court_id, source_url, idempotency_hash, created_at, created_by_user_id, updated_at, updated_by_user_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?7, ?8)",
  ).bind(auth.tenant.id, id, normalizedQuery, parsed.data.courtId, sourceUrl, idempotencyHash, now, auth.user.id);
  const audit = env.DB.prepare(
    "INSERT INTO legal_research_audit_events (tenant_id, event_id, research_id, actor_user_id, action, created_at, request_id) SELECT ?1, ?2, ?3, ?4, 'created', ?5, ?6 WHERE changes() = 1 AND EXISTS (SELECT 1 FROM legal_researches WHERE tenant_id = ?1 AND research_id = ?3 AND updated_at = ?5)",
  ).bind(auth.tenant.id, eventId, id, auth.user.id, now, request.headers.get("CF-Ray") ?? crypto.randomUUID());
  try {
    const results = await env.DB.batch([insert, audit]);
    if ((results[0]?.meta.changes ?? 0) !== 1 || (results[1]?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "write_failed" }, 500);
    return jsonResponse({ item: LegalResearchSchema.parse({ id, tenantId: auth.tenant.id, ...parsed.data, query: normalizedQuery, sourceUrl, createdAt: now, updatedAt: now, archivedAt: null }) }, 201);
  } catch {
    try {
      const duplicate = await findExisting();
      if (duplicate) return jsonResponse({ item: legalResearchFromRow(duplicate) }, 200);
    } catch {
      // Keep the original write failure response if recovery lookup also fails.
    }
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

async function updateLegalResearch(request: Request, env: Bindings, auth: TenantSession, researchId: string): Promise<Response> {
  const parsed = LegalResearchUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  const { expectedUpdatedAt, ...data } = parsed.data;
  const now = new Date(Math.max(Date.now(), Date.parse(expectedUpdatedAt) + 1)).toISOString();
  const sourceUrl = ResearchSourceCatalog[data.courtId];
  const idempotencyHash = await legalResearchIdempotencyHash(data.query, data.courtId);
  const requestId = request.headers.get("CF-Ray") ?? crypto.randomUUID();
  const eventId = crypto.randomUUID();
  try {
    const results = await env.DB.batch([
      env.DB.prepare("UPDATE legal_researches SET query = ?1, court_id = ?2, source_url = ?3, idempotency_hash = ?4, updated_at = ?5, updated_by_user_id = ?6 WHERE tenant_id = ?7 AND research_id = ?8 AND archived_at IS NULL AND updated_at = ?9")
        .bind(data.query, data.courtId, sourceUrl, idempotencyHash, now, auth.user.id, auth.tenant.id, researchId, expectedUpdatedAt),
      env.DB.prepare("INSERT INTO legal_research_audit_events (tenant_id, event_id, research_id, actor_user_id, action, created_at, request_id, metadata) SELECT ?1, ?2, ?3, ?4, 'updated', ?5, ?6, '{\"fields\":[\"query\",\"courtId\"]}' WHERE changes() = 1 AND EXISTS (SELECT 1 FROM legal_researches WHERE tenant_id = ?1 AND research_id = ?3 AND archived_at IS NULL AND updated_at = ?5)")
        .bind(auth.tenant.id, eventId, researchId, auth.user.id, now, requestId),
    ]);
    if ((results[0]?.meta.changes ?? 0) !== 1 || (results[1]?.meta.changes ?? 0) !== 1) {
      const exists = await env.DB.prepare("SELECT 1 AS present FROM legal_researches WHERE tenant_id = ?1 AND research_id = ?2")
        .bind(auth.tenant.id, researchId).first<{ present: number }>();
      return jsonResponse({ error: exists ? "conflict" : "not_found" }, exists ? 409 : 404);
    }
    const row = await env.DB.prepare("SELECT research_id, tenant_id, query, court_id, source_url, created_at, updated_at, archived_at FROM legal_researches WHERE tenant_id = ?1 AND research_id = ?2")
      .bind(auth.tenant.id, researchId).first<Record<string, unknown>>();
    return row ? jsonResponse({ item: legalResearchFromRow(row) }, 200) : jsonResponse({ error: "write_failed" }, 500);
  } catch (error) {
    if (error instanceof Error && error.message.includes("UNIQUE constraint failed")) return jsonResponse({ error: "conflict" }, 409);
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

async function changeLegalResearchStatus(request: Request, env: Bindings, auth: TenantSession, researchId: string): Promise<Response> {
  const parsed = LegalResearchStatusSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  const { status, expectedUpdatedAt } = parsed.data;
  const now = new Date(Math.max(Date.now(), Date.parse(expectedUpdatedAt) + 1)).toISOString();
  const archivedAt = status === "archived" ? now : null;
  const previousStatusCondition = status === "archived" ? "archived_at IS NULL" : "archived_at IS NOT NULL";
  const statusEvent = status === "archived" ? "archived" : "restored";
  const requestId = request.headers.get("CF-Ray") ?? crypto.randomUUID();
  const eventId = crypto.randomUUID();
  try {
    const results = await env.DB.batch([
      env.DB.prepare(`UPDATE legal_researches SET archived_at = ?1, updated_at = ?2, updated_by_user_id = ?3 WHERE tenant_id = ?4 AND research_id = ?5 AND updated_at = ?6 AND ${previousStatusCondition}`)
        .bind(archivedAt, now, auth.user.id, auth.tenant.id, researchId, expectedUpdatedAt),
      env.DB.prepare(`INSERT INTO legal_research_audit_events (tenant_id, event_id, research_id, actor_user_id, action, created_at, request_id) SELECT ?1, ?2, ?3, ?4, '${statusEvent}', ?5, ?6 WHERE changes() = 1 AND EXISTS (SELECT 1 FROM legal_researches WHERE tenant_id = ?1 AND research_id = ?3 AND updated_at = ?5 AND ${status === "archived" ? "archived_at IS NOT NULL" : "archived_at IS NULL"})`)
        .bind(auth.tenant.id, eventId, researchId, auth.user.id, now, requestId),
    ]);
    if ((results[0]?.meta.changes ?? 0) !== 1 || (results[1]?.meta.changes ?? 0) !== 1) {
      const exists = await env.DB.prepare("SELECT 1 AS present FROM legal_researches WHERE tenant_id = ?1 AND research_id = ?2")
        .bind(auth.tenant.id, researchId).first<{ present: number }>();
      return jsonResponse({ error: exists ? "conflict" : "not_found" }, exists ? 409 : 404);
    }
    const row = await env.DB.prepare("SELECT research_id, tenant_id, query, court_id, source_url, created_at, updated_at, archived_at FROM legal_researches WHERE tenant_id = ?1 AND research_id = ?2")
      .bind(auth.tenant.id, researchId).first<Record<string, unknown>>();
    return row ? jsonResponse({ item: legalResearchFromRow(row) }, 200) : jsonResponse({ error: "write_failed" }, 500);
  } catch (error) {
    if (error instanceof Error && error.message.includes("UNIQUE constraint failed")) return jsonResponse({ error: "conflict" }, 409);
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

function socialContentDraftFromRow(row: Record<string, unknown>): z.infer<typeof SocialContentDraftSchema> {
  return SocialContentDraftSchema.parse({
    id: row.draft_id, tenantId: row.tenant_id, platform: row.platform, topic: row.topic,
    content: row.content, createdAt: row.created_at, updatedAt: row.updated_at,
  });
}

async function socialContentDrafts(request: Request, env: Bindings, auth: TenantSession, draftId?: string): Promise<Response> {
  if (request.method === "GET" && !draftId) {
    const rows = await env.DB.prepare(
      "SELECT draft_id, tenant_id, platform, topic, content, created_at, updated_at FROM social_content_drafts WHERE tenant_id = ?1 ORDER BY updated_at DESC, rowid DESC LIMIT 100",
    ).bind(auth.tenant.id).all<Record<string, unknown>>();
    const items = rows.results.map(socialContentDraftFromRow);
    return jsonResponse({ items }, 200);
  }

  if (request.method === "GET" && draftId) {
    const row = await env.DB.prepare(
      "SELECT draft_id, tenant_id, platform, topic, content, created_at, updated_at FROM social_content_drafts WHERE tenant_id = ?1 AND draft_id = ?2",
    ).bind(auth.tenant.id, draftId).first<Record<string, unknown>>();
    return row ? jsonResponse(socialContentDraftFromRow(row), 200) : jsonResponse({ error: "not_found" }, 404);
  }

  if (request.method === "POST" && !draftId) {
    const parsed = SocialContentDraftCreateSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
    const id = crypto.randomUUID();
    const eventId = crypto.randomUUID();
    const now = new Date().toISOString();
    const requestId = request.headers.get("CF-Ray") ?? crypto.randomUUID();
    try {
      const results = await env.DB.batch([
        env.DB.prepare("INSERT INTO social_content_drafts (tenant_id, draft_id, platform, topic, content, created_at, updated_at, created_by_user_id, updated_by_user_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6, ?7, ?7)")
          .bind(auth.tenant.id, id, parsed.data.platform, parsed.data.topic, parsed.data.content, now, auth.user.id),
        env.DB.prepare("INSERT INTO social_content_draft_audit_events (tenant_id, event_id, draft_id, actor_user_id, action, created_at, request_id) SELECT ?1, ?2, ?3, ?4, 'created', ?5, ?6 WHERE changes() = 1 AND EXISTS (SELECT 1 FROM social_content_drafts WHERE tenant_id = ?1 AND draft_id = ?3)")
          .bind(auth.tenant.id, eventId, id, auth.user.id, now, requestId),
      ]);
      if ((results[0]?.meta.changes ?? 0) !== 1 || (results[1]?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "write_failed" }, 500);
      return jsonResponse({ item: SocialContentDraftSchema.parse({ id, tenantId: auth.tenant.id, ...parsed.data, createdAt: now, updatedAt: now }) }, 201);
    } catch {
      return jsonResponse({ error: "write_failed" }, 500);
    }
  }

  if (request.method === "PATCH" && draftId) {
    const parsed = SocialContentDraftUpdateSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
    const id = crypto.randomUUID();
    const { expectedUpdatedAt, ...data } = parsed.data;
    const now = new Date(Math.max(Date.now(), Date.parse(expectedUpdatedAt) + 1)).toISOString();
    try {
      const results = await env.DB.batch([
        env.DB.prepare("UPDATE social_content_drafts SET platform = ?1, topic = ?2, content = ?3, updated_at = ?4, updated_by_user_id = ?5 WHERE tenant_id = ?6 AND draft_id = ?7 AND updated_at = ?8")
          .bind(data.platform, data.topic, data.content, now, auth.user.id, auth.tenant.id, draftId, expectedUpdatedAt),
        env.DB.prepare("INSERT INTO social_content_draft_audit_events (tenant_id, event_id, draft_id, actor_user_id, action, created_at, request_id) SELECT ?1, ?2, ?3, ?4, 'updated', ?5, ?6 WHERE changes() = 1 AND EXISTS (SELECT 1 FROM social_content_drafts WHERE tenant_id = ?1 AND draft_id = ?3 AND updated_at = ?5)")
          .bind(auth.tenant.id, id, draftId, auth.user.id, now, request.headers.get("CF-Ray") ?? crypto.randomUUID()),
      ]);
      if ((results[0]?.meta.changes ?? 0) !== 1 || (results[1]?.meta.changes ?? 0) !== 1) {
        const existing = await env.DB.prepare("SELECT 1 AS present FROM social_content_drafts WHERE tenant_id = ?1 AND draft_id = ?2").bind(auth.tenant.id, draftId).first<{ present: number }>();
        return jsonResponse({ error: existing ? "conflict" : "not_found" }, existing ? 409 : 404);
      }
      const row = await env.DB.prepare("SELECT draft_id, tenant_id, platform, topic, content, created_at, updated_at FROM social_content_drafts WHERE tenant_id = ?1 AND draft_id = ?2").bind(auth.tenant.id, draftId).first<Record<string, unknown>>();
      if (!row) return jsonResponse({ error: "write_failed" }, 500);
      return jsonResponse({ item: socialContentDraftFromRow(row) }, 200);
    } catch {
      return jsonResponse({ error: "write_failed" }, 500);
    }
  }

  return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: draftId ? "GET, PATCH, OPTIONS" : "GET, POST, OPTIONS" });
}

function clientFromRow(row: Record<string, unknown>): unknown {
  return ClientSchema.parse({
    id: row.client_id, tenantId: row.tenant_id, displayName: row.display_name,
    email: row.email, phone: row.phone, status: row.status,
    createdAt: row.created_at, updatedAt: row.updated_at,
  });
}

const StoredIntegrationCredentialSchema = z.object({
  pickerApiKey: z.string().nullable().optional(),
  clientId: z.string().nullable().optional(),
  tenantId: z.string().nullable().optional(),
  clientSecret: z.string().nullable().optional(),
}).strict();

type StoredIntegrationCredential = z.infer<typeof StoredIntegrationCredentialSchema>;
type IntegrationProvider = "google_drive" | "microsoft_graph";
type IntegrationCredentialRow = {
  provider: IntegrationProvider;
  ciphertext: string;
  iv: string;
  key_version: number;
  updated_at: string;
};
type IntegrationConnectionRow = {
  tenant_id: string;
  provider: IntegrationProvider;
  ciphertext: string;
  iv: string;
  key_version: number;
  connected_at: string;
  updated_at: string;
  connected_by_user_id: string;
};
type OAuthTransactionRow = {
  state_hash: string;
  tenant_id: string;
  provider: IntegrationProvider;
  user_id: string;
  code_verifier_ciphertext: string;
  code_verifier_iv: string;
  redirect_uri: string;
  return_platform: "web" | "native";
  status: "pending" | "exchanging";
  expires_at: string;
};

const StoredIntegrationConnectionSchema = z.object({
  accessToken: z.string().min(1).max(8192),
  refreshToken: z.string().min(1).max(8192).nullable(),
  expiresAt: z.string().datetime(),
  accountId: z.string().trim().min(1).max(256),
  accountLabel: z.string().trim().min(1).max(320),
  grantedScopes: z.array(z.string().trim().min(1).max(256)).max(16),
}).strict();
type StoredIntegrationConnection = z.infer<typeof StoredIntegrationConnectionSchema>;

function fromBase64(value: string): Uint8Array {
  const decoded = atob(value);
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

function toBase64(value: Uint8Array): string {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function integrationEncryptionKey(env: Bindings): Promise<CryptoKey | null> {
  try {
    if (!env.INTEGRATION_CREDENTIALS_KEY) return null;
    const raw = fromBase64(env.INTEGRATION_CREDENTIALS_KEY.trim());
    if (raw.byteLength !== 32) return null;
    return await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  } catch {
    return null;
  }
}

function integrationCredentialAad(tenantId: string, provider: IntegrationProvider, keyVersion = 1): Uint8Array {
  return new TextEncoder().encode(`marcia-integration|${keyVersion}|${tenantId}|${provider}`);
}

async function decryptIntegrationCredential(row: IntegrationCredentialRow, key: CryptoKey, tenantId: string): Promise<StoredIntegrationCredential> {
  if (row.key_version !== 1) throw new Error("Unsupported integration credential key version");
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(row.iv), additionalData: integrationCredentialAad(tenantId, row.provider, row.key_version) }, key, fromBase64(row.ciphertext));
  return StoredIntegrationCredentialSchema.parse(JSON.parse(new TextDecoder().decode(plaintext)));
}

async function encryptIntegrationCredential(value: StoredIntegrationCredential, key: CryptoKey, tenantId: string, provider: IntegrationProvider): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(StoredIntegrationCredentialSchema.parse(value)));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: integrationCredentialAad(tenantId, provider) }, key, plaintext);
  return { ciphertext: toBase64(new Uint8Array(ciphertext)), iv: toBase64(iv) };
}

function integrationConnectionAad(tenantId: string, provider: IntegrationProvider, userId: string, keyVersion = 1): Uint8Array {
  return new TextEncoder().encode(`marcia-integration-connection|${keyVersion}|${tenantId}|${userId}|${provider}`);
}

async function decryptIntegrationConnection(row: IntegrationConnectionRow, key: CryptoKey): Promise<StoredIntegrationConnection> {
  if (row.key_version !== 1) throw new Error("Unsupported integration connection key version");
  const plaintext = await crypto.subtle.decrypt({
    name: "AES-GCM", iv: fromBase64(row.iv),
    additionalData: integrationConnectionAad(row.tenant_id, row.provider, row.connected_by_user_id, row.key_version),
  }, key, fromBase64(row.ciphertext));
  return StoredIntegrationConnectionSchema.parse(JSON.parse(new TextDecoder().decode(plaintext)));
}

async function encryptIntegrationConnection(value: StoredIntegrationConnection, key: CryptoKey, tenantId: string, provider: IntegrationProvider, userId: string): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(StoredIntegrationConnectionSchema.parse(value)));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: integrationConnectionAad(tenantId, provider, userId) }, key, plaintext);
  return { ciphertext: toBase64(new Uint8Array(ciphertext)), iv: toBase64(iv) };
}

function base64Url(value: Uint8Array): string {
  return toBase64(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function encryptOAuthVerifier(verifier: string, key: CryptoKey, tenantId: string, userId: string, provider: IntegrationProvider, stateHash: string): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = new TextEncoder().encode(`marcia-oauth-verifier|1|${tenantId}|${userId}|${provider}|${stateHash}`);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, key, new TextEncoder().encode(verifier));
  return { ciphertext: toBase64(new Uint8Array(ciphertext)), iv: toBase64(iv) };
}

async function decryptOAuthVerifier(row: OAuthTransactionRow, key: CryptoKey): Promise<string> {
  const aad = new TextEncoder().encode(`marcia-oauth-verifier|1|${row.tenant_id}|${row.user_id}|${row.provider}|${row.state_hash}`);
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(row.code_verifier_iv), additionalData: aad }, key, fromBase64(row.code_verifier_ciphertext));
  const verifier = new TextDecoder().decode(plaintext);
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(verifier)) throw new Error("Invalid OAuth verifier");
  return verifier;
}

function emptyIntegrationStatus(updatedAt: string | null = null) {
  return {
    configured: false,
    clientId: null,
    tenantId: null,
    pickerApiKeyConfigured: false,
    clientSecretConfigured: false,
    updatedAt,
    connectionStatus: "not_connected" as const,
    connectedAccountLabel: null,
    connectedAt: null,
    grantedScopes: [] as string[],
  };
}

function integrationStatus(provider: IntegrationProvider, value: StoredIntegrationCredential, updatedAt: string | null, connection: StoredIntegrationConnection | null = null, connectedAt: string | null = null) {
  const hasValue = Object.values(value).some((item) => typeof item === "string" && item.length > 0);
  const common = {
    configured: hasValue,
    clientId: value.clientId ?? null,
    clientSecretConfigured: Boolean(value.clientSecret),
    updatedAt,
    connectionStatus: connection ? "connected" as const : "not_connected" as const,
    connectedAccountLabel: connection?.accountLabel ?? null,
    connectedAt,
    grantedScopes: connection?.grantedScopes ?? [],
  };
  return provider === "google_drive"
    ? { ...common, pickerApiKeyConfigured: Boolean(value.pickerApiKey), tenantId: null }
    : { ...common, tenantId: value.tenantId ?? null };
}

function configuredOAuthRedirectUri(env: Bindings, provider: IntegrationProvider): string | null {
  try {
    const base = new URL(env.AUTH_BASE_URL);
    if (base.protocol !== "https:" && base.hostname !== "localhost" && base.hostname !== "127.0.0.1") return null;
    return new URL(`/api/integrations/${integrationProviderPath(provider)}/callback`, base).toString();
  } catch {
    return null;
  }
}

function configuredPickerOrigin(env: Bindings): string | null {
  try {
    const origin = new URL(env.WEB_ORIGIN);
    if (origin.protocol !== "https:" && origin.hostname !== "localhost" && origin.hostname !== "127.0.0.1") return null;
    return origin.origin;
  } catch {
    return null;
  }
}

async function readIntegrationSettings(env: Bindings, auth: TenantSession): Promise<Response> {
  if (env.INTEGRATION_CREDENTIALS_ENABLED !== "true") return jsonResponse({ error: "integration_settings_disabled" }, 503);
  const [rows, connectionRows, refreshRows] = await Promise.all([
    env.DB.prepare("SELECT provider, ciphertext, iv, key_version, updated_at FROM integration_credentials WHERE tenant_id = ?1")
      .bind(auth.tenant.id).all<IntegrationCredentialRow>(),
    env.DB.prepare("SELECT tenant_id, provider, ciphertext, iv, key_version, connected_at, updated_at, connected_by_user_id FROM integration_connections WHERE tenant_id = ?1")
      .bind(auth.tenant.id).all<IntegrationConnectionRow>(),
    env.DB.prepare("SELECT provider, started_at FROM integration_refresh_guards WHERE tenant_id = ?1")
      .bind(auth.tenant.id).all<{ provider: IntegrationProvider; started_at: string }>(),
  ]);
  const key = await integrationEncryptionKey(env);
  if ((rows.results.length > 0 || connectionRows.results.length > 0) && !key) return jsonResponse({ error: "vault_not_configured" }, 503);
  try {
    const settings: z.infer<typeof IntegrationSettingsSchema> = {
      encryptionAvailable: Boolean(key),
      oauthEnabled: env.INTEGRATION_OAUTH_ENABLED === "true",
      oauthRedirectUris: {
        googleDrive: configuredOAuthRedirectUri(env, "google_drive"),
        microsoftGraph: configuredOAuthRedirectUri(env, "microsoft_graph"),
      },
      googlePickerOrigin: configuredPickerOrigin(env),
      googleDrive: emptyIntegrationStatus(),
      microsoftGraph: emptyIntegrationStatus(),
    };
    const connections = new Map<IntegrationProvider, { value: StoredIntegrationConnection; connectedAt: string }>();
    for (const row of connectionRows.results) {
      if (!key) continue;
      connections.set(row.provider, { value: await decryptIntegrationConnection(row, key), connectedAt: row.connected_at });
    }
    const credentials = new Map<IntegrationProvider, { value: StoredIntegrationCredential; updatedAt: string }>();
    for (const row of rows.results) {
      if (!key) continue;
      credentials.set(row.provider, { value: await decryptIntegrationCredential(row, key, auth.tenant.id), updatedAt: row.updated_at });
    }
    for (const provider of ["google_drive", "microsoft_graph"] as const) {
      const credential = credentials.get(provider);
      const connection = connections.get(provider);
      const guard = refreshRows.results.find((row) => row.provider === provider);
      const age = guard ? Date.now() - Date.parse(guard.started_at) : Number.NaN;
      const refreshState = !guard ? "idle" as const : Number.isFinite(age) && age >= 0 && age < 30_000 ? "pending" as const : "uncertain" as const;
      const status = { ...integrationStatus(provider, credential?.value ?? {}, credential?.updatedAt ?? null, connection?.value ?? null, connection?.connectedAt ?? null), refreshState };
      if (provider === "google_drive") settings.googleDrive = status;
      else settings.microsoftGraph = status;
    }
    return jsonResponse(IntegrationSettingsSchema.parse(settings), 200);
  } catch {
    return jsonResponse({ error: "vault_unavailable" }, 503);
  }
}

type CourtPollingRow = {
  enabled: number; weekdays_mask: number; start_time: string; time_zone: string; updated_at: string;
  last_run_at: string | null; last_outcome: z.infer<typeof CourtPollingOutcomeSchema> | null;
};
const pollingSettingsColumns = "enabled, weekdays_mask, start_time, time_zone, updated_at, last_run_at, last_outcome";

function courtSchedulerAvailable(env: Bindings) {
  return env.COURT_SCHEDULER_ENABLED === "true" && !serviceMaintenanceEnabled(env);
}

function courtPollingState(env: Bindings, row: CourtPollingRow | null, job: ScheduledCourtJob) {
  const enabled = row?.enabled === 1;
  const schedule = row ? scheduleFromRow(row.weekdays_mask, row.start_time, row.time_zone) : null;
  const providerAvailable = courtJobAdapters[job].available(env);
  const schedulerAvailable = courtSchedulerAvailable(env);
  const window = enabled && schedule && providerAvailable && schedulerAvailable
    ? pollingWindow(new Date(), schedule)
    : { windowOpen: false, nextWindowOn: null };
  return CourtPollingSettingsSchema.parse({
    enabled, schedule, providerAvailable, schedulerAvailable, ...window,
    updatedAt: row?.updated_at ?? null, lastRunAt: row?.last_run_at ?? null, lastOutcome: row?.last_outcome ?? null,
  });
}

async function courtPollingSettings(request: Request, env: Bindings, auth: TenantSession): Promise<Response> {
  if (request.method === "GET") {
    const job = "datajud_movements";
    const row = await env.DB.prepare(`SELECT ${pollingSettingsColumns} FROM court_job_schedules WHERE tenant_id = ?1 AND job = ?2`)
      .bind(auth.tenant.id, job).first<CourtPollingRow>();
    return jsonResponse(courtPollingState(env, row, job), 200);
  }
  if (request.method !== "PUT") return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, PUT, OPTIONS" });
  if (auth.tenant.role !== "owner") return jsonResponse({ error: "forbidden" }, 403);

  const parsed = CourtPollingSettingsUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  }
  const { enabled, schedule, job = "datajud_movements" } = parsed.data;
  if (enabled && !courtJobAdapters[job].available(env)) return jsonResponse({ error: "court_polling_provider_unavailable" }, 503);
  try {
    const saved = await env.DB.prepare(`INSERT INTO court_job_schedules
      (tenant_id, enabled, updated_at, updated_by_user_id, weekdays_mask, start_time, time_zone, job)
      VALUES (?1, ?2, ?3, ?4, COALESCE(?5, 0), COALESCE(?6, '08:00'), COALESCE(?7, 'America/Sao_Paulo'), ?8)
      ON CONFLICT (tenant_id, job) DO UPDATE SET enabled = excluded.enabled,
        updated_at = excluded.updated_at, updated_by_user_id = excluded.updated_by_user_id,
        weekdays_mask = COALESCE(?5, court_job_schedules.weekdays_mask),
        start_time = COALESCE(?6, court_job_schedules.start_time),
        time_zone = COALESCE(?7, court_job_schedules.time_zone)
      RETURNING ${pollingSettingsColumns}`)
      .bind(auth.tenant.id, enabled ? 1 : 0, new Date().toISOString(), auth.user.id,
        schedule ? weekdaysMask(schedule.weekdays) : null, schedule?.time ?? null, schedule?.timeZone ?? null, job)
      .first<CourtPollingRow>();
    if (!saved) return jsonResponse({ error: "write_failed" }, 500);
    return jsonResponse(courtPollingState(env, saved, job), 200);
  } catch {
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

async function courtJobsOverview(request: Request, env: Bindings, auth: TenantSession): Promise<Response> {
  if (request.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, OPTIONS" });
  const [rows, events] = await Promise.all([
    env.DB.prepare(`SELECT job, ${pollingSettingsColumns} FROM court_job_schedules WHERE tenant_id = ?1`)
      .bind(auth.tenant.id).all<CourtPollingRow & { job: ScheduledCourtJob }>(),
    recentCourtJobEvents(env.DB, auth.tenant.id),
  ]);
  const djenFixture = env.DJEN_TEST_FIXTURES === "true";
  const djenReady = Boolean(djenEnvironment(env)) && djenGate({
    enabled: env.DJEN_ENABLED, schemaVerified: env.DJEN_SCHEMA_VERIFIED, testFixtures: env.DJEN_TEST_FIXTURES,
    requestHostname: new URL(request.url).hostname,
  }) === "ready";
  return jsonResponse(CourtJobsOverviewSchema.parse({
    events,
    jobs: [
      ...ScheduledCourtJobKeySchema.options.map((id) => ({
        id,
        available: id === "djen_publications" ? djenReady : dataJudEnabled(env),
        polling: courtPollingState(env, rows.results.find((row) => row.job === id) ?? null, id),
      })),
      { id: "djen_oab", available: djenReady && (djenFixture || env.DJEN_OAB_ENABLED === "true"), polling: null },
    ],
  }), 200);
}

async function saveIntegrationSettings(request: Request, env: Bindings, auth: TenantSession, provider: IntegrationProvider): Promise<Response> {
  const parsed = IntegrationSettingsUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success || parsed.data.provider !== provider) {
    return jsonResponse({ error: "invalid_request", details: parsed.success ? [{ path: "provider", code: "invalid_value" }] : parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  }
  if (env.INTEGRATION_CREDENTIALS_ENABLED !== "true") return jsonResponse({ error: "integration_settings_disabled" }, 503);
  const key = await integrationEncryptionKey(env);
  if (!key) return jsonResponse({ error: "vault_not_configured" }, 503);
  try {
    const currentRow = await env.DB.prepare("SELECT provider, ciphertext, iv, key_version, updated_at FROM integration_credentials WHERE tenant_id = ?1 AND provider = ?2")
      .bind(auth.tenant.id, provider).first<IntegrationCredentialRow>();
    const current = currentRow ? await decryptIntegrationCredential(currentRow, key, auth.tenant.id) : {};
    const next: StoredIntegrationCredential = { ...current };
    const fields: string[] = [];
    if (parsed.data.provider === "google_drive") {
      if (parsed.data.pickerApiKey !== undefined) { next.pickerApiKey = parsed.data.pickerApiKey; fields.push("pickerApiKey"); }
      if (parsed.data.clientId !== undefined) { next.clientId = parsed.data.clientId; fields.push("clientId"); }
    } else {
      if (parsed.data.clientId !== undefined) { next.clientId = parsed.data.clientId; fields.push("clientId"); }
      if (parsed.data.tenantId !== undefined) { next.tenantId = parsed.data.tenantId; fields.push("tenantId"); }
    }
    if (parsed.data.clientSecret !== undefined) { next.clientSecret = parsed.data.clientSecret; fields.push("clientSecret"); }
    else if (parsed.data.clearClientSecret === true) { next.clientSecret = null; fields.push("clientSecret"); }

    const changesOAuthClient = fields.some((field) => field !== "pickerApiKey");
    if (changesOAuthClient) {
      const connection = await env.DB.prepare("SELECT 1 FROM integration_connections WHERE tenant_id = ?1 AND provider = ?2")
        .bind(auth.tenant.id, provider).first();
      if (connection) return jsonResponse({ error: "integration_connected_disconnect_first" }, 409);
      const pending = await env.DB.prepare("SELECT 1 FROM integration_oauth_transactions WHERE tenant_id = ?1 AND provider = ?2 AND expires_at > ?3 LIMIT 1")
        .bind(auth.tenant.id, provider, new Date().toISOString()).first();
      if (pending) return jsonResponse({ error: "integration_oauth_in_progress" }, 409);
    }

    const now = new Date().toISOString();
    const requestId = request.headers.get("CF-Ray") ?? crypto.randomUUID();
    const hasAnyCredential = Object.values(next).some((item) => typeof item === "string" && item.length > 0);
    const write = hasAnyCredential
      ? await encryptIntegrationCredential(next, key, auth.tenant.id, provider).then(({ ciphertext, iv }) => env.DB.prepare(`INSERT INTO integration_credentials (tenant_id, provider, ciphertext, iv, key_version, updated_at, updated_by_user_id)
          VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6)
          ON CONFLICT (tenant_id, provider) DO UPDATE SET ciphertext = excluded.ciphertext, iv = excluded.iv, key_version = excluded.key_version, updated_at = excluded.updated_at, updated_by_user_id = excluded.updated_by_user_id`)
        .bind(auth.tenant.id, provider, ciphertext, iv, now, auth.user.id))
      : env.DB.prepare("DELETE FROM integration_credentials WHERE tenant_id = ?1 AND provider = ?2").bind(auth.tenant.id, provider);
    const audit = env.DB.prepare("INSERT INTO integration_credential_audit_events (tenant_id, event_id, provider, actor_user_id, action, created_at, request_id, metadata) SELECT ?1, ?2, ?3, ?4, 'credentials_updated', ?5, ?6, ?7 WHERE changes() = 1")
      .bind(auth.tenant.id, crypto.randomUUID(), provider, auth.user.id, now, requestId, JSON.stringify({ fields }));
    const results = await env.DB.batch([write, audit]);
    const writeChanges = results[0]?.meta.changes ?? 0;
    if (writeChanges > 1 || (results[1]?.meta.changes ?? 0) !== writeChanges) return jsonResponse({ error: "write_failed" }, 500);
    return jsonResponse({ item: integrationStatus(provider, next, hasAnyCredential ? now : null) }, 200);
  } catch {
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

async function clearIntegrationSettings(request: Request, env: Bindings, auth: TenantSession, provider: IntegrationProvider): Promise<Response> {
  const now = new Date().toISOString();
  try {
    const connection = await env.DB.prepare("SELECT 1 FROM integration_connections WHERE tenant_id = ?1 AND provider = ?2")
      .bind(auth.tenant.id, provider).first();
    if (connection) return jsonResponse({ error: "integration_connected_disconnect_first" }, 409);
    const pending = await env.DB.prepare("SELECT 1 FROM integration_oauth_transactions WHERE tenant_id = ?1 AND provider = ?2 AND expires_at > ?3 LIMIT 1")
      .bind(auth.tenant.id, provider, now).first();
    if (pending) return jsonResponse({ error: "integration_oauth_in_progress" }, 409);
    const results = await env.DB.batch([
      env.DB.prepare("DELETE FROM integration_credentials WHERE tenant_id = ?1 AND provider = ?2").bind(auth.tenant.id, provider),
      env.DB.prepare("INSERT INTO integration_credential_audit_events (tenant_id, event_id, provider, actor_user_id, action, created_at, request_id, metadata) SELECT ?1, ?2, ?3, ?4, 'credentials_cleared', ?5, ?6, '{}' WHERE changes() = 1")
        .bind(auth.tenant.id, crypto.randomUUID(), provider, auth.user.id, now, request.headers.get("CF-Ray") ?? crypto.randomUUID()),
    ]);
    if ((results[1]?.meta.changes ?? 0) !== (results[0]?.meta.changes ?? 0)) return jsonResponse({ error: "write_failed" }, 500);
    return jsonResponse({ item: integrationStatus(provider, {}, null) }, 200);
  } catch {
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

function integrationProviderPath(provider: IntegrationProvider): string {
  return provider === "google_drive" ? "google-drive" : "microsoft-graph";
}

type OAuthProviderEndpoint = "authorize" | "token" | "identity" | "revoke";

function localOAuthFixtureBaseUrl(env: Bindings): URL | null {
  if (env.MARCIA_E2E_OAUTH_FIXTURES !== "1") return null;
  try {
    const api = new URL(env.AUTH_BASE_URL);
    const web = new URL(env.WEB_ORIGIN);
    const fixture = new URL(env.MARCIA_E2E_OAUTH_BASE_URL ?? "http://127.0.0.1:8789");
    const isLoopbackHttp = (url: URL) => url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname);
    return isLoopbackHttp(api) && isLoopbackHttp(web) && isLoopbackHttp(fixture) ? fixture : null;
  } catch {
    return null;
  }
}

function isLocalOAuthFixtureEnabled(env: Bindings): boolean {
  return localOAuthFixtureBaseUrl(env) !== null;
}

function oauthProviderEndpoint(env: Bindings, provider: IntegrationProvider, endpoint: OAuthProviderEndpoint, tenantId = ""): string {
  const fixtureBase = localOAuthFixtureBaseUrl(env);
  if (endpoint !== "authorize" && fixtureBase) {
    const providerPath = provider === "google_drive" ? "google" : "microsoft";
    return new URL(`/${providerPath}/${endpoint}`, fixtureBase).toString();
  }
  if (provider === "google_drive") {
    switch (endpoint) {
      case "authorize": return "https://accounts.google.com/o/oauth2/v2/auth";
      case "token": return "https://oauth2.googleapis.com/token";
      case "identity": return "https://openidconnect.googleapis.com/v1/userinfo";
      case "revoke": return "https://oauth2.googleapis.com/revoke";
    }
  }
  switch (endpoint) {
    case "authorize": return `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/authorize`;
    case "token": return `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`;
    case "identity": return "https://graph.microsoft.com/v1.0/me?$select=id,mail,userPrincipalName";
    case "revoke": throw new Error("Microsoft Graph does not expose a provider revocation endpoint for this delegated flow");
  }
}

function driveProviderApiRoot(env: Bindings, provider: IntegrationProvider): string {
  if (isLocalOAuthFixtureEnabled(env)) {
    const providerPath = provider === "google_drive" ? "google" : "microsoft";
    return new URL(`/${providerPath}/drive`, localOAuthFixtureBaseUrl(env)!).toString().replace(/\/$/, "");
  }
  return provider === "google_drive" ? "https://www.googleapis.com/drive" : "https://graph.microsoft.com";
}

function driveProviderUrl(env: Bindings, provider: IntegrationProvider, path: string): URL {
  return new URL(`${driveProviderApiRoot(env, provider)}${path}`);
}

function oauthReturnUrl(env: Bindings, platform: "web" | "native"): string {
  return platform === "native" ? "marcia-demo://oauth" : new URL("/oauth", env.WEB_ORIGIN).toString();
}

async function storedIntegrationCredential(env: Bindings, tenantId: string, provider: IntegrationProvider): Promise<{ value: StoredIntegrationCredential; updatedAt: string } | null> {
  const row = await env.DB.prepare("SELECT provider, ciphertext, iv, key_version, updated_at FROM integration_credentials WHERE tenant_id = ?1 AND provider = ?2")
    .bind(tenantId, provider).first<IntegrationCredentialRow>();
  if (!row) return null;
  const key = await integrationEncryptionKey(env);
  if (!key) throw new Error("Integration credential key unavailable");
  return { value: await decryptIntegrationCredential(row, key, tenantId), updatedAt: row.updated_at };
}

async function startIntegrationAuthorization(request: Request, env: Bindings, auth: TenantSession, provider: IntegrationProvider): Promise<Response> {
  if (env.INTEGRATION_CREDENTIALS_ENABLED !== "true" || env.INTEGRATION_OAUTH_ENABLED !== "true") {
    return jsonResponse({ error: "integration_oauth_disabled" }, 503);
  }
  const parsed = IntegrationConnectionStartSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);

  const key = await integrationEncryptionKey(env);
  if (!key) return jsonResponse({ error: "vault_not_configured" }, 503);
  let credential: StoredIntegrationCredential;
  try {
    const stored = await storedIntegrationCredential(env, auth.tenant.id, provider);
    if (!stored?.value.clientId || !stored.value.clientSecret) return jsonResponse({ error: "integration_credentials_incomplete" }, 409);
    credential = stored.value;
  } catch {
    return jsonResponse({ error: "vault_unavailable" }, 503);
  }

  let redirectUri: string;
  try {
    const authBase = new URL(env.AUTH_BASE_URL);
    if (authBase.protocol !== "https:" && authBase.hostname !== "localhost" && authBase.hostname !== "127.0.0.1") {
      return jsonResponse({ error: "oauth_callback_requires_https" }, 503);
    }
    redirectUri = new URL(`/api/integrations/${integrationProviderPath(provider)}/callback`, authBase).toString();
    if (parsed.data.platform === "web") {
      const appOrigin = new URL(env.WEB_ORIGIN);
      if (appOrigin.protocol !== "https:" && appOrigin.hostname !== "localhost" && appOrigin.hostname !== "127.0.0.1") {
        return jsonResponse({ error: "oauth_app_return_requires_https" }, 503);
      }
    }
  } catch {
    return jsonResponse({ error: "oauth_callback_not_configured" }, 503);
  }

  const state = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const stateHash = [...await sha256(state)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const codeVerifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const codeChallenge = base64Url(await sha256(codeVerifier));
  const createdAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
  const encryptedVerifier = await encryptOAuthVerifier(codeVerifier, key, auth.tenant.id, auth.user.id, provider, stateHash);
  const transaction = env.DB.prepare(`INSERT INTO integration_oauth_transactions (
      state_hash, tenant_id, provider, user_id, code_verifier_ciphertext, code_verifier_iv,
      redirect_uri, return_platform, status, expires_at, created_at
    ) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'pending', ?9, ?10
    WHERE (SELECT COUNT(*) FROM integration_oauth_transactions WHERE tenant_id = ?2 AND provider = ?3 AND expires_at > ?10) < 3`)
    .bind(stateHash, auth.tenant.id, provider, auth.user.id, encryptedVerifier.ciphertext,
      encryptedVerifier.iv, redirectUri, parsed.data.platform, expiresAt, createdAt);

  const authorizationUrl = new URL(oauthProviderEndpoint(env, provider, "authorize", credential.tenantId ?? ""));
  if (provider === "microsoft_graph" && !/^(common|organizations|consumers|[0-9a-f-]{36})$/i.test(credential.tenantId ?? "")) {
    return jsonResponse({ error: "microsoft_tenant_not_configured" }, 409);
  }
  const scopes = provider === "google_drive"
    ? ["openid", "email", "https://www.googleapis.com/auth/drive.file"]
    : ["offline_access", "User.Read", "Files.Read"];
  authorizationUrl.searchParams.set("client_id", credential.clientId!);
  authorizationUrl.searchParams.set("redirect_uri", redirectUri);
  authorizationUrl.searchParams.set("response_type", "code");
  authorizationUrl.searchParams.set("scope", scopes.join(" "));
  authorizationUrl.searchParams.set("state", state);
  authorizationUrl.searchParams.set("code_challenge", codeChallenge);
  authorizationUrl.searchParams.set("code_challenge_method", "S256");
  if (provider === "google_drive") {
    authorizationUrl.searchParams.set("access_type", "offline");
    authorizationUrl.searchParams.set("include_granted_scopes", "true");
    authorizationUrl.searchParams.set("prompt", "consent select_account");
  } else {
    authorizationUrl.searchParams.set("prompt", "select_account");
  }

  try {
    const results = await env.DB.batch([
      env.DB.prepare("DELETE FROM integration_oauth_transactions WHERE expires_at <= ?1").bind(createdAt),
      transaction,
    ]);
    if ((results[1]?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "oauth_rate_limited" }, 429, { "Retry-After": "60" });
  } catch {
    return jsonResponse({ error: "oauth_transaction_unavailable" }, 503);
  }
  return jsonResponse(IntegrationAuthorizationResponseSchema.parse({ authorizationUrl: authorizationUrl.toString(), expiresAt }), 200);
}

async function readProviderJson(response: Response, maxBytes = 32_768): Promise<Record<string, unknown>> {
  const contentLength = Number(response.headers.get("Content-Length"));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) throw new Error("Provider response too large");
  if (!response.body) throw new Error("Provider response missing");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("Provider response too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Provider response invalid");
  return parsed as Record<string, unknown>;
}

async function requestProviderJson(url: string, init: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000), redirect: "manual" });
  if (!response.ok) throw new Error("Provider request failed");
  return readProviderJson(response);
}

function driveProviderRateLimit(response: Response): Response | null {
  if (response.status !== 429) return null;
  const retryAfter = Number(response.headers.get("Retry-After"));
  const retryAfterSeconds = Number.isInteger(retryAfter) ? Math.max(1, Math.min(300, retryAfter)) : 30;
  return jsonResponse({ error: "drive_rate_limited", retryAfterSeconds }, 429, { "Retry-After": String(retryAfterSeconds) });
}

async function readProviderBytes(response: Response, maxBytes: number): Promise<Uint8Array | "too_large"> {
  const contentLength = Number(response.headers.get("Content-Length"));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) return "too_large";
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return "too_large";
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

function oauthTokenReply(value: Record<string, unknown>): { accessToken: string; refreshToken: string | null; expiresIn: number; scopes: string[] } {
  const parsed = z.object({
    access_token: z.string().min(1).max(8192),
    refresh_token: z.string().min(1).max(8192).optional(),
    expires_in: z.number().int().min(60).max(86_400),
    scope: z.string().max(4096).optional(),
    token_type: z.string().trim().toLowerCase().refine((type) => type === "bearer"),
  }).safeParse(value);
  if (!parsed.success) throw new Error("Provider token response invalid");
  const scopes = parsed.data.scope?.split(/\s+/).filter(Boolean).slice(0, 16) ?? [];
  return { accessToken: parsed.data.access_token, refreshToken: parsed.data.refresh_token ?? null, expiresIn: parsed.data.expires_in, scopes };
}

async function loadIntegrationConnection(env: Bindings, tenantId: string, provider: IntegrationProvider): Promise<{ row: IntegrationConnectionRow; value: StoredIntegrationConnection } | null> {
  const row = await env.DB.prepare("SELECT tenant_id, provider, ciphertext, iv, key_version, connected_at, updated_at, connected_by_user_id FROM integration_connections WHERE tenant_id = ?1 AND provider = ?2")
    .bind(tenantId, provider).first<IntegrationConnectionRow>();
  if (!row) return null;
  const key = await integrationEncryptionKey(env);
  if (!key) throw new Error("Integration key unavailable");
  return { row, value: await decryptIntegrationConnection(row, key) };
}

class IntegrationRefreshGuardError extends Error {
  constructor(readonly state: "pending" | "uncertain") { super("Integration refresh unavailable"); }
}

function integrationRefreshError(error: unknown): Response | null {
  if (!(error instanceof IntegrationRefreshGuardError)) return null;
  return error.state === "pending"
    ? jsonResponse({ error: "integration_refresh_pending" }, 503)
    : jsonResponse({ error: "integration_refresh_uncertain" }, 409);
}

async function integrationAccessToken(env: Bindings, auth: TenantSession, provider: IntegrationProvider): Promise<{ accessToken: string; expiresAt: string } | null> {
  const key = await integrationEncryptionKey(env);
  if (!key) throw new Error("Integration key unavailable");
  let stored = await loadIntegrationConnection(env, auth.tenant.id, provider);
  if (!stored) return null;
  const now = Date.now();
  if (Date.parse(stored.value.expiresAt) > now + 90_000) return { accessToken: stored.value.accessToken, expiresAt: stored.value.expiresAt };
  if (!stored.value.refreshToken) return null;

  const attemptId = crypto.randomUUID();
  const guard = await env.DB.prepare(`INSERT INTO integration_refresh_guards (tenant_id, provider, attempt_id, started_at)
    VALUES (?1, ?2, ?3, ?4) ON CONFLICT (tenant_id, provider) DO NOTHING`)
    .bind(auth.tenant.id, provider, attemptId, new Date().toISOString()).run();
  if ((guard.meta.changes ?? 0) !== 1) {
    const existing = await env.DB.prepare("SELECT started_at FROM integration_refresh_guards WHERE tenant_id = ?1 AND provider = ?2")
      .bind(auth.tenant.id, provider).first<{ started_at: string }>();
    const age = existing ? Date.now() - Date.parse(existing.started_at) : Number.NaN;
    throw new IntegrationRefreshGuardError(Number.isFinite(age) && age >= 0 && age < 30_000 ? "pending" : "uncertain");
  }
  // Reload under the guard: another request may have refreshed or disconnected
  // between our first read and the insert. Uncertain provider outcomes keep the
  // guard until a new OAuth connection or disconnect resets it.
  stored = await loadIntegrationConnection(env, auth.tenant.id, provider);
  if (!stored || Date.parse(stored.value.expiresAt) > Date.now() + 90_000) {
    await env.DB.prepare("DELETE FROM integration_refresh_guards WHERE tenant_id = ?1 AND provider = ?2 AND attempt_id = ?3")
      .bind(auth.tenant.id, provider, attemptId).run();
    return stored ? { accessToken: stored.value.accessToken, expiresAt: stored.value.expiresAt } : null;
  }
  if (!stored.value.refreshToken) return null;

  const credential = await storedIntegrationCredential(env, auth.tenant.id, provider);
  if (!credential?.value.clientId || !credential.value.clientSecret) return null;
  const tokenUrl = oauthProviderEndpoint(env, provider, "token", credential.value.tenantId ?? "");
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: stored.value.refreshToken,
    client_id: credential.value.clientId,
    client_secret: credential.value.clientSecret,
  });
  const response = await fetch(tokenUrl, {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body, signal: AbortSignal.timeout(10_000), redirect: "manual",
  });
  if (!response.ok) {
    const latest = await loadIntegrationConnection(env, auth.tenant.id, provider);
    if (latest && (latest.row.ciphertext !== stored.row.ciphertext || latest.row.iv !== stored.row.iv) && Date.parse(latest.value.expiresAt) > Date.now() + 30_000) {
      return { accessToken: latest.value.accessToken, expiresAt: latest.value.expiresAt };
    }
    return null;
  }
  const tokenReply = oauthTokenReply(await readProviderJson(response));
  const updated = StoredIntegrationConnectionSchema.parse({
    ...stored.value,
    accessToken: tokenReply.accessToken,
    refreshToken: tokenReply.refreshToken ?? stored.value.refreshToken,
    expiresAt: new Date(Date.now() + tokenReply.expiresIn * 1000).toISOString(),
    grantedScopes: tokenReply.scopes.length ? tokenReply.scopes : stored.value.grantedScopes,
  });
  const encrypted = await encryptIntegrationConnection(updated, key, auth.tenant.id, provider, stored.row.connected_by_user_id);
  const updatedAt = new Date().toISOString();
  const results = await env.DB.batch([
    env.DB.prepare(`UPDATE integration_connections SET ciphertext = ?3, iv = ?4, key_version = 1, updated_at = ?5
      WHERE tenant_id = ?1 AND provider = ?2 AND ciphertext = ?6 AND iv = ?7
        AND EXISTS (SELECT 1 FROM integration_refresh_guards WHERE tenant_id = ?1 AND provider = ?2 AND attempt_id = ?8)`)
      .bind(auth.tenant.id, provider, encrypted.ciphertext, encrypted.iv, updatedAt, stored.row.ciphertext, stored.row.iv, attemptId),
    env.DB.prepare(`INSERT INTO integration_connection_audit_events (
      tenant_id, event_id, provider, actor_user_id, action, created_at, request_id, metadata
    ) SELECT ?1, ?2, ?3, ?4, 'token_refreshed', ?5, ?6, ?7 WHERE changes() = 1`)
      .bind(auth.tenant.id, crypto.randomUUID(), provider, auth.user.id, updatedAt, crypto.randomUUID(), JSON.stringify({ scopes: updated.grantedScopes })),
    env.DB.prepare("DELETE FROM integration_refresh_guards WHERE tenant_id = ?1 AND provider = ?2 AND attempt_id = ?3 AND changes() = 1")
      .bind(auth.tenant.id, provider, attemptId),
  ]);
  if ((results[0]?.meta.changes ?? 0) === 1 && (results[1]?.meta.changes ?? 0) === 1 && (results[2]?.meta.changes ?? 0) === 1) {
    return { accessToken: updated.accessToken, expiresAt: updated.expiresAt };
  }
  const latest = await loadIntegrationConnection(env, auth.tenant.id, provider);
  if (latest && Date.parse(latest.value.expiresAt) > Date.now() + 30_000) {
    return { accessToken: latest.value.accessToken, expiresAt: latest.value.expiresAt };
  }
  return null;
}

async function exchangeIntegrationCode(
  env: Bindings,
  provider: IntegrationProvider,
  credential: StoredIntegrationCredential,
  code: string,
  codeVerifier: string,
  redirectUri: string,
): Promise<{ connection: StoredIntegrationConnection; priorConnection: StoredIntegrationConnection | null }> {
  const tokenUrl = oauthProviderEndpoint(env, provider, "token", credential.tenantId ?? "");
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: credential.clientId ?? "",
    client_secret: credential.clientSecret ?? "",
    redirect_uri: redirectUri,
    code_verifier: codeVerifier,
  });
  const tokens = oauthTokenReply(await requestProviderJson(tokenUrl, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body,
  }));
  const scopeKeys = tokens.scopes.map((scope) => scope.toLowerCase().split("/").at(-1));
  const requiredScope = provider === "google_drive" ? "drive.file" : "files.read";
  if (!scopeKeys.includes(requiredScope)) throw new Error("Provider did not grant the requested file scope");

  let accountId: string;
  let accountLabel: string;
  if (provider === "google_drive") {
    const identity = await requestProviderJson(oauthProviderEndpoint(env, provider, "identity"), {
      headers: { Accept: "application/json", Authorization: `Bearer ${tokens.accessToken}` },
    });
    const parsed = z.object({ sub: z.string().min(1).max(256), email: z.string().email().max(320) }).safeParse(identity);
    if (!parsed.success) throw new Error("Google account identity unavailable");
    accountId = parsed.data.sub;
    accountLabel = parsed.data.email;
  } else {
    const identity = await requestProviderJson(oauthProviderEndpoint(env, provider, "identity"), {
      headers: { Accept: "application/json", Authorization: `Bearer ${tokens.accessToken}` },
    });
    const parsed = z.object({
      id: z.string().min(1).max(256),
      mail: z.string().email().max(320).nullable().optional(),
      userPrincipalName: z.string().trim().min(1).max(320).nullable().optional(),
      displayName: z.string().trim().min(1).max(320).optional(),
    }).safeParse(identity);
    if (!parsed.success) throw new Error("Microsoft account identity unavailable");
    accountId = parsed.data.id;
    accountLabel = parsed.data.mail ?? parsed.data.userPrincipalName ?? parsed.data.displayName ?? parsed.data.id;
  }

  const expiresAt = new Date(Date.now() + tokens.expiresIn * 1000).toISOString();
  return {
    connection: StoredIntegrationConnectionSchema.parse({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt,
      accountId,
      accountLabel,
      grantedScopes: tokens.scopes,
    }),
    priorConnection: null,
  };
}

function integrationCallbackRedirect(env: Bindings, platform: "web" | "native", provider: IntegrationProvider, outcome: "connected" | "denied" | "failed"): Response {
  const destination = new URL(oauthReturnUrl(env, platform));
  destination.searchParams.set("provider", provider);
  destination.searchParams.set("result", outcome);
  return new Response(null, { status: 302, headers: {
    ...apiSecurityHeaders,
    Location: destination.toString(),
    "Cache-Control": "no-store",
  } });
}

async function completeIntegrationAuthorization(request: Request, env: Bindings, provider: IntegrationProvider): Promise<Response> {
  const url = new URL(request.url);
  let configuredOrigin: string;
  try { configuredOrigin = new URL(env.AUTH_BASE_URL).origin; } catch { return jsonResponse({ error: "oauth_callback_not_configured" }, 503); }
  if (url.origin !== configuredOrigin) return jsonResponse({ error: "oauth_callback_mismatch" }, 400);
  const state = url.searchParams.get("state") ?? "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(state)) return jsonResponse({ error: "oauth_state_invalid_or_expired" }, 400);
  const stateHash = [...await sha256(state)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const now = new Date().toISOString();
  const transaction = await env.DB.prepare(`SELECT state_hash, tenant_id, provider, user_id, code_verifier_ciphertext,
      code_verifier_iv, redirect_uri, return_platform, status, expires_at
    FROM integration_oauth_transactions WHERE state_hash = ?1 AND provider = ?2 AND status = 'pending' AND expires_at > ?3`)
    .bind(stateHash, provider, now).first<OAuthTransactionRow>();
  if (!transaction || transaction.redirect_uri !== `${url.origin}${url.pathname}`) return jsonResponse({ error: "oauth_state_invalid_or_expired" }, 400);
  const claimed = await env.DB.prepare("UPDATE integration_oauth_transactions SET status = 'exchanging' WHERE state_hash = ?1 AND provider = ?2 AND status = 'pending' AND expires_at > ?3")
    .bind(stateHash, provider, now).run();
  if ((claimed.meta.changes ?? 0) !== 1) return jsonResponse({ error: "oauth_state_invalid_or_expired" }, 400);

  const returnTo = (outcome: "connected" | "denied" | "failed") => integrationCallbackRedirect(env, transaction.return_platform, provider, outcome);
  const finish = async (outcome: "denied" | "failed") => {
    await env.DB.prepare("DELETE FROM integration_oauth_transactions WHERE state_hash = ?1 AND status = 'exchanging'")
      .bind(stateHash).run().catch(() => undefined);
    return returnTo(outcome);
  };
  if (url.searchParams.has("error")) return finish("denied");
  const code = url.searchParams.get("code");
  if (!code || code.length > 4096 || env.INTEGRATION_OAUTH_ENABLED !== "true" || env.INTEGRATION_CREDENTIALS_ENABLED !== "true") return finish("failed");

  const key = await integrationEncryptionKey(env);
  if (!key) return finish("failed");
  try {
    const membership = await env.DB.prepare("SELECT role FROM tenant_memberships WHERE tenant_id = ?1 AND user_id = ?2")
      .bind(transaction.tenant_id, transaction.user_id).first<{ role: "owner" | "member" }>();
    if (membership?.role !== "owner") return finish("failed");
    const stored = await storedIntegrationCredential(env, transaction.tenant_id, provider);
    if (!stored?.value.clientId || !stored.value.clientSecret) return finish("failed");
    if (provider === "microsoft_graph" && !/^(common|organizations|consumers|[0-9a-f-]{36})$/i.test(stored.value.tenantId ?? "")) return finish("failed");
    const verifier = await decryptOAuthVerifier(transaction, key);
    const result = await exchangeIntegrationCode(env, provider, stored.value, code, verifier, transaction.redirect_uri);
    const previousRow = await env.DB.prepare("SELECT tenant_id, provider, ciphertext, iv, key_version, connected_at, updated_at, connected_by_user_id FROM integration_connections WHERE tenant_id = ?1 AND provider = ?2")
      .bind(transaction.tenant_id, provider).first<IntegrationConnectionRow>();
    const previous = previousRow ? await decryptIntegrationConnection(previousRow, key) : null;
    const refreshGuard = await env.DB.prepare("SELECT 1 AS present FROM integration_refresh_guards WHERE tenant_id = ?1 AND provider = ?2")
      .bind(transaction.tenant_id, provider).first<{ present: number }>();
    let connection = result.connection;
    let reusedRefreshToken = false;
    if (!connection.refreshToken && !refreshGuard && previous?.accountId === connection.accountId && previous.refreshToken) {
      connection = StoredIntegrationConnectionSchema.parse({ ...connection, refreshToken: previous.refreshToken });
      reusedRefreshToken = true;
    }
    if (!connection.refreshToken) return finish("failed");
    const encrypted = await encryptIntegrationConnection(connection, key, transaction.tenant_id, provider, transaction.user_id);
    const connectedAt = previousRow?.connected_at ?? new Date().toISOString();
    const updatedAt = new Date().toISOString();
    const write = env.DB.prepare(`INSERT INTO integration_connections (
        tenant_id, provider, ciphertext, iv, key_version, connected_at, updated_at, connected_by_user_id
      ) SELECT ?1, ?2, ?3, ?4, 1, ?5, ?6, ?7
      WHERE EXISTS (SELECT 1 FROM integration_oauth_transactions WHERE state_hash = ?8 AND tenant_id = ?1 AND provider = ?2 AND user_id = ?7 AND status = 'exchanging')
        AND (?9 = 0 OR (NOT EXISTS (SELECT 1 FROM integration_refresh_guards WHERE tenant_id = ?1 AND provider = ?2)
          AND EXISTS (SELECT 1 FROM integration_connections WHERE tenant_id = ?1 AND provider = ?2 AND ciphertext = ?10 AND iv = ?11)))
      ON CONFLICT (tenant_id, provider) DO UPDATE SET ciphertext = excluded.ciphertext, iv = excluded.iv,
        key_version = excluded.key_version, updated_at = excluded.updated_at, connected_by_user_id = excluded.connected_by_user_id`)
      .bind(transaction.tenant_id, provider, encrypted.ciphertext, encrypted.iv, connectedAt, updatedAt, transaction.user_id, stateHash,
        reusedRefreshToken ? 1 : 0, previousRow?.ciphertext ?? "", previousRow?.iv ?? "");
    const audit = env.DB.prepare(`INSERT INTO integration_connection_audit_events (
        tenant_id, event_id, provider, actor_user_id, action, created_at, request_id, metadata
      ) SELECT ?1, ?2, ?3, ?4, 'connected', ?5, ?6, ?7 WHERE changes() = 1`)
      .bind(transaction.tenant_id, crypto.randomUUID(), provider, transaction.user_id, updatedAt,
        request.headers.get("CF-Ray") ?? crypto.randomUUID(), JSON.stringify({ scopes: connection.grantedScopes }));
    const removeTransaction = env.DB.prepare("DELETE FROM integration_oauth_transactions WHERE state_hash = ?1 AND status = 'exchanging'").bind(stateHash);
    const clearRefreshGuard = env.DB.prepare("DELETE FROM integration_refresh_guards WHERE tenant_id = ?1 AND provider = ?2 AND changes() = 1")
      .bind(transaction.tenant_id, provider);
    const results = await env.DB.batch([write, audit, clearRefreshGuard, removeTransaction]);
    if ((results[0]?.meta.changes ?? 0) !== 1 || (results[1]?.meta.changes ?? 0) !== 1) return returnTo("failed");
    return returnTo("connected");
  } catch {
    return finish("failed");
  }
}

async function disconnectIntegration(request: Request, env: Bindings, auth: TenantSession, provider: IntegrationProvider): Promise<Response> {
  const now = new Date().toISOString();
  try {
    const results = await env.DB.batch([
      env.DB.prepare("DELETE FROM integration_oauth_transactions WHERE tenant_id = ?1 AND provider = ?2").bind(auth.tenant.id, provider),
      env.DB.prepare("DELETE FROM integration_connections WHERE tenant_id = ?1 AND provider = ?2").bind(auth.tenant.id, provider),
      env.DB.prepare(`INSERT INTO integration_connection_audit_events (
          tenant_id, event_id, provider, actor_user_id, action, created_at, request_id, metadata
        ) SELECT ?1, ?2, ?3, ?4, 'disconnected', ?5, ?6, '{}' WHERE changes() = 1`)
        .bind(auth.tenant.id, crypto.randomUUID(), provider, auth.user.id, now, request.headers.get("CF-Ray") ?? crypto.randomUUID()),
      env.DB.prepare("DELETE FROM integration_refresh_guards WHERE tenant_id = ?1 AND provider = ?2").bind(auth.tenant.id, provider),
    ]);
    if ((results[2]?.meta.changes ?? 0) !== (results[1]?.meta.changes ?? 0)) return jsonResponse({ error: "write_failed" }, 500);
    return jsonResponse({
      disconnected: (results[1]?.meta.changes ?? 0) === 1,
      providerRevocation: provider === "google_drive" ? "not_confirmed" : "not_supported",
    }, 200);
  } catch {
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

async function googlePickerSession(request: Request, env: Bindings, auth: TenantSession): Promise<Response> {
  if (env.INTEGRATION_CREDENTIALS_ENABLED !== "true" || env.INTEGRATION_OAUTH_ENABLED !== "true") {
    return jsonResponse({ error: "integration_oauth_disabled" }, 503);
  }
  const allowedOrigin = configuredPickerOrigin(env);
  const requestOrigin = request.headers.get("Origin");
  const sameOriginFetch = request.headers.get("Sec-Fetch-Site") === "same-origin";
  if (!allowedOrigin || (requestOrigin ? requestOrigin !== allowedOrigin : !sameOriginFetch)) {
    return jsonResponse({ error: "google_picker_origin_denied" }, 403);
  }
  try {
    const credential = await storedIntegrationCredential(env, auth.tenant.id, "google_drive");
    if (!credential?.value.pickerApiKey) return jsonResponse({ error: "google_picker_key_missing" }, 409);
    const token = await integrationAccessToken(env, auth, "google_drive");
    if (!token) return jsonResponse({ error: "integration_reauthorize_required" }, 409);
    const connection = await loadIntegrationConnection(env, auth.tenant.id, "google_drive");
    const granted = connection?.value.grantedScopes.map((scope) => scope.toLowerCase().split("/").at(-1)) ?? [];
    if (!granted.includes("drive.file")) return jsonResponse({ error: "google_drive_file_scope_missing" }, 409);
    return jsonResponse(GooglePickerSessionSchema.parse({
      developerKey: credential.value.pickerApiKey,
      accessToken: token.accessToken,
      expiresAt: token.expiresAt,
    }), 200);
  } catch (error) {
    return integrationRefreshError(error) ?? jsonResponse({ error: "integration_unavailable" }, 503);
  }
}

async function listMicrosoftDriveFiles(request: Request, env: Bindings, auth: TenantSession): Promise<Response> {
  if (env.INTEGRATION_CREDENTIALS_ENABLED !== "true" || env.INTEGRATION_OAUTH_ENABLED !== "true") {
    return jsonResponse({ error: "integration_oauth_disabled" }, 503);
  }
  const params = new URL(request.url).searchParams;
  const parentId = params.get("parentId");
  const pageToken = params.get("pageToken");
  if (parentId && (parentId.length > 512 || !/^[A-Za-z0-9!._-]+$/.test(parentId))) return jsonResponse({ error: "invalid_folder_id" }, 400);
  if (pageToken && (pageToken.length > 4096 || [...pageToken].some((character) => character.charCodeAt(0) < 0x20))) {
    return jsonResponse({ error: "invalid_page_token" }, 400);
  }
  try {
    const token = await integrationAccessToken(env, auth, "microsoft_graph");
    if (!token) return jsonResponse({ error: "integration_reauthorize_required" }, 409);
    const path = parentId
      ? `/v1.0/me/drive/items/${encodeURIComponent(parentId)}/children`
      : "/v1.0/me/drive/root/children";
    const url = driveProviderUrl(env, "microsoft_graph", path);
    url.searchParams.set("$select", "id,name,file,folder,size,lastModifiedDateTime");
    url.searchParams.set("$top", "50");
    url.searchParams.set("$orderby", "name");
    if (pageToken) url.searchParams.set("$skiptoken", pageToken);
    const response = await fetch(url, {
      headers: { Accept: "application/json", Authorization: `Bearer ${token.accessToken}` },
      signal: AbortSignal.timeout(10_000), redirect: "manual",
    });
    const rateLimit = driveProviderRateLimit(response);
    if (rateLimit) return rateLimit;
    if (!response.ok) return jsonResponse({ error: response.status === 401 || response.status === 403 ? "integration_reauthorize_required" : "drive_provider_unavailable" }, response.status === 401 || response.status === 403 ? 409 : 502);
    const payload = await readProviderJson(response, 128 * 1024);
    const values = z.array(z.unknown()).max(50).safeParse(payload.value);
    if (!values.success) return jsonResponse({ error: "drive_provider_response_invalid" }, 502);
    const items = values.data.flatMap((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return [];
      const candidate = value as Record<string, unknown>;
      const parsed = z.object({
        id: z.string().trim().min(1).max(512),
        name: z.string().trim().min(1).max(512),
        file: z.object({ mimeType: z.string().max(256).optional() }).passthrough().optional(),
        folder: z.object({}).passthrough().optional(),
        size: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
        lastModifiedDateTime: z.string().datetime({ offset: true }).optional(),
      }).passthrough().safeParse(candidate);
      if (!parsed.success) return [];
      const folder = Boolean(parsed.data.folder);
      const mimeType = parsed.data.file?.mimeType ?? null;
      if (!folder && mimeType !== "application/pdf" && !parsed.data.name.toLowerCase().endsWith(".pdf")) return [];
      return [{
        id: parsed.data.id, name: parsed.data.name, mimeType,
        size: parsed.data.size ?? null, modifiedAt: parsed.data.lastModifiedDateTime ?? null, folder,
      }];
    });
    let nextPageToken: string | null = null;
    if (typeof payload["@odata.nextLink"] === "string") {
      const next = new URL(payload["@odata.nextLink"]);
      if (next.origin !== url.origin || next.pathname !== url.pathname) return jsonResponse({ error: "drive_provider_response_invalid" }, 502);
      nextPageToken = next.searchParams.get("$skiptoken");
      if (nextPageToken && nextPageToken.length > 4096) return jsonResponse({ error: "drive_provider_response_invalid" }, 502);
    }
    return jsonResponse(CloudDriveFilesResponseSchema.parse({ items, nextPageToken }), 200);
  } catch (error) {
    return integrationRefreshError(error) ?? jsonResponse({ error: "integration_unavailable" }, 503);
  }
}

async function importCloudDriveFile(request: Request, env: Bindings, auth: TenantSession, provider: IntegrationProvider): Promise<Response> {
  if (env.INTEGRATION_CREDENTIALS_ENABLED !== "true" || env.INTEGRATION_OAUTH_ENABLED !== "true") {
    return jsonResponse({ error: "integration_oauth_disabled" }, 503);
  }
  const parsed = CloudDriveImportSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  const { fileId, caseId = null, matterId, clientId, displayName } = parsed.data;
  if (provider === "google_drive" && !/^[A-Za-z0-9_-]{1,512}$/.test(fileId)) return jsonResponse({ error: "invalid_file_id" }, 400);
  if (provider === "microsoft_graph" && !/^[A-Za-z0-9!._-]{1,512}$/.test(fileId)) return jsonResponse({ error: "invalid_file_id" }, 400);

  try {
    const token = await integrationAccessToken(env, auth, provider);
    if (!token) return jsonResponse({ error: "integration_reauthorize_required" }, 409);
    let name: string;
    let downloadUrl: URL;
    let downloadHeaders: HeadersInit;
    let microsoftDownload = false;

    if (provider === "google_drive") {
      const metadataUrl = driveProviderUrl(env, provider, `/v3/files/${encodeURIComponent(fileId)}`);
      metadataUrl.searchParams.set("fields", "id,name,mimeType,size,trashed,capabilities(canDownload)");
      const metadataResponse = await fetch(metadataUrl, {
        headers: { Accept: "application/json", Authorization: `Bearer ${token.accessToken}` },
        signal: AbortSignal.timeout(10_000), redirect: "manual",
      });
      const rateLimit = driveProviderRateLimit(metadataResponse);
      if (rateLimit) return rateLimit;
      if (!metadataResponse.ok) return jsonResponse({ error: metadataResponse.status === 401 || metadataResponse.status === 403 ? "drive_file_unavailable" : "drive_provider_unavailable" }, metadataResponse.status === 401 || metadataResponse.status === 403 ? 404 : 502);
      const metadata = await readProviderJson(metadataResponse);
      const item = z.object({
        name: z.string().trim().min(1).max(512),
        mimeType: z.string().trim().min(1).max(256),
        size: z.string().regex(/^\d+$/).transform(Number).optional(),
        trashed: z.boolean().optional(),
        capabilities: z.object({ canDownload: z.boolean().optional() }).optional(),
      }).passthrough().safeParse(metadata);
      if (!item.success || item.data.trashed || item.data.capabilities?.canDownload !== true) return jsonResponse({ error: "drive_file_unavailable" }, 404);
      const googleDoc = item.data.mimeType === "application/vnd.google-apps.document";
      if (item.data.mimeType !== "application/pdf" && !googleDoc) return jsonResponse({ error: "pdf_file_required" }, 415);
      if (!googleDoc && item.data.size !== undefined && item.data.size > 10 * 1024 * 1024) return jsonResponse({ error: "document_too_large" }, 413);
      name = item.data.name.toLowerCase().endsWith(".pdf") ? item.data.name : `${item.data.name}.pdf`;
      downloadUrl = googleDoc
        ? driveProviderUrl(env, provider, `/v3/files/${encodeURIComponent(fileId)}/export?mimeType=application/pdf`)
        : driveProviderUrl(env, provider, `/v3/files/${encodeURIComponent(fileId)}?alt=media`);
      downloadHeaders = { Authorization: `Bearer ${token.accessToken}`, Accept: "application/pdf" };
    } else {
      const metadataUrl = driveProviderUrl(env, provider, `/v1.0/me/drive/items/${encodeURIComponent(fileId)}`);
      metadataUrl.searchParams.set("$select", "id,name,file,folder,size");
      const metadataResponse = await fetch(metadataUrl, {
        headers: { Accept: "application/json", Authorization: `Bearer ${token.accessToken}` },
        signal: AbortSignal.timeout(10_000), redirect: "manual",
      });
      const rateLimit = driveProviderRateLimit(metadataResponse);
      if (rateLimit) return rateLimit;
      if (!metadataResponse.ok) return jsonResponse({ error: metadataResponse.status === 401 || metadataResponse.status === 403 ? "drive_file_unavailable" : "drive_provider_unavailable" }, metadataResponse.status === 401 || metadataResponse.status === 403 ? 404 : 502);
      const metadata = await readProviderJson(metadataResponse);
      const item = z.object({
        name: z.string().trim().min(1).max(512),
        file: z.object({ mimeType: z.string().max(256).optional() }).passthrough().optional(),
        folder: z.object({}).passthrough().optional(),
        size: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
      }).passthrough().safeParse(metadata);
      if (!item.success || !item.data.file || item.data.folder) return jsonResponse({ error: "drive_file_unavailable" }, 404);
      if (item.data.file.mimeType !== "application/pdf" && !item.data.name.toLowerCase().endsWith(".pdf")) return jsonResponse({ error: "pdf_file_required" }, 415);
      if (item.data.size !== undefined && item.data.size > 10 * 1024 * 1024) return jsonResponse({ error: "document_too_large" }, 413);
      name = item.data.name.toLowerCase().endsWith(".pdf") ? item.data.name : `${item.data.name}.pdf`;
      downloadUrl = driveProviderUrl(env, provider, `/v1.0/me/drive/items/${encodeURIComponent(fileId)}/content`);
      downloadHeaders = { Authorization: `Bearer ${token.accessToken}`, Accept: "application/pdf, application/octet-stream" };
      microsoftDownload = true;
    }

    let download = await fetch(downloadUrl, {
      headers: downloadHeaders, signal: AbortSignal.timeout(20_000), redirect: "manual",
    });
    if (microsoftDownload && (download.status === 302 || download.status === 303)) {
      const location = download.headers.get("Location");
      if (!location) return jsonResponse({ error: "drive_download_unavailable" }, 502);
      const temporaryUrl = new URL(location);
      const host = temporaryUrl.hostname.toLowerCase();
      const trustedHost = host.endsWith(".1drv.com") || host.endsWith(".sharepoint.com") || host.endsWith(".sharepointonline.com");
      const fixtureBase = localOAuthFixtureBaseUrl(env);
      const localFixtureDownload = fixtureBase !== null && temporaryUrl.origin === fixtureBase.origin
        && /^\/microsoft\/download\/[A-Za-z0-9!._-]{1,512}$/.test(temporaryUrl.pathname);
      if ((temporaryUrl.protocol !== "https:" && !localFixtureDownload) || temporaryUrl.username || temporaryUrl.password
        || (temporaryUrl.port && !localFixtureDownload) || (!trustedHost && !localFixtureDownload)) {
        return jsonResponse({ error: "drive_download_unavailable" }, 502);
      }
      download = await fetch(temporaryUrl, { signal: AbortSignal.timeout(20_000), redirect: "manual" });
    }
    const rateLimit = driveProviderRateLimit(download);
    if (rateLimit) return rateLimit;
    if (!download.ok) return jsonResponse({ error: "drive_download_unavailable" }, 502);
    const bytes = await readProviderBytes(download, 10 * 1024 * 1024);
    if (bytes === "too_large") return jsonResponse({ error: "document_too_large" }, 413);
    if (bytes.byteLength < 5 || new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") return jsonResponse({ error: "pdf_signature_invalid" }, 415);
    return importPdfIntoVault(request, env, auth, { bytes, fileName: name, displayName, caseId, matterId, clientId });
  } catch (error) {
    return integrationRefreshError(error) ?? jsonResponse({ error: "drive_provider_unavailable" }, 502);
  }
}

type CourtPublicationRow = {
  source_hash: string;
  source_environment: DjenEnvironment;
  tribunal_code: string | null;
  communication_type: string | null;
  available_on: string | null;
  first_seen_at: string;
  last_seen_at: string;
  review_status: "pending" | "reviewed" | null;
  reviewed_at: string | null;
  review_updated_at: string | null;
  mentioned_deadline_start_on: string | null;
  mentioned_deadline_early_read: number;
  deadline_source_inactive: number;
  details_json: string | null;
  deadline_task_id: string | null;
  deadline_title: string | null;
  deadline_base_on: string | null;
  deadline_due_on: string | null;
  deadline_confirmed_at: string | null;
  deadline_updated_at: string | null;
  deadline_status: string | null;
};
type CourtCaseNoteRow = {
  tenant_id: string;
  note_id: string;
  case_id: string;
  body: string;
  created_at: string;
};
type CourtPublicationSyncRow = {
  status: "items_returned" | "empty_unconfirmed" | "rate_limited" | "source_error";
  source_environment: DjenEnvironment;
  checked_at: string | null;
  returned_count: number;
  warning_code: "coverage_unverified" | "empty_unconfirmed" | "rate_limited" | "source_unavailable" | "invalid_response" | "process_number_required" | null;
};

type CourtMovementRow = {
  source_hash: string;
  movement_code: string | null;
  movement_name: string;
  source_date: string;
  grade: string | null;
  first_seen_at: string;
  last_seen_at: string;
};

type CourtMovementSyncRow = {
  status: "items_returned" | "empty_unconfirmed" | "rate_limited" | "source_error" | "provider_disabled" | "unsupported_tribunal" | "process_number_required";
  tribunal_code: string | null;
  checked_at: string;
  source_updated_at: string | null;
  returned_count: number;
  warning_code: "coverage_unverified" | "empty_unconfirmed" | "rate_limited" | "source_unavailable" | "invalid_response" | "process_number_required" | "unsupported_tribunal" | null;
};

function djenEnvironment(env: Bindings): DjenEnvironment | null {
  if (!env.DJEN_ENVIRONMENT || env.DJEN_ENVIRONMENT === "homologation") return "homologation";
  return env.DJEN_ENVIRONMENT === "production" ? "production" : null;
}

function djenProviderEnabled(env: Bindings): boolean {
  return djenExternalProviderEnabled(env.DJEN_ENABLED, env.DJEN_SCHEMA_VERIFIED);
}

async function courtCaseNotes(request: Request, env: Bindings, auth: TenantSession, caseId: string): Promise<Response> {
  const courtCase = await env.DB.prepare("SELECT status FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND deleted_at IS NULL")
    .bind(auth.tenant.id, caseId).first<{ status: "active" | "archived" }>();
  if (!courtCase) return jsonResponse({ error: "not_found" }, 404);

  if (request.method === "GET") {
    const rows = await env.DB.prepare(`SELECT tenant_id, note_id, case_id, body, created_at
      FROM court_case_notes WHERE tenant_id = ?1 AND case_id = ?2
      ORDER BY created_at DESC, note_id DESC LIMIT 100`)
      .bind(auth.tenant.id, caseId).all<CourtCaseNoteRow>();
    return jsonResponse(CourtCaseNotesResponseSchema.parse({ items: rows.results.map((row) => CourtCaseNoteSchema.parse({
      id: row.note_id,
      tenantId: row.tenant_id,
      caseId: row.case_id,
      source: "manual",
      body: row.body,
      createdAt: row.created_at,
    })) }), 200);
  }

  if (request.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, POST, OPTIONS" });
  if (courtCase.status !== "active") return jsonResponse({ error: "court_case_archived" }, 409);
  const parsed = CourtCaseNoteCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);

  const noteId = crypto.randomUUID();
  const now = new Date().toISOString();
  const insert = env.DB.prepare(`INSERT INTO court_case_notes (tenant_id, note_id, case_id, body, created_at, created_by_user_id)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE EXISTS (
      SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?3 AND status = 'active' AND deleted_at IS NULL
    )`).bind(auth.tenant.id, noteId, caseId, parsed.data.body, now, auth.user.id);
  const audit = env.DB.prepare(`INSERT INTO court_case_note_audit_events (
      tenant_id, event_id, note_id, case_id, actor_user_id, action, created_at, request_id, metadata
    ) SELECT ?1, ?2, ?3, ?4, ?5, 'created', ?6, ?7, ?8 WHERE changes() = 1`)
    .bind(auth.tenant.id, crypto.randomUUID(), noteId, caseId, auth.user.id, now,
      request.headers.get("CF-Ray") ?? crypto.randomUUID(), JSON.stringify({ characterCount: parsed.data.body.length }));
  try {
    const results = await env.DB.batch([insert, audit]);
    if ((results[0]?.meta.changes ?? 0) !== 1) {
      const current = await env.DB.prepare("SELECT status FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND deleted_at IS NULL")
        .bind(auth.tenant.id, caseId).first<{ status: "active" | "archived" }>();
      return current?.status === "archived" ? jsonResponse({ error: "court_case_archived" }, 409) : jsonResponse({ error: "not_found" }, 404);
    }
    if ((results[1]?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "write_failed" }, 500);
    const item = CourtCaseNoteSchema.parse({ id: noteId, tenantId: auth.tenant.id, caseId, source: "manual", body: parsed.data.body, createdAt: now });
    return jsonResponse({ item }, 201);
  } catch {
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

const pendingReviewPredicate = "p.source_environment='production' AND COALESCE(r.status,'pending')='pending'";

async function readCourtPublications(env: Bindings, auth: CourtActor, caseId: string, cursorValue: string | null = null, orderByEvent = false, includeDetails = false, originTaskId: string | null = null, pendingOnly = false, requestedPageSize = 100): Promise<Response> {
  const pageSize = Number.isSafeInteger(requestedPageSize) ? Math.max(1, Math.min(100, requestedPageSize)) : 100;
  const dateColumn = orderByEvent ? "COALESCE(p.available_on, '')" : "p.first_seen_at";
  const cursorDateKey = orderByEvent ? "availableOn" : "firstSeenAt";
  const cursorDateSchema = orderByEvent ? z.string().regex(/^(?:\d{4}-\d{2}-\d{2})?$/) : z.string().datetime({ offset: true });
  let cursor: { date: string; hash: string } | null = null;
  if (cursorValue !== null) {
    try {
      if (cursorValue.length > 1024 || !/^[A-Za-z0-9_-]+$/.test(cursorValue)) throw new Error("invalid cursor");
      const raw = cursorValue.replace(/-/g, "+").replace(/_/g, "/");
      const parsed = z.object({ [cursorDateKey]: cursorDateSchema, hash: z.string().regex(/^[A-Za-z0-9_-]{12,128}$/) }).strict()
        .safeParse(JSON.parse(atob(raw + "=".repeat((4 - raw.length % 4) % 4))));
      const date = parsed.success ? parsed.data[cursorDateKey] : undefined;
      if (!parsed.success || date === undefined || parsed.data.hash === undefined) throw new Error("invalid cursor");
      cursor = { date, hash: parsed.data.hash };
    } catch { return jsonResponse({ error: "invalid_cursor" }, 400); }
  }
  const courtCase = await env.DB.prepare("SELECT case_id FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND deleted_at IS NULL")
    .bind(auth.tenant.id, caseId).first<{ case_id: string }>();
  if (!courtCase) return jsonResponse({ error: "not_found" }, 404);
  if (cursor) {
    const anchor = await env.DB.prepare(`SELECT 1 FROM court_publications p
      WHERE p.tenant_id = ?1 AND p.case_id = ?2 AND ${dateColumn} = ?3 AND p.source_hash = ?4`)
      .bind(auth.tenant.id, caseId, cursor.date, cursor.hash).first();
    if (!anchor) return jsonResponse({ error: "invalid_cursor" }, 400);
  }

  const [publicationRows, syncRow] = await Promise.all([
    env.DB.prepare(`SELECT p.source_hash, p.source_environment, p.tribunal_code, p.communication_type, p.available_on, p.first_seen_at, p.last_seen_at,
        r.status AS review_status, r.reviewed_at, r.updated_at AS review_updated_at,
        p.mentioned_deadline_start_on, p.mentioned_deadline_early_read, p.deadline_source_inactive,
        ${includeDetails ? "p.details_json" : "NULL AS details_json"},
        t.task_id AS deadline_task_id, t.title AS deadline_title, t.deadline_base_on,
        t.scheduled_on AS deadline_due_on, t.deadline_confirmed_at, t.updated_at AS deadline_updated_at,
        t.status AS deadline_status
      FROM court_publications p LEFT JOIN court_publication_reviews r
        ON r.tenant_id = p.tenant_id AND r.case_id = p.case_id AND r.source_hash = p.source_hash
      LEFT JOIN tasks t ON t.tenant_id = p.tenant_id AND t.deadline_case_id = p.case_id
        AND t.deadline_publication_hash = p.source_hash AND t.deleted_at IS NULL
      WHERE p.tenant_id = ?1 AND p.case_id = ?2
        AND (?3 IS NULL OR ${dateColumn} < ?3 OR (${dateColumn} = ?3 AND p.source_hash < ?4))
        ${pendingOnly ? "AND " + pendingReviewPredicate : ""}
        AND (?5 IS NULL OR EXISTS (
          SELECT 1 FROM tasks origin WHERE origin.tenant_id=p.tenant_id AND origin.task_id=?5
            AND origin.deleted_at IS NULL AND (
              (origin.deadline_case_id=p.case_id AND origin.deadline_publication_hash=p.source_hash)
              OR (origin.origin_case_id=p.case_id AND origin.origin_hash=p.source_hash)
            )
        ))
      ORDER BY ${dateColumn} DESC, p.source_hash DESC LIMIT ?6`)
      .bind(auth.tenant.id, caseId, cursor?.date ?? null, cursor?.hash ?? null, originTaskId, pageSize + 1).all<CourtPublicationRow>(),
    env.DB.prepare("SELECT status, source_environment, checked_at, returned_count, warning_code FROM court_publication_syncs WHERE tenant_id = ?1 AND case_id = ?2")
      .bind(auth.tenant.id, caseId).first<CourtPublicationSyncRow>(),
  ]);

  const environment = djenEnvironment(env) ?? "homologation";
  const hasMoreSaved = publicationRows.results.length > pageSize;
  const pageRows = publicationRows.results.slice(0, pageSize);
  const lastRow = pageRows.at(-1);
  const nextCursor = hasMoreSaved && lastRow ? btoa(JSON.stringify({ [cursorDateKey]: orderByEvent ? lastRow.available_on ?? "" : lastRow.first_seen_at, hash: lastRow.source_hash })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : null;
  const items = pageRows.map((row) => CourtPublicationSchema.parse({
    id: row.source_hash,
    tenantId: auth.tenant.id,
    caseId,
    source: "DJEN",
    sourceHash: row.source_hash,
    environment: row.source_environment,
    tribunalCode: row.tribunal_code,
    communicationType: row.communication_type,
    availableOn: row.available_on,
    ...(row.details_json ? { details: JSON.parse(row.details_json) } : {}),
    certificateUrl: djenCertificateUrl(row.source_hash, row.source_environment),
    firstSeenAt: row.first_seen_at,
    lastSeenAt: row.last_seen_at,
    deadlineMention: row.mentioned_deadline_start_on ? {
      startOn: row.mentioned_deadline_start_on,
      earlyReadingQualification: row.mentioned_deadline_early_read === 1,
    } : null,
    deadlineSourceInactive: row.deadline_source_inactive === 1,
    agendaDeadline: row.deadline_task_id ? {
      id: row.deadline_task_id, title: row.deadline_title, baseOn: row.deadline_base_on,
      dueOn: row.deadline_due_on, confirmedAt: row.deadline_confirmed_at,
      updatedAt: row.deadline_updated_at, status: row.deadline_status,
    } : null,
    review: {
      status: row.review_status ?? "pending",
      reviewedAt: row.reviewed_at,
      updatedAt: row.review_updated_at,
    },
  }));
  const sync = CourtPublicationSyncSchema.parse(syncRow ? {
    status: syncRow.status,
    environment: syncRow.source_environment,
    checkedAt: syncRow.checked_at,
    returnedCount: syncRow.returned_count,
    warningCode: syncRow.warning_code,
  } : {
    status: "not_checked",
    environment,
    checkedAt: null,
    returnedCount: 0,
    warningCode: null,
  });
  return jsonResponse(CourtPublicationsResponseSchema.parse({
    providerEnabled: djenProviderEnabled(env),
    sourceUrl: "https://comunica.pje.jus.br/",
    sync,
    items,
    hasMoreSaved,
    nextCursor,
  }), 200);
}

async function saveCourtPublicationDeadline(
  request: Request, env: Bindings, auth: TenantSession, caseId: string, sourceHash: string,
): Promise<Response> {
  const parsed = CourtPublicationDeadlineSaveSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  const { title, baseOn, dueOn, expectedUpdatedAt } = parsed.data;
  const tenantId = auth.tenant.id;
  const userId = auth.user.id;
  const now = new Date(Math.max(Date.now(), expectedUpdatedAt ? Date.parse(expectedUpdatedAt) + 1 : 0)).toISOString();
  const activePublication = `SELECT 1 FROM court_publications p
    JOIN court_cases c ON c.tenant_id = p.tenant_id AND c.case_id = p.case_id
    WHERE p.tenant_id = ?1 AND p.case_id = ?2 AND p.source_hash = ?3 AND p.source_environment = 'production'
      AND p.deadline_source_inactive = 0 AND c.status = 'active' AND c.deleted_at IS NULL`;
  const key = [tenantId, caseId, sourceHash];
  const fields = [title, baseOn, dueOn, now, userId];
  const lookup = env.DB.prepare(`SELECT * FROM tasks WHERE tenant_id = ?1 AND deadline_case_id = ?2
    AND deadline_publication_hash = ?3 AND deleted_at IS NULL`).bind(...key);
  const write = expectedUpdatedAt === null
    ? env.DB.prepare(`INSERT INTO tasks (tenant_id, task_id, matter_id, title, status, scheduled_on,
        created_at, updated_at, created_by_user_id, updated_by_user_id, deadline_case_id, deadline_publication_hash,
        deadline_base_on, deadline_confirmed_at, deadline_confirmed_by_user_id)
      SELECT ?1, ?9, c.matter_id, ?4, 'todo', ?6, ?7, ?7, ?8, ?8, ?2, ?3, ?5, ?7, ?8
      FROM court_cases c WHERE c.tenant_id = ?1 AND c.case_id = ?2 AND EXISTS (${activePublication})
        AND NOT EXISTS (SELECT 1 FROM tasks WHERE tenant_id = ?1 AND deadline_case_id = ?2
          AND deadline_publication_hash = ?3 AND deleted_at IS NULL)
      `).bind(...key, ...fields, crypto.randomUUID())
    : env.DB.prepare(`UPDATE tasks SET title = ?4, deadline_base_on = ?5, scheduled_on = ?6, updated_at = ?7,
        updated_by_user_id = ?8, deadline_confirmed_at = ?7, deadline_confirmed_by_user_id = ?8
      WHERE tenant_id = ?1 AND deadline_case_id = ?2 AND deadline_publication_hash = ?3
        AND updated_at = ?9 AND deleted_at IS NULL AND status IN ('todo', 'in_progress')
        AND EXISTS (${activePublication}) `).bind(...key, ...fields, expectedUpdatedAt);
  const audit = env.DB.prepare(`INSERT INTO audit_events (tenant_id, event_id, actor_user_id, entity_type,
      entity_id, action, created_at, request_id, metadata)
    SELECT ?1, ?4, ?5, 'task', task_id, ?6, ?7, ?8, ?9 FROM tasks
    WHERE tenant_id = ?1 AND deadline_case_id = ?2 AND deadline_publication_hash = ?3
      AND updated_at = ?7 AND deleted_at IS NULL AND changes() = 1`)
    .bind(...key, crypto.randomUUID(), userId, expectedUpdatedAt === null ? "created" : "updated",
      now, request.headers.get("CF-Ray") ?? crypto.randomUUID(), JSON.stringify({ source: "DJEN", baseOn, dueOn }));
  const reply = (row: Record<string, unknown>, status: number) => jsonResponse({
    deadline: CourtPublicationDeadlineSchema.parse({
      id: row.task_id, title: row.title, baseOn: row.deadline_base_on, dueOn: row.scheduled_on,
      confirmedAt: row.deadline_confirmed_at, updatedAt: row.updated_at, status: row.status,
    }),
    task: mapRow("task", row),
  }, status);
  try {
    const [result, audited, read] = await env.DB.batch<Record<string, unknown>>([write, audit, lookup]);
    const current = read?.results[0];
    if (result?.meta.changes === 1) return audited?.meta.changes === 1 && current
      ? reply(current, expectedUpdatedAt === null ? 201 : 200) : jsonResponse({ error: "write_failed" }, 500);

    if (!(await env.DB.prepare(activePublication).bind(...key).first())) {
      return jsonResponse({ error: "deadline_publication_unavailable" }, 404);
    }
    // An exact retry after a lost response is safe, including when another tab submitted it first.
    if (current && current.title === title && current.deadline_base_on === baseOn && current.scheduled_on === dueOn
      && current.deadline_confirmed_by_user_id === userId && ["todo", "in_progress"].includes(String(current.status))) {
      return reply(current, 200);
    }
    return jsonResponse({ error: "deadline_conflict" }, 409);
  } catch {
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

async function updateCourtPublicationReview(
  request: Request,
  env: Bindings,
  auth: TenantSession,
  caseId: string,
  sourceHash: string,
): Promise<Response> {
  const parsed = CourtPublicationReviewChangeSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  const caseAndPublication = await env.DB.prepare(`SELECT c.status AS case_status FROM court_cases c
      JOIN court_publications p ON p.tenant_id = c.tenant_id AND p.case_id = c.case_id
      WHERE c.tenant_id = ?1 AND c.case_id = ?2 AND p.source_hash = ?3 AND c.deleted_at IS NULL`)
    .bind(auth.tenant.id, caseId, sourceHash).first<{ case_status: "active" | "archived" }>();
  if (!caseAndPublication) return jsonResponse({ error: "not_found" }, 404);
  if (caseAndPublication.case_status !== "active") return jsonResponse({ error: "court_case_archived" }, 409);

  const previousUpdatedAt = parsed.data.expectedUpdatedAt;
  const now = new Date(Math.max(Date.now(), previousUpdatedAt ? Date.parse(previousUpdatedAt) + 1 : 0)).toISOString();
  const reviewed = parsed.data.status === "reviewed";
  const action = reviewed ? "reviewed" : "reopened";
  const write = previousUpdatedAt === null
    ? env.DB.prepare(`INSERT INTO court_publication_reviews (
        tenant_id, case_id, source_hash, status, reviewed_at, reviewed_by_user_id, updated_at, updated_by_user_id
      ) SELECT ?1, ?2, ?3, 'reviewed', ?4, ?5, ?4, ?5 WHERE EXISTS (
        SELECT 1 FROM court_cases c JOIN court_publications p ON p.tenant_id = c.tenant_id AND p.case_id = c.case_id
        WHERE c.tenant_id = ?1 AND c.case_id = ?2 AND p.source_hash = ?3 AND c.status = 'active' AND c.deleted_at IS NULL
      )`).bind(auth.tenant.id, caseId, sourceHash, now, auth.user.id)
    : env.DB.prepare(`UPDATE court_publication_reviews SET status = ?1, reviewed_at = ?2, reviewed_by_user_id = ?3,
        updated_at = ?4, updated_by_user_id = ?5
      WHERE tenant_id = ?6 AND case_id = ?7 AND source_hash = ?8 AND updated_at = ?9 AND status <> ?1
        AND EXISTS (SELECT 1 FROM court_cases WHERE tenant_id = ?6 AND case_id = ?7 AND status = 'active' AND deleted_at IS NULL)`)
      .bind(parsed.data.status, reviewed ? now : null, reviewed ? auth.user.id : null, now, auth.user.id,
        auth.tenant.id, caseId, sourceHash, previousUpdatedAt);
  const audit = env.DB.prepare(`INSERT INTO court_publication_review_audit_events (
      tenant_id, event_id, case_id, source_hash, actor_user_id, action, created_at, request_id
    ) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE changes() = 1 AND EXISTS (
      SELECT 1 FROM court_publication_reviews WHERE tenant_id = ?1 AND case_id = ?3 AND source_hash = ?4 AND updated_at = ?7
    )`).bind(auth.tenant.id, crypto.randomUUID(), caseId, sourceHash, auth.user.id, action, now,
      request.headers.get("CF-Ray") ?? crypto.randomUUID());
  try {
    const results = await env.DB.batch([write, audit]);
    if ((results[0]?.meta.changes ?? 0) === 1 && (results[1]?.meta.changes ?? 0) === 1) {
      return jsonResponse({ status: parsed.data.status, reviewedAt: reviewed ? now : null, updatedAt: now }, 200);
    }
  } catch {
    // Resolve below so a stale/repeated action is reported as a conflict, not a generic database error.
  }

  const current = await env.DB.prepare(`SELECT c.status AS case_status, r.updated_at FROM court_cases c
      JOIN court_publications p ON p.tenant_id = c.tenant_id AND p.case_id = c.case_id
      LEFT JOIN court_publication_reviews r ON r.tenant_id = p.tenant_id AND r.case_id = p.case_id AND r.source_hash = p.source_hash
      WHERE c.tenant_id = ?1 AND c.case_id = ?2 AND p.source_hash = ?3 AND c.deleted_at IS NULL`)
    .bind(auth.tenant.id, caseId, sourceHash).first<{ case_status: "active" | "archived"; updated_at: string | null }>();
  if (!current) return jsonResponse({ error: "not_found" }, 404);
  if (current.case_status !== "active") return jsonResponse({ error: "court_case_archived" }, 409);
  return jsonResponse({ error: "conflict", currentUpdatedAt: current.updated_at }, 409);
}

async function acquireCourtProviderSlot(env: Bindings, now: string): Promise<number | null> {
  const nextAllowedAt = new Date(Date.parse(now) + 10_000).toISOString();
  const result = await env.DB.prepare(`INSERT INTO court_query_rate_limits (id, next_allowed_at)
      VALUES (1, ?1)
      ON CONFLICT (id) DO UPDATE SET next_allowed_at = excluded.next_allowed_at
      WHERE court_query_rate_limits.next_allowed_at <= ?2`)
    .bind(nextAllowedAt, now).run();
  if ((result.meta.changes ?? 0) === 1) return null;
  const row = await env.DB.prepare("SELECT next_allowed_at FROM court_query_rate_limits WHERE id = 1").first<{ next_allowed_at: string }>();
  return row ? Math.max(1, Math.ceil((Date.parse(row.next_allowed_at) - Date.parse(now)) / 1000)) : 10;
}

async function extendCourtProviderPause(env: Bindings, retryAfterSeconds: number): Promise<void> {
  const nextAllowedAt = new Date(Date.now() + Math.max(10, retryAfterSeconds) * 1000).toISOString();
  await env.DB.prepare("UPDATE court_query_rate_limits SET next_allowed_at = ?1 WHERE id = 1 AND next_allowed_at < ?1")
    .bind(nextAllowedAt).run();
}

function dataJudEnabled(env: Bindings): boolean {
  return env.DATAJUD_ENABLED === "true" && Boolean(env.DATAJUD_PUBLIC_API_KEY);
}

async function readCourtMovements(env: Bindings, auth: TenantSession, caseId: string, limit = 200): Promise<Response> {
  const courtCase = await env.DB.prepare("SELECT case_number FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND deleted_at IS NULL")
    .bind(auth.tenant.id, caseId).first<{ case_number: string | null }>();
  if (!courtCase) return jsonResponse({ error: "not_found" }, 404);
  const [rows, syncRow] = await Promise.all([
    env.DB.prepare(`SELECT source_hash, movement_code, movement_name, source_date, grade, first_seen_at, last_seen_at
      FROM court_movements WHERE tenant_id = ?1 AND case_id = ?2
      ORDER BY source_date DESC, source_hash DESC LIMIT ?3`)
      .bind(auth.tenant.id, caseId, limit + 1).all<CourtMovementRow>(),
    env.DB.prepare(`SELECT status, tribunal_code, checked_at, source_updated_at, returned_count, warning_code
      FROM court_movement_syncs WHERE tenant_id = ?1 AND case_id = ?2`)
      .bind(auth.tenant.id, caseId).first<CourtMovementSyncRow>(),
  ]);
  const digits = courtCase.case_number?.replace(/\D/g, "") ?? "";
  const tribunalLabel = ({ "816": "TJPR", "821": "TJRS", "824": "TJSC", "404": "TRF4" } as Record<string, string>)[digits.slice(13, 16)] ?? null;
  return jsonResponse(CourtMovementsResponseSchema.parse({
    providerEnabled: dataJudEnabled(env),
    tribunalCode: syncRow?.tribunal_code ?? (digits.length === 20 ? tribunalLabel : null),
    sourceUrl: "https://datajud-wiki.cnj.jus.br/api-publica/",
    sync: syncRow ? {
      status: syncRow.status,
      checkedAt: syncRow.checked_at,
      sourceUpdatedAt: syncRow.source_updated_at,
      returnedCount: syncRow.returned_count,
      warningCode: syncRow.warning_code,
    } : { status: "not_checked", checkedAt: null, sourceUpdatedAt: null, returnedCount: 0, warningCode: null },
    items: rows.results.slice(0, limit).map((row) => CourtMovementSchema.parse({
      source: "DataJud/CNJ",
      sourceHash: row.source_hash,
      code: row.movement_code,
      name: row.movement_name,
      sourceDate: row.source_date,
      grade: row.grade,
      firstSeenAt: row.first_seen_at,
      lastSeenAt: row.last_seen_at,
    })),
    hasMore: rows.results.length > limit,
  }), 200);
}

async function writeCourtMovementSync(
  env: Bindings,
  tenantId: string,
  caseId: string,
  actorUserId: string,
  expectedCaseNumber: string,
  status: CourtMovementSyncRow["status"],
  tribunalCode: string | null,
  checkedAt: string | null,
  sourceUpdatedAt: string | null,
  warningCode: CourtMovementSyncRow["warning_code"],
  movements: Awaited<ReturnType<typeof fetchDataJudMovements>>["items"] = [],
  requestId = crypto.randomUUID(),
): Promise<"saved" | "case_changed" | "failed"> {
  const latestMovements = [...movements].sort((left, right) => Date.parse(right.sourceDate) - Date.parse(left.sourceDate)).slice(0, 100);
  const statements = latestMovements.map((movement) => env.DB.prepare(`INSERT INTO court_movements (
        tenant_id, case_id, source_hash, source, movement_code, movement_name, source_date, grade, first_seen_at, last_seen_at
      ) SELECT ?1, ?2, ?3, 'DataJud/CNJ', ?4, ?5, ?6, ?7, ?8, ?8
      WHERE EXISTS (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND case_number = ?9 AND status = 'active' AND deleted_at IS NULL)
      ON CONFLICT (tenant_id, case_id, source_hash) DO UPDATE SET last_seen_at = excluded.last_seen_at`)
    .bind(tenantId, caseId, movement.sourceHash, movement.code, movement.name, movement.sourceDate, movement.grade, checkedAt, expectedCaseNumber));
  statements.push(env.DB.prepare(`INSERT INTO court_movement_syncs (
        tenant_id, case_id, status, tribunal_code, checked_at, source_updated_at, returned_count, warning_code, checked_by_user_id
      ) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
      WHERE EXISTS (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND case_number = ?10 AND status = 'active' AND deleted_at IS NULL)
      ON CONFLICT (tenant_id, case_id) DO UPDATE SET status = excluded.status, tribunal_code = excluded.tribunal_code,
        checked_at = excluded.checked_at, source_updated_at = excluded.source_updated_at, returned_count = excluded.returned_count,
        warning_code = excluded.warning_code, checked_by_user_id = excluded.checked_by_user_id`)
    .bind(tenantId, caseId, status, tribunalCode, checkedAt, sourceUpdatedAt, latestMovements.length, warningCode, actorUserId, expectedCaseNumber));
  statements.push(env.DB.prepare(`INSERT INTO court_movement_sync_audit_events (
        tenant_id, event_id, case_id, actor_user_id, status, returned_count, created_at, request_id
      ) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE changes() = 1`)
    .bind(tenantId, crypto.randomUUID(), caseId, actorUserId, status, latestMovements.length, new Date().toISOString(), requestId));
  try {
    const result = await env.DB.batch(statements);
    if ((result.at(-2)?.meta.changes ?? 0) === 1 && (result.at(-1)?.meta.changes ?? 0) === 1) return "saved";
    const current = await env.DB.prepare("SELECT case_number, status FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND deleted_at IS NULL")
      .bind(tenantId, caseId).first<{ case_number: string | null; status: string }>();
    return !current || current.status !== "active" || current.case_number !== expectedCaseNumber ? "case_changed" : "failed";
  } catch { return "failed"; }
}

async function syncCourtMovements(
  request: Request | undefined,
  env: Bindings,
  tenantId: string,
  actorUserId: string,
  caseId: string,
  scheduled = false,
): Promise<{ status: CourtMovementSyncRow["status"] } | "case_changed" | "failed" | "deferred"> {
  const courtCase = await env.DB.prepare(`SELECT case_number FROM court_cases
    WHERE tenant_id = ?1 AND case_id = ?2 AND status = 'active' AND deleted_at IS NULL`)
    .bind(tenantId, caseId).first<{ case_number: string | null }>();
  if (!courtCase) return "case_changed";
  let checkedAt: string | null = null;
  const processNumber = courtCase.case_number ?? "";
  const digits = processNumber.replace(/\D/g, "");
  let status: CourtMovementSyncRow["status"] = "source_error";
  let warningCode: CourtMovementSyncRow["warning_code"] = "source_unavailable";
  let tribunalCode = digits.length === 20 ? digits.slice(13, 16) : null;
  let sourceUpdatedAt: string | null = null;
  let movements: Awaited<ReturnType<typeof fetchDataJudMovements>>["items"] = [];

  if (!processNumber || !isValidCnjCaseNumber(processNumber)) {
    status = "process_number_required";
    warningCode = "process_number_required";
  } else if (!dataJudEnabled(env)) {
    status = "provider_disabled";
    warningCode = null;
  } else {
    const retryAfterSeconds = await acquireCourtProviderSlot(env, new Date().toISOString());
    if (retryAfterSeconds !== null) {
      if (scheduled) return "deferred";
      status = "rate_limited";
      warningCode = "rate_limited";
    } else {
      checkedAt = new Date().toISOString();
      try {
        const result = await monitorCourtJob(env.DB, tenantId, {
          job: "datajud_movements", trigger: scheduled ? "automatic" : "manual", environment: "production", method: "POST",
        }, fetch, (fetcher) => fetchDataJudMovements(processNumber, env.DATAJUD_PUBLIC_API_KEY!, courtQueryUserAgent(request), fetcher),
        (response) => ({ accepted: response.items.length, sample: response.items.slice(0, 5)
          .map((item) => courtJobSample(response.tribunalCode, item.sourceDate, item.code)) }));
        tribunalCode = result.tribunalCode;
        sourceUpdatedAt = result.sourceUpdatedAt;
        movements = result.items;
        status = movements.length ? "items_returned" : "empty_unconfirmed";
        warningCode = movements.length ? "coverage_unverified" : "empty_unconfirmed";
      } catch (error) {
        const providerError = error instanceof DataJudProviderError ? error : new DataJudProviderError("source_unavailable");
        if (providerError.code === "rate_limited") {
          const waitSeconds = Math.max(10, providerError.retryAfterSeconds ?? 60);
          await extendCourtProviderPause(env, waitSeconds);
          status = "rate_limited";
          warningCode = "rate_limited";
        } else if (providerError.code === "unsupported_tribunal") {
          checkedAt = null;
          status = "unsupported_tribunal";
          warningCode = "unsupported_tribunal";
        } else {
          status = "source_error";
          warningCode = providerError.code === "invalid_response" ? "invalid_response" : "source_unavailable";
        }
      }
    }
  }

  const saved = await writeCourtMovementSync(env, tenantId, caseId, actorUserId, processNumber, status, tribunalCode,
    checkedAt, sourceUpdatedAt, warningCode, movements, request?.headers.get("CF-Ray") ?? crypto.randomUUID());
  return saved === "saved" ? { status } : saved;
}

async function courtMovements(request: Request, env: Bindings, auth: TenantSession, caseId: string): Promise<Response> {
  if (request.method === "GET") return readCourtMovements(env, auth, caseId);
  if (request.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, POST, OPTIONS" });
  if (auth.tenant.role !== "owner") return jsonResponse({ error: "forbidden" }, 403);
  const current = await env.DB.prepare("SELECT status FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND deleted_at IS NULL")
    .bind(auth.tenant.id, caseId).first<{ status: "active" | "archived" }>();
  if (!current) return jsonResponse({ error: "not_found" }, 404);
  if (current.status !== "active") return jsonResponse({ error: "court_case_archived" }, 409);
  const result = await syncCourtMovements(request, env, auth.tenant.id, auth.user.id, caseId);
  if (result === "case_changed") return jsonResponse({ error: "court_case_changed_during_query" }, 409);
  if (typeof result === "string") return jsonResponse({ error: "write_failed" }, 500);
  return readCourtMovements(env, auth, caseId);
}

type CourtJobCandidate = { tenant_id: string; case_id: string; case_number: string; owner_user_id: string; job: ScheduledCourtJob };
type ScheduledOutcome = z.infer<typeof CourtPollingOutcomeSchema> | null;

const courtJobAdapters: Record<ScheduledCourtJob, {
  available: (env: Bindings) => boolean;
  run: (env: Bindings, candidate: CourtJobCandidate) => Promise<ScheduledOutcome>;
}> = {
  datajud_movements: {
    available: dataJudEnabled,
    async run(env, candidate) {
      const result = await syncCourtMovements(undefined, env, candidate.tenant_id, candidate.owner_user_id, candidate.case_id, true);
      if (result === "deferred") return null;
      if (result === "failed") throw new Error("scheduled_court_movement_sync_failed");
      return result === "case_changed" ? "skipped" : CourtPollingOutcomeSchema.safeParse(result.status).data ?? "skipped";
    },
  },
  djen_publications: {
    available: (env) => djenEnvironment(env) === "production" && env.DJEN_TEST_FIXTURES !== "true" &&
      djenExternalProviderEnabled(env.DJEN_ENABLED, env.DJEN_SCHEMA_VERIFIED),
    async run(env, candidate) {
      const actor = { tenant: { id: candidate.tenant_id }, user: { id: candidate.owner_user_id } };
      const result = await syncCourtPublications(null, env, actor, candidate.case_id);
      if (result.status === 204) return null;
      if (result.status === 429) return "rate_limited";
      if (result.status === 200) return CourtPollingOutcomeSchema.parse((await result.json<{ status: string }>()).status);
      return result.status < 500 ? "skipped" : "source_error";
    },
  },
};

async function runScheduledCourtPolling(env: Bindings): Promise<void> {
  if (!courtSchedulerAvailable(env)) return;
  const availableJobs = ScheduledCourtJobKeySchema.options.filter((job) => courtJobAdapters[job].available(env));
  if (!availableJobs.length) return;
  const now = new Date();
  const dueBefore = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const clocks = CourtPollingZones.map((zone) => {
    const { time, mask } = localPollingClock(now, zone);
    return { zone, time, mask };
  });
  const selected = await env.DB.prepare(`WITH clocks AS (
      SELECT json_extract(value, '$.zone') AS zone, json_extract(value, '$.time') AS time,
        json_extract(value, '$.mask') AS mask FROM json_each(?1)
    ), candidates AS (
    SELECT c.tenant_id, c.case_id, c.case_number, p.job, p.last_run_at, m.user_id AS owner_user_id,
      CASE p.job WHEN 'datajud_movements' THEN movement.checked_at ELSE publication.checked_at END AS checked_at,
      replace(replace(replace(replace(replace(c.case_number, '.', ''), '-', ''), '/', ''), ' ', ''), '\t', '') AS digits
    FROM court_job_schedules p
    JOIN clocks q ON q.zone = p.time_zone AND (p.weekdays_mask & q.mask) != 0 AND p.start_time <= q.time
    JOIN court_cases c ON c.tenant_id = p.tenant_id
    JOIN tenant_memberships m ON m.tenant_id = p.tenant_id AND m.role = 'owner'
    LEFT JOIN court_movement_syncs movement ON p.job = 'datajud_movements' AND movement.tenant_id = c.tenant_id AND movement.case_id = c.case_id
    LEFT JOIN court_publication_syncs publication ON p.job = 'djen_publications' AND publication.tenant_id = c.tenant_id
      AND publication.case_id = c.case_id AND publication.source_environment = 'production'
    WHERE p.enabled = 1 AND c.status = 'active' AND c.deleted_at IS NULL
      AND c.case_number IS NOT NULL AND p.job IN (SELECT value FROM json_each(?4))
    )
    SELECT tenant_id, case_id, case_number, owner_user_id, job FROM candidates
    WHERE (checked_at IS NULL OR checked_at <= ?2) AND length(digits) = 20 AND digits NOT GLOB '*[^0-9]*'
      AND (job <> 'datajud_movements' OR substr(digits, 14, 3) IN (SELECT value FROM json_each(?3)))
    ORDER BY last_run_at ASC, checked_at ASC, tenant_id ASC, case_id ASC LIMIT 16`)
    .bind(JSON.stringify(clocks), dueBefore, JSON.stringify(dataJudTribunalCodes), JSON.stringify(availableJobs))
    .all<CourtJobCandidate>();
  const candidate = selected.results.find((row) => isValidCnjCaseNumber(row.case_number));
  if (!candidate) return;
  let outcome: z.infer<typeof CourtPollingOutcomeSchema> | null = "source_error";
  try {
    outcome = await courtJobAdapters[candidate.job].run(env, candidate);
  } finally {
    if (outcome) {
      await env.DB.prepare(`UPDATE court_job_schedules SET last_run_at = ?1, last_outcome = ?2
        WHERE tenant_id = ?3 AND job = ?4 AND (last_run_at IS NULL OR last_run_at <= ?1)`)
        .bind(now.toISOString(), outcome, candidate.tenant_id, candidate.job).run();
    }
  }
}

async function lookupDjenRecipients(request: Request, env: Bindings): Promise<Response> {
  const environment = djenEnvironment(env);
  if (!environment || !djenExternalProviderEnabled(env.DJEN_ENABLED, env.DJEN_SCHEMA_VERIFIED) || env.DJEN_TEST_FIXTURES === "true") {
    return jsonResponse({ error: "djen_disabled" }, 503);
  }
  const parsed = DjenRecipientLookupSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "process_number_required" }, 422);
  const throttled = (seconds: number) => jsonResponse(
    { error: "djen_rate_limited", retryAfterSeconds: seconds }, 429, { "Retry-After": String(seconds) },
  );
  const blockedFor = await acquireCourtProviderSlot(env, new Date().toISOString());
  if (blockedFor !== null) return throttled(blockedFor);
  try {
    const { caseNumber, page } = parsed.data;
    const result = await fetchDjenRecipients(caseNumber, page, environment, courtQueryUserAgent(request));
    if (result.remainingRequests === 0) await extendCourtProviderPause(env, 60);
    return jsonResponse(DjenRecipientLookupResponseSchema.parse({ recipients: result.recipients, hasMore: result.hasMore }), 200);
  } catch (error) {
    if (error instanceof DjenProviderError && error.code === "rate_limited") {
      const wait = Math.max(10, error.retryAfterSeconds ?? 60);
      await extendCourtProviderPause(env, wait);
      return throttled(wait);
    }
    return jsonResponse({ error: error instanceof DjenProviderError ? `djen_${error.code}` : "djen_source_unavailable" }, 502);
  }
}

async function searchDjenCasesByOab(request: Request, env: Bindings, auth: TenantSession): Promise<Response> {
  const localFixture = env.DJEN_TEST_FIXTURES === "true";
  const gate = djenGate({
    enabled: env.DJEN_ENABLED,
    schemaVerified: env.DJEN_SCHEMA_VERIFIED,
    testFixtures: env.DJEN_TEST_FIXTURES,
    requestHostname: new URL(request.url).hostname,
  });
  if (gate !== "ready" || (!localFixture && env.DJEN_OAB_ENABLED !== "true")) {
    return jsonResponse({ error: "djen_discovery_disabled" }, 503);
  }
  const environment = djenEnvironment(env);
  if (!environment) return jsonResponse({ error: "djen_configuration_invalid" }, 503);
  const parsed = DjenDiscoveryRequestSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "djen_discovery_invalid_query" }, 422);
  const query = parsed.data;
  const blockedFor = await acquireCourtProviderSlot(env, new Date().toISOString());
  const throttled = (seconds: number) => jsonResponse(
    { error: "djen_rate_limited", retryAfterSeconds: seconds }, 429, { "Retry-After": String(seconds) },
  );
  if (blockedFor !== null) return throttled(blockedFor);

  let result: Awaited<ReturnType<typeof discoverDjenCases>>;
  try {
    const fixture: typeof fetch | undefined = localFixture ? async () => {
      const syntheticCaseNumber = (offset = 0) => {
        const sequence = String(Math.max(0, Number(query.oabNumber) - offset)).padStart(7, "0").slice(-7);
        const suffix = "20998160000";
        let remainder = 0;
        for (const digit of `${sequence}${suffix}00`) remainder = (remainder * 10 + Number(digit)) % 97;
        return `${sequence}${String(98 - remainder).padStart(2, "0")}${suffix}`;
      };
      const publication = {
        numero_processo: syntheticCaseNumber(),
        siglaTribunal: "TJPR",
        data_disponibilizacao: query.endDate,
        ativo: true,
        destinatarios: [{ nome: "Pessoa fictícia" }],
        destinatarioadvogados: [{ advogado: { numero_oab: query.oabNumber, uf_oab: query.oabState } }],
      };
      const items = query.page === 1
        ? [...Array.from({ length: 3 }, () => publication), { ...publication, numero_processo: syntheticCaseNumber(1) }, { ...publication, destinatarios: [{ nome: "SIGILO" }] }]
        : query.page === 2 ? [{ ...publication, numero_processo: syntheticCaseNumber(2) }] : [];
      return Response.json({ status: "success", count: 6, items });
    } : undefined;
    result = await monitorCourtJob(env.DB, auth.tenant.id, {
      job: "djen_oab", trigger: "manual", environment: localFixture ? "fixture" : environment, method: "GET",
    }, fixture ?? fetch, (fetcher) => discoverDjenCases(query, environment, fetcher, courtQueryUserAgent(request)),
    (response) => ({
      received: response.returnedCount, accepted: response.items.length, omitted: response.omittedCount, reportedTotal: response.sourceCount,
      sample: response.items.slice(0, 5).map((item) => courtJobSample(item.tribunalCode, item.availableOn)),
    }));
  } catch (error) {
    const failure = error instanceof DjenProviderError ? error : new DjenProviderError("source_unavailable");
    if (failure.code === "rate_limited") {
      const wait = Math.max(10, failure.retryAfterSeconds ?? 60);
      await extendCourtProviderPause(env, wait);
      return throttled(wait);
    }
    return jsonResponse({ error: `djen_${failure.code}` }, 502);
  }

  if (result.remainingRequests === 0) await extendCourtProviderPause(env, 60);
  const numbers = result.items.flatMap(({ caseNumber }) => [caseNumber, formatCnjCaseNumber(caseNumber)]);
  const registered = new Map<string, { id: string; status: string }>();
  if (numbers.length) {
    const placeholders = numbers.map(() => "?").join(", ");
    const rows = await env.DB.prepare(`SELECT case_id, case_number, status FROM court_cases
      WHERE tenant_id = ? AND deleted_at IS NULL AND case_number IN (${placeholders})`)
      .bind(auth.tenant.id, ...numbers).all<{ case_id: string; case_number: string; status: string }>();
    for (const row of rows.results) registered.set(row.case_number.replace(/\D/g, ""), { id: row.case_id, status: row.status });
  }

  const checkedAt = new Date().toISOString();
  const upserts = result.items.map((item) => env.DB.prepare(`INSERT INTO court_case_discoveries (
      tenant_id, discovery_id, case_number, tribunal_code, available_on, status, first_seen_at, last_seen_at, updated_at, created_by_user_id, updated_by_user_id
    ) VALUES (?1, ?2, ?3, ?4, ?5, 'pending', ?6, ?6, ?6, ?7, ?7)
    ON CONFLICT (tenant_id, case_number) DO UPDATE SET tribunal_code = excluded.tribunal_code,
      available_on = MAX(court_case_discoveries.available_on, excluded.available_on),
      last_seen_at = excluded.last_seen_at, updated_at = excluded.updated_at, updated_by_user_id = excluded.updated_by_user_id`)
    .bind(auth.tenant.id, crypto.randomUUID(), item.caseNumber, item.tribunalCode, item.availableOn, checkedAt, auth.user.id));
  try {
    if (upserts.length) await env.DB.batch(upserts);
  } catch {
    return jsonResponse({ error: "djen_triage_unavailable" }, 503);
  }
  const discoveryNumbers = result.items.map(({ caseNumber }) => caseNumber);
  const discoveries = new Map<string, { discovery_id: string; status: string; linked_case_id: string | null; updated_at: string }>();
  if (discoveryNumbers.length) {
    const placeholders = discoveryNumbers.map(() => "?").join(", ");
    const rows = await env.DB.prepare(`SELECT discovery_id, case_number, status, linked_case_id, updated_at
      FROM court_case_discoveries WHERE tenant_id = ? AND case_number IN (${placeholders})`)
      .bind(auth.tenant.id, ...discoveryNumbers).all<{ discovery_id: string; case_number: string; status: string; linked_case_id: string | null; updated_at: string }>();
    for (const row of rows.results) discoveries.set(row.case_number, row);
  }

  return jsonResponse(DjenDiscoveryResponseSchema.parse({
    source: "DJEN",
    checkedAt: new Date().toISOString(),
    page: query.page,
    sourceCount: result.sourceCount,
    returnedCount: result.returnedCount,
    omittedCount: result.omittedCount,
    hasMore: result.hasMore,
    items: result.items.map((item) => {
      const discovery = discoveries.get(item.caseNumber);
      const registeredCase = registered.get(item.caseNumber);
      return {
        ...item,
        discoveryId: discovery?.discovery_id,
        discoveryStatus: discovery?.status,
        discoveryUpdatedAt: discovery?.updated_at,
        existingCaseId: registeredCase?.id ?? discovery?.linked_case_id ?? null,
        alreadyRegistered: Boolean(registeredCase || discovery?.linked_case_id),
      };
    }),
  }), 200);
}

function mapCourtCaseDiscovery(row: Record<string, unknown>) {
  return CourtCaseDiscoverySchema.parse({
    id: row.discovery_id,
    tenantId: row.tenant_id,
    caseNumber: row.case_number,
    tribunalCode: row.tribunal_code,
    availableOn: row.available_on,
    status: row.status,
    linkedCaseId: row.linked_case_id ?? null,
    registeredCaseId: row.registered_case_id ?? null,
    firstSeenAt: row.first_seen_at,
    lastSeenAt: row.last_seen_at,
    updatedAt: row.updated_at,
  });
}

async function listCourtCaseDiscoveries(request: Request, env: Bindings, auth: TenantSession): Promise<Response> {
  if (request.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, OPTIONS" });
  if ([...new URL(request.url).searchParams.keys()].length) return jsonResponse({ error: "invalid_query" }, 400);
  const rows = await env.DB.prepare(`SELECT d.*,
      (SELECT c.case_id FROM court_cases c WHERE c.tenant_id = d.tenant_id AND c.deleted_at IS NULL
        AND REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(c.case_number, ''), '.', ''), '-', ''), '/', ''), ' ', '') = d.case_number
        ORDER BY c.created_at DESC LIMIT 1) AS registered_case_id
    FROM court_case_discoveries d
    WHERE d.tenant_id = ?1 AND d.status = 'pending'
    ORDER BY d.last_seen_at DESC, d.case_number ASC LIMIT 100`)
    .bind(auth.tenant.id).all<Record<string, unknown>>();
  return jsonResponse(CourtCaseDiscoveryListResponseSchema.parse({ items: rows.results.map(mapCourtCaseDiscovery) }), 200);
}

async function dismissCourtCaseDiscovery(request: Request, env: Bindings, auth: TenantSession, discoveryId: string): Promise<Response> {
  const parsed = CourtCaseDiscoveryDismissSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  const now = new Date(Math.max(Date.now(), Date.parse(parsed.data.expectedUpdatedAt) + 1)).toISOString();
  const result = await env.DB.prepare(`UPDATE court_case_discoveries SET status = 'dismissed', updated_at = ?1, updated_by_user_id = ?2
    WHERE tenant_id = ?3 AND discovery_id = ?4 AND status = 'pending' AND updated_at = ?5`)
    .bind(now, auth.user.id, auth.tenant.id, discoveryId, parsed.data.expectedUpdatedAt).run();
  if ((result.meta.changes ?? 0) !== 1) {
    const current = await env.DB.prepare("SELECT status FROM court_case_discoveries WHERE tenant_id = ?1 AND discovery_id = ?2")
      .bind(auth.tenant.id, discoveryId).first<{ status: string }>();
    return current ? jsonResponse({ error: "conflict" }, 409) : jsonResponse({ error: "not_found" }, 404);
  }
  const row = await env.DB.prepare("SELECT * FROM court_case_discoveries WHERE tenant_id = ?1 AND discovery_id = ?2")
    .bind(auth.tenant.id, discoveryId).first<Record<string, unknown>>();
  return row ? jsonResponse({ item: mapCourtCaseDiscovery(row) }, 200) : jsonResponse({ error: "write_failed" }, 500);
}

async function resolveCourtCaseDiscovery(request: Request, env: Bindings, auth: TenantSession, discoveryId: string): Promise<Response> {
  const parsed = CourtCaseDiscoveryResolveSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  const input = parsed.data;
  if (input.assignment && auth.tenant.role !== "owner") return jsonResponse({ error: "owner_required" }, 403);
  const discovery = await env.DB.prepare(`SELECT * FROM court_case_discoveries
    WHERE tenant_id = ?1 AND discovery_id = ?2 AND status = 'pending'`)
    .bind(auth.tenant.id, discoveryId).first<Record<string, unknown>>();
  if (!discovery) return jsonResponse({ error: "not_found" }, 404);
  if (discovery.updated_at !== input.expectedUpdatedAt) return jsonResponse({ error: "conflict" }, 409);
  if (input.assignment) {
    const assignedIds = [...(input.assignment.leadUserId ? [input.assignment.leadUserId] : []), ...input.assignment.collaboratorUserIds];
    if (assignedIds.length) {
      const placeholders = assignedIds.map((_, index) => `?${index + 2}`).join(", ");
      const members = await env.DB.prepare(`SELECT COUNT(*) AS count FROM tenant_memberships
        WHERE tenant_id = ?1 AND user_id IN (${placeholders})`).bind(auth.tenant.id, ...assignedIds).first<{ count: number }>();
      if (Number(members?.count ?? 0) !== assignedIds.length) return jsonResponse({ error: "invalid_assignment_member" }, 400);
    }
  }

  const existing = await env.DB.prepare(`SELECT c.case_id, c.status, c.updated_at, c.matter_id,
      COALESCE(direct_client.client_id, matter_client.client_id) AS linked_client_id
    FROM court_cases c
    LEFT JOIN court_case_clients direct_client ON direct_client.tenant_id = c.tenant_id AND direct_client.case_id = c.case_id
    LEFT JOIN matter_clients matter_client ON matter_client.tenant_id = c.tenant_id AND matter_client.matter_id = c.matter_id
    WHERE c.tenant_id = ?1 AND c.deleted_at IS NULL
      AND REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(c.case_number, ''), '.', ''), '-', ''), '/', ''), ' ', '') = ?2
    ORDER BY c.created_at DESC LIMIT 1`)
    .bind(auth.tenant.id, discovery.case_number).first<{ case_id: string; status: string; updated_at: string; matter_id: string | null; linked_client_id: string | null }>();
  if (existing?.status === "archived") return jsonResponse({ error: "court_case_archived" }, 409);

  let selectedClientId = input.clientId ?? null;
  const selectedMatterId = input.matterId ?? null;
  const newClientId = input.newClientName ? crypto.randomUUID() : null;
  const newMatterId = input.newMatterTitle ? crypto.randomUUID() : null;
  if (input.newClientName) selectedClientId = newClientId;

  let selectedMatterClientId: string | null = null;
  if (selectedMatterId) {
    const matter = await env.DB.prepare(`SELECT mc.client_id FROM matters m
      LEFT JOIN matter_clients mc ON mc.tenant_id = m.tenant_id AND mc.matter_id = m.matter_id
      WHERE m.tenant_id = ?1 AND m.matter_id = ?2 AND m.status = 'active' AND m.deleted_at IS NULL`)
      .bind(auth.tenant.id, selectedMatterId).first<{ client_id: string | null }>();
    if (!matter) return jsonResponse({ error: "matter_not_found" }, 404);
    selectedMatterClientId = matter.client_id;
  }
  if (newMatterId) selectedMatterClientId = selectedClientId;
  if (selectedClientId && !newClientId) {
    const client = await env.DB.prepare("SELECT 1 FROM clients WHERE tenant_id = ?1 AND client_id = ?2 AND status = 'active'")
      .bind(auth.tenant.id, selectedClientId).first();
    if (!client) return jsonResponse({ error: "client_not_found" }, 404);
  }
  if (selectedClientId && selectedMatterClientId && selectedClientId !== selectedMatterClientId) {
    return jsonResponse({ error: "court_case_client_mismatch" }, 409);
  }
  const effectiveClientId = selectedClientId ?? selectedMatterClientId ?? existing?.linked_client_id ?? null;
  if (existing?.linked_client_id && effectiveClientId && existing.linked_client_id !== effectiveClientId) {
    return jsonResponse({ error: "court_case_client_mismatch" }, 409);
  }
  const existingMatterId = existing?.matter_id ?? null;
  const intendedMatterId = newMatterId ?? selectedMatterId;
  if (existingMatterId && intendedMatterId && existingMatterId !== intendedMatterId) {
    return jsonResponse({ error: "court_case_already_linked" }, 409);
  }
  if (existingMatterId && !intendedMatterId && selectedClientId && existing?.linked_client_id !== selectedClientId) {
    return jsonResponse({ error: "court_case_client_mismatch" }, 409);
  }
  const matterToLink = intendedMatterId ?? existingMatterId;
  const caseId = existing?.case_id ?? crypto.randomUUID();
  const now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [];

  if (newClientId && input.newClientName) {
    statements.push(env.DB.prepare(`INSERT INTO clients (tenant_id, client_id, display_name, email, phone, status, created_at, updated_at, created_by_user_id, updated_by_user_id)
      SELECT ?1, ?2, ?3, NULL, NULL, 'active', ?4, ?4, ?5, ?5 WHERE EXISTS
        (SELECT 1 FROM court_case_discoveries WHERE tenant_id = ?1 AND discovery_id = ?6 AND status = 'pending' AND updated_at = ?7)
        ${existing ? "AND EXISTS (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?8 AND updated_at = ?9 AND status = 'active' AND deleted_at IS NULL)" : ""}`)
      .bind(auth.tenant.id, newClientId, input.newClientName, now, auth.user.id, discoveryId, input.expectedUpdatedAt,
        ...(existing ? [existing.case_id, existing.updated_at] : [])));
    statements.push(env.DB.prepare(`INSERT INTO client_audit_events (tenant_id, event_id, client_id, actor_user_id, action, created_at, request_id, metadata)
      SELECT ?1, ?2, ?3, ?4, 'created', ?5, ?6, '{"source":"oab_triage"}' WHERE changes() = 1 AND EXISTS
        (SELECT 1 FROM clients WHERE tenant_id = ?1 AND client_id = ?3 AND created_at = ?5)`)
      .bind(auth.tenant.id, crypto.randomUUID(), newClientId, auth.user.id, now, request.headers.get("CF-Ray") ?? crypto.randomUUID()));
  }
  if (newMatterId && input.newMatterTitle && selectedClientId) {
    statements.push(env.DB.prepare(`INSERT INTO matters (tenant_id, matter_id, title, description, status, created_at, updated_at, created_by_user_id, updated_by_user_id)
      SELECT ?1, ?2, ?3, NULL, 'active', ?4, ?4, ?5, ?5 WHERE EXISTS (
        SELECT 1 FROM court_case_discoveries WHERE tenant_id = ?1 AND discovery_id = ?6 AND status = 'pending' AND updated_at = ?7)
        ${existing ? "AND EXISTS (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?8 AND updated_at = ?9 AND status = 'active' AND deleted_at IS NULL)" : ""}`)
      .bind(auth.tenant.id, newMatterId, input.newMatterTitle, now, auth.user.id, discoveryId, input.expectedUpdatedAt,
        ...(existing ? [existing.case_id, existing.updated_at] : [])));
    statements.push(env.DB.prepare(`INSERT INTO matter_clients (tenant_id, matter_id, client_id, created_at)
      SELECT ?1, ?2, ?3, ?4 WHERE changes() = 1 AND EXISTS (SELECT 1 FROM clients WHERE tenant_id = ?1 AND client_id = ?3 AND status = 'active')`)
      .bind(auth.tenant.id, newMatterId, selectedClientId, now));
    statements.push(env.DB.prepare(`INSERT INTO audit_events (tenant_id, event_id, actor_user_id, entity_type, entity_id, action, created_at, request_id, metadata)
      SELECT ?1, ?2, ?3, 'matter', ?4, 'created', ?5, ?6, '{"source":"oab_triage"}' WHERE EXISTS
        (SELECT 1 FROM matters WHERE tenant_id = ?1 AND matter_id = ?4 AND created_at = ?5)`)
      .bind(auth.tenant.id, crypto.randomUUID(), auth.user.id, newMatterId, now, request.headers.get("CF-Ray") ?? crypto.randomUUID()));
  }

  let caseUpdateIndex = -1;
  if (existing) {
    const needsCaseUpdate = matterToLink !== existingMatterId || effectiveClientId !== existing.linked_client_id || Boolean(input.assignment);
    if (needsCaseUpdate) {
      caseUpdateIndex = statements.length;
      statements.push(env.DB.prepare(`UPDATE court_cases SET matter_id = ?1, updated_at = ?2, updated_by_user_id = ?3
        WHERE tenant_id = ?4 AND case_id = ?5 AND status = 'active' AND deleted_at IS NULL AND updated_at = ?6
          AND EXISTS (SELECT 1 FROM court_case_discoveries WHERE tenant_id = ?4 AND discovery_id = ?7 AND status = 'pending' AND updated_at = ?8)`)
        .bind(matterToLink, now, auth.user.id, auth.tenant.id, caseId, existing.updated_at, discoveryId, input.expectedUpdatedAt));
    }
  } else {
    caseUpdateIndex = statements.length;
    statements.push(env.DB.prepare(`INSERT INTO court_cases (tenant_id, case_id, matter_id, court_name, jurisdiction, case_number, label, status, created_at, updated_at, created_by_user_id, updated_by_user_id)
      SELECT ?1, ?2, ?3, ?4, NULL, ?5, NULL, 'active', ?6, ?6, ?7, ?7 WHERE EXISTS
        (SELECT 1 FROM court_case_discoveries WHERE tenant_id = ?1 AND discovery_id = ?8 AND status = 'pending' AND updated_at = ?9)`)
      .bind(auth.tenant.id, caseId, matterToLink, discovery.tribunal_code, formatCnjCaseNumber(String(discovery.case_number)), now, auth.user.id, discoveryId, input.expectedUpdatedAt));
  }

  const needsExplicitClientLink = Boolean(selectedClientId && (!matterToLink || selectedMatterClientId === null));
  if (needsExplicitClientLink && effectiveClientId) {
    statements.push(env.DB.prepare(`INSERT INTO court_case_clients (tenant_id, case_id, client_id, created_at, created_by_user_id)
      SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND status = 'active' AND deleted_at IS NULL)
        AND EXISTS (SELECT 1 FROM court_case_discoveries WHERE tenant_id = ?1 AND discovery_id = ?6 AND status = 'pending' AND updated_at = ?7)
        AND (?8 IS NULL OR EXISTS (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND updated_at = ?8 AND updated_by_user_id = ?5))
      ON CONFLICT (tenant_id, case_id) DO UPDATE SET client_id = excluded.client_id, created_at = excluded.created_at, created_by_user_id = excluded.created_by_user_id`)
      .bind(auth.tenant.id, caseId, effectiveClientId, now, auth.user.id, discoveryId, input.expectedUpdatedAt, caseUpdateIndex >= 0 ? now : null));
  }

  if (input.assignment) {
    if (existing) statements.push(env.DB.prepare(`DELETE FROM court_case_assignments WHERE tenant_id = ?1 AND case_id = ?2
      AND EXISTS (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND updated_at = ?3 AND updated_by_user_id = ?4)
      AND EXISTS (SELECT 1 FROM court_case_discoveries WHERE tenant_id = ?1 AND discovery_id = ?5 AND status = 'pending' AND updated_at = ?6)`)
      .bind(auth.tenant.id, caseId, now, auth.user.id, discoveryId, input.expectedUpdatedAt));
    if (input.assignment.leadUserId) statements.push(env.DB.prepare(`INSERT INTO court_case_assignments
        (tenant_id, case_id, user_id, role, assigned_by_user_id, created_at, updated_at)
        SELECT ?1, ?2, ?3, 'lead', ?4, ?5, ?5 WHERE EXISTS
          (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND updated_at = ?5 AND updated_by_user_id = ?4)
          AND EXISTS (SELECT 1 FROM court_case_discoveries WHERE tenant_id = ?1 AND discovery_id = ?6 AND status = 'pending' AND updated_at = ?7)
          AND EXISTS (SELECT 1 FROM tenant_memberships WHERE tenant_id = ?1 AND user_id = ?3)`)
      .bind(auth.tenant.id, caseId, input.assignment.leadUserId, auth.user.id, now, discoveryId, input.expectedUpdatedAt));
    for (const userId of input.assignment.collaboratorUserIds) statements.push(env.DB.prepare(`INSERT INTO court_case_assignments
        (tenant_id, case_id, user_id, role, assigned_by_user_id, created_at, updated_at)
        SELECT ?1, ?2, ?3, 'collaborator', ?4, ?5, ?5 WHERE EXISTS
          (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND updated_at = ?5 AND updated_by_user_id = ?4)
          AND EXISTS (SELECT 1 FROM court_case_discoveries WHERE tenant_id = ?1 AND discovery_id = ?6 AND status = 'pending' AND updated_at = ?7)
          AND EXISTS (SELECT 1 FROM tenant_memberships WHERE tenant_id = ?1 AND user_id = ?3)`)
      .bind(auth.tenant.id, caseId, userId, auth.user.id, now, discoveryId, input.expectedUpdatedAt));
    statements.push(env.DB.prepare(`INSERT INTO court_case_assignment_audit_events
        (tenant_id, event_id, case_id, actor_user_id, action, created_at, request_id, metadata)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE EXISTS
          (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?3 AND updated_at = ?6 AND updated_by_user_id = ?4)`)
      .bind(auth.tenant.id, crypto.randomUUID(), caseId, auth.user.id, existing ? "replaced" : "created", now,
        request.headers.get("CF-Ray") ?? crypto.randomUUID(), JSON.stringify({
          leadCount: Number(Boolean(input.assignment.leadUserId)), collaboratorCount: input.assignment.collaboratorUserIds.length,
          leadUserId: input.assignment.leadUserId, collaboratorUserIds: input.assignment.collaboratorUserIds,
        })));
  }

  if (caseUpdateIndex >= 0) {
    const action = existing ? "updated" : "created";
    statements.push(env.DB.prepare(`INSERT INTO audit_events (tenant_id, event_id, actor_user_id, entity_type, entity_id, action, created_at, request_id, metadata)
      SELECT ?1, ?2, ?3, 'court_case', ?4, '${action}', ?5, ?6, ?7 WHERE EXISTS
        (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?4 AND updated_at = ?5 AND updated_by_user_id = ?3 AND deleted_at IS NULL)`)
      .bind(auth.tenant.id, crypto.randomUUID(), auth.user.id, caseId, now, request.headers.get("CF-Ray") ?? crypto.randomUUID(), JSON.stringify({ source: "oab_triage", clientLinked: Boolean(effectiveClientId), matterLinked: Boolean(matterToLink) })));
  }

  const candidateCaseVersionGuard = caseUpdateIndex >= 0
    ? "AND EXISTS (SELECT 1 FROM court_cases WHERE tenant_id = ?4 AND case_id = ?1 AND status = 'active' AND deleted_at IS NULL AND updated_at = ?7 AND updated_by_user_id = ?3)"
    : "AND EXISTS (SELECT 1 FROM court_cases WHERE tenant_id = ?4 AND case_id = ?1 AND status = 'active' AND deleted_at IS NULL)";
  const candidateUpdateIndex = statements.length;
  statements.push(env.DB.prepare(`UPDATE court_case_discoveries SET status = 'linked', linked_case_id = ?1, updated_at = ?2, updated_by_user_id = ?3
    WHERE tenant_id = ?4 AND discovery_id = ?5 AND status = 'pending' AND updated_at = ?6
      ${candidateCaseVersionGuard}`)
    .bind(...(caseUpdateIndex >= 0
      ? [caseId, now, auth.user.id, auth.tenant.id, discoveryId, input.expectedUpdatedAt, now]
      : [caseId, now, auth.user.id, auth.tenant.id, discoveryId, input.expectedUpdatedAt])));
  try {
    const results = await env.DB.batch(statements);
    if ((results[candidateUpdateIndex]?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "conflict" }, 409);
    if (caseUpdateIndex >= 0 && (results[caseUpdateIndex]?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "conflict" }, 409);
  } catch (error) {
    if (error instanceof Error && error.message.includes("court_case_client_mismatch")) return jsonResponse({ error: "court_case_client_mismatch" }, 409);
    if (error instanceof Error && error.message.includes("FOREIGN KEY")) return jsonResponse({ error: "not_found" }, 404);
    return jsonResponse({ error: "write_failed" }, 500);
  }

  const [discoveryRow, caseRow] = await Promise.all([
    env.DB.prepare(`SELECT d.*, c.case_id AS registered_case_id FROM court_case_discoveries d
      LEFT JOIN court_cases c ON c.tenant_id = d.tenant_id AND c.deleted_at IS NULL
        AND REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(c.case_number, ''), '.', ''), '-', ''), '/', ''), ' ', '') = d.case_number
      WHERE d.tenant_id = ?1 AND d.discovery_id = ?2`).bind(auth.tenant.id, discoveryId).first<Record<string, unknown>>(),
    courtCaseRow(env, auth.tenant.id, caseId, auth.user.id),
  ]);
  if (!discoveryRow || !caseRow) return jsonResponse({ error: "write_failed" }, 500);
  const resolvedClientId = effectiveClientId ?? (caseRow.linked_client_id as string | null) ?? null;
  const clientRow = resolvedClientId
    ? await env.DB.prepare("SELECT * FROM clients WHERE tenant_id = ?1 AND client_id = ?2").bind(auth.tenant.id, resolvedClientId).first<Record<string, unknown>>()
    : null;
  const matterRow = (caseRow.matter_id as string | null)
    ? await env.DB.prepare(`SELECT m.*, c.client_id AS linked_client_id, c.display_name AS linked_client_display_name, c.status AS linked_client_status
        FROM matters m LEFT JOIN matter_clients mc ON mc.tenant_id = m.tenant_id AND mc.matter_id = m.matter_id
        LEFT JOIN clients c ON c.tenant_id = mc.tenant_id AND c.client_id = mc.client_id
        WHERE m.tenant_id = ?1 AND m.matter_id = ?2`)
      .bind(auth.tenant.id, caseRow.matter_id as string).first<Record<string, unknown>>()
    : null;
  return jsonResponse(CourtCaseDiscoveryResolveResponseSchema.parse({
    discovery: mapCourtCaseDiscovery(discoveryRow),
    courtCase: mapRow("court_case", caseRow),
    client: clientRow ? clientFromRow(clientRow) : null,
    matter: matterRow ? mapRow("matter", matterRow) : null,
  }), 200);
}

async function writeCourtPublicationSync(
  env: Bindings,
  request: Request | null,
  auth: CourtActor,
  caseId: string,
  expectedCaseNumber: string,
  status: CourtPublicationSyncRow["status"],
  returnedCount: number,
  warningCode: CourtPublicationSyncRow["warning_code"],
  checkedAt: string,
  environment: DjenEnvironment,
  publications: Awaited<ReturnType<typeof fetchDjenPublications>>["items"] = [],
): Promise<"saved" | "case_changed" | "environment_conflict" | "failed"> {
  const statements = publications.map((publication) => env.DB.prepare(`INSERT INTO court_publications (
        tenant_id, case_id, source_hash, source_environment, tribunal_code, communication_type, available_on, first_seen_at, last_seen_at,
        mentioned_deadline_start_on, mentioned_deadline_early_read, deadline_source_inactive, details_json
      ) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8, ?10, ?11, ?12, ?13
      WHERE EXISTS (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND case_number = ?9 AND status = 'active' AND deleted_at IS NULL)
      ON CONFLICT (tenant_id, case_id, source_hash) DO UPDATE SET
        source_environment = excluded.source_environment,
        tribunal_code = excluded.tribunal_code,
        communication_type = excluded.communication_type,
        available_on = excluded.available_on,
        mentioned_deadline_start_on = excluded.mentioned_deadline_start_on,
        mentioned_deadline_early_read = excluded.mentioned_deadline_early_read,
        deadline_source_inactive = excluded.deadline_source_inactive,
        details_json = CASE
          WHEN excluded.details_json IS NULL THEN court_publications.details_json
          WHEN court_publications.details_json IS NULL THEN excluded.details_json
          WHEN json_type(excluded.details_json, '$.excerpt') IS NOT NULL
            THEN json_patch(json_remove(court_publications.details_json, '$.movement'), excluded.details_json)
          ELSE json_patch(court_publications.details_json, excluded.details_json)
        END,
        last_seen_at = excluded.last_seen_at`)
    .bind(auth.tenant.id, caseId, publication.sourceHash, environment, publication.tribunalCode,
      publication.communicationType, publication.availableOn, checkedAt, expectedCaseNumber,
      publication.deadlineMention?.startOn ?? null, publication.deadlineMention?.earlyReadingQualification ? 1 : 0, publication.deadlineSourceInactive ? 1 : 0,
      publication.details ? JSON.stringify(publication.details) : null));
  statements.push(env.DB.prepare(`INSERT INTO court_publication_syncs (
        tenant_id, case_id, status, source_environment, checked_at, returned_count, warning_code, checked_by_user_id
      ) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8
      WHERE EXISTS (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND case_number = ?9 AND status = 'active' AND deleted_at IS NULL)
      ON CONFLICT (tenant_id, case_id) DO UPDATE SET
        status = excluded.status,
        source_environment = excluded.source_environment,
        checked_at = excluded.checked_at,
        returned_count = excluded.returned_count,
        warning_code = excluded.warning_code,
        checked_by_user_id = excluded.checked_by_user_id`)
    .bind(auth.tenant.id, caseId, status, environment, checkedAt, returnedCount, warningCode, auth.user.id, expectedCaseNumber));
  statements.push(env.DB.prepare(`INSERT INTO court_publication_sync_audit_events (
        tenant_id, event_id, case_id, actor_user_id, status, returned_count, created_at, request_id
      ) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE changes() = 1`)
    .bind(auth.tenant.id, crypto.randomUUID(), caseId, auth.user.id, status, returnedCount, checkedAt,
      request?.headers.get("CF-Ray") ?? crypto.randomUUID()));
  try {
    const results = await env.DB.batch(statements);
    if ((results.at(-2)?.meta.changes ?? 0) === 1 && (results.at(-1)?.meta.changes ?? 0) === 1) return "saved";
    const current = await env.DB.prepare("SELECT case_number, status FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND deleted_at IS NULL")
      .bind(auth.tenant.id, caseId).first<{ case_number: string | null; status: string }>();
    return !current || current.status !== "active" || current.case_number !== expectedCaseNumber ? "case_changed" : "failed";
  } catch (error) {
    if (error instanceof Error && error.message.includes("publication_environment_conflict")) return "environment_conflict";
    return "failed";
  }
}

async function syncCourtPublications(request: Request | null, env: Bindings, auth: CourtActor, caseId: string): Promise<Response> {
  const localTestFixture = env.DJEN_TEST_FIXTURES === "true";
  const requestHost = request ? new URL(request.url).hostname : "";
  const gate = djenGate({
    enabled: env.DJEN_ENABLED,
    schemaVerified: env.DJEN_SCHEMA_VERIFIED,
    testFixtures: env.DJEN_TEST_FIXTURES,
    requestHostname: requestHost,
  });
  if (gate === "disabled") return jsonResponse({ error: "djen_disabled" }, 503);
  // The Android emulator reaches this local-only server through the reserved 10.0.2.2 alias.
  if (gate === "fixture_not_local") {
    return jsonResponse({ error: "djen_test_fixture_not_local" }, 503);
  }
  if (gate === "schema_unverified") {
    return jsonResponse({ error: "djen_schema_unverified" }, 503);
  }
  const environment = djenEnvironment(env);
  if (!environment) return jsonResponse({ error: "djen_configuration_invalid" }, 503);

  const courtCase = await env.DB.prepare("SELECT case_id, case_number, status FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND deleted_at IS NULL")
    .bind(auth.tenant.id, caseId).first<{ case_id: string; case_number: string | null; status: "active" | "archived" }>();
  if (!courtCase) return jsonResponse({ error: "not_found" }, 404);
  if (courtCase.status !== "active") return jsonResponse({ error: "court_case_archived" }, 409);
  if (!courtCase.case_number || !isValidCnjCaseNumber(courtCase.case_number)) {
    return jsonResponse({ error: "process_number_required" }, 422);
  }
  const processNumber = courtCase.case_number;

  const requestedAt = new Date().toISOString();
  const retryAfterSeconds = await acquireCourtProviderSlot(env, requestedAt);
  if (retryAfterSeconds !== null) return request
    ? jsonResponse({ error: "djen_rate_limited", retryAfterSeconds }, 429)
    : new Response(null, { status: 204 });

  let sourceResult: Awaited<ReturnType<typeof fetchDjenPublications>>;
  try {
    const fixtureFetcher: typeof fetch | undefined = localTestFixture ? async (input) => {
        const url = new URL(input instanceof Request ? input.url : input.toString());
        if (url.searchParams.get("numeroProcesso") !== processNumber.replace(/\D/g, "")) {
          return new Response("", { status: 400 });
        }
        return new Response(JSON.stringify({
          count: 1,
          items: [{
            hash: "e2eSyntheticPublicationHash001",
            numero_processo: processNumber,
            data_disponibilizacao: "2099-01-02",
            siglaTribunal: "TJXX",
            tipoComunicacao: "Comunicado sintético para teste",
            nomeOrgao: "Vara Cível Sintética",
            tipoDocumento: "Intimação",
            nomeClasse: "Classe sintética",
            numeroComunicacao: 150,
            texto: "Intimação referente ao movimento (seq. 45) JUNTADA SINTÉTICA (01/01/2099). Início do prazo: 05/01/2099, salvo se for realizada a leitura antecipada no Projudi.",
          }],
        }), {
          status: 200,
          headers: { "Content-Type": "application/json", "X-RateLimit-Remaining": "100" },
        });
    } : undefined;
    sourceResult = await monitorCourtJob(env.DB, auth.tenant.id, {
      job: "djen_publications", trigger: request ? "manual" : "automatic", environment: localTestFixture ? "fixture" : environment, method: "GET",
    }, fixtureFetcher ?? fetch, (fetcher) => fetchDjenPublications(processNumber, environment, fetcher, courtQueryUserAgent(request ?? undefined)),
    (response) => ({ received: response.items.length, accepted: response.items.length, sample: response.items.slice(0, 5)
      .map((item) => courtJobSample(item.tribunalCode, item.availableOn)) }));
  } catch (error) {
    const providerError = error instanceof DjenProviderError ? error : new DjenProviderError("source_unavailable");
    const checkedAt = new Date().toISOString();
    const rateLimited = providerError.code === "rate_limited";
    const retryAfter = rateLimited ? Math.max(10, providerError.retryAfterSeconds ?? 30) : null;
    if (retryAfter !== null) await extendCourtProviderPause(env, retryAfter);
    const warningCode = providerError.code;
    const recorded = await writeCourtPublicationSync(env, request, auth, caseId, processNumber,
      rateLimited ? "rate_limited" : "source_error", 0, warningCode, checkedAt, environment);
    if (recorded === "case_changed") return jsonResponse({ error: "court_case_changed_during_query" }, 409);
    if (recorded === "environment_conflict") return jsonResponse({ error: "djen_environment_conflict" }, 409);
    if (recorded !== "saved") return jsonResponse({ error: "write_failed" }, 500);
    return jsonResponse({ error: `djen_${providerError.code}`, retryAfterSeconds: retryAfter }, rateLimited ? 429 : 502);
  }

  if (sourceResult.remainingRequests === 0) {
    try { await extendCourtProviderPause(env, 60); }
    catch { return jsonResponse({ error: "write_failed" }, 500); }
  }

  const checkedAt = new Date().toISOString();
  const publications = sourceResult.items;
  const status = publications.length > 0 ? "items_returned" : "empty_unconfirmed";
  const warningCode = publications.length > 0 ? "coverage_unverified" : "empty_unconfirmed";
  const saved = await writeCourtPublicationSync(env, request, auth, caseId, processNumber, status, publications.length,
    warningCode, checkedAt, environment, publications);
  if (saved === "case_changed") return jsonResponse({ error: "court_case_changed_during_query" }, 409);
  if (saved === "environment_conflict") return jsonResponse({ error: "djen_environment_conflict" }, 409);
  if (saved !== "saved") return jsonResponse({ error: "write_failed" }, 500);
  if (!request) return jsonResponse({ status }, 200);
  const query = new URL(request.url).searchParams;
  return readCourtPublications(env, auth, caseId, null, query.get("order") === "event", query.get("details") === "1");
}

async function clientOverview(env: Bindings, auth: TenantSession, clientId: string, request: Request) {
  const params = new URL(request.url).searchParams;
  const section = params.get("section");
  const offset = Number(params.get("offset") ?? "0");
  if ([...params.keys()].some(key => key !== "section" && key !== "offset")
    || params.getAll("section").length > 1 || params.getAll("offset").length > 1
    || (!section && params.has("offset")) || (section !== null && !["matters", "cases", "tasks", "appointments"].includes(section))
    || !Number.isSafeInteger(offset) || offset < 0) return jsonResponse({ error: "invalid_query" }, 400);
  const tenant = auth.tenant.id;
  const query = (sql: string) => env.DB.prepare(sql).bind(tenant, clientId, offset);
  const now = new Date().toISOString();
  const clientQuery = env.DB.prepare("SELECT * FROM clients WHERE tenant_id=?1 AND client_id=?2").bind(tenant, clientId);
  const queries = {
    matters: query(`SELECT m.matter_id AS id, m.title, m.status,
      count(*) OVER () AS total, sum(m.status='active') OVER () AS active
      FROM matter_clients mc JOIN matters m ON m.tenant_id=mc.tenant_id AND m.matter_id=mc.matter_id
      WHERE mc.tenant_id=?1 AND mc.client_id=?2 AND m.deleted_at IS NULL
      ORDER BY m.status, m.updated_at DESC, m.matter_id LIMIT 20 OFFSET ?3`),
    cases: query(`SELECT c.case_id AS id, COALESCE(NULLIF(c.label,''),c.case_number,c.court_name) AS title,
      CASE WHEN c.case_number IS NOT NULL AND c.label IS NOT NULL THEN c.case_number || ' · ' || c.court_name ELSE c.court_name END AS detail,
      c.status, count(*) OVER () AS total, sum(c.status='active') OVER () AS active
      FROM court_cases c
      LEFT JOIN court_case_clients cc ON cc.tenant_id=c.tenant_id AND cc.case_id=c.case_id
      LEFT JOIN matter_clients mc ON mc.tenant_id=c.tenant_id AND mc.matter_id=c.matter_id
      WHERE c.tenant_id=?1 AND COALESCE(cc.client_id,mc.client_id)=?2 AND c.deleted_at IS NULL
      ORDER BY c.status, c.updated_at DESC, c.case_id LIMIT 20 OFFSET ?3`),
    tasks: query(`SELECT t.task_id AS id, t.title, t.scheduled_on AS date,
      COALESCE(c.label, c.case_number, m.title) AS detail,
      count(*) OVER () AS total, count(*) OVER () AS active
      ${agendaFrom("task")}
      WHERE t.tenant_id=?1 AND cl.client_id=?2 AND t.deleted_at IS NULL
        AND t.status IN ('todo','in_progress')
      ORDER BY t.scheduled_on IS NULL, t.scheduled_on, t.task_time, t.task_id LIMIT 20 OFFSET ?3`),
    appointments: env.DB.prepare(`SELECT t.appointment_id AS id, t.title, t.starts_at AS date,
      t.location AS detail, count(*) OVER () AS total, count(*) OVER () AS active
      ${agendaFrom("appointment")}
      WHERE t.tenant_id=?1 AND cl.client_id=?2 AND t.deleted_at IS NULL
        AND t.status='scheduled' AND t.ends_at>?3
      ORDER BY t.starts_at, t.appointment_id LIMIT 20 OFFSET ?4`).bind(tenant, clientId, now, offset),
  };
  const group = (result: D1Result<Record<string, unknown>> | undefined) => ({
    items: (result?.results ?? []).map(item => ({
      id: item.id, title: item.title, detail: item.detail ?? null, date: item.date ?? null,
      archived: item.status === "archived",
    })),
    total: result?.results[0]?.total ?? 0, active: result?.results[0]?.active ?? 0,
  });
  if (section) {
    const [client, page] = await env.DB.batch<Record<string, unknown>>([
      clientQuery, queries[section as keyof typeof queries],
    ]);
    if (!client?.results.length) return jsonResponse({ error: "not_found" }, 404);
    return jsonResponse({ item: ClientOverviewGroupSchema.parse(group(page)) }, 200);
  }
  const [client, matters, cases, tasks, appointments] = await env.DB.batch<Record<string, unknown>>([
    clientQuery, queries.matters, queries.cases, queries.tasks, queries.appointments,
  ]);
  const row = client?.results[0];
  if (!row) return jsonResponse({ error: "not_found" }, 404);
  return jsonResponse({ item: ClientOverviewSchema.parse({
    client: clientFromRow(row), matters: group(matters), cases: group(cases),
    tasks: group(tasks), appointments: group(appointments),
  }) }, 200);
}

async function clients(request: Request, env: Bindings, auth: TenantSession): Promise<Response> {
  if (request.method === "GET") {
    const rows = await env.DB.prepare("SELECT * FROM clients WHERE tenant_id = ?1 ORDER BY updated_at DESC, rowid DESC LIMIT 100")
      .bind(auth.tenant.id).all<Record<string, unknown>>();
    return jsonResponse({ items: rows.results.map(clientFromRow) }, 200);
  }
  if (request.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, POST, OPTIONS" });
  const parsed = ClientCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const insert = env.DB.prepare("INSERT INTO clients (tenant_id, client_id, display_name, email, phone, status, created_at, updated_at, created_by_user_id, updated_by_user_id) VALUES (?1, ?2, ?3, ?4, ?5, 'active', ?6, ?6, ?7, ?7)")
    .bind(auth.tenant.id, id, parsed.data.displayName, parsed.data.email ?? null, parsed.data.phone ?? null, now, auth.user.id);
  const audit = env.DB.prepare("INSERT INTO client_audit_events (tenant_id, event_id, client_id, actor_user_id, action, created_at, request_id) SELECT ?1, ?2, ?3, ?4, 'created', ?5, ?6 WHERE changes() = 1 AND EXISTS (SELECT 1 FROM clients WHERE tenant_id = ?1 AND client_id = ?3 AND created_at = ?5)")
    .bind(auth.tenant.id, crypto.randomUUID(), id, auth.user.id, now, request.headers.get("CF-Ray") ?? crypto.randomUUID());
  try {
    const results = await env.DB.batch([insert, audit]);
    if ((results[0]?.meta.changes ?? 0) !== 1 || (results[1]?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "write_failed" }, 500);
    const row = await env.DB.prepare("SELECT * FROM clients WHERE tenant_id = ?1 AND client_id = ?2").bind(auth.tenant.id, id).first<Record<string, unknown>>();
    return row ? jsonResponse({ item: clientFromRow(row) }, 201) : jsonResponse({ error: "write_failed" }, 500);
  } catch { return jsonResponse({ error: "write_failed" }, 500); }
}

async function updateClient(request: Request, env: Bindings, auth: TenantSession, clientId: string): Promise<Response> {
  const parsed = ClientUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  const updates = ([
    ["displayName", "display_name"], ["email", "email"], ["phone", "phone"],
  ] as const).flatMap(([key, column]) => parsed.data[key] === undefined ? [] : [{ column, value: parsed.data[key] }]);
  const now = new Date(Math.max(Date.now(), Date.parse(parsed.data.expectedUpdatedAt) + 1)).toISOString();
  const assignments = updates.map((item, index) => `${item.column} = ?${index + 1}`);
  const p = updates.length;
  const update = env.DB.prepare(`UPDATE clients SET ${assignments.join(", ")}, updated_at = ?${p + 1}, updated_by_user_id = ?${p + 2} WHERE tenant_id = ?${p + 3} AND client_id = ?${p + 4} AND updated_at = ?${p + 5}`)
    .bind(...updates.map((item) => item.value), now, auth.user.id, auth.tenant.id, clientId, parsed.data.expectedUpdatedAt);
  const audit = env.DB.prepare("INSERT INTO client_audit_events (tenant_id, event_id, client_id, actor_user_id, action, created_at, request_id, metadata) SELECT ?1, ?2, ?3, ?4, 'updated', ?5, ?6, ?7 WHERE changes() = 1 AND EXISTS (SELECT 1 FROM clients WHERE tenant_id = ?1 AND client_id = ?3 AND updated_at = ?5 AND updated_by_user_id = ?4)")
    .bind(auth.tenant.id, crypto.randomUUID(), clientId, auth.user.id, now, request.headers.get("CF-Ray") ?? crypto.randomUUID(), JSON.stringify({ fields: updates.map((item) => item.column) }));
  try {
    const results = await env.DB.batch([update, audit]);
    if ((results[0]?.meta.changes ?? 0) !== 1) {
      const exists = await env.DB.prepare("SELECT 1 FROM clients WHERE tenant_id = ?1 AND client_id = ?2").bind(auth.tenant.id, clientId).first();
      return exists ? jsonResponse({ error: "conflict" }, 409) : jsonResponse({ error: "not_found" }, 404);
    }
    if ((results[1]?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "write_failed" }, 500);
    const row = await env.DB.prepare("SELECT * FROM clients WHERE tenant_id = ?1 AND client_id = ?2").bind(auth.tenant.id, clientId).first<Record<string, unknown>>();
    return row ? jsonResponse({ item: clientFromRow(row) }, 200) : jsonResponse({ error: "write_failed" }, 500);
  } catch { return jsonResponse({ error: "write_failed" }, 500); }
}

async function changeClientStatus(request: Request, env: Bindings, auth: TenantSession, clientId: string): Promise<Response> {
  const parsed = StatusChangeSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  if (parsed.data.status !== "active" && parsed.data.status !== "archived") return jsonResponse({ error: "invalid_request", details: [{ path: "status", code: "invalid_value" }] }, 400);
  const fromStatus = parsed.data.status === "active" ? "archived" : "active";
  const now = new Date(Math.max(Date.now(), Date.parse(parsed.data.expectedUpdatedAt) + 1)).toISOString();
  const update = env.DB.prepare("UPDATE clients SET status = ?1, updated_at = ?2, updated_by_user_id = ?3 WHERE tenant_id = ?4 AND client_id = ?5 AND status = ?6 AND updated_at = ?7")
    .bind(parsed.data.status, now, auth.user.id, auth.tenant.id, clientId, fromStatus, parsed.data.expectedUpdatedAt);
  const audit = env.DB.prepare("INSERT INTO client_audit_events (tenant_id, event_id, client_id, actor_user_id, action, created_at, request_id, metadata) SELECT ?1, ?2, ?3, ?4, 'status_changed', ?5, ?6, ?7 WHERE changes() = 1 AND EXISTS (SELECT 1 FROM clients WHERE tenant_id = ?1 AND client_id = ?3 AND updated_at = ?5 AND status = ?8)")
    .bind(auth.tenant.id, crypto.randomUUID(), clientId, auth.user.id, now, request.headers.get("CF-Ray") ?? crypto.randomUUID(), JSON.stringify({ status: parsed.data.status }), parsed.data.status);
  try {
    const results = await env.DB.batch([update, audit]);
    if ((results[0]?.meta.changes ?? 0) !== 1) {
      const exists = await env.DB.prepare("SELECT 1 FROM clients WHERE tenant_id = ?1 AND client_id = ?2").bind(auth.tenant.id, clientId).first();
      return exists ? jsonResponse({ error: "conflict" }, 409) : jsonResponse({ error: "not_found" }, 404);
    }
    if ((results[1]?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "write_failed" }, 500);
    return jsonResponse({ status: parsed.data.status, updatedAt: now }, 200);
  } catch { return jsonResponse({ error: "write_failed" }, 500); }
}

async function readProfessionalOab(env: Bindings, auth: TenantSession) {
  return env.DB.prepare(`SELECT oab_number AS oabNumber, oab_state AS oabState
    FROM professional_oab_preferences WHERE tenant_id = ?1 AND user_id = ?2`)
    .bind(auth.tenant.id, auth.user.id).first<{ oabNumber: string; oabState: string }>();
}

async function saveProfessionalOab(request: Request, env: Bindings, auth: TenantSession): Promise<Response> {
  const parsed = ProfessionalOabPreferenceSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  const { professionalOab } = parsed.data;
  if (professionalOab) {
    await env.DB.prepare(`INSERT INTO professional_oab_preferences (tenant_id, user_id, oab_number, oab_state)
      VALUES (?1, ?2, ?3, ?4) ON CONFLICT (tenant_id, user_id) DO UPDATE SET
      oab_number = excluded.oab_number, oab_state = excluded.oab_state`)
      .bind(auth.tenant.id, auth.user.id, professionalOab.oabNumber, professionalOab.oabState).run();
  } else {
    await env.DB.prepare("DELETE FROM professional_oab_preferences WHERE tenant_id = ?1 AND user_id = ?2")
      .bind(auth.tenant.id, auth.user.id).run();
  }
  return jsonResponse(parsed.data, 200);
}

const tenantSessionCache = new WeakMap<Request, Promise<TenantSession | null>>();

function tenantSession(request: Request, env: Bindings): Promise<TenantSession | null> {
  const cached = tenantSessionCache.get(request);
  if (cached) return cached;
  const pending = (async (): Promise<TenantSession | null> => {
    const session = await createAuth(env).api.getSession({ headers: request.headers });
    if (!session?.user?.id) return null;
    const membership = await env.DB.prepare(
      `SELECT tenant_id AS id, role FROM tenant_memberships WHERE user_id = ?1 AND EXISTS (SELECT 1 FROM user WHERE id = ?1 AND disabledAt IS NULL)
       ORDER BY created_at ASC, tenant_id ASC LIMIT 1`,
    ).bind(session.user.id).first<{ id: string; role: "owner" | "member" }>();
    if (!membership) return null;
    return {
      user: { id: session.user.id, name: session.user.name, email: session.user.email },
      tenant: membership,
      sessionCreatedAt: new Date(session.session.createdAt).toISOString(),
    };
  })();
  tenantSessionCache.set(request, pending);
  return pending;
}

function privateMcpTenantSession(actor: OfficeMcpIdentity): TenantSession {
  return {
    user: { id: actor.userId, name: "", email: "" },
    tenant: { id: actor.tenantId, role: actor.role },
    // Persistent OAuth is never evidence of recent interactive authentication.
    sessionCreatedAt: new Date(0).toISOString(),
  };
}

function privateMcpCaseUrl(env: Bindings, caseId: string): string | null {
  try { return new URL(`/processo/${encodeURIComponent(caseId)}`, env.WEB_ORIGIN).toString(); }
  catch { return null; }
}

function privateMcpCaseSummary(row: Record<string, unknown>, env: Bindings) {
  const id = String(row.case_id);
  return {
    id,
    caseNumber: typeof row.case_number === "string" ? row.case_number : null,
    title: typeof row.label === "string" && row.label.trim() ? row.label : row.case_number ?? row.court_name,
    courtName: String(row.court_name),
    jurisdiction: typeof row.jurisdiction === "string" ? row.jurisdiction : null,
    status: row.status === "archived" ? "archived" as const : "active" as const,
    updatedAt: String(row.updated_at),
    caseUrl: privateMcpCaseUrl(env, id),
  };
}

function privateMcpRequest(path: string, method = "GET", body?: unknown, requestId?: string): Request {
  return new Request(`https://mcp.internal${path}`, {
    method,
    ...(body === undefined ? {} : {
      headers: { "Content-Type": "application/json", "CF-Ray": requestId ?? crypto.randomUUID() },
      body: JSON.stringify(body),
    }),
  });
}

async function privateMcpApiResult(response: Response): Promise<Record<string, unknown>> {
  let body: unknown;
  try { body = await response.json(); } catch { body = null; }
  if (response.ok) return { ok: true, status: response.status, result: body };
  const error = body && typeof body === "object" && "error" in body ? String(body.error) : "request_failed";
  return { ok: false, status: response.status, error };
}

function privateMcpRecord(kind: "clients" | "matters" | "cases" | "tasks" | "appointments" | "financial_entries", value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const fields: Record<typeof kind, string[]> = {
    clients: ["id", "displayName", "status", "createdAt", "updatedAt"],
    matters: ["id", "title", "client", "status", "createdAt", "updatedAt"],
    cases: ["id", "caseNumber", "courtName", "jurisdiction", "status", "updatedAt", "caseUrl"],
    tasks: ["id", "title", "status", "scheduledOn", "taskTime", "contextLabel", "updatedAt"],
    appointments: ["id", "title", "status", "startsAt", "endsAt", "timezone", "location", "contextLabel", "updatedAt"],
    financial_entries: ["id", "kind", "description", "amountCents", "currency", "status", "dueOn", "occurredAt", "timezone", "category", "clientName", "caseLabel", "updatedAt"],
  };
  const projected = Object.fromEntries(fields[kind].filter((field) => field in row).map((field) => [field, row[field]]));
  if (kind === "cases") projected.title = row.label || row.caseNumber || row.courtName;
  return projected;
}

async function privateMcpRateLimit(env: Bindings, actor: OfficeMcpIdentity, courtSync = false): Promise<Response | null> {
  const limits: Array<{ scope: string; policy: ApiRateLimitPolicy }> = [
    { scope: "authenticated-write", policy: apiRateLimitPolicies.authenticatedWrites },
    ...(courtSync ? [{ scope: "court-sync", policy: apiRateLimitPolicies.courtSync }] : []),
  ];
  for (const { scope, policy } of limits) {
    const limited = await mutationRateLimitResponse(env, ["tenant", actor.tenantId, "user", actor.userId, scope], policy);
    if (limited) return limited;
  }
  return null;
}

async function executePrivateMcpMutation(env: Bindings, actor: OfficeMcpIdentity, input: OfficeMcpMutationInput, proposalId: string): Promise<Response> {
  const auth = privateMcpTenantSession(actor);
  const mutationRequest = (path: string, method: string, body: unknown) => privateMcpRequest(path, method, body, proposalId);
  switch (input.operation) {
    case "client.create": return clients(mutationRequest("/api/clients", "POST", input.data), env, auth);
    case "matter.create": return createItem(mutationRequest("/api/matters", "POST", input.data), env, auth, "matter");
    case "case.create": return createItem(mutationRequest("/api/court-cases", "POST", input.data), env, auth, "court_case");
    case "task.create": return createItem(mutationRequest("/api/tasks", "POST", input.data), env, auth, "task");
    case "appointment.create": return createItem(mutationRequest("/api/appointments", "POST", input.data), env, auth, "appointment");
    case "financial_entry.create": return createItem(mutationRequest("/api/financial-entries", "POST", input.data), env, auth, "financial_entry");
    case "client.update": return updateClient(mutationRequest(`/api/clients/${input.id}`, "PATCH", input.data), env, auth, input.id);
    case "matter.update": return updateMatter(mutationRequest(`/api/matters/${input.id}`, "PATCH", input.data), env, auth, input.id);
    case "case.update": return updateMatterOrCourtCase(mutationRequest(`/api/court-cases/${input.id}`, "PATCH", input.data), env, auth, "court_case", input.id);
    case "task.update": return updateTask(mutationRequest(`/api/tasks/${input.id}`, "PATCH", input.data), env, auth, input.id);
    case "appointment.update": return updateAppointment(mutationRequest(`/api/appointments/${input.id}`, "PATCH", input.data), env, auth, input.id);
    case "financial_entry.update": return updateFinancialEntry(mutationRequest(`/api/financial-entries/${input.id}`, "PATCH", input.data), env, auth, input.id);
    case "client.archive": return changeClientStatus(mutationRequest(`/api/clients/${input.id}/status`, "POST", { status: "archived", expectedUpdatedAt: input.expectedUpdatedAt }), env, auth, input.id);
    case "client.restore": return changeClientStatus(mutationRequest(`/api/clients/${input.id}/status`, "POST", { status: "active", expectedUpdatedAt: input.expectedUpdatedAt }), env, auth, input.id);
    case "matter.archive": return changeStatus(mutationRequest(`/api/matters/${input.id}/archive`, "POST", { expectedUpdatedAt: input.expectedUpdatedAt }), env, auth, "matter", input.id, "archived", input.expectedUpdatedAt);
    case "matter.restore": return changeStatus(mutationRequest(`/api/matters/${input.id}/status`, "POST", { status: "active", expectedUpdatedAt: input.expectedUpdatedAt }), env, auth, "matter", input.id, "active", input.expectedUpdatedAt);
    case "case.archive": return changeStatus(mutationRequest(`/api/court-cases/${input.id}/archive`, "POST", { expectedUpdatedAt: input.expectedUpdatedAt }), env, auth, "court_case", input.id, "archived", input.expectedUpdatedAt);
    case "case.restore": return changeStatus(mutationRequest(`/api/court-cases/${input.id}/status`, "POST", { status: "active", expectedUpdatedAt: input.expectedUpdatedAt }), env, auth, "court_case", input.id, "active", input.expectedUpdatedAt);
    case "task.change_status": return changeStatus(mutationRequest(`/api/tasks/${input.id}/status`, "POST", input), env, auth, "task", input.id, input.status, input.expectedUpdatedAt);
    case "appointment.cancel": return changeStatus(mutationRequest(`/api/appointments/${input.id}/cancel`, "POST", { expectedUpdatedAt: input.expectedUpdatedAt }), env, auth, "appointment", input.id, "cancelled", input.expectedUpdatedAt);
    case "appointment.restore": return changeStatus(mutationRequest(`/api/appointments/${input.id}/status`, "POST", { status: "scheduled", expectedUpdatedAt: input.expectedUpdatedAt }), env, auth, "appointment", input.id, "scheduled", input.expectedUpdatedAt);
    case "financial_entry.cancel": return changeStatus(mutationRequest(`/api/financial-entries/${input.id}/cancel`, "POST", { expectedUpdatedAt: input.expectedUpdatedAt }), env, auth, "financial_entry", input.id, "cancelled", input.expectedUpdatedAt);
    case "financial_entry.change_status": return changeStatus(mutationRequest(`/api/financial-entries/${input.id}/status`, "POST", input), env, auth, "financial_entry", input.id, input.status, input.expectedUpdatedAt);
  }
}

async function createPrivateMcpProposal(
  env: Bindings, actor: OfficeMcpIdentity, kind: "office" | "deadline", operation: string,
  payload: unknown, preview: unknown, requiresAppApproval: boolean,
) {
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + 5 * 60_000).toISOString();
  const proposalId = crypto.randomUUID();
  const payloadJson = JSON.stringify(payload);
  const parsedPreview = McpPendingActionPreviewSchema.safeParse(preview);
  if (!parsedPreview.success) return { ok: false, error: "preview_has_unpresentable_fields" };
  const previewJson = JSON.stringify(parsedPreview.data);
  if (payloadJson.length > 20_000 || previewJson.length > 12_000) return { ok: false, error: "preview_too_large" };
  try {
    const approvalUrl = new URL("/login", new URL(env.WEB_ORIGIN).origin);
    approvalUrl.searchParams.set("returnTo", "/configuracoes?section=mcp-actions");
    await env.DB.prepare(`UPDATE mcp_mutation_proposals SET payload_json = '{}', preview_json = '{}'
      WHERE expires_at <= ?1 OR used_at IS NOT NULL OR denied_at IS NOT NULL`).bind(createdAt).run();
    const outstanding = await env.DB.prepare(`SELECT COUNT(*) AS count FROM mcp_mutation_proposals
      WHERE tenant_id = ?1 AND user_id = ?2 AND grant_id = ?3 AND expires_at > ?4
        AND used_at IS NULL AND denied_at IS NULL`)
      .bind(actor.tenantId, actor.userId, actor.grantId, createdAt).first<{ count: number }>();
    if (Number(outstanding?.count ?? 0) >= 20) return { ok: false, error: "too_many_pending_previews" };
    const result = await env.DB.prepare(`INSERT INTO mcp_mutation_proposals
      (tenant_id, proposal_id, user_id, grant_id, proposal_kind, operation, payload_json, preview_json, created_at, expires_at, requires_app_approval)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11
      WHERE EXISTS (SELECT 1 FROM tenant_memberships WHERE tenant_id = ?1 AND user_id = ?3)
        AND EXISTS (SELECT 1 FROM mcp_oauth_grants WHERE grant_id = ?4 AND tenant_id = ?1 AND user_id = ?3 AND revoked_at IS NULL AND expires_at > ?9)`)
      .bind(actor.tenantId, proposalId, actor.userId, actor.grantId, kind, operation, payloadJson, previewJson, createdAt, expiresAt, requiresAppApproval ? 1 : 0).run();
    if (result.meta.changes !== 1) return { ok: false, error: "office_access_expired" };
    return {
      ok: true,
      proposalId,
      operation,
      preview: parsedPreview.data,
      expiresAt,
      requiresExplicitConfirmation: requiresAppApproval,
      requiresAppApproval,
      ...(requiresAppApproval ? {
        approvalUrl: approvalUrl.toString(),
        approvalMessage: "Revise e aprove o pedido no escritório antes de executar.",
      } : {}),
    };
  } catch {
    return { ok: false, error: "preview_unavailable" };
  }
}

async function consumePrivateMcpProposal(env: Bindings, actor: OfficeMcpIdentity, proposalId: string, kind: "office" | "deadline") {
  const usedAt = new Date().toISOString();
  try {
    const row = await env.DB.prepare(`SELECT operation, payload_json, approved_at, approved_by_user_id,
        denied_at, used_at, expires_at, requires_app_approval
      FROM mcp_mutation_proposals
      WHERE tenant_id = ?1 AND proposal_id = ?2 AND user_id = ?3 AND grant_id = ?4 AND proposal_kind = ?5`)
      .bind(actor.tenantId, proposalId, actor.userId, actor.grantId, kind)
      .first<{ operation: string; payload_json: string; approved_at: string | null; approved_by_user_id: string | null; denied_at: string | null; used_at: string | null; expires_at: string; requires_app_approval: number }>();
    if (!row) return { ok: false as const, error: "proposal_not_found_in_this_office" };
    const stateError = privateMcpProposalExecutionError(row, actor.userId, usedAt);
    if (stateError) return { ok: false as const, error: stateError };
    let payload: unknown;
    try { payload = JSON.parse(row.payload_json) as unknown; }
    catch { return { ok: false as const, error: "proposal_payload_unavailable_prepare_again" }; }

    const update = await env.DB.prepare(`UPDATE mcp_mutation_proposals
      SET used_at = ?1, payload_json = '{}', preview_json = '{}', execution_result_json = ?7
      WHERE tenant_id = ?2 AND proposal_id = ?3 AND user_id = ?4 AND grant_id = ?5
        AND proposal_kind = ?6 AND used_at IS NULL AND denied_at IS NULL AND expires_at > ?1
        AND (requires_app_approval = 0 OR (approved_at IS NOT NULL AND approved_by_user_id = ?4
          AND EXISTS (SELECT 1 FROM session WHERE id = approved_session_id AND userId = ?4 AND expiresAt > ?1)))
        AND EXISTS (SELECT 1 FROM tenant_memberships WHERE tenant_id = ?2 AND user_id = ?4)
        AND EXISTS (SELECT 1 FROM mcp_oauth_grants WHERE grant_id = ?5 AND tenant_id = ?2 AND user_id = ?4 AND revoked_at IS NULL AND expires_at > ?1)`)
      .bind(usedAt, actor.tenantId, proposalId, actor.userId, actor.grantId, kind,
        JSON.stringify({ state: "running", operation: row.operation } satisfies PrivateMcpExecutionResult)).run();
    if (update.meta.changes !== 1) {
      const current = await env.DB.prepare(`SELECT used_at, denied_at, approved_at, approved_by_user_id, expires_at, requires_app_approval
        FROM mcp_mutation_proposals WHERE tenant_id = ?1 AND proposal_id = ?2 AND user_id = ?3 AND grant_id = ?4`)
        .bind(actor.tenantId, proposalId, actor.userId, actor.grantId)
        .first<{ used_at: string | null; denied_at: string | null; approved_at: string | null; approved_by_user_id: string | null; expires_at: string; requires_app_approval: number }>();
      if (!current) return { ok: false as const, error: "office_access_expired" };
      const currentStateError = privateMcpProposalExecutionError(current, actor.userId, usedAt);
      if (currentStateError) return { ok: false as const, error: currentStateError };
      return { ok: false as const, error: "approval_or_session_no_longer_active" };
    }
    return { ok: true as const, operation: row.operation, payload, usedAt };
  } catch {
    return { ok: false as const, error: "proposal_state_unavailable" };
  }
}

async function privateMcpHasMutationAudit(
  env: Bindings,
  actor: OfficeMcpIdentity,
  requestId: string,
  kind: "office" | "deadline",
  operation: string,
): Promise<boolean> {
  const expected = privateMcpAuditExpectation(kind, operation);
  if (!expected) return false;
  const row = await env.DB.prepare(`SELECT 1 AS found FROM (
      SELECT tenant_id, actor_user_id, entity_type, action, request_id FROM audit_events
      UNION ALL
      SELECT tenant_id, actor_user_id, 'client' AS entity_type, action, request_id FROM client_audit_events
    ) mutation_audit
    WHERE tenant_id = ?1 AND actor_user_id = ?2 AND request_id = ?3
      AND entity_type = ?4 AND action = ?5 LIMIT 1`)
    .bind(actor.tenantId, actor.userId, requestId, expected.entityType, expected.action)
    .first<{ found: number }>();
  return row?.found === 1;
}

async function privateMcpStoreExecutionResult(
  env: Bindings,
  actor: OfficeMcpIdentity,
  proposalId: string,
  kind: "office" | "deadline",
  result: PrivateMcpExecutionResult,
): Promise<PrivateMcpExecutionResult | null> {
  try {
    const now = new Date().toISOString();
    await env.DB.prepare(`UPDATE mcp_mutation_proposals SET execution_result_json = ?1
      WHERE tenant_id = ?2 AND proposal_id = ?3 AND user_id = ?4 AND grant_id = ?5
        AND proposal_kind = ?6 AND used_at IS NOT NULL
        AND COALESCE(json_extract(execution_result_json, '$.state'), '') != 'completed'`)
      .bind(JSON.stringify(result), actor.tenantId, proposalId, actor.userId, actor.grantId, kind).run();
    const row = await env.DB.prepare(`SELECT execution_result_json FROM mcp_mutation_proposals
      WHERE tenant_id = ?1 AND proposal_id = ?2 AND user_id = ?3 AND grant_id = ?4 AND proposal_kind = ?5
        AND EXISTS (SELECT 1 FROM tenant_memberships WHERE tenant_id = ?1 AND user_id = ?3)
        AND EXISTS (SELECT 1 FROM mcp_oauth_grants WHERE grant_id = ?4 AND tenant_id = ?1 AND user_id = ?3 AND revoked_at IS NULL AND expires_at > ?6)
        AND (requires_app_approval = 0 OR EXISTS (SELECT 1 FROM session WHERE id = approved_session_id AND userId = ?3 AND expiresAt > ?6))`)
      .bind(actor.tenantId, proposalId, actor.userId, actor.grantId, kind, now)
      .first<{ execution_result_json: string | null }>();
    return privateMcpStoredExecutionResult(row?.execution_result_json);
  } catch { return null; }
}

async function privateMcpReconcileConsumedProposal(
  env: Bindings,
  actor: OfficeMcpIdentity,
  proposalId: string,
  kind: "office" | "deadline",
): Promise<Record<string, unknown>> {
  const now = new Date().toISOString();
  try {
    const row = await env.DB.prepare(`SELECT operation, execution_result_json FROM mcp_mutation_proposals
      WHERE tenant_id = ?1 AND proposal_id = ?2 AND user_id = ?3 AND grant_id = ?4
        AND proposal_kind = ?5 AND used_at IS NOT NULL AND denied_at IS NULL
        AND (requires_app_approval = 0 OR (approved_at IS NOT NULL AND approved_by_user_id = ?3
          AND EXISTS (SELECT 1 FROM session WHERE id = approved_session_id AND userId = ?3 AND expiresAt > ?6)))
        AND EXISTS (SELECT 1 FROM tenant_memberships WHERE tenant_id = ?1 AND user_id = ?3)
        AND EXISTS (SELECT 1 FROM mcp_oauth_grants WHERE grant_id = ?4 AND tenant_id = ?1 AND user_id = ?3 AND revoked_at IS NULL AND expires_at > ?6)`)
      .bind(actor.tenantId, proposalId, actor.userId, actor.grantId, kind, now)
      .first<{ operation: string; execution_result_json: string | null }>();
    if (!row) return { ok: false, error: "proposal_replay_not_authorized" };

    const stored = privateMcpStoredExecutionResult(row.execution_result_json);
    if (stored?.state === "completed") return privateMcpConfirmationOutcome(stored, true);
    if (stored?.state === "failed") return privateMcpConfirmationOutcome(stored, true);

    let audited = false;
    try { audited = await privateMcpHasMutationAudit(env, actor, proposalId, kind, row.operation); }
    catch { /* unavailable audit evidence stays uncertain */ }
    if (audited) {
      const completed: PrivateMcpExecutionResult = {
        state: "completed", operation: row.operation, proof: "audit", completedAt: now,
      };
      const saved = await privateMcpStoreExecutionResult(env, actor, proposalId, kind, completed);
      return privateMcpConfirmationOutcome(saved?.state === "completed" ? saved : completed, true);
    }

    const uncertain: PrivateMcpExecutionResult = {
      state: "uncertain", operation: row.operation, error: "write_outcome_uncertain_do_not_retry",
    };
    const saved = await privateMcpStoreExecutionResult(env, actor, proposalId, kind, uncertain);
    return privateMcpConfirmationOutcome(saved ?? uncertain, true);
  } catch {
    return privateMcpConfirmationOutcome({
      state: "uncertain", operation: "unknown", error: "write_outcome_uncertain_do_not_retry",
    }, true);
  }
}

async function privateMcpCompleteMutation(
  env: Bindings,
  actor: OfficeMcpIdentity,
  proposalId: string,
  kind: "office" | "deadline",
  operation: string,
  response: Response | null,
): Promise<Record<string, unknown>> {
  let audited = false;
  try { audited = await privateMcpHasMutationAudit(env, actor, proposalId, kind, operation); }
  catch { /* only a successful domain response can prove completion if audit lookup fails */ }

  let result: PrivateMcpExecutionResult;
  if (audited || response?.ok) {
    result = {
      state: "completed", operation, proof: audited ? "audit" : "response", completedAt: new Date().toISOString(),
    };
  } else if (!response || response.status >= 500) {
    result = { state: "uncertain", operation, error: "write_outcome_uncertain_do_not_retry" };
  } else {
    let error = `domain_rejected_${response.status}`;
    try {
      const body = await response.clone().json() as unknown;
      if (body && typeof body === "object" && "error" in body && typeof body.error === "string"
        && /^[a-z0-9_]{1,80}$/i.test(body.error)) error = body.error;
    } catch { /* retain the safe status-based error */ }
    result = { state: "failed", operation, status: response.status, error };
  }

  const saved = await privateMcpStoreExecutionResult(env, actor, proposalId, kind, result);
  return privateMcpConfirmationOutcome(saved ?? result, false);
}

async function privateMcpResolveLinks(
  env: Bindings,
  tenantId: string,
  data: Record<string, unknown>,
  requireActive = true,
): Promise<{ ok: true; links: Array<{ type: "cliente" | "assunto" | "processo"; label: string }>; fields: Record<string, unknown> } | { ok: false; error: string }> {
  const references = [
    { key: "clientId", type: "cliente" as const, table: "clients", idColumn: "client_id", labelExpression: "display_name" },
    { key: "matterId", type: "assunto" as const, table: "matters", idColumn: "matter_id", labelExpression: "title" },
    { key: "caseId", type: "processo" as const, table: "court_cases", idColumn: "case_id", labelExpression: "COALESCE(NULLIF(label, ''), case_number, court_name)" },
  ];
  const links: Array<{ type: "cliente" | "assunto" | "processo"; label: string }> = [];
  const fields = privateMcpPresentFields(data);
  const fieldNames: Record<string, string> = { clientId: "Cliente", matterId: "Assunto", caseId: "Processo" };
  for (const ref of references) {
    if (!Object.hasOwn(data, ref.key) || data[ref.key] === undefined) continue;
    const id = data[ref.key];
    if (id === null) {
      fields[fieldNames[ref.key]!] = "Sem vínculo";
      continue;
    }
    if (typeof id !== "string") return { ok: false, error: "linked_record_not_found_or_unavailable" };
    const deletedAtPredicate = privateMcpDeletedAtPredicate(ref.table);
    const row = await env.DB.prepare(`SELECT ${ref.labelExpression} AS label, status FROM ${ref.table}
      WHERE tenant_id = ?1 AND ${ref.idColumn} = ?2 ${deletedAtPredicate}`)
      .bind(tenantId, id).first<{ label: string | null; status: string }>();
    if (!row || !row.label || (requireActive && row.status !== "active")) {
      return { ok: false, error: "linked_record_not_found_or_unavailable" };
    }
    const label = row.label.trim();
    links.push({ type: ref.type, label });
    fields[fieldNames[ref.key]!] = label;
  }
  return { ok: true, links, fields };
}

async function privateMcpPresentAssignment(env: Bindings, tenantId: string, input: unknown): Promise<{ ok: true; fields: Record<string, unknown> } | { ok: false; error: string }> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: true, fields: {} };
  const assignment = input as { leadUserId?: unknown; collaboratorUserIds?: unknown };
  if (Object.keys(assignment).some((key) => key !== "leadUserId" && key !== "collaboratorUserIds")) {
    return { ok: false, error: "preview_has_unpresentable_fields" };
  }
  const collaboratorIds = Array.isArray(assignment.collaboratorUserIds) ? assignment.collaboratorUserIds : [];
  const ids = [...new Set([assignment.leadUserId, ...collaboratorIds].filter((id): id is string => typeof id === "string"))];
  const names = new Map<string, string>();
  for (const id of ids) {
    const row = await env.DB.prepare(`SELECT user.name FROM tenant_memberships membership
      JOIN user ON user.id = membership.user_id
      WHERE membership.tenant_id = ?1 AND membership.user_id = ?2`)
      .bind(tenantId, id).first<{ name: string }>();
    if (!row) return { ok: false, error: "assigned_member_not_found_or_unavailable" };
    names.set(id, row.name);
  }
  const fields: Record<string, unknown> = {};
  if (Object.hasOwn(assignment, "leadUserId")) {
    const leadId = assignment.leadUserId;
    fields["Responsável"] = typeof leadId === "string" ? names.get(leadId) : "Sem responsável";
  }
  if (Object.hasOwn(assignment, "collaboratorUserIds")) {
    fields.Colaboradores = collaboratorIds.map((id) => typeof id === "string" ? names.get(id) : null).filter(Boolean);
  }
  return { ok: true, fields };
}

async function privateMcpPresentOrigin(env: Bindings, tenantId: string, origin: unknown): Promise<{ ok: true; source?: Record<string, unknown>; link?: { type: "processo"; label: string } } | { ok: false; error: string }> {
  if (!origin || typeof origin !== "object" || Array.isArray(origin)) return { ok: true };
  const value = origin as { caseId?: unknown; sourceHash?: unknown };
  if (Object.keys(value).some((key) => key !== "caseId" && key !== "sourceHash")) return { ok: false, error: "preview_has_unpresentable_fields" };
  if (typeof value.caseId !== "string" || typeof value.sourceHash !== "string") return { ok: false, error: "publication_source_not_found_or_unavailable" };
  const row = await env.DB.prepare(`SELECT c.case_number, c.court_name, p.tribunal_code, p.communication_type,
      p.available_on, p.first_seen_at, p.source_environment
    FROM court_publications p JOIN court_cases c ON c.tenant_id = p.tenant_id AND c.case_id = p.case_id
    WHERE p.tenant_id = ?1 AND p.case_id = ?2 AND p.source_hash = ?3
      AND p.deadline_source_inactive = 0 AND c.status = 'active' AND c.deleted_at IS NULL`)
    .bind(tenantId, value.caseId, value.sourceHash)
    .first<Record<string, unknown>>();
  if (!row) return { ok: false, error: "publication_source_not_found_or_unavailable" };
  return {
    ok: true,
    source: {
      source: "DJEN",
      tribunal: row.tribunal_code,
      communicationType: row.communication_type,
      availableOn: row.available_on,
      capturedAt: row.first_seen_at,
      sourceEnvironment: row.source_environment === "production" ? "Produção" : "Homologação",
    },
    link: { type: "processo", label: String(row.case_number || row.court_name) },
  };
}

async function privateMcpMutationPreview(env: Bindings, actor: OfficeMcpIdentity, input: OfficeMcpMutationInput) {
  const isCreate = input.operation.endsWith(".create");
  if (isCreate && !("data" in input)) return { ok: false as const, error: "invalid_operation" };
  const entity = input.operation.split(".")[0];
  if (!entity) return { ok: false as const, error: "invalid_operation" };
  const target = {
    client: { table: "clients", idColumn: "client_id", labelColumn: "display_name" },
    matter: { table: "matters", idColumn: "matter_id", labelColumn: "title" },
    case: { table: "court_cases", idColumn: "case_id", labelColumn: "label" },
    task: { table: "tasks", idColumn: "task_id", labelColumn: "title" },
    appointment: { table: "appointments", idColumn: "appointment_id", labelColumn: "title" },
    financial_entry: { table: "financial_entries", idColumn: "entry_id", labelColumn: "description" },
  } as const;
  let row: (Record<string, unknown> & { label?: string | null; status?: string; updated_at?: string; owner_only?: number | null; plan_id?: string | null; down_payment_plan_id?: string | null }) | null = null;
  if (!isCreate) {
    if (!(entity in target) || !("id" in input)) return { ok: false as const, error: "invalid_operation" };
    const descriptor = target[entity as keyof typeof target];
    const deletedAtPredicate = privateMcpDeletedAtPredicate(descriptor.table);
    row = await env.DB.prepare(`SELECT *, ${descriptor.labelColumn} AS label,
        ${entity === "financial_entry" ? `owner_only, plan_id, (SELECT down_payment.plan_id FROM honorarium_plan_down_payments down_payment
          WHERE down_payment.tenant_id = financial_entries.tenant_id AND down_payment.entry_id = financial_entries.entry_id LIMIT 1) AS down_payment_plan_id` : "NULL AS owner_only, NULL AS plan_id, NULL AS down_payment_plan_id"}
      FROM ${descriptor.table} WHERE tenant_id = ?1 AND ${descriptor.idColumn} = ?2 ${deletedAtPredicate}`)
      .bind(actor.tenantId, input.id).first<Record<string, unknown> & { label?: string | null; status?: string; updated_at?: string; owner_only?: number | null; plan_id?: string | null; down_payment_plan_id?: string | null }>();
    if (!row || (entity === "financial_entry" && Number(row.owner_only) === 1 && actor.role !== "owner")) {
      return { ok: false as const, error: "record_not_found_or_unavailable" };
    }
    if (entity === "financial_entry" && (row.plan_id || row.down_payment_plan_id)) return { ok: false as const, error: "honorarium_installment_requires_app" };
    if ("expectedUpdatedAt" in input && input.expectedUpdatedAt !== row.updated_at) {
      return { ok: false as const, error: "record_changed_refresh_before_preparing" };
    }
  }

  const proposedData: Record<string, unknown> = "data" in input
    ? { ...input.data as Record<string, unknown> }
    : "status" in input
      ? { status: input.status }
      : privateMcpOperationPreviewStatus(input.operation)
        ? { status: privateMcpOperationPreviewStatus(input.operation) }
        : {};
  if (privateMcpPreviewUnsupportedKeys(proposedData).length) {
    return { ok: false as const, error: "preview_has_unpresentable_fields" };
  }
  if (isCreate) {
    if (proposedData.status === undefined) {
      const defaultStatus = ({ client: "active", matter: "active", case: "active", task: "todo", appointment: "scheduled", financial_entry: "planned" } as Record<string, string>)[entity];
      if (!defaultStatus) return { ok: false as const, error: "invalid_operation" };
      proposedData.status = defaultStatus;
    }
    if (entity === "financial_entry" && proposedData.currency === undefined) proposedData.currency = "BRL";
  }
  const relationResult = await privateMcpResolveLinks(env, actor.tenantId, proposedData, true);
  if (!relationResult.ok) return relationResult;
  const assignmentResult = await privateMcpPresentAssignment(env, actor.tenantId, proposedData.assignment);
  if (!assignmentResult.ok) return assignmentResult;
  const originResult = await privateMcpPresentOrigin(env, actor.tenantId, proposedData.origin);
  if (!originResult.ok) return originResult;
  const proposed = { ...relationResult.fields, ...assignmentResult.fields };
  if (input.operation === "case.create" && !proposedData.assignment) proposed["Responsável"] = "Sem responsável";
  const source = originResult.source;
  const links = [...relationResult.links, ...(originResult.link ? [originResult.link] : [])];

  let record: Record<string, unknown> | undefined;
  if (row) {
    const currentData: Record<string, unknown> = {};
    if (entity === "client") Object.assign(currentData, { displayName: row.display_name, email: row.email, phone: row.phone, status: row.status, updatedAt: row.updated_at });
    if (entity === "matter") Object.assign(currentData, { title: row.title, description: row.description, status: row.status, updatedAt: row.updated_at });
    if (entity === "case") Object.assign(currentData, { label: row.label, caseNumber: row.case_number, courtName: row.court_name, jurisdiction: row.jurisdiction, status: row.status, updatedAt: row.updated_at });
    if (entity === "task") Object.assign(currentData, { title: row.title, status: row.status, scheduledOn: row.scheduled_on, notes: row.notes, updatedAt: row.updated_at });
    if (entity === "appointment") Object.assign(currentData, { title: row.title, startsAt: row.starts_at, endsAt: row.ends_at, timezone: row.timezone, location: row.location, notes: row.notes, status: row.status, updatedAt: row.updated_at });
    if (entity === "financial_entry") Object.assign(currentData, { kind: row.kind, description: row.description, amountCents: row.amount_cents, dueOn: row.due_on, occurredAt: row.occurred_at, category: row.category, status: row.status, updatedAt: row.updated_at });
    record = privateMcpPresentFields(currentData);
    const currentReferenceInput: Record<string, unknown> = {};
    for (const [key, dbColumn] of [["clientId", "client_id"], ["matterId", "matter_id"], ["caseId", "case_id"]] as const) {
      if (row[dbColumn] !== undefined && row[dbColumn] !== null) currentReferenceInput[key] = row[dbColumn];
    }
    const currentRelations = await privateMcpResolveLinks(env, actor.tenantId, currentReferenceInput, false);
    if (currentRelations.ok && currentRelations.links.length) record["Vínculos atuais"] = currentRelations.links.map((link) => link.label).join(" · ");
  }
  if (!isCreate && Object.keys(proposed).length === 0) return { ok: false as const, error: "preview_has_no_presentable_fields" };
  const preview = {
    ...(record ? { record } : {}),
    ...(Object.keys(proposed).length ? { proposed } : {}),
    ...(source ? { source } : {}),
    ...(links.length ? { links } : {}),
  };
  return { ok: true as const, preview };
}

async function cleanupPrivateMcpProposals(env: Bindings): Promise<void> {
  if (serviceMaintenanceEnabled(env)) return;
  try {
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(`UPDATE mcp_mutation_proposals SET payload_json = '{}', preview_json = '{}'
        WHERE expires_at <= ?1 OR used_at IS NOT NULL OR denied_at IS NOT NULL`).bind(now),
      env.DB.prepare("DELETE FROM mcp_authorization_consents WHERE expires_at <= ?1 OR used_at IS NOT NULL").bind(now),
      env.DB.prepare(`DELETE FROM mcp_oauth_provider_records WHERE record_key IN (
        SELECT record_key FROM mcp_oauth_provider_records WHERE expires_at <= ?1 ORDER BY expires_at LIMIT 1000)`).bind(Math.floor(Date.now() / 1000)),
    ]);
  } catch {
    // Until migration 0048 is applied, the scheduler remains independent of MCP.
  }
}

type PrivateMcpConsentState = {
  allowedTenantIds: string[];
  displayedScopes: string[];
};

async function privateMcpHandleHash(handle: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(handle)));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function storePrivateMcpConsent(
  env: Bindings,
  handle: string,
  session: PrivateMcpAuthorizationSession,
  memberships: Array<{ tenant_id: string; role: "owner" | "member" }>,
  displayedScopes: string[],
): Promise<boolean> {
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + 10 * 60_000).toISOString();
  const allowedTenantIds = [...new Set(memberships.map((membership) => membership.tenant_id))];
  const supported = new Set<string>(officeMcpScopes);
  const safeDisplayedScopes = [...new Set(displayedScopes.filter((scope) => supported.has(scope)))];
  if (!handle || handle.length > 512 || !allowedTenantIds.length || !safeDisplayedScopes.includes("office:connect")) return false;
  try {
    await env.DB.prepare("DELETE FROM mcp_authorization_consents WHERE expires_at <= ?1 OR used_at IS NOT NULL").bind(createdAt).run();
    const result = await env.DB.prepare(`INSERT INTO mcp_authorization_consents
      (handle_hash, user_id, session_id, allowed_tenant_ids_json, displayed_scopes_json, created_at, expires_at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
      WHERE EXISTS (SELECT 1 FROM session WHERE id = ?3 AND userId = ?2 AND expiresAt > ?6)
        AND EXISTS (SELECT 1 FROM tenant_memberships WHERE user_id = ?2 AND tenant_id IN (SELECT value FROM json_each(?4)))`)
      .bind(await privateMcpHandleHash(handle), session.user.id, session.session.id, JSON.stringify(allowedTenantIds),
        JSON.stringify(safeDisplayedScopes), createdAt, expiresAt).run();
    return result.meta.changes === 1;
  } catch {
    return false;
  }
}

async function consumePrivateMcpConsent(
  env: Bindings,
  handle: string,
  session: PrivateMcpAuthorizationSession,
): Promise<PrivateMcpConsentState | null> {
  if (!handle || handle.length > 512) return null;
  const usedAt = new Date().toISOString();
  const handleHash = await privateMcpHandleHash(handle);
  try {
    const result = await env.DB.prepare(`UPDATE mcp_authorization_consents SET used_at = ?1
      WHERE handle_hash = ?2 AND user_id = ?3 AND session_id = ?4 AND used_at IS NULL AND expires_at > ?1
        AND EXISTS (SELECT 1 FROM session WHERE id = ?4 AND userId = ?3 AND expiresAt > ?1)`)
      .bind(usedAt, handleHash, session.user.id, session.session.id).run();
    if (result.meta.changes !== 1) return null;
    const row = await env.DB.prepare(`SELECT allowed_tenant_ids_json, displayed_scopes_json
      FROM mcp_authorization_consents WHERE handle_hash = ?1 AND user_id = ?2 AND session_id = ?3 AND used_at = ?4`)
      .bind(handleHash, session.user.id, session.session.id, usedAt)
      .first<{ allowed_tenant_ids_json: string; displayed_scopes_json: string }>();
    if (!row) return null;
    const tenantIds = JSON.parse(row.allowed_tenant_ids_json) as unknown;
    const scopes = JSON.parse(row.displayed_scopes_json) as unknown;
    if (!Array.isArray(tenantIds) || !tenantIds.every((value) => typeof value === "string")
      || !Array.isArray(scopes) || !scopes.every((value) => typeof value === "string")) return null;
    return { allowedTenantIds: tenantIds, displayedScopes: scopes };
  } catch {
    return null;
  }
}

function privateMcpServices(env: Bindings): OfficeMcpServices {
  return {
    resolveActor: (props) => resolvePrivateMcpActor(env, props),
    async searchProcesses(actor, input) {
      const page = await workspaceSearch(env.DB, actor.tenantId, actor.userId, actor.role, {
        term: input.query, purpose: "find", scope: "all", types: ["case"],
        includeArchived: input.includeArchived, limit: input.limit,
        ...(input.cursor ? { cursor: input.cursor } : {}),
      });
      if (!page || !page.items.length) return { source: "Acervo salvo do escritório", checkedAt: new Date().toISOString(), items: [], nextCursor: null };
      const ids = page.items.map((item) => item.id);
      const placeholders = ids.map((_, index) => `?${index + 2}`).join(", ");
      const rows = await env.DB.prepare(`SELECT case_id, case_number, court_name, jurisdiction, label, status, updated_at
        FROM court_cases WHERE tenant_id = ?1 AND case_id IN (${placeholders}) AND deleted_at IS NULL
        ${input.includeArchived ? "" : "AND status = 'active'"}`)
        .bind(actor.tenantId, ...ids).all<Record<string, unknown>>();
      const byId = new Map(rows.results.map((row) => [String(row.case_id), row]));
      return {
        source: "Acervo salvo do escritório", checkedAt: page.checkedAt,
        items: page.items.flatMap((item) => { const row = byId.get(item.id); return row ? [privateMcpCaseSummary(row, env)] : []; }),
        nextCursor: page.nextCursor, archivedIncluded: input.includeArchived,
      };
    },
    async searchRecords(actor, kind, input) {
      const workspaceType = ({
        clients: "client",
        matters: "matter",
        tasks: "task",
        appointments: "appointment",
        financial_entries: "financial",
      } as const)[kind];
      const page = await workspaceSearch(env.DB, actor.tenantId, actor.userId, actor.role, {
        term: input.query,
        purpose: "find",
        scope: "all",
        types: [workspaceType],
        includeArchived: input.includeArchived,
        ...(input.cursor ? { cursor: input.cursor } : {}),
        limit: input.limit,
      });
      if (!page) return {
        source: "Acervo salvo do escritório",
        checkedAt: new Date().toISOString(),
        error: input.cursor ? "cursor_invalid_or_search_unavailable" : "search_unavailable",
      };
      return {
        source: "Acervo salvo do escritório",
        checkedAt: page.checkedAt,
        items: page.items.map((item) => privateMcpSearchResult(kind, item)),
        nextCursor: page.nextCursor,
        archivedIncluded: input.includeArchived,
      };
    },
    async readTimeline(actor, caseId, limit) {
      const tenantActor = privateMcpTenantSession(actor);
      const caseResponse = await getCourtCase(env, tenantActor, caseId);
      if (!caseResponse.ok) return null;
      const parsedCase = CourtCaseSchema.safeParse(await caseResponse.json());
      if (!parsedCase.success) return null;
      const [movementResponse, publicationResponse] = await Promise.all([
        readCourtMovements(env, tenantActor, caseId, limit),
        readCourtPublications(env, tenantActor, caseId, null, true, true, null, false, limit),
      ]);
      if (!movementResponse.ok || !publicationResponse.ok) return null;
      const movements = CourtMovementsResponseSchema.safeParse(await movementResponse.json());
      const publications = CourtPublicationsResponseSchema.safeParse(await publicationResponse.json());
      if (!movements.success || !publications.success) return null;
      const events = [
        ...movements.data.items.map((movement) => ({
          id: movement.sourceHash, kind: "movimentação" as const, title: movement.name, eventAt: movement.sourceDate,
          eventDateSource: "data do movimento" as const, movementCode: movement.code, source: movement.source,
          capturedAt: movement.firstSeenAt, lastObservedAt: movement.lastSeenAt, tribunalGrade: movement.grade,
        })),
        ...publications.data.items.map((publication) => {
          const movement = publication.details?.movement;
          return {
            id: publication.sourceHash, kind: "publicação" as const,
            title: movement?.title ?? publication.details?.documentType ?? publication.communicationType ?? "Publicação DJEN",
            eventAt: movement?.occurredOn ?? publication.availableOn ?? publication.firstSeenAt,
            eventDateSource: movement?.occurredOn ? "data do ato mencionada na publicação" as const
              : publication.availableOn ? "data de disponibilização DJEN" as const : "data de captura pelo app" as const,
            communicationType: publication.communicationType, movementSequence: movement?.sequence ?? null,
            movementDate: movement?.occurredOn ?? null, availableOn: publication.availableOn, source: "DJEN" as const,
            capturedAt: publication.firstSeenAt, lastObservedAt: publication.lastSeenAt,
            reviewStatus: publication.review.status, officialUrl: publication.certificateUrl,
          };
        }),
      ].sort((left, right) => right.eventAt.localeCompare(left.eventAt) || left.kind.localeCompare(right.kind) || left.id.localeCompare(right.id));
      return {
        source: "Registros já salvos no app", checkedAt: new Date().toISOString(),
        case: { id: parsedCase.data.id, caseNumber: parsedCase.data.caseNumber,
          title: parsedCase.data.label || parsedCase.data.caseNumber || parsedCase.data.courtName,
          courtName: parsedCase.data.courtName, jurisdiction: parsedCase.data.jurisdiction,
          status: parsedCase.data.status, updatedAt: parsedCase.data.updatedAt,
          caseUrl: privateMcpCaseUrl(env, parsedCase.data.id) },
        sources: {
          movements: { name: "DataJud/CNJ", url: movements.data.sourceUrl, status: movements.data.sync.status,
            checkedAt: movements.data.sync.checkedAt, sourceUpdatedAt: movements.data.sync.sourceUpdatedAt,
            returnedCount: movements.data.sync.returnedCount, warningCode: movements.data.sync.warningCode },
          publications: { name: "DJEN", url: publications.data.sourceUrl, status: publications.data.sync.status,
            environment: publications.data.sync.environment, checkedAt: publications.data.sync.checkedAt,
            returnedCount: publications.data.sync.returnedCount, warningCode: publications.data.sync.warningCode },
        },
        events: events.slice(0, limit),
        hasMore: movements.data.hasMore || publications.data.nextCursor !== null || events.length > limit,
        note: "A data de disponibilização não confirma prazo judicial. Confira o ato e qualquer prazo no sistema oficial do tribunal.",
      };
    },
    async listPublications(actor, caseId, cursor, limit) {
      const response = await readCourtPublications(env, privateMcpTenantSession(actor), caseId, cursor, true, true, null, false, limit);
      if (!response.ok) return null;
      const parsed = CourtPublicationsResponseSchema.safeParse(await response.json());
      if (!parsed.success) return null;
      return {
        source: "DJEN · registros já salvos no app", checkedAt: parsed.data.sync.checkedAt, sync: parsed.data.sync,
        items: parsed.data.items.map((publication) => ({ id: publication.sourceHash, tribunal: publication.tribunalCode,
          communicationType: publication.communicationType,
          title: publication.details?.movement?.title ?? publication.details?.documentType ?? publication.communicationType ?? "Publicação DJEN",
          details: publication.details ? {
            ...(publication.details.movement ? { movement: publication.details.movement } : {}),
            ...(publication.details.documentType ? { documentType: publication.details.documentType } : {}),
            ...(publication.details.courtUnit ? { courtUnit: publication.details.courtUnit } : {}),
            ...(publication.details.caseClass ? { caseClass: publication.details.caseClass } : {}),
            ...(publication.details.communicationNumber ? { communicationNumber: publication.details.communicationNumber } : {}),
          } : null, movementSequence: publication.details?.movement?.sequence ?? null,
          movementDate: publication.details?.movement?.occurredOn ?? null, availableOn: publication.availableOn,
          capturedAt: publication.firstSeenAt, lastObservedAt: publication.lastSeenAt,
          reviewStatus: publication.review.status, officialUrl: publication.certificateUrl })),
        nextCursor: parsed.data.nextCursor,
        note: "Conteúdo limitado a campos estruturados já salvos. A data de disponibilização não confirma prazo judicial.",
      };
    },
    async listRecords(actor, kind, limit) {
      const tenantActor = privateMcpTenantSession(actor);
      let response: Response;
      if (kind === "clients") response = await clients(privateMcpRequest("/api/clients"), env, tenantActor);
      else if (kind === "cases") response = await listCourtCases(privateMcpRequest("/api/court-cases?scope=all"), env, tenantActor);
      else if (kind === "financial_entries") response = await listFinancialEntries(privateMcpRequest("/api/financial-entries"), env, tenantActor);
      else response = await listItems(privateMcpRequest(`/api/${kind}`), env, tenantActor,
        kind === "matters" ? "matter" : kind === "tasks" ? "task" : "appointment");
      const value = await response.json().catch(() => null) as Record<string, unknown> | null;
      if (!response.ok || !value || !Array.isArray(value.items)) return { source: "API do escritório", checkedAt: new Date().toISOString(), error: "records_unavailable" };
      const projectedItems = value.items.flatMap((item) => {
        const projected = privateMcpRecord(kind, item);
        return projected ? [projected] : [];
      });
      return {
        source: "Acervo salvo do escritório", checkedAt: new Date().toISOString(),
        items: projectedItems.slice(0, limit),
        ...(typeof value.nextCursor === "string" || value.nextCursor === null ? { nextCursor: value.nextCursor } : {}),
        ...(projectedItems.length > limit ? { truncated: true } : {}),
      };
    },
    async readFinancialSummary(actor) {
      const response = await financialSummary(privateMcpRequest("/api/financial-summary"), env, privateMcpTenantSession(actor));
      return await privateMcpApiResult(response);
    },
    async listDeadlines(actor, limit) {
      try {
        const rows = await env.DB.prepare(`SELECT t.task_id, t.title, t.scheduled_on AS due_on, t.deadline_base_on,
            t.deadline_confirmed_at, t.status, t.updated_at, t.deadline_case_id AS case_id,
            t.deadline_publication_hash AS publication_hash, c.case_number, c.court_name,
            p.tribunal_code, p.communication_type, p.available_on, p.source_environment, p.first_seen_at
          FROM tasks t JOIN court_cases c ON c.tenant_id = t.tenant_id AND c.case_id = t.deadline_case_id
          JOIN court_publications p ON p.tenant_id = t.tenant_id AND p.case_id = t.deadline_case_id AND p.source_hash = t.deadline_publication_hash
          WHERE t.tenant_id = ?1 AND t.deleted_at IS NULL AND t.deadline_confirmed_at IS NOT NULL
          ORDER BY t.scheduled_on, t.task_id LIMIT ?2`).bind(actor.tenantId, limit).all<Record<string, unknown>>();
        return {
          source: "Agenda do escritório · prazos confirmados pela advogada", checkedAt: new Date().toISOString(),
          items: rows.results.map((row) => ({ id: row.task_id, title: row.title, status: row.status,
            baseOn: row.deadline_base_on, dueOn: row.due_on, confirmedAt: row.deadline_confirmed_at,
            updatedAt: row.updated_at, caseId: row.case_id, caseNumber: row.case_number, courtName: row.court_name,
            publication: { source: "DJEN", tribunal: row.tribunal_code, communicationType: row.communication_type,
              availableOn: row.available_on, capturedAt: row.first_seen_at,
              officialUrl: djenCertificateUrl(String(row.publication_hash), row.source_environment as DjenEnvironment) },
          })),
        };
      } catch { return { source: "Agenda do escritório", checkedAt: new Date().toISOString(), error: "deadlines_unavailable" }; }
    },
    async refreshMovements(actor, caseId) {
      // This function calls the domain handler directly, so repeat the REST
      // route's owner-only guard instead of relying on route dispatch checks.
      if (actor.role !== "owner") return { ok: false, error: "owner_required" };
      const limited = await privateMcpRateLimit(env, actor, true);
      if (limited) return privateMcpApiResult(limited);
      const response = await courtMovements(privateMcpRequest(`/api/court-cases/${caseId}/movements`, "POST"), env, privateMcpTenantSession(actor), caseId);
      const result = await privateMcpApiResult(response);
      return { ...result, source: "DataJud/CNJ", checkedAt: new Date().toISOString(), note: "O resultado não confirma cobertura integral nem substitui o sistema oficial do tribunal." };
    },
    async refreshPublications(actor, caseId) {
      if (actor.role !== "owner") return { ok: false, error: "owner_required" };
      const limited = await privateMcpRateLimit(env, actor, true);
      if (limited) return privateMcpApiResult(limited);
      const publicationRequestBase = env.DJEN_TEST_FIXTURES === "true" ? "http://127.0.0.1" : "https://mcp.internal";
      const response = await syncCourtPublications(new Request(`${publicationRequestBase}/api/court-cases/${encodeURIComponent(caseId)}/publications/sync`, {
        method: "POST", headers: { "Content-Type": "application/json", "CF-Ray": crypto.randomUUID() },
      }), env,
        { tenant: { id: actor.tenantId }, user: { id: actor.userId } }, caseId);
      const result = await privateMcpApiResult(response);
      return { ...result, source: "DJEN", checkedAt: new Date().toISOString(), note: "Cobertura não confirmada. Verifique o portal oficial; disponibilidade não confirma prazo nem ciência." };
    },
    async prepareMutation(actor, input) {
      const parsed = officeMcpMutationInputSchema.safeParse(input);
      if (!parsed.success) return { ok: false, error: "invalid_operation" };
      const mutation = parsed.data.operation === "case.create" && actor.role === "owner" && !parsed.data.data.assignment
        ? { ...parsed.data, data: { ...parsed.data.data, assignment: { leadUserId: actor.userId, collaboratorUserIds: [] } } }
        : parsed.data;
      const preview = await privateMcpMutationPreview(env, actor, mutation);
      if (!preview.ok) return preview;
      if ((mutation.operation === "task.create" || mutation.operation === "appointment.create") && mutation.addToGoogleCalendar) {
        if (mutation.operation === "task.create" && !mutation.data.scheduledOn) {
          return { ok: false, error: "google_calendar_requires_task_date" };
        }
        preview.preview.proposed = { ...preview.preview.proposed, "Adicionar ao Google Agenda": true };
      }
      return createPrivateMcpProposal(env, actor, "office", mutation.operation, mutation, preview.preview, false);
    },
    async prepareBulkRemoval(actor, input) {
      const parsed = officeMcpBulkRemovalSchema.safeParse(input);
      if (!parsed.success) return { ok: false, error: "invalid_bulk_removal" };
      const labels: string[] = [];
      for (const item of parsed.data.items) {
        const preview = await privateMcpMutationPreview(env, actor, item);
        if (!preview.ok) return preview;
        const record = preview.preview.record;
        const label = record && Object.entries(record).find(([key, value]) =>
          ["Nome", "Título", "Identificação", "Descrição", "Número do processo"].includes(key)
            && typeof value === "string" && value.trim())?.[1];
        if (typeof label !== "string") return { ok: false, error: "bulk_record_cannot_be_identified" };
        labels.push(label);
      }
      return createPrivateMcpProposal(env, actor, "office", "bulk.remove", parsed.data, {
        proposed: { "Total de registros": labels.length, Registros: labels },
      }, true);
    },
    async confirmMutation(actor, proposalId) {
      const limited = await privateMcpRateLimit(env, actor);
      if (limited) return privateMcpApiResult(limited);
      const proposal = await consumePrivateMcpProposal(env, actor, proposalId, "office");
      if (!proposal.ok) return proposal.error === "proposal_already_used"
        ? privateMcpReconcileConsumedProposal(env, actor, proposalId, "office") : proposal;
      if (proposal.operation === "bulk.remove") {
        const batch = officeMcpBulkRemovalSchema.safeParse(proposal.payload);
        const outcomes: Array<{ index: number; status: number | null }> = [];
        if (batch.success) {
          for (const [index, item] of batch.data.items.entries()) {
            try {
              const response = await executePrivateMcpMutation(env, actor, item, crypto.randomUUID());
              outcomes.push({ index: index + 1, status: response.status });
              if (!response.ok) break;
            } catch {
              outcomes.push({ index: index + 1, status: null });
              break;
            }
          }
        }
        const completed = batch.success && outcomes.length === batch.data.items.length
          && outcomes.every(({ status }) => status !== null && status >= 200 && status < 300);
        const result: PrivateMcpExecutionResult = completed
          ? { state: "completed", operation: proposal.operation, proof: "response", completedAt: new Date().toISOString() }
          : { state: "uncertain", operation: proposal.operation, error: "bulk_incomplete_check_history_before_retry" };
        await privateMcpStoreExecutionResult(env, actor, proposalId, "office", result);
        return { ok: completed, outcomes, ...(completed ? {} : { error: result.state === "uncertain" ? result.error : undefined }) };
      }
      const parsed = officeMcpMutationInputSchema.safeParse(proposal.payload);
      if (!parsed.success || parsed.data.operation !== proposal.operation) {
        const failed: PrivateMcpExecutionResult = { state: "failed", operation: proposal.operation, status: 409, error: "proposal_invalid" };
        const saved = await privateMcpStoreExecutionResult(env, actor, proposalId, "office", failed);
        return privateMcpConfirmationOutcome(saved ?? failed, false);
      }
      let response: Response | null = null;
      try { response = await executePrivateMcpMutation(env, actor, parsed.data, proposalId); }
      catch { /* reconcile through the request-id audit; never execute this proposal twice */ }
      const outcome = await privateMcpCompleteMutation(env, actor, proposalId, "office", proposal.operation, response);
      if (!response?.ok || (parsed.data.operation !== "task.create" && parsed.data.operation !== "appointment.create")
        || !parsed.data.addToGoogleCalendar) return outcome;
      const created = z.object({ item: z.object({ id: OpaqueIdSchema }) }).safeParse(await response.json().catch(() => null));
      if (!created.success) return { ...outcome, googleCalendar: "not_confirmed" };
      const target = { kind: parsed.data.operation === "task.create" ? "task" : "appointment", id: created.data.item.id };
      try {
        const event = await handleGoogleCalendar(new Request("https://mcp.internal/api/google-calendar/events", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(target),
        }), env, actor, await integrationEncryptionKey(env));
        return { ...outcome, googleCalendar: event.ok ? "added" : "not_confirmed" };
      } catch { return { ...outcome, googleCalendar: "not_confirmed" }; }
    },
    async prepareDeadline(actor, input: OfficeMcpDeadlineInput) {
      const parsed = officeMcpDeadlineInputSchema.safeParse(input);
      if (!parsed.success) return { ok: false, error: "invalid_deadline" };
      const activeSource = await env.DB.prepare(`SELECT p.communication_type, p.available_on, p.tribunal_code, p.details_json,
          c.case_number, c.court_name FROM court_publications p JOIN court_cases c
          ON c.tenant_id = p.tenant_id AND c.case_id = p.case_id
          WHERE p.tenant_id = ?1 AND p.case_id = ?2 AND p.source_hash = ?3
            AND p.source_environment = 'production' AND p.deadline_source_inactive = 0
            AND c.status = 'active' AND c.deleted_at IS NULL`)
        .bind(actor.tenantId, parsed.data.caseId, parsed.data.publicationHash)
        .first<Record<string, unknown>>();
      if (!activeSource) return { ok: false, error: "deadline_publication_unavailable" };
      const sourceDetails = privateMcpDeadlineSourceDetails(activeSource.details_json);
      if (!sourceDetails) return { ok: false, error: "deadline_source_details_unavailable" };
      const existingRows = await env.DB.prepare(`SELECT title, deadline_base_on AS base_on, scheduled_on AS due_on, status, updated_at
        FROM tasks WHERE tenant_id = ?1 AND deadline_case_id = ?2 AND deadline_publication_hash = ?3 AND deleted_at IS NULL
        ORDER BY created_at DESC, task_id LIMIT 2`)
        .bind(actor.tenantId, parsed.data.caseId, parsed.data.publicationHash)
        .all<{ title: string; base_on: string | null; due_on: string | null; status: string; updated_at: string }>();
      if (existingRows.results.length > 1) return { ok: false, error: "deadline_source_ambiguous" };
      const current = existingRows.results[0];
      const state = privateMcpDeadlineProposalState(current ? {
        title: current.title,
        baseOn: current.base_on,
        dueOn: current.due_on,
        status: current.status,
        updatedAt: current.updated_at,
      } : null, parsed.data.data.expectedUpdatedAt);
      if (!state.ok) return state;
      const payload = parsed.data;
      const caseLabel = String(activeSource.case_number || activeSource.court_name);
      const preview = {
        ...(state.record ? { record: state.record } : {}),
        proposed: {
          title: payload.data.title,
          baseOn: payload.data.baseOn,
          dueOn: payload.data.dueOn,
        },
        source: {
          source: "DJEN",
          tribunal: activeSource.tribunal_code,
          communicationType: activeSource.communication_type,
          availableOn: activeSource.available_on,
          ...sourceDetails,
          notes: "A data-base e o vencimento foram informados e confirmados pela advogada; não foram calculados pelo app.",
        },
        links: [{ type: "processo" as const, label: caseLabel }],
      };
      const proposalOperation = privateMcpDeadlineProposalOperation(payload.data.expectedUpdatedAt);
      return createPrivateMcpProposal(env, actor, "deadline", proposalOperation, payload, preview, false);
    },
    async confirmDeadline(actor, proposalId) {
      const limited = await privateMcpRateLimit(env, actor);
      if (limited) return privateMcpApiResult(limited);
      const proposal = await consumePrivateMcpProposal(env, actor, proposalId, "deadline");
      if (!proposal.ok) return proposal.error === "proposal_already_used"
        ? privateMcpReconcileConsumedProposal(env, actor, proposalId, "deadline") : proposal;
      const parsed = officeMcpDeadlineInputSchema.safeParse(proposal.payload);
      if (!parsed.success || parsed.data.operation !== "deadline.create"
        || privateMcpDeadlineProposalOperation(parsed.data.data.expectedUpdatedAt) !== proposal.operation) {
        const failed: PrivateMcpExecutionResult = { state: "failed", operation: proposal.operation, status: 409, error: "proposal_invalid" };
        const saved = await privateMcpStoreExecutionResult(env, actor, proposalId, "deadline", failed);
        return privateMcpConfirmationOutcome(saved ?? failed, false);
      }
      let response: Response | null = null;
      try {
        response = await saveCourtPublicationDeadline(
          privateMcpRequest(`/api/court-cases/${parsed.data.caseId}/publications/${parsed.data.publicationHash}/deadline`, "POST", parsed.data.data, proposalId),
          env, privateMcpTenantSession(actor), parsed.data.caseId, parsed.data.publicationHash,
        );
      } catch { /* reconcile through the request-id audit; never execute this proposal twice */ }
      return privateMcpCompleteMutation(env, actor, proposalId, "deadline", proposal.operation, response);
    },
  };
}

type PrivateMcpAuthorizationSession = {
  user: { id: string; name: string; email: string };
  session: { id: string; createdAt: string };
};

function privateMcpHtml(body: string, status = 200, baseHeaders?: HeadersInit): Response {
  const headers = new Headers(baseHeaders);
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.set("Content-Security-Policy", "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; style-src 'unsafe-inline'");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Frame-Options", "DENY");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Márcia Escritório · acesso ao plugin</title><style>
    :root{font-family:system-ui,sans-serif;color:#2d2020;background:#f7f4ef}body{margin:0;padding:32px 16px}main{max-width:620px;margin:4vh auto;background:#fff;border:1px solid #e8ded8;border-radius:16px;padding:28px;box-shadow:0 8px 28px #2d202010}h1{font-family:Georgia,serif;font-size:28px;margin:0 0 12px}p{line-height:1.55;color:#665a56}label{display:block;margin:14px 0}input,select,button{font:inherit}select{width:100%;padding:12px;border:1px solid #998982;border-radius:10px;background:#fff}button{width:100%;margin-top:16px;padding:13px;border:0;border-radius:10px;background:#6f2a38;color:#fff;font-weight:700;cursor:pointer}.secondary{background:#fff;color:#6f2a38;border:1px solid #998982}small{color:#746964}section{border-top:1px solid #e8ded8;margin-top:22px;padding-top:10px}.warning{padding:12px;border-radius:10px;background:#fbf1e2;color:#5f4721}
    </style></head><body><main>${body}</main></body></html>`, { status, headers });
}

function privateMcpEscape(value: unknown): string {
  return String(value).replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

function privateMcpLoginRedirect(request: Request, env: Bindings): Response {
  try {
    const issuer = new URL(env.MCP_ISSUER_URL ?? "");
    const web = new URL(env.WEB_ORIGIN);
    const target = new URL("/authorize", issuer);
    target.search = new URL(request.url).search;
    const login = new URL("/login", web);
    login.searchParams.set("continueTo", target.toString());
    return new Response(null, { status: 303, headers: { ...apiSecurityHeaders, Location: login.toString(), "Cache-Control": "no-store" } });
  } catch {
    return privateMcpHtml("<h1>Não foi possível iniciar o acesso</h1><p>O endereço de login do escritório não está configurado para este ambiente.</p>", 503);
  }
}

async function privateMcpCurrentSession(request: Request, env: Bindings, ctx: ExecutionContext): Promise<PrivateMcpAuthorizationSession | null> {
  const session = await createAuth(env, false, ctx).api.getSession({ headers: request.headers });
  if (!session?.user?.id || !session.session?.id) return null;
  if (!await env.DB.prepare("SELECT id FROM user WHERE id = ?1 AND disabledAt IS NULL").bind(session.user.id).first()) return null;
  return {
    user: { id: session.user.id, name: session.user.name, email: session.user.email },
    session: { id: session.session.id, createdAt: new Date(session.session.createdAt).toISOString() },
  };
}

async function privateMcpMemberships(env: Bindings, userId: string) {
  return env.DB.prepare(`SELECT membership.tenant_id, membership.role FROM tenant_memberships membership
    JOIN organizations organization ON organization.tenant_id = membership.tenant_id
    WHERE membership.user_id = ?1 ORDER BY membership.created_at, membership.tenant_id LIMIT 25`)
    .bind(userId).all<{ tenant_id: string; role: "owner" | "member" }>();
}

async function privateMcpConnections(request: Request, env: Bindings, ctx: ExecutionContext, cors: Headers): Promise<Response> {
  try {
    const session = await privateMcpCurrentSession(request, env, ctx);
    if (!session) return jsonResponse({ error: "unauthorized" }, 401, cors);
    const path = new URL(request.url).pathname;
    const now = new Date().toISOString();
    if (path === "/api/mcp/connections" && request.method === "GET") {
      const rows = await env.DB.prepare(`SELECT grant_id, tenant_id, client_id, scopes_json, authorized_at, last_used_at,
        expires_at, revoked_at, provider_grant_id FROM mcp_oauth_grants WHERE user_id = ?1 ORDER BY authorized_at DESC LIMIT 100`)
        .bind(session.user.id).all<{ grant_id: string; tenant_id: string; client_id: string; scopes_json: string; authorized_at: string; last_used_at: string | null; expires_at: string; revoked_at: string | null; provider_grant_id: string | null }>();
      return jsonResponse(McpConnectionsResponseSchema.parse({ items: rows.results.map((row) => ({
        grantId: row.grant_id, tenantId: row.tenant_id, clientId: row.client_id, scopes: JSON.parse(row.scopes_json),
        authorizedAt: row.authorized_at, lastUsedAt: row.last_used_at, expiresAt: row.expires_at,
        status: row.revoked_at ? "revoked" : row.expires_at <= now ? "expired" : row.provider_grant_id ? "active" : "pending",
      })) }), 200, cors);
    }
    const match = /^\/api\/mcp\/connections\/([^/]+)\/revoke$/.exec(path);
    if (!match || request.method !== "POST" || !z.string().uuid().safeParse(match[1]).success) return jsonResponse({ error: "not_found" }, 404, cors);
    const result = await env.DB.prepare(`UPDATE mcp_oauth_grants SET revoked_at = COALESCE(revoked_at, ?1),
      revocation_reason = COALESCE(revocation_reason, 'user_revoked') WHERE grant_id = ?2 AND user_id = ?3 RETURNING grant_id`)
      .bind(now, match[1], session.user.id).first<{ grant_id: string }>();
    if (!result) return jsonResponse({ error: "not_found" }, 404, cors);
    return jsonResponse({ status: "revoked" }, 200, cors);
  } catch {
    console.warn("mcp_connections_unavailable");
    return jsonResponse({ error: "temporarily_unavailable" }, 503, cors);
  }
}

async function privateMcpPendingActions(request: Request, env: Bindings, ctx: ExecutionContext, cors: Headers): Promise<Response> {
  let appSession: PrivateMcpAuthorizationSession | null;
  try { appSession = await privateMcpCurrentSession(request, env, ctx); }
  catch { return jsonResponse({ error: "session_unavailable" }, 503, cors); }
  if (!appSession) return jsonResponse({ error: "unauthorized" }, 401, cors);

  if (new URL(request.url).pathname === "/api/mcp/pending-actions") {
    if (request.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405, { ...Object.fromEntries(cors.entries()), Allow: "GET, OPTIONS" });
    try {
      const [memberships, rows] = await Promise.all([
        env.DB.prepare(`SELECT membership.tenant_id, membership.role FROM tenant_memberships membership
          JOIN organizations organization ON organization.tenant_id = membership.tenant_id
          WHERE membership.user_id = ?1 ORDER BY membership.created_at, membership.tenant_id LIMIT 100`)
          .bind(appSession.user.id).all<{ tenant_id: string; role: "owner" | "member" }>(),
        env.DB.prepare(`SELECT proposal.proposal_id, proposal.tenant_id, proposal.proposal_kind,
            proposal.operation, proposal.preview_json, proposal.created_at, proposal.expires_at, proposal.approved_at,
            proposal.used_at, proposal.denied_at, json_extract(proposal.execution_result_json, '$.state') AS execution_state
          FROM mcp_mutation_proposals proposal
          JOIN tenant_memberships membership
            ON membership.tenant_id = proposal.tenant_id AND membership.user_id = proposal.user_id
          JOIN organizations organization ON organization.tenant_id = proposal.tenant_id
          WHERE proposal.user_id = ?1 AND (
            (COALESCE(proposal.used_at, proposal.denied_at) >= ?3)
            OR (proposal.requires_app_approval = 1 AND proposal.expires_at > ?2 AND proposal.used_at IS NULL AND proposal.denied_at IS NULL
              AND (proposal.approved_at IS NULL OR proposal.approved_by_user_id = proposal.user_id)
              AND EXISTS (SELECT 1 FROM mcp_oauth_grants WHERE grant_id = proposal.grant_id AND tenant_id = proposal.tenant_id
                AND user_id = proposal.user_id AND revoked_at IS NULL AND expires_at > ?2)))
          ORDER BY (COALESCE(proposal.used_at, proposal.denied_at) IS NOT NULL) ASC,
            proposal.created_at DESC, proposal.proposal_id ASC LIMIT 100`)
          .bind(appSession.user.id, new Date().toISOString(), new Date(Date.now() - 30 * 86_400_000).toISOString()).all<{
            proposal_id: string; tenant_id: string; proposal_kind: "office" | "deadline"; operation: string;
            preview_json: string; created_at: string; expires_at: string; approved_at: string | null;
            used_at: string | null; denied_at: string | null; execution_state: string | null;
          }>(),
      ]);
      const labels = new Map(memberships.results.map((membership, index) => [
        membership.tenant_id,
        memberships.results.length === 1 ? "Seu escritório" : `Escritório ${index + 1}`,
      ]));
      const items = rows.results.flatMap<z.infer<typeof McpPendingActionsResponseSchema>["items"][number]>((row) => {
        const tenantLabel = labels.get(row.tenant_id);
        if (!tenantLabel) return [];
        const finishedAt = row.used_at ?? row.denied_at;
        if (finishedAt) return [{
          proposalId: row.proposal_id, tenantId: row.tenant_id, tenantLabel, proposalKind: row.proposal_kind,
          operation: row.operation, preview: null, createdAt: row.created_at, expiresAt: row.expires_at,
          finishedAt,
          status: row.denied_at ? "denied" as const
            : row.execution_state === "completed" ? "completed" as const
            : row.execution_state === "failed" ? "failed" as const : "uncertain" as const,
        }];
        let preview: unknown;
        try { preview = JSON.parse(row.preview_json) as unknown; }
        catch { return []; }
        const parsedPreview = McpPendingActionPreviewSchema.safeParse(preview);
        if (!parsedPreview.success) return [];
        return [{
          proposalId: row.proposal_id,
          tenantId: row.tenant_id,
          tenantLabel,
          proposalKind: row.proposal_kind,
          operation: row.operation,
          preview: parsedPreview.data,
          createdAt: row.created_at,
          expiresAt: row.expires_at,
          status: row.approved_at ? "approved" as const : "pending" as const,
        }];
      });
      return jsonResponse(McpPendingActionsResponseSchema.parse({ items }), 200, cors);
    } catch {
      return jsonResponse({ error: "pending_actions_unavailable" }, 503, cors);
    }
  }

  const match = /^\/api\/mcp\/pending-actions\/([0-9a-f-]{36})\/(approve|deny|revoke)$/i.exec(new URL(request.url).pathname);
  if (!match) return jsonResponse({ error: "not_found" }, 404, cors);
  if (request.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405, { ...Object.fromEntries(cors.entries()), Allow: "POST, OPTIONS" });

  const limited = await mutationRateLimitResponse(
    env,
    ["user", appSession.user.id, "mcp-pending-actions-write"],
    apiRateLimitPolicies.authenticatedWrites,
  );
  if (limited) return secureApiResponse(limited, cors);
  const contentType = request.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "application/json") return jsonResponse({ error: "json_body_required" }, 415, cors);
  const contentLength = Number(request.headers.get("Content-Length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 1_024) return jsonResponse({ error: "request_too_large" }, 413, cors);
  let body: unknown;
  try {
    if (!request.body) return jsonResponse({ error: "invalid_request" }, 400, cors);
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 1_024) {
        await reader.cancel();
        return jsonResponse({ error: "request_too_large" }, 413, cors);
      }
      chunks.push(part.value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch { return jsonResponse({ error: "invalid_request" }, 400, cors); }
  if (!z.object({}).strict().safeParse(body).success) return jsonResponse({ error: "invalid_request" }, 400, cors);

  const proposalId = match[1]!.toLowerCase();
  const decision = match[2] as "approve" | "deny" | "revoke";
  const now = new Date().toISOString();
  try {
    const proposal = await env.DB.prepare(`SELECT proposal.tenant_id, proposal.grant_id, proposal.expires_at, proposal.used_at,
        proposal.approved_at, proposal.denied_at
      FROM mcp_mutation_proposals proposal
      JOIN tenant_memberships membership
        ON membership.tenant_id = proposal.tenant_id AND membership.user_id = proposal.user_id
      JOIN organizations organization ON organization.tenant_id = proposal.tenant_id
      WHERE proposal.proposal_id = ?1 AND proposal.user_id = ?2 AND proposal.requires_app_approval = 1 LIMIT 1`)
      .bind(proposalId, appSession.user.id)
      .first<{ tenant_id: string; grant_id: string; expires_at: string; used_at: string | null; approved_at: string | null; denied_at: string | null }>();
    if (!proposal) return jsonResponse({ error: "proposal_not_found" }, 404, cors);
    if (proposal.expires_at <= now) return jsonResponse({ error: "proposal_expired" }, 409, cors);
    if (proposal.used_at) return jsonResponse({ error: "proposal_already_used" }, 409, cors);
    if (proposal.denied_at || (decision !== "revoke" && proposal.approved_at)) return jsonResponse({ error: "proposal_already_decided" }, 409, cors);
    if (decision === "revoke" && !proposal.approved_at) return jsonResponse({ error: "proposal_not_approved" }, 409, cors);

    const decisionAt = new Date().toISOString();
    const update = decision === "approve"
      ? await env.DB.prepare(`UPDATE mcp_mutation_proposals SET approved_at = ?1, approved_by_user_id = ?2, approved_session_id = ?3
          WHERE tenant_id = ?4 AND proposal_id = ?5 AND user_id = ?2 AND expires_at > ?1
            AND used_at IS NULL AND approved_at IS NULL AND denied_at IS NULL
            AND EXISTS (SELECT 1 FROM tenant_memberships WHERE tenant_id = ?4 AND user_id = ?2)
            AND EXISTS (SELECT 1 FROM session WHERE id = ?3 AND userId = ?2 AND expiresAt > ?1)
            AND EXISTS (SELECT 1 FROM mcp_oauth_grants WHERE grant_id = ?6 AND tenant_id = ?4 AND user_id = ?2 AND revoked_at IS NULL AND expires_at > ?1)`)
          .bind(decisionAt, appSession.user.id, appSession.session.id, proposal.tenant_id, proposalId, proposal.grant_id).run()
      : await env.DB.prepare(`UPDATE mcp_mutation_proposals SET denied_at = ?1, denied_by_user_id = ?2, denied_session_id = ?3,
            payload_json = '{}', preview_json = '{}'
          WHERE tenant_id = ?4 AND proposal_id = ?5 AND user_id = ?2 AND expires_at > ?1
            AND used_at IS NULL AND denied_at IS NULL
            AND ${decision === "revoke" ? "approved_at IS NOT NULL" : "approved_at IS NULL"}
            AND EXISTS (SELECT 1 FROM tenant_memberships WHERE tenant_id = ?4 AND user_id = ?2)
            AND EXISTS (SELECT 1 FROM session WHERE id = ?3 AND userId = ?2 AND expiresAt > ?1)`)
          .bind(decisionAt, appSession.user.id, appSession.session.id, proposal.tenant_id, proposalId).run();
    if (Number(update.meta.changes ?? 0) !== 1) return jsonResponse({ error: "decision_conflict_or_session_expired" }, 409, cors);
    return jsonResponse(McpPendingActionDecisionResponseSchema.parse({
      status: decision === "approve" ? "approved" : decision === "revoke" ? "revoked" : "denied",
    }), 200, cors);
  } catch {
    return jsonResponse({ error: "decision_unavailable" }, 503, cors);
  }
}

function privateMcpOAuthError(error: unknown): Response {
  if (error instanceof AuthorizationError && error.redirectTo) return Response.redirect(error.redirectTo, 302);
  if (error instanceof CimdFetchError) {
    return privateMcpHtml("<h1>Não foi possível verificar o aplicativo</h1><p>Confira a conexão e tente iniciar o vínculo pelo ChatGPT novamente.</p>", 400);
  }
  if (error instanceof AuthorizationError) {
    return privateMcpHtml(`<h1>Solicitação não aceita</h1><p>${privateMcpEscape(error.description)}</p><p>Feche esta janela e inicie a conexão novamente pelo ChatGPT.</p>`, 400);
  }
  return privateMcpHtml("<h1>Não foi possível continuar</h1><p>O serviço de autorização encontrou um erro. Tente iniciar a conexão novamente pelo ChatGPT.</p>", 500);
}

async function privateMcpAuthorize(request: Request, env: Bindings, ctx: ExecutionContext, oauth: OAuthHelpers): Promise<Response> {
  if (new URL(request.url).pathname !== "/authorize") return jsonResponse({ error: "not_found" }, 404);
  if (request.method !== "GET" && request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  let authRequest;
  if (request.method === "GET") {
    if (env.MCP_CHATGPT_STATIC_CLIENT_ENABLED === "true") {
      if (new URL(request.url).searchParams.get("client_id") !== trustedChatGptOAuthClient.clientId) {
        return privateMcpHtml("<h1>Cliente não autorizado</h1><p>Este ambiente local aceita somente a conexão oficial do ChatGPT.</p>", 400);
      }
      try {
        if (!env.OAUTH_KV || !await ensureTrustedChatGptOAuthClient(env.OAUTH_KV)) {
          return privateMcpHtml("<h1>Configuração OAuth indisponível</h1><p>O cadastro seguro do cliente ChatGPT não pôde ser confirmado. Tente novamente mais tarde.</p>", 503);
        }
      } catch {
        return privateMcpHtml("<h1>Configuração OAuth indisponível</h1><p>O cadastro seguro do cliente ChatGPT não pôde ser confirmado. Tente novamente mais tarde.</p>", 503);
      }
    }
    try { authRequest = await oauth.parseAuthRequest(request); }
    catch (error) { return privateMcpOAuthError(error); }
  }

  const session = await privateMcpCurrentSession(request, env, ctx);
  if (!session) return request.method === "GET"
    ? privateMcpLoginRedirect(request, env)
    : privateMcpHtml("<h1>Sessão encerrada</h1><p>Entre novamente no escritório e inicie a conexão do plugin outra vez.</p>", 401);
  const memberships = await privateMcpMemberships(env, session.user.id);
  if (!memberships.results.length) {
    return privateMcpHtml("<h1>Conta sem acesso ao escritório</h1><p>Esta conta não possui um vínculo ativo com um escritório.</p>", 403);
  }

  if (request.method === "POST") {
    let form: FormData;
    try {
      const contentLength = Number(request.headers.get("Content-Length") ?? "0");
      if (contentLength > 16_384) return privateMcpHtml("<h1>Formulário inválido</h1><p>Inicie a conexão novamente.</p>", 413);
      form = await request.formData();
    } catch { return privateMcpHtml("<h1>Formulário inválido</h1><p>Inicie a conexão novamente.</p>", 400); }
    const handle = String(form.get("handle") ?? "");
    if (!handle || handle.length > 512) return privateMcpHtml("<h1>Pedido expirado</h1><p>Inicie a conexão novamente pelo ChatGPT.</p>", 400);
    const consentState = await consumePrivateMcpConsent(env, handle, session);
    if (!consentState) return privateMcpHtml("<h1>Pedido expirado</h1><p>Inicie a conexão novamente pelo ChatGPT.</p>", 400);
    if (String(form.get("decision") ?? "") !== "approve") {
      try {
        const denied = await oauth.denyConsent(request, handle);
        return new Response(null, { status: 302, headers: denied.headers });
      } catch (error) { return privateMcpOAuthError(error); }
    }
    const tenantId = String(form.get("tenantId") ?? "");
    const selectedMembership = consentState.allowedTenantIds.includes(tenantId)
      ? memberships.results.find((membership) => membership.tenant_id === tenantId)
      : undefined;
    if (!selectedMembership) return privateMcpHtml("<h1>Escolha do escritório inválida</h1><p>Feche esta janela e inicie a conexão novamente.</p>", 400);
    const submittedScopes = form.getAll("scope").map(String);
    const scopeDecision = privateMcpValidateConsentScopes(consentState.displayedScopes, submittedScopes, officeMcpScopes, "office:connect");
    if (!scopeDecision.ok && scopeDecision.reason === "scope_mismatch") {
      return privateMcpHtml("<h1>Permissões alteradas</h1><p>O formulário não corresponde às permissões apresentadas. Inicie a conexão novamente.</p>", 400);
    }
    if (!scopeDecision.ok) {
      return privateMcpHtml("<h1>Permissão necessária</h1><p>Autorize a conexão com o escritório. Essa permissão, por si só, não libera dados; cada ferramenta pede seu próprio escopo.</p>", 400);
    }
    const approvedScopes = scopeDecision.scopes;
    try {
      const approved = await oauth.approveConsent(request, handle, { scope: approvedScopes });
      const grantedScopes = new Set(approved.request.scope);
      const approvedScopeSet = new Set(approvedScopes);
      if (grantedScopes.size !== approvedScopeSet.size || [...grantedScopes].some((scope) => !approvedScopeSet.has(scope))) {
        return privateMcpHtml("<h1>Permissões não conferem</h1><p>Inicie a conexão novamente para revisar os acessos.</p>", 400);
      }
      const grantId = crypto.randomUUID();
      const authorizedAt = new Date().toISOString();
      const inserted = await env.DB.prepare(`INSERT INTO mcp_oauth_grants
        (grant_id, user_id, tenant_id, client_id, scopes_json, authorized_at, expires_at)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
        WHERE EXISTS (SELECT 1 FROM tenant_memberships WHERE tenant_id = ?3 AND user_id = ?2)
          AND EXISTS (SELECT 1 FROM session JOIN user ON user.id = session.userId WHERE session.id = ?8 AND userId = ?2 AND expiresAt > ?6 AND user.disabledAt IS NULL)`)
        .bind(grantId, session.user.id, selectedMembership.tenant_id, approved.request.clientId,
          JSON.stringify(approvedScopes), authorizedAt, new Date(Date.now() + 600_000).toISOString(), session.session.id).run();
      if (inserted.meta.changes !== 1) return privateMcpHtml("<h1>Autorização indisponível</h1><p>Entre novamente no escritório.</p>", 401);
      const completed = await oauth.completeAuthorization({
        request: approved.request,
        userId: session.user.id,
        metadata: {},
        revokeExistingGrants: false,
        scope: approved.request.scope,
        props: { userId: session.user.id, tenantId: selectedMembership.tenant_id, grantId },
      });
      const headers = new Headers(approved.headers);
      headers.set("Location", completed.redirectTo);
      headers.set("Cache-Control", "no-store");
      headers.set("Referrer-Policy", "no-referrer");
      return new Response(null, { status: 302, headers });
    } catch (error) { return privateMcpOAuthError(error); }
  }

  if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  if (!authRequest) return privateMcpHtml("<h1>Solicitação incompleta</h1><p>Inicie a conexão novamente pelo ChatGPT.</p>", 400);
  try {
    const details = await oauth.describeConsent(authRequest);
    const consent = await oauth.beginConsent(authRequest);
    const displayedScopes = privateMcpConsentDisplayScopes(details.scope, officeMcpScopes, "office:connect");
    if (!await storePrivateMcpConsent(env, consent.handle, session, memberships.results, displayedScopes)) {
      return privateMcpHtml("<h1>Não foi possível preparar a autorização</h1><p>Feche esta janela e inicie a conexão novamente.</p>", 503);
    }
    const tenantField = memberships.results.length === 1
      ? `<input type="hidden" name="tenantId" value="${privateMcpEscape(memberships.results[0]!.tenant_id)}"><p><strong>Escritório vinculado:</strong> acesso de ${privateMcpEscape(memberships.results[0]!.role === "owner" ? "responsável" : "membro")}.</p>`
      : `<label for="tenantId">Escolha o escritório</label><select id="tenantId" name="tenantId" required><option value="">Selecione</option>${memberships.results.map((membership, index) => `<option value="${privateMcpEscape(membership.tenant_id)}">Escritório ${index + 1} · ${membership.role === "owner" ? "responsável" : "membro"}</option>`).join("")}</select>`;
    const scopeLabels: Record<string, string> = {
      "office:connect": "Permitir a conexão; esta permissão sozinha não lê nem altera dados",
      "cases:read": "Ler processos salvos e movimentações já registradas",
      "publications:read": "Ler publicações DJEN já salvas",
      "clients:read": "Ler clientes cadastrados",
      "matters:read": "Ler assuntos cadastrados",
      "agenda:read": "Ler tarefas, compromissos e prazos confirmados",
      "finance:read": "Ler lançamentos e resumo financeiro",
      "office:write": "Escopo amplo para criar, editar, arquivar ou cancelar cadastros, processos, agenda e financeiro; cada escrita exige aprovação específica no app",
      "deadlines:write": "Criar prazos com datas confirmadas pela advogada",
      "datajud:query": "Solicitar consulta manual ao DataJud/CNJ quando você pedir",
      "djen:query": "Solicitar consulta manual de publicações DJEN quando você pedir",
      "offline_access": "Manter esta conexão por até 90 dias de inatividade, renovados a cada atualização do token; não amplia os dados acessíveis",
    };
    const scopeFields = displayedScopes.map((scope) => {
      const description = scopeLabels[scope];
      return description ? `<label><input type="checkbox" name="scope" value="${privateMcpEscape(scope)}" checked> ${privateMcpEscape(description)}</label>` : "";
    }).join("");
    const clientIdentity = details.clientDomain
      ? `Publicado por <strong>${privateMcpEscape(details.clientDomain)}</strong>.`
      : details.clientName === "ChatGPT" && details.clientUri === "https://chatgpt.com/"
        ? "Cliente oficial do ChatGPT pré-cadastrado pelo servidor (chatgpt.com)."
        : "Este aplicativo não apresenta um domínio verificado.";
    const localWarning = details.redirectIsLoopback
      ? `<p class="warning">O acesso será enviado a um aplicativo local neste computador. Continue somente se você iniciou agora esta conexão.</p>`
      : "";
    const body = `<h1>Autorizar acesso do ChatGPT</h1>
      <p><strong>${privateMcpEscape(details.clientName)}</strong> solicita acesso ao Márcia Escritório.</p>
      <p>${clientIdentity} O retorno da autorização será para <strong>${privateMcpEscape(details.redirectHost)}</strong>.</p>
      ${localWarning}<form method="post" action="/authorize" autocomplete="off"><section><p>Conta: ${privateMcpEscape(session.user.name || session.user.email)}</p>${tenantField}
      <p>O plugin terá somente as permissões marcadas. Alterações exigem prévia e confirmação separada; consultas aos tribunais só ocorrem quando você pedir.</p>${displayedScopes.includes("offline_access") ? "" : "<p class=\"warning\">O aplicativo não solicitou a permissão de manter a conexão. Pode ser necessário autorizar novamente quando o token expirar.</p>"}${scopeFields}
      <input type="hidden" name="handle" value="${privateMcpEscape(consent.handle)}">
      <button name="decision" value="approve">Autorizar permissões selecionadas</button>
      <button class="secondary" name="decision" value="deny">Não autorizar</button></section></form>`;
    const headers = new Headers(consent.headers);
    headers.set("Content-Type", "text/html; charset=utf-8");
    headers.set("Cache-Control", "no-store");
    // Chrome checks form-action on the redirect after the consent form POST.
    // The static client has exactly one registered callback.
    const formAction = env.MCP_CHATGPT_STATIC_CLIENT_ENABLED === "true"
      ? `'self' ${trustedChatGptOAuthClient.redirectUris[0]}`
      : "'self'";
    headers.set("Content-Security-Policy", `default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action ${formAction}; style-src 'unsafe-inline'`);
    headers.set("Referrer-Policy", "no-referrer");
    headers.set("X-Frame-Options", "DENY");
    headers.set("X-Content-Type-Options", "nosniff");
    return new Response(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Autorizar acesso · Márcia Escritório</title><style>:root{font-family:system-ui,sans-serif;color:#2d2020;background:#f7f4ef}body{margin:0;padding:32px 16px}main{max-width:620px;margin:4vh auto;background:#fff;border:1px solid #e8ded8;border-radius:16px;padding:28px;box-shadow:0 8px 28px #2d202010}h1{font-family:Georgia,serif;font-size:28px;margin:0 0 12px}p{line-height:1.55;color:#665a56}label{display:block;margin:14px 0}input,select,button{font:inherit}select{width:100%;padding:12px;border:1px solid #998982;border-radius:10px;background:#fff}button{width:100%;margin-top:12px;padding:13px;border:0;border-radius:10px;background:#6f2a38;color:#fff;font-weight:700;cursor:pointer}.secondary{background:#fff;color:#6f2a38;border:1px solid #998982}section{border-top:1px solid #e8ded8;margin-top:22px;padding-top:10px}.warning{padding:12px;border-radius:10px;background:#fbf1e2;color:#5f4721}</style></head><body><main>${body}</main></body></html>`, { headers });
  } catch (error) { return privateMcpOAuthError(error); }
}

async function readJson(request: Request): Promise<unknown | null> {
  try {
    if (!request.body) return null;
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 16_384) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

type DomainEntity = "matter" | "court_case" | "task" | "appointment" | "financial_entry";
const entityTable = {
  matter: { table: "matters", idColumn: "matter_id", statusValues: ["active", "archived"] },
  court_case: { table: "court_cases", idColumn: "case_id", statusValues: ["active", "archived"] },
  task: { table: "tasks", idColumn: "task_id", statusValues: ["todo", "in_progress", "done", "cancelled"] },
  appointment: { table: "appointments", idColumn: "appointment_id", statusValues: ["scheduled", "cancelled"] },
  financial_entry: { table: "financial_entries", idColumn: "entry_id", statusValues: ["planned", "paid", "cancelled"] },
} as const;
const statusTransitions = {
  matter: { active: ["archived"], archived: ["active"] },
  court_case: { active: ["archived"], archived: ["active"] },
  task: { todo: ["done", "in_progress"], in_progress: ["todo"], done: ["todo"], cancelled: ["todo", "in_progress"] },
  appointment: { cancelled: ["scheduled"] },
  financial_entry: { planned: ["paid"], paid: ["planned"], cancelled: ["planned"] },
} as const;

function validTimezone(value: string | null | undefined): boolean {
  if (!value) return true;
  try { new Intl.DateTimeFormat("en-US", { timeZone: value }); return true; } catch { return false; }
}

function encodeFinancialEntryCursor(cursor: z.infer<typeof FinancialEntryCursorSchema>): string {
  return btoa(JSON.stringify(cursor)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeFinancialEntryCursor(value: string): z.infer<typeof FinancialEntryCursorSchema> | null {
  if (value.length > 512 || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
    const parsed = FinancialEntryCursorSchema.safeParse(JSON.parse(atob(padded)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function listFinancialEntries(request: Request, env: Bindings, auth: TenantSession): Promise<Response> {
  if (request.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, OPTIONS" });
  const params = new URL(request.url).searchParams;
  if ([...params.keys()].some((key) => !["clientId", "caseId", "entryId", "cursor"].includes(key))
    || ["clientId", "caseId", "entryId", "cursor"].some((key) => params.getAll(key).length > 1)) {
    return jsonResponse({ error: "invalid_query" }, 400);
  }
  const clientId = params.get("clientId");
  const caseId = params.get("caseId");
  const entryId = params.get("entryId");
  if (entryId !== null && (!OpaqueIdSchema.safeParse(entryId).success || params.has("cursor"))) return jsonResponse({ error: "invalid_query" }, 400);
  const cursorValue = params.get("cursor");
  if ((clientId !== null && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(clientId))
    || (caseId !== null && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(caseId))
    || (params.has("cursor") && !cursorValue)) {
    return jsonResponse({ error: "invalid_query" }, 400);
  }
  const cursor = cursorValue ? decodeFinancialEntryCursor(cursorValue) : null;
  if (cursorValue && (!cursor || cursor.tenantId !== auth.tenant.id || cursor.role !== auth.tenant.role
    || cursor.clientId !== clientId || cursor.caseId !== caseId)) {
    return jsonResponse({ error: "invalid_cursor" }, 400);
  }
  const rows = await env.DB.prepare(`SELECT f.*, down_payment.plan_id AS honorarium_plan_id, cl.display_name AS client_name,
      COALESCE(c.case_number, c.label, c.court_name) AS case_label
    FROM (SELECT * FROM financial_entries
      WHERE tenant_id = ?1 AND deleted_at IS NULL AND (?2 = 'owner' OR owner_only = 0)
        AND (?3 IS NULL OR client_id = ?3) AND (?4 IS NULL OR case_id = ?4)
        AND (?8 IS NULL OR entry_id=?8)
        AND (?5 IS NULL OR created_at < ?5 OR (created_at = ?5 AND entry_id < ?6))
      ORDER BY created_at DESC, entry_id DESC LIMIT ?7) f
    LEFT JOIN honorarium_plan_down_payments down_payment ON down_payment.tenant_id = f.tenant_id AND down_payment.entry_id = f.entry_id
    LEFT JOIN clients cl ON cl.tenant_id=f.tenant_id AND cl.client_id=f.client_id
    LEFT JOIN court_cases c ON c.tenant_id=f.tenant_id AND c.case_id=f.case_id AND c.deleted_at IS NULL
    ORDER BY f.created_at DESC, f.entry_id DESC`)
    .bind(auth.tenant.id, auth.tenant.role, clientId, caseId, cursor?.createdAt ?? null, cursor?.entryId ?? null, FinancialEntryPageSize + 1, entryId)
    .all<Record<string, unknown>>();
  const hasMore = rows.results.length > FinancialEntryPageSize;
  const page = rows.results.slice(0, FinancialEntryPageSize);
  const last = page.at(-1);
  const nextCursor = hasMore && last ? encodeFinancialEntryCursor(FinancialEntryCursorSchema.parse({
    version: 1,
    createdAt: last.created_at,
    entryId: last.entry_id,
    tenantId: auth.tenant.id,
    role: auth.tenant.role,
    clientId,
    caseId,
  })) : null;
  return jsonResponse(FinancialEntryListResponseSchema.parse({
    items: page.map((row) => mapRow("financial_entry", row)), nextCursor,
  }), 200);
}

// Resolve labels even when the related record is outside the current mobile page.
const agendaColumns = `t.*, c.case_number, c.label AS case_label, c.court_name, c.status AS case_status,
  m.title AS matter_title, m.status AS matter_status, cl.display_name, cl.status AS client_status`;
const appointmentSelect = `SELECT ${agendaColumns} ${agendaFrom("appointment")}
  WHERE t.tenant_id=?1 AND t.deleted_at IS NULL`;
const taskSelect = `SELECT ${agendaColumns},
  p.source_hash, p.source_environment, p.tribunal_code, p.communication_type, p.available_on,
  p.last_seen_at, p.mentioned_deadline_start_on, p.mentioned_deadline_early_read, p.deadline_source_inactive
  ${agendaFrom("task")}
  LEFT JOIN court_publications p ON p.tenant_id=t.tenant_id AND p.case_id=t.origin_case_id AND p.source_hash=t.origin_hash
  WHERE t.tenant_id=?1 AND t.deleted_at IS NULL`;

function agendaContext(row: Record<string, unknown>) {
  const archived = (status: unknown) => status === "archived" ? " (arquivado)" : "";
  const contextLabel = [
    row.court_name && `${row.court_name} · ${row.case_number || row.case_label || "Processo"}${archived(row.case_status)}`,
    row.matter_title && `Assunto${row.matter_status === "archived" ? " arquivado" : ""}: ${row.matter_title}`,
    row.display_name ? `${row.display_name}${archived(row.client_status)}` : row.case_id ? "Sem cliente vinculado" : null,
  ].filter(Boolean).join(" · ");
  return { caseId: row.case_id ?? null, clientId: row.client_id ?? null, ...(contextLabel ? { contextLabel } : {}) };
}

function taskContext(row: Record<string, unknown>) {
  return {
    ...agendaContext(row), taskTime: row.task_time ?? null,
    ...(row.source_hash ? { origin: {
      caseId: row.origin_case_id, sourceHash: row.source_hash, environment: row.source_environment,
      tribunalCode: row.tribunal_code, communicationType: row.communication_type, availableOn: row.available_on,
      certificateUrl: djenCertificateUrl(String(row.source_hash), row.source_environment as DjenEnvironment),
      lastSeenAt: row.last_seen_at, deadlineSourceInactive: row.deadline_source_inactive === 1,
      deadlineMention: row.mentioned_deadline_start_on ? {
        startOn: row.mentioned_deadline_start_on, earlyReadingQualification: row.mentioned_deadline_early_read === 1,
      } : null,
    } } : {}),
  };
}

async function agendaWindow(request: Request, env: Bindings, auth: TenantSession) {
  const input = AgendaWindowRequestSchema.safeParse(await readJson(request));
  if (!input.success) return jsonResponse({ error: "invalid_query" }, 400);
  const { mode, from, until, startsAt, endsAt, after, exceptId } = input.data;
  const tenant = auth.tenant.id;
  const today = mode === "today";
  const conflicts = mode === "conflicts";
  const open = "t.status IN ('todo','in_progress')";
  if (mode === "tasks" || mode === "appointments") {
    const task = mode === "tasks";
    const id = task ? "task_id" : "appointment_id";
    const order = task
      ? "CASE t.status WHEN 'in_progress' THEN 0 WHEN 'todo' THEN 1 WHEN 'done' THEN 2 ELSE 3 END || COALESCE(t.scheduled_on,'9999-12-31') || COALESCE(t.task_time,'99:99')"
      : "julianday(t.starts_at)";
    const source = task ? taskSelect : appointmentSelect;
    const table = task ? "tasks" : "appointments";
    const cursor = (task ? after?.task : after?.appointment) ?? null;
    // Only the anchor row needs a second lookup. Avoid materializing the whole joined
    // result twice and building a long concatenation for every item in D1.
    const fields = [
      "t.title", ...(task ? [] : ["t.location"]), "cl.display_name", "m.title",
      "c.court_name", "c.label", "c.case_number", "replace(replace(c.case_number,'.',''),'-','')",
    ];
    const predicates = input.data.openOnly ? [open] : [];
    const args = [tenant];
    if (input.data.itemId) {
      args.push(input.data.itemId);
      predicates.push(`t.${id}=?2`);
    }
    if (input.data.term) {
      const needle = searchNeedle(input.data.term);
      if (!needle) return jsonResponse({ error: "invalid_query" }, 400);
      args.push(needle);
      predicates.push("(" + fields.map(field => `instr(${foldedField(field, needle)}, ?2)>0`).join(" OR ") + ")");
    }
    if (cursor) {
      args.push(cursor);
      predicates.push(`(${order},t.${id}) > (SELECT ${order},t.${id} FROM ${table} t
        WHERE t.tenant_id=?1 AND t.${id}=?${args.length} AND t.deleted_at IS NULL)`);
    }
    const where = predicates.filter(Boolean).map(clause => " AND " + clause).join("");
    const { results } = await env.DB.prepare(`${source}${where}
      ORDER BY ${order}, t.${id} LIMIT 31`).bind(...args).all<Record<string, unknown>>();
    const page = results.slice(0, 30);
    const last = results.length > 30 ? page[29]![id] : null;
    return jsonResponse({ item: AgendaWindowSchema.parse({
      tasks: task ? page.map(row => mapRow("task", row)) : [],
      appointments: task ? [] : page.map(row => mapRow("appointment", row)),
      next: last ? { task: task ? last : null, appointment: task ? null : last } : null,
      summary: null, checkedAt: new Date().toISOString(),
    }) }, 200);
  }
  const overlap = "t.status='scheduled' AND julianday(t.starts_at)<julianday(?3) AND julianday(t.ends_at)>julianday(?2)";
  const tasks = today
    ? env.DB.prepare(`${taskSelect} AND ${open}
        ORDER BY t.scheduled_on IS NULL, t.scheduled_on, t.deadline_publication_hash IS NULL, COALESCE(t.task_time,'99'), t.task_id LIMIT 5`).bind(tenant)
    : env.DB.prepare(`${taskSelect} AND t.status!='cancelled' AND t.scheduled_on>=?2 AND t.scheduled_on<?3
        AND t.task_id>?4 ORDER BY t.task_id LIMIT ?5`).bind(tenant, from, until, after?.task ?? "", after && !after.task ? 0 : 101);
  const appointments = env.DB.prepare(`${appointmentSelect} AND ${overlap}
    AND t.appointment_id>?4 AND (?5 IS NULL OR t.appointment_id<>?5)
    ORDER BY ${today || conflicts ? "julianday(t.starts_at)," : ""} t.appointment_id LIMIT ?6`)
    .bind(tenant, startsAt, endsAt, after?.appointment ?? "", exceptId ?? null, today ? 5 : conflicts ? 1 : after && !after.appointment ? 0 : 101);
  const queries = [appointments];
  if (!conflicts) queries.push(tasks);
  if (today) queries.push(env.DB.prepare(`SELECT
    (SELECT COUNT(*) FROM tasks t WHERE t.tenant_id=?1 AND t.deleted_at IS NULL AND ${open}) AS openTasks,
    (SELECT COUNT(*) FROM appointments t WHERE t.tenant_id=?1 AND t.deleted_at IS NULL AND ${overlap}) AS appointments,
    COALESCE(SUM(amount_cents),0) AS income, COUNT(CASE WHEN due_on<?4 THEN 1 END) AS overdue
    FROM financial_entries WHERE tenant_id=?1 AND deleted_at IS NULL AND kind='income' AND status='planned'
      AND (?5='owner' OR owner_only=0)`).bind(tenant, startsAt, endsAt, saoPauloDateOnly(), auth.tenant.role));
  if (today) queries.push(env.DB.prepare(`SELECT p.case_id AS caseId,
      COALESCE(NULLIF(c.label,''), c.case_number, c.court_name) AS title,
      COUNT(*) AS count, MAX(p.last_seen_at) AS lastSeenAt
    FROM court_publications p
    JOIN court_cases c ON c.tenant_id=p.tenant_id AND c.case_id=p.case_id
    LEFT JOIN court_publication_reviews r ON r.tenant_id=p.tenant_id AND r.case_id=p.case_id AND r.source_hash=p.source_hash
    WHERE p.tenant_id=?1 AND c.deleted_at IS NULL AND c.status='active' AND ${pendingReviewPredicate}
    GROUP BY p.case_id ORDER BY MIN(p.first_seen_at), p.case_id LIMIT 3`).bind(tenant));
  const results = await env.DB.batch<Record<string, unknown>>(queries);
  const meetings = after && !after.appointment ? [] : results[0]!.results;
  const jobs = after && !after.task ? [] : results[1]?.results ?? [];
  const summary = results[2]?.results[0];
  if (summary && !Number.isSafeInteger(summary.income)) summary.income = null;
  const next = {
    appointment: meetings.length > 100 ? meetings[99]!.appointment_id : null,
    task: jobs.length > 100 ? jobs[99]!.task_id : null,
  };
  return jsonResponse({ item: AgendaWindowSchema.parse({
    ...(today ? { pendingReviews: results[3]!.results } : {}),
    appointments: meetings.slice(0, 100).map(row => mapRow("appointment", row)),
    tasks: jobs.slice(0, 100).map(row => mapRow("task", row)),
    next: next.appointment || next.task ? next : null,
    summary: summary ?? null, checkedAt: new Date().toISOString(),
  }) }, 200);
}

async function listItems(request: Request, env: Bindings, auth: TenantSession, entity: DomainEntity): Promise<Response> {
  if (request.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, POST, OPTIONS" });
  if (entity === "court_case") return listCourtCases(request, env, auth);
  if (entity === "financial_entry") return listFinancialEntries(request, env, auth);
  const { table } = entityTable[entity];
  const sql = entity === "matter"
    ? `SELECT m.*, c.client_id AS linked_client_id, c.display_name AS linked_client_display_name, c.status AS linked_client_status
       FROM matters m LEFT JOIN matter_clients mc ON mc.tenant_id = m.tenant_id AND mc.matter_id = m.matter_id
       LEFT JOIN clients c ON c.tenant_id = mc.tenant_id AND c.client_id = mc.client_id
       WHERE m.tenant_id = ?1 AND m.deleted_at IS NULL ORDER BY m.created_at DESC, m.rowid DESC LIMIT 100`
    : entity === "task" || entity === "appointment" ? `${entity === "task" ? taskSelect : appointmentSelect} ORDER BY t.created_at DESC, t.rowid DESC LIMIT 100`
    : `SELECT * FROM ${table} WHERE tenant_id = ?1 AND deleted_at IS NULL ORDER BY created_at DESC, rowid DESC LIMIT 100`;
  const rows = await env.DB.prepare(sql).bind(auth.tenant.id).all<Record<string, unknown>>();
  const items = rows.results.map((row) => mapRow(entity, row));
  return jsonResponse({ items }, 200);
}

function encodeCourtCaseCursor(cursor: z.infer<typeof CourtCaseCursorSchema>): string {
  return btoa(JSON.stringify(cursor)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeCourtCaseCursor(value: string): z.infer<typeof CourtCaseCursorSchema> | null {
  if (value.length > 512 || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
    const parsed = CourtCaseCursorSchema.safeParse(JSON.parse(atob(padded)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function listCourtCases(request: Request, env: Bindings, auth: TenantSession): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const scopeValues = params.getAll("scope");
  const cursorValues = params.getAll("cursor");
  if (scopeValues.length > 1 || cursorValues.length > 1 || [...params.keys()].some((key) => key !== "cursor" && key !== "scope")) {
    return jsonResponse({ error: "invalid_query" }, 400);
  }
  const scopeResult = CourtCaseScopeSchema.safeParse(scopeValues[0] ?? "all");
  if (!scopeResult.success) return jsonResponse({ error: "invalid_query" }, 400);
  const scope = scopeResult.data;
  const rawCursor = cursorValues[0];
  const cursor = rawCursor === undefined ? null : decodeCourtCaseCursor(rawCursor);
  if (rawCursor !== undefined && !cursor) return jsonResponse({ error: "invalid_cursor" }, 400);
  if (cursor && (cursor.scope ?? "all") !== scope) return jsonResponse({ error: "cursor_scope_mismatch" }, 400);

  const limit = CourtCasePageSize + 1;
  const bindValues: Array<string | number> = [auth.tenant.id, auth.user.id];
  const scopeClause = scope === "all" ? "" : (() => {
    const relation = scope === "mine" ? " AND assignment.role = 'lead'" : "";
    return ` AND EXISTS (SELECT 1 FROM court_case_assignments assignment
      WHERE assignment.tenant_id = c.tenant_id AND assignment.case_id = c.case_id
        AND assignment.user_id = ?2${relation})`;
  })();
  const cursorClause = cursor ? (() => {
    bindValues.push(cursor.createdAt, cursor.caseId);
    const createdParameter = bindValues.length - 1;
    const caseParameter = bindValues.length;
    return ` AND (c.created_at < ?${createdParameter} OR (c.created_at = ?${createdParameter} AND c.case_id < ?${caseParameter}))`;
  })() : "";
  bindValues.push(limit);
  const limitParameter = bindValues.length;
  const select = `SELECT c.*,
      COALESCE(direct_client.client_id, matter_client.client_id) AS linked_client_id,
      (SELECT assignment.role FROM court_case_assignments assignment
        WHERE assignment.tenant_id = c.tenant_id AND assignment.case_id = c.case_id AND assignment.user_id = ?2 LIMIT 1) AS my_assignment_role,
      (SELECT assignee.name FROM court_case_assignments assignment JOIN user assignee ON assignee.id = assignment.user_id
        WHERE assignment.tenant_id = c.tenant_id AND assignment.case_id = c.case_id AND assignment.role = 'lead' LIMIT 1) AS lead_display_name,
      (SELECT COUNT(*) FROM court_case_assignments assignment
        WHERE assignment.tenant_id = c.tenant_id AND assignment.case_id = c.case_id AND assignment.role = 'collaborator') AS collaborator_count
    FROM court_cases c
    LEFT JOIN court_case_clients direct_client ON direct_client.tenant_id = c.tenant_id AND direct_client.case_id = c.case_id
    LEFT JOIN matter_clients matter_client ON matter_client.tenant_id = c.tenant_id AND matter_client.matter_id = c.matter_id`;
  const statement = env.DB.prepare(`${select}
      WHERE c.tenant_id = ?1 AND c.deleted_at IS NULL${scopeClause}${cursorClause}
      ORDER BY c.created_at DESC, c.case_id DESC LIMIT ?${limitParameter}`)
    .bind(...bindValues);
  const rows = (await statement.all<Record<string, unknown>>()).results;
  const hasMore = rows.length > CourtCasePageSize;
  const page = rows.slice(0, CourtCasePageSize);
  const lastRow = page.at(-1);
  const nextCursor = hasMore && lastRow
    ? encodeCourtCaseCursor(CourtCaseCursorSchema.parse({ version: 1, createdAt: lastRow.created_at, caseId: lastRow.case_id, scope }))
    : null;
  const response = CourtCaseListResponseSchema.parse({ items: page.map((row) => mapRow("court_case", row)), nextCursor });
  return jsonResponse(response, 200);
}

async function getCourtCase(env: Bindings, auth: TenantSession, caseId: string): Promise<Response> {
  const row = await courtCaseRow(env, auth.tenant.id, caseId, auth.user.id);
  if (!row) return jsonResponse({ error: "not_found" }, 404);
  return jsonResponse(CourtCaseSchema.parse(mapRow("court_case", row)), 200);
}

async function listOfficeMembers(env: Bindings, auth: TenantSession): Promise<Response> {
  if (auth.tenant.role !== "owner") return jsonResponse({ error: "owner_required" }, 403);
  const rows = await env.DB.prepare(`SELECT membership.user_id, account.name, membership.role
    FROM tenant_memberships membership JOIN user account ON account.id = membership.user_id
    WHERE membership.tenant_id = ?1 ORDER BY CASE membership.role WHEN 'owner' THEN 0 ELSE 1 END, account.name COLLATE NOCASE, membership.user_id
    LIMIT 200`).bind(auth.tenant.id).all<Record<string, unknown>>();
  return jsonResponse(OfficeMembersResponseSchema.parse({ items: rows.results.map((row) => OfficeMemberSchema.parse({
    userId: row.user_id, displayName: row.name, membershipRole: row.role,
  })) }), 200);
}

async function readCourtCaseAssignments(env: Bindings, auth: TenantSession, caseId: string): Promise<Response> {
  const caseRow = await env.DB.prepare(`SELECT case_id, updated_at FROM court_cases
    WHERE tenant_id = ?1 AND case_id = ?2 AND deleted_at IS NULL LIMIT 1`)
    .bind(auth.tenant.id, caseId).first<{ case_id: string; updated_at: string }>();
  if (!caseRow) return jsonResponse({ error: "not_found" }, 404);
  const rows = await env.DB.prepare(`SELECT assignment.user_id, assignment.role, account.name
    FROM court_case_assignments assignment JOIN user account ON account.id = assignment.user_id
    WHERE assignment.tenant_id = ?1 AND assignment.case_id = ?2
    ORDER BY CASE assignment.role WHEN 'lead' THEN 0 ELSE 1 END, account.name COLLATE NOCASE, assignment.user_id`)
    .bind(auth.tenant.id, caseId).all<Record<string, unknown>>();
  const lead = rows.results.find((row) => row.role === "lead");
  const collaborators = rows.results.filter((row) => row.role === "collaborator").map((row) => ({ userId: row.user_id, displayName: row.name }));
  return jsonResponse(CourtCaseAssignmentSchema.parse({
    caseId, leadUserId: lead?.user_id ?? null, leadDisplayName: lead?.name ?? null, collaborators, updatedAt: caseRow.updated_at,
  }), 200);
}

async function saveCourtCaseAssignments(request: Request, env: Bindings, auth: TenantSession, caseId: string): Promise<Response> {
  if (auth.tenant.role !== "owner") return jsonResponse({ error: "owner_required" }, 403);
  const parsed = CourtCaseAssignmentsUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  const input = parsed.data;
  const targetIds = [...(input.leadUserId ? [input.leadUserId] : []), ...input.collaboratorUserIds];
  if (targetIds.length) {
    const placeholders = targetIds.map((_, index) => `?${index + 2}`).join(", ");
    const members = await env.DB.prepare(`SELECT COUNT(*) AS count FROM tenant_memberships
      WHERE tenant_id = ?1 AND user_id IN (${placeholders})`).bind(auth.tenant.id, ...targetIds).first<{ count: number }>();
    if (Number(members?.count ?? 0) !== targetIds.length) return jsonResponse({ error: "invalid_assignment_member" }, 400);
  }
  const now = new Date(Math.max(Date.now(), Date.parse(input.expectedUpdatedAt) + 1)).toISOString();
  const requestId = request.headers.get("CF-Ray") ?? crypto.randomUUID();
  const statements: D1PreparedStatement[] = [
    env.DB.prepare(`UPDATE court_cases SET updated_at = ?1, updated_by_user_id = ?2
      WHERE tenant_id = ?3 AND case_id = ?4 AND updated_at = ?5 AND deleted_at IS NULL`)
      .bind(now, auth.user.id, auth.tenant.id, caseId, input.expectedUpdatedAt),
    env.DB.prepare(`DELETE FROM court_case_assignments WHERE tenant_id = ?1 AND case_id = ?2
      AND EXISTS (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND updated_at = ?3 AND updated_by_user_id = ?4)`)
      .bind(auth.tenant.id, caseId, now, auth.user.id),
  ];
  if (input.leadUserId) statements.push(env.DB.prepare(`INSERT INTO court_case_assignments
      (tenant_id, case_id, user_id, role, assigned_by_user_id, created_at, updated_at)
      SELECT ?1, ?2, ?3, 'lead', ?4, ?5, ?5 WHERE EXISTS
        (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND updated_at = ?5 AND updated_by_user_id = ?4)
        AND EXISTS (SELECT 1 FROM tenant_memberships WHERE tenant_id = ?1 AND user_id = ?3)`)
    .bind(auth.tenant.id, caseId, input.leadUserId, auth.user.id, now));
  for (const userId of input.collaboratorUserIds) statements.push(env.DB.prepare(`INSERT INTO court_case_assignments
      (tenant_id, case_id, user_id, role, assigned_by_user_id, created_at, updated_at)
      SELECT ?1, ?2, ?3, 'collaborator', ?4, ?5, ?5 WHERE EXISTS
        (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND updated_at = ?5 AND updated_by_user_id = ?4)
        AND EXISTS (SELECT 1 FROM tenant_memberships WHERE tenant_id = ?1 AND user_id = ?3)`)
    .bind(auth.tenant.id, caseId, userId, auth.user.id, now));
  statements.push(env.DB.prepare(`INSERT INTO court_case_assignment_audit_events
      (tenant_id, event_id, case_id, actor_user_id, action, created_at, request_id, metadata)
      SELECT ?1, ?2, ?3, ?4, 'replaced', ?5, ?6, ?7 WHERE EXISTS
        (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?3 AND updated_at = ?5 AND updated_by_user_id = ?4)`)
    .bind(auth.tenant.id, crypto.randomUUID(), caseId, auth.user.id, now, requestId,
      JSON.stringify({ leadCount: Number(Boolean(input.leadUserId)), collaboratorCount: input.collaboratorUserIds.length,
        leadUserId: input.leadUserId, collaboratorUserIds: input.collaboratorUserIds })));
  try {
    const results = await env.DB.batch(statements);
    if ((results[0]?.meta.changes ?? 0) !== 1) {
      const exists = await env.DB.prepare("SELECT updated_at FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND deleted_at IS NULL")
        .bind(auth.tenant.id, caseId).first();
      return exists ? jsonResponse({ error: "conflict" }, 409) : jsonResponse({ error: "not_found" }, 404);
    }
    if ((results.at(-1)?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "write_failed" }, 500);
    return await readCourtCaseAssignmentsResponse(env, auth, caseId);
  } catch (error) {
    if (error instanceof Error && error.message.includes("FOREIGN KEY")) return jsonResponse({ error: "invalid_assignment_member" }, 400);
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

async function readCourtCaseAssignmentsResponse(env: Bindings, auth: TenantSession, caseId: string): Promise<Response> {
  const caseRow = await env.DB.prepare("SELECT updated_at FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND deleted_at IS NULL")
    .bind(auth.tenant.id, caseId).first<{ updated_at: string }>();
  if (!caseRow) return jsonResponse({ error: "not_found" }, 404);
  const rows = await env.DB.prepare(`SELECT assignment.user_id, assignment.role, account.name
    FROM court_case_assignments assignment JOIN user account ON account.id = assignment.user_id
    WHERE assignment.tenant_id = ?1 AND assignment.case_id = ?2
    ORDER BY CASE assignment.role WHEN 'lead' THEN 0 ELSE 1 END, account.name COLLATE NOCASE, assignment.user_id`)
    .bind(auth.tenant.id, caseId).all<Record<string, unknown>>();
  const lead = rows.results.find((row) => row.role === "lead");
  const collaborators = rows.results.filter((row) => row.role === "collaborator").map((row) => ({ userId: row.user_id, displayName: row.name }));
  return jsonResponse(CourtCaseAssignmentSchema.parse({
    caseId, leadUserId: lead?.user_id ?? null, leadDisplayName: lead?.name ?? null, collaborators, updatedAt: caseRow.updated_at,
  }), 200);
}

async function courtCaseRow(env: Bindings, tenantId: string, caseId: string, userId: string | null = null): Promise<Record<string, unknown> | null> {
  return env.DB.prepare(`SELECT c.*, COALESCE(direct_client.client_id, matter_client.client_id) AS linked_client_id,
      (SELECT assignment.role FROM court_case_assignments assignment
        WHERE assignment.tenant_id = c.tenant_id AND assignment.case_id = c.case_id AND assignment.user_id = ?3 LIMIT 1) AS my_assignment_role,
      (SELECT assignee.name FROM court_case_assignments assignment JOIN user assignee ON assignee.id = assignment.user_id
        WHERE assignment.tenant_id = c.tenant_id AND assignment.case_id = c.case_id AND assignment.role = 'lead' LIMIT 1) AS lead_display_name,
      (SELECT COUNT(*) FROM court_case_assignments assignment
        WHERE assignment.tenant_id = c.tenant_id AND assignment.case_id = c.case_id AND assignment.role = 'collaborator') AS collaborator_count
    FROM court_cases c
    LEFT JOIN court_case_clients direct_client ON direct_client.tenant_id = c.tenant_id AND direct_client.case_id = c.case_id
    LEFT JOIN matter_clients matter_client ON matter_client.tenant_id = c.tenant_id AND matter_client.matter_id = c.matter_id
    WHERE c.tenant_id = ?1 AND c.case_id = ?2 AND c.deleted_at IS NULL LIMIT 1`)
    .bind(tenantId, caseId, userId ?? "").first<Record<string, unknown>>();
}

function mapRow(entity: DomainEntity, row: Record<string, unknown>): unknown {
  const base = { tenantId: row.tenant_id, createdAt: row.created_at, updatedAt: row.updated_at };
  switch (entity) {
    case "matter": return MatterSchema.parse({ ...base, id: row.matter_id, title: row.title, description: row.description,
      client: row.linked_client_id ? MatterClientSchema.parse({ id: row.linked_client_id, displayName: row.linked_client_display_name, status: row.linked_client_status }) : null,
      status: row.status });
    case "court_case": return CourtCaseSchema.parse({ ...base, id: row.case_id, matterId: row.matter_id, clientId: row.linked_client_id ?? null, courtName: row.court_name, jurisdiction: row.jurisdiction, caseNumber: row.case_number, label: row.label, status: row.status,
      myAssignmentRole: row.my_assignment_role ?? null, leadDisplayName: row.lead_display_name ?? null, collaboratorCount: Number(row.collaborator_count ?? 0) });
    case "task": return TaskRecordSchema.parse({ ...base, ...taskContext(row), id: row.task_id, matterId: row.matter_id, title: row.title, notes: row.notes, status: row.status, scheduledOn: row.scheduled_on,
      ...(row.deadline_publication_hash ? { deadlineSource: {
        caseId: row.deadline_case_id, publicationHash: row.deadline_publication_hash,
        baseOn: row.deadline_base_on, confirmedAt: row.deadline_confirmed_at,
        confirmedByUserId: row.deadline_confirmed_by_user_id,
      } } : {}),
    });
    case "appointment": return AppointmentSchema.parse({ ...base, ...agendaContext(row), id: row.appointment_id, matterId: row.matter_id, title: row.title, startsAt: row.starts_at, endsAt: row.ends_at, timezone: row.timezone, location: row.location, notes: row.notes, status: row.status });
    case "financial_entry": return FinancialEntrySchema.parse({ ...base, id: row.entry_id, matterId: row.matter_id, caseId: row.case_id, clientId: row.client_id ?? null, planId: row.plan_id ?? row.honorarium_plan_id ?? null,
      ...(row.case_label ? { caseLabel: row.case_label } : {}), ...(row.client_name ? { clientName: row.client_name } : {}),
      installmentNo: row.installment_no ?? null, installmentCount: row.installment_count ?? null, ownerOnly: Number(row.owner_only ?? 0) === 1,
      kind: row.kind, description: row.description, amountCents: row.amount_cents, currency: row.currency, status: row.status, dueOn: row.due_on, occurredAt: row.occurred_at, timezone: row.timezone, category: row.category });
  }
}

async function insertWithAudit(
  env: Bindings, auth: TenantSession, entity: DomainEntity, itemId: string,
  insert: D1PreparedStatement, requestId: string,
) {
  const { table, idColumn } = entityTable[entity];
  const now = new Date().toISOString();
  const audit = env.DB.prepare(
    `INSERT INTO audit_events (tenant_id, event_id, actor_user_id, entity_type, entity_id, action, created_at, request_id, metadata)
     SELECT ?1, ?2, ?3, ?4, ?5, 'created', ?6, ?7, '{}' WHERE EXISTS
       (SELECT 1 FROM ${table} WHERE tenant_id = ?1 AND ${idColumn} = ?5)`,
  ).bind(auth.tenant.id, crypto.randomUUID(), auth.user.id, entity, itemId, now, requestId);
  const lookup = env.DB.prepare(entity === "task" ? `${taskSelect} AND t.task_id=?2`
    : entity === "appointment" ? `${appointmentSelect} AND t.appointment_id=?2`
    : `SELECT * FROM ${table} WHERE tenant_id = ?1 AND ${idColumn} = ?2 AND deleted_at IS NULL`)
    .bind(auth.tenant.id, itemId);
  const [written, audited, saved] = await env.DB.batch<Record<string, unknown>>([insert, audit, lookup]);
  return { inserted: written?.meta.changes === 1, row: audited?.meta.changes === 1 ? saved?.results[0] : undefined };
}

type HonorariumFilter = { clientId?: string; caseId?: string; planId?: string };

function financialDateOnlyTimestamp(value: string): string {
  return new Date(`${value}T12:00:00.000Z`).toISOString();
}

function financialDateOnlyFromTimestamp(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function honorariumIdempotencyDetails(input: z.infer<typeof HonorariumPlanCreateSchema>): string {
  if (input.entryCents === 0 && input.entryStatus === "planned" && input.entryDueOn === null && input.entryReceivedOn === null) return "{}";
  return JSON.stringify({
    entryCents: input.entryCents,
    entryStatus: input.entryStatus,
    entryDueOn: input.entryDueOn,
    entryReceivedOn: input.entryReceivedOn,
  });
}

async function loadHonorariumPlanItems(env: Bindings, tenantId: string, filter: HonorariumFilter = {}) {
  const conditions = ["plan.tenant_id = ?1"];
  const values: string[] = [tenantId];
  if (filter.clientId) {
    values.push(filter.clientId);
    conditions.push(`plan.client_id = ?${values.length}`);
  }
  if (filter.caseId) {
    values.push(filter.caseId);
    conditions.push(`plan.case_id = ?${values.length}`);
  }
  if (filter.planId) {
    values.push(filter.planId);
    conditions.push(`plan.plan_id = ?${values.length}`);
  }
  const headers = await env.DB.prepare(`SELECT plan.*, client.display_name AS client_name,
      COALESCE(NULLIF(case_record.label, ''), case_record.case_number, case_record.court_name) AS case_label
    FROM honorarium_plans plan
    JOIN clients client ON client.tenant_id = plan.tenant_id AND client.client_id = plan.client_id
    LEFT JOIN court_cases case_record ON case_record.tenant_id = plan.tenant_id AND case_record.case_id = plan.case_id
    WHERE ${conditions.join(" AND ")} ORDER BY plan.created_at DESC, plan.plan_id DESC LIMIT 100`)
    .bind(...values).all<Record<string, unknown>>();
  const planRows = headers.results;
  if (!planRows.length) return [];
  const planIds = planRows.map((row) => String(row.plan_id));
  const planPlaceholders = planIds.map((_, index) => `?${index + 2}`).join(", ");
  const entryRows = await env.DB.prepare(`SELECT entry_id, plan_id, installment_no, installment_count, amount_cents,
      due_on, status, occurred_at, updated_at
    FROM financial_entries WHERE tenant_id = ?1 AND plan_id IN (${planPlaceholders}) AND deleted_at IS NULL
    ORDER BY plan_id, installment_no`)
    .bind(tenantId, ...planIds).all<Record<string, unknown>>();
  const downPaymentRows = await env.DB.prepare(`SELECT down_payment.plan_id, entry.entry_id, entry.amount_cents,
      entry.due_on, entry.status, entry.occurred_at, entry.updated_at
    FROM honorarium_plan_down_payments down_payment
    JOIN financial_entries entry ON entry.tenant_id = down_payment.tenant_id AND entry.entry_id = down_payment.entry_id
    WHERE down_payment.tenant_id = ?1 AND down_payment.plan_id IN (${planPlaceholders}) AND entry.deleted_at IS NULL`)
    .bind(tenantId, ...planIds).all<Record<string, unknown>>();
  const entriesByPlan = new Map<string, Record<string, unknown>[]>();
  for (const row of entryRows.results) {
    const key = String(row.plan_id);
    const items = entriesByPlan.get(key) ?? [];
    items.push(row);
    entriesByPlan.set(key, items);
  }
  const downPaymentsByPlan = new Map<string, Record<string, unknown>>();
  for (const row of downPaymentRows.results) downPaymentsByPlan.set(String(row.plan_id), row);
  const today = saoPauloDateOnly();
  return planRows.map((row) => {
    const entries = entriesByPlan.get(String(row.plan_id)) ?? [];
    const downPaymentRow = downPaymentsByPlan.get(String(row.plan_id));
    const downPaymentAmount = Number(row.entry_cents ?? 0);
    if (!Number.isSafeInteger(downPaymentAmount) || downPaymentAmount < 0) throw new Error("invalid_stored_down_payment");
    if (downPaymentAmount > 0 && (!downPaymentRow || Number(downPaymentRow.amount_cents) !== downPaymentAmount)) {
      throw new Error("honorarium_down_payment_missing_or_mismatched");
    }
    let receivedCents = 0;
    let receivableCents = 0;
    let paidCount = 0;
    let openCount = 0;
    let overdueCount = 0;
    let cancelledCount = 0;
    const futureDueDates: string[] = [];
    const installments = entries.map((entry) => {
      const status = entry.status as "planned" | "paid" | "cancelled";
      const amountCents = Number(entry.amount_cents);
      if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new Error("invalid_stored_installment");
      if (status === "paid") { paidCount += 1; receivedCents += amountCents; }
      else if (status === "cancelled") cancelledCount += 1;
      else {
        openCount += 1;
        receivableCents += amountCents;
        if (typeof entry.due_on === "string" && entry.due_on < today) overdueCount += 1;
        else if (typeof entry.due_on === "string") futureDueDates.push(entry.due_on);
      }
      return {
        id: entry.entry_id,
        installmentNo: Number(entry.installment_no),
        installmentCount: Number(entry.installment_count),
        amountCents,
        dueOn: entry.due_on,
        status,
        occurredAt: entry.occurred_at,
        updatedAt: entry.updated_at,
      };
    });
    const downPayment = downPaymentRow ? {
      id: downPaymentRow.entry_id,
      amountCents: Number(downPaymentRow.amount_cents),
      status: downPaymentRow.status,
      dueOn: downPaymentRow.due_on,
      receivedOn: financialDateOnlyFromTimestamp(downPaymentRow.occurred_at),
      updatedAt: downPaymentRow.updated_at,
    } : null;
    if (downPayment) {
      if (downPayment.status === "paid") receivedCents += downPayment.amountCents;
      else if (downPayment.status === "planned") {
        receivableCents += downPayment.amountCents;
        if (typeof downPayment.dueOn === "string" && downPayment.dueOn >= today) futureDueDates.push(downPayment.dueOn);
      }
    }
    if (![receivedCents, receivableCents].every(Number.isSafeInteger)) throw new Error("financial_total_out_of_range");
    futureDueDates.sort();
    return HonorariumPlanSchema.parse({
      id: row.plan_id,
      clientId: row.client_id,
      clientName: row.client_name,
      caseId: row.case_id,
      caseLabel: row.case_label ?? null,
      description: row.description,
      totalCents: row.total_cents,
      downPayment,
      installmentCount: row.installment_count,
      paidCount,
      openCount,
      overdueCount,
      cancelledCount,
      receivedCents,
      receivableCents,
      nextDueOn: futureDueDates[0] ?? null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      installments,
    });
  });
}

async function honorariumPlans(request: Request, env: Bindings, auth: TenantSession): Promise<Response> {
  if (auth.tenant.role !== "owner") return jsonResponse({ error: "owner_required" }, 403);
  const url = new URL(request.url);
  const params = url.searchParams;
  if ([...params.keys()].some((key) => key !== "clientId" && key !== "caseId")
    || params.getAll("clientId").length > 1 || params.getAll("caseId").length > 1) {
    return jsonResponse({ error: "invalid_query" }, 400);
  }
  const clientId = params.get("clientId") ?? undefined;
  const caseId = params.get("caseId") ?? undefined;
  if ((clientId && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(clientId)) || (caseId && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(caseId))) {
    return jsonResponse({ error: "invalid_query" }, 400);
  }
  if (request.method === "GET") {
    const items = await loadHonorariumPlanItems(env, auth.tenant.id, { clientId, caseId });
    return jsonResponse(HonorariumPlansResponseSchema.parse({ items }), 200);
  }
  if (request.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, POST, OPTIONS" });
  const parsed = HonorariumPlanCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  const input = parsed.data;
  const idempotencyDetails = honorariumIdempotencyDetails(input);
  const replay = await env.DB.prepare(`SELECT plan_id, client_id, case_id, description, total_cents, entry_cents,
      idempotency_details, installment_count, first_due_on
    FROM honorarium_plans WHERE tenant_id = ?1 AND idempotency_key = ?2 LIMIT 1`)
    .bind(auth.tenant.id, input.idempotencyKey).first<Record<string, unknown>>();
  if (replay) {
    const matches = replay.client_id === input.clientId && replay.case_id === input.caseId
      && replay.description === input.description && Number(replay.total_cents) === input.totalCents
      && Number(replay.entry_cents ?? 0) === input.entryCents
      && String(replay.idempotency_details ?? "{}") === idempotencyDetails
      && Number(replay.installment_count) === input.installmentCount && replay.first_due_on === input.firstDueOn;
    if (!matches) return jsonResponse({ error: "idempotency_conflict" }, 409);
    const items = await loadHonorariumPlanItems(env, auth.tenant.id, { planId: String(replay.plan_id) });
    return items[0] ? jsonResponse({ item: items[0] }, 200) : jsonResponse({ error: "not_found" }, 404);
  }
  const client = await env.DB.prepare("SELECT client_id FROM clients WHERE tenant_id = ?1 AND client_id = ?2 AND status = 'active'")
    .bind(auth.tenant.id, input.clientId).first();
  if (!client) return jsonResponse({ error: "not_found" }, 404);
  let caseMatterId: string | null = null;
  if (input.caseId) {
    const linked = await env.DB.prepare(`SELECT c.status, c.matter_id,
        COALESCE(direct_client.client_id, matter_client.client_id) AS linked_client_id
      FROM court_cases c
      LEFT JOIN court_case_clients direct_client ON direct_client.tenant_id = c.tenant_id AND direct_client.case_id = c.case_id
      LEFT JOIN matter_clients matter_client ON matter_client.tenant_id = c.tenant_id AND matter_client.matter_id = c.matter_id
      WHERE c.tenant_id = ?1 AND c.case_id = ?2 AND c.deleted_at IS NULL`)
      .bind(auth.tenant.id, input.caseId).first<{ status: string; matter_id: string | null; linked_client_id: string | null }>();
    if (!linked || linked.status !== "active") return jsonResponse({ error: "not_found" }, 404);
    if (!linked.linked_client_id) return jsonResponse({ error: "court_case_client_required" }, 409);
    if (linked.linked_client_id !== input.clientId) return jsonResponse({ error: "financial_link_mismatch" }, 409);
    caseMatterId = linked.matter_id;
  }
  let projection: ReturnType<typeof projectMonthlyInstallments>;
  try { projection = projectMonthlyInstallments(input.totalCents - input.entryCents, input.installmentCount, input.firstDueOn); }
  catch { return jsonResponse({ error: "invalid_installment_projection" }, 400); }
  const planId = crypto.randomUUID();
  const now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [env.DB.prepare(`INSERT INTO honorarium_plans
      (tenant_id, plan_id, client_id, case_id, description, total_cents, entry_cents, idempotency_details,
       installment_count, first_due_on, idempotency_key, created_at, updated_at, created_by_user_id)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12, ?13)`)
    .bind(auth.tenant.id, planId, input.clientId, input.caseId, input.description, input.totalCents, input.entryCents,
      idempotencyDetails, input.installmentCount, input.firstDueOn, input.idempotencyKey, now, auth.user.id)];
  let downPaymentId: string | null = null;
  if (input.entryCents > 0) {
    downPaymentId = crypto.randomUUID();
    const suffix = " · Entrada";
    const description = `${input.description.slice(0, Math.max(1, 160 - suffix.length))}${suffix}`;
    const occurredAt = input.entryStatus === "paid" && input.entryReceivedOn
      ? financialDateOnlyTimestamp(input.entryReceivedOn) : null;
    statements.push(env.DB.prepare(`INSERT INTO financial_entries
        (tenant_id, entry_id, matter_id, case_id, client_id, owner_only, plan_id, installment_no, installment_count,
         kind, description, amount_cents, currency, status, due_on, occurred_at, timezone, category, created_at, updated_at, created_by_user_id, updated_by_user_id)
        VALUES (?1, ?2, ?3, ?4, ?5, 1, NULL, NULL, NULL, 'income', ?6, ?7, 'BRL', ?8, ?9, ?10, ?11, 'Honorários', ?12, ?12, ?13, ?13)`)
      .bind(auth.tenant.id, downPaymentId, caseMatterId, input.caseId, input.clientId, description, input.entryCents,
        input.entryStatus, input.entryDueOn, occurredAt, occurredAt ? "America/Sao_Paulo" : null, now, auth.user.id));
    statements.push(env.DB.prepare(`INSERT INTO honorarium_plan_down_payments (tenant_id, plan_id, entry_id)
      VALUES (?1, ?2, ?3)`).bind(auth.tenant.id, planId, downPaymentId));
  }
  for (const installment of projection) {
    const entryId = crypto.randomUUID();
    const suffix = ` · Parcela ${installment.installmentNo}/${installment.installmentCount}`;
    const description = `${input.description.slice(0, Math.max(1, 160 - suffix.length))}${suffix}`;
    statements.push(env.DB.prepare(`INSERT INTO financial_entries
        (tenant_id, entry_id, matter_id, case_id, client_id, owner_only, plan_id, installment_no, installment_count,
         kind, description, amount_cents, currency, status, due_on, occurred_at, timezone, category, created_at, updated_at, created_by_user_id, updated_by_user_id)
        VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6, ?7, ?8, 'income', ?9, ?10, 'BRL', 'planned', ?11, NULL, NULL, 'Honorários', ?12, ?12, ?13, ?13)`)
      .bind(auth.tenant.id, entryId, caseMatterId, input.caseId, input.clientId, planId, installment.installmentNo,
        installment.installmentCount, description, installment.amountCents, installment.dueOn, now, auth.user.id));
  }
  statements.push(env.DB.prepare(`INSERT INTO honorarium_plan_audit_events
      (tenant_id, event_id, plan_id, entry_id, actor_user_id, action, created_at, request_id, metadata)
      SELECT ?1, ?2, ?3, NULL, ?4, 'created', ?5, ?6, ?7 WHERE EXISTS
        (SELECT 1 FROM honorarium_plans WHERE tenant_id = ?1 AND plan_id = ?3 AND created_at = ?5)`)
    .bind(auth.tenant.id, crypto.randomUUID(), planId, auth.user.id, now, request.headers.get("CF-Ray") ?? crypto.randomUUID(),
      JSON.stringify({ installmentCount: input.installmentCount, hasEntry: input.entryCents > 0, entryStatus: input.entryCents ? input.entryStatus : null })));
  try {
    const results = await env.DB.batch(statements);
    if (results.some((result) => (result.meta.changes ?? 0) !== 1)) return jsonResponse({ error: "write_failed" }, 500);
  } catch (error) {
    if (error instanceof Error && /UNIQUE|idempotency/i.test(error.message)) {
      const existing = await env.DB.prepare(`SELECT plan_id, client_id, case_id, description, total_cents, entry_cents,
          idempotency_details, installment_count, first_due_on
        FROM honorarium_plans WHERE tenant_id = ?1 AND idempotency_key = ?2 LIMIT 1`)
        .bind(auth.tenant.id, input.idempotencyKey).first<Record<string, unknown>>();
      if (existing) {
        const sameRequest = existing.client_id === input.clientId && existing.case_id === input.caseId
          && existing.description === input.description && Number(existing.total_cents) === input.totalCents
          && Number(existing.entry_cents ?? 0) === input.entryCents
          && String(existing.idempotency_details ?? "{}") === idempotencyDetails
          && Number(existing.installment_count) === input.installmentCount && existing.first_due_on === input.firstDueOn;
        if (!sameRequest) return jsonResponse({ error: "idempotency_conflict" }, 409);
        const items = await loadHonorariumPlanItems(env, auth.tenant.id, { planId: String(existing.plan_id) });
        if (items[0]) return jsonResponse({ item: items[0] }, 200);
      }
    }
    if (error instanceof Error && error.message.includes("FOREIGN KEY")) return jsonResponse({ error: "not_found" }, 404);
    return jsonResponse({ error: "write_failed" }, 500);
  }
  const items = await loadHonorariumPlanItems(env, auth.tenant.id, { planId });
  return items[0] ? jsonResponse({ item: items[0] }, 201) : jsonResponse({ error: "write_failed" }, 500);
}

async function updateHonorariumInstallment(request: Request, env: Bindings, auth: TenantSession, planId: string, entryId: string): Promise<Response> {
  if (auth.tenant.role !== "owner") return jsonResponse({ error: "owner_required" }, 403);
  const parsed = HonorariumInstallmentUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  const current = await env.DB.prepare(`SELECT entry_id, updated_at, status FROM financial_entries
    WHERE tenant_id = ?1 AND plan_id = ?2 AND entry_id = ?3 AND deleted_at IS NULL LIMIT 1`)
    .bind(auth.tenant.id, planId, entryId).first<{ entry_id: string; updated_at: string; status: string }>();
  if (!current) return jsonResponse({ error: "not_found" }, 404);
  if (current.status !== "planned") return jsonResponse({ error: "installment_not_open" }, 409);
  const now = new Date(Math.max(Date.now(), Date.parse(parsed.data.expectedUpdatedAt) + 1)).toISOString();
  const requestId = request.headers.get("CF-Ray") ?? crypto.randomUUID();
  const results = await env.DB.batch([
    env.DB.prepare(`UPDATE financial_entries SET due_on = ?1, updated_at = ?2, updated_by_user_id = ?3
      WHERE tenant_id = ?4 AND plan_id = ?5 AND entry_id = ?6 AND updated_at = ?7 AND status = 'planned' AND deleted_at IS NULL`)
      .bind(parsed.data.dueOn, now, auth.user.id, auth.tenant.id, planId, entryId, parsed.data.expectedUpdatedAt),
    env.DB.prepare(`UPDATE honorarium_plans SET updated_at = ?1 WHERE tenant_id = ?2 AND plan_id = ?3 AND EXISTS
      (SELECT 1 FROM financial_entries WHERE tenant_id = ?2 AND plan_id = ?3 AND entry_id = ?4 AND updated_at = ?1)`)
      .bind(now, auth.tenant.id, planId, entryId),
    env.DB.prepare(`INSERT INTO honorarium_plan_audit_events
      (tenant_id, event_id, plan_id, entry_id, actor_user_id, action, created_at, request_id, metadata)
      SELECT ?1, ?2, ?3, ?4, ?5, 'installment_updated', ?6, ?7, ?8 WHERE EXISTS
        (SELECT 1 FROM financial_entries WHERE tenant_id = ?1 AND plan_id = ?3 AND entry_id = ?4 AND updated_at = ?6)`)
      .bind(auth.tenant.id, crypto.randomUUID(), planId, entryId, auth.user.id, now, requestId, JSON.stringify({ fields: ["dueOn"] })),
  ]);
  if ((results[0]?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "conflict" }, 409);
  if ((results[2]?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "write_failed" }, 500);
  const items = await loadHonorariumPlanItems(env, auth.tenant.id, { planId });
  return items[0] ? jsonResponse({ item: items[0] }, 200) : jsonResponse({ error: "write_failed" }, 500);
}

async function updateHonorariumDownPayment(request: Request, env: Bindings, auth: TenantSession, planId: string, entryId: string): Promise<Response> {
  if (auth.tenant.role !== "owner") return jsonResponse({ error: "owner_required" }, 403);
  const parsed = HonorariumPlanDownPaymentUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  const current = await env.DB.prepare(`SELECT entry.entry_id, entry.updated_at, entry.status, entry.due_on, entry.occurred_at
    FROM honorarium_plan_down_payments down_payment
    JOIN financial_entries entry ON entry.tenant_id = down_payment.tenant_id AND entry.entry_id = down_payment.entry_id
    WHERE down_payment.tenant_id = ?1 AND down_payment.plan_id = ?2 AND down_payment.entry_id = ?3 AND entry.deleted_at IS NULL
    LIMIT 1`)
    .bind(auth.tenant.id, planId, entryId).first<{ entry_id: string; updated_at: string; status: string; due_on: string | null; occurred_at: string | null }>();
  if (!current) return jsonResponse({ error: "not_found" }, 404);
  if (current.updated_at !== parsed.data.expectedUpdatedAt) return jsonResponse({ error: "conflict" }, 409);
  const status = parsed.data.status ?? current.status;
  const allowedTransitions: Record<string, readonly string[]> = {
    planned: ["planned", "paid", "cancelled"],
    paid: ["paid", "planned"],
    cancelled: ["cancelled"],
  };
  if (!allowedTransitions[current.status]?.includes(status)) return jsonResponse({ error: "down_payment_not_open" }, 409);
  if (current.status !== "planned" && parsed.data.dueOn !== undefined) return jsonResponse({ error: "down_payment_not_open" }, 409);
  const dueOn = parsed.data.dueOn !== undefined ? parsed.data.dueOn : current.due_on;
  const receivedOn = status === "paid"
    ? parsed.data.receivedOn !== undefined ? parsed.data.receivedOn : financialDateOnlyFromTimestamp(current.occurred_at)
    : null;
  if (status === "paid" && !receivedOn) return jsonResponse({ error: "received_entry_requires_date" }, 400);
  if (status !== "paid" && parsed.data.receivedOn) return jsonResponse({ error: "received_date_requires_paid_status" }, 400);
  const occurredAt = receivedOn ? financialDateOnlyTimestamp(receivedOn) : null;
  const timezone = occurredAt ? "America/Sao_Paulo" : null;
  const now = new Date(Math.max(Date.now(), Date.parse(parsed.data.expectedUpdatedAt) + 1)).toISOString();
  const requestId = request.headers.get("CF-Ray") ?? crypto.randomUUID();
  const statusChanged = status !== current.status;
  const fields = [
    ...(statusChanged ? ["status"] : []),
    ...(dueOn !== current.due_on ? ["dueOn"] : []),
    ...(occurredAt !== current.occurred_at ? ["receivedOn"] : []),
  ];
  const results = await env.DB.batch([
    env.DB.prepare(`UPDATE financial_entries SET status = ?1, due_on = ?2, occurred_at = ?3, timezone = ?4,
        updated_at = ?5, updated_by_user_id = ?6
      WHERE tenant_id = ?7 AND entry_id = ?8 AND updated_at = ?9 AND status = ?10 AND deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM honorarium_plan_down_payments WHERE tenant_id = ?7 AND plan_id = ?11 AND entry_id = ?8)`)
      .bind(status, dueOn, occurredAt, timezone, now, auth.user.id, auth.tenant.id, entryId, parsed.data.expectedUpdatedAt, current.status, planId),
    env.DB.prepare(`UPDATE honorarium_plans SET updated_at = ?1 WHERE tenant_id = ?2 AND plan_id = ?3
      AND EXISTS (SELECT 1 FROM honorarium_plan_down_payments down_payment JOIN financial_entries entry
        ON entry.tenant_id = down_payment.tenant_id AND entry.entry_id = down_payment.entry_id
        WHERE down_payment.tenant_id = ?2 AND down_payment.plan_id = ?3 AND down_payment.entry_id = ?4 AND entry.updated_at = ?1)`)
      .bind(now, auth.tenant.id, planId, entryId),
    env.DB.prepare(`INSERT INTO audit_events (tenant_id, event_id, actor_user_id, entity_type, entity_id, action, created_at, request_id, metadata)
      SELECT ?1, ?2, ?3, 'financial_entry', ?4, ?5, ?6, ?7, ?8 WHERE EXISTS
        (SELECT 1 FROM financial_entries WHERE tenant_id = ?1 AND entry_id = ?4 AND updated_at = ?6 AND updated_by_user_id = ?3)`)
      .bind(auth.tenant.id, crypto.randomUUID(), auth.user.id, entryId, statusChanged ? "status_changed" : "updated", now, requestId,
        JSON.stringify(statusChanged ? { status } : { fields })),
    env.DB.prepare(`INSERT INTO honorarium_plan_audit_events
      (tenant_id, event_id, plan_id, entry_id, actor_user_id, action, created_at, request_id, metadata)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9 WHERE EXISTS
        (SELECT 1 FROM honorarium_plan_down_payments down_payment JOIN financial_entries entry
          ON entry.tenant_id = down_payment.tenant_id AND entry.entry_id = down_payment.entry_id
          WHERE down_payment.tenant_id = ?1 AND down_payment.plan_id = ?3 AND down_payment.entry_id = ?4 AND entry.updated_at = ?7)`)
      .bind(auth.tenant.id, crypto.randomUUID(), planId, entryId, auth.user.id,
        statusChanged ? "status_changed" : "installment_updated", now, requestId, JSON.stringify({ fields })),
  ]);
  if ((results[0]?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "conflict" }, 409);
  if ((results[1]?.meta.changes ?? 0) !== 1 || (results[2]?.meta.changes ?? 0) !== 1 || (results[3]?.meta.changes ?? 0) !== 1) {
    return jsonResponse({ error: "write_failed" }, 500);
  }
  const items = await loadHonorariumPlanItems(env, auth.tenant.id, { planId });
  return items[0] ? jsonResponse({ item: items[0] }, 200) : jsonResponse({ error: "write_failed" }, 500);
}

async function createCourtCaseItem(request: Request, env: Bindings, auth: TenantSession): Promise<Response> {
  const parsed = CourtCaseCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  const item = parsed.data;
  if (item.assignment && auth.tenant.role !== "owner") return jsonResponse({ error: "owner_required" }, 403);
  if (item.assignment) {
    const assignedIds = [...(item.assignment.leadUserId ? [item.assignment.leadUserId] : []), ...item.assignment.collaboratorUserIds];
    if (assignedIds.length) {
      const placeholders = assignedIds.map((_, index) => `?${index + 2}`).join(", ");
      const members = await env.DB.prepare(`SELECT COUNT(*) AS count FROM tenant_memberships
        WHERE tenant_id = ?1 AND user_id IN (${placeholders})`).bind(auth.tenant.id, ...assignedIds).first<{ count: number }>();
      if (Number(members?.count ?? 0) !== assignedIds.length) return jsonResponse({ error: "invalid_assignment_member" }, 400);
    }
  }
  if (item.matterId) {
    const matter = await env.DB.prepare(`SELECT mc.client_id FROM matters m
      LEFT JOIN matter_clients mc ON mc.tenant_id = m.tenant_id AND mc.matter_id = m.matter_id
      WHERE m.tenant_id = ?1 AND m.matter_id = ?2 AND m.status = 'active' AND m.deleted_at IS NULL`)
      .bind(auth.tenant.id, item.matterId).first<{ client_id: string | null }>();
    if (!matter) return jsonResponse({ error: "not_found" }, 404);
    if (item.clientId && matter.client_id && item.clientId !== matter.client_id) {
      return jsonResponse({ error: "court_case_client_mismatch" }, 409);
    }
  }
  if (item.clientId) {
    const activeClient = await env.DB.prepare("SELECT 1 FROM clients WHERE tenant_id = ?1 AND client_id = ?2 AND status = 'active'")
      .bind(auth.tenant.id, item.clientId).first();
    if (!activeClient) return jsonResponse({ error: "not_found" }, 404);
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [env.DB.prepare(`INSERT INTO court_cases (
      tenant_id, case_id, matter_id, court_name, jurisdiction, case_number, label, status, created_at, updated_at, created_by_user_id, updated_by_user_id
    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'active', ?8, ?8, ?9, ?9)`)
    .bind(auth.tenant.id, id, item.matterId ?? null, item.courtName, item.jurisdiction ?? null, item.caseNumber ?? null, item.label ?? null, now, auth.user.id)];
  if (item.clientId) statements.push(env.DB.prepare(`INSERT INTO court_case_clients (tenant_id, case_id, client_id, created_at, created_by_user_id)
    VALUES (?1, ?2, ?3, ?4, ?5)`).bind(auth.tenant.id, id, item.clientId, now, auth.user.id));
  if (item.assignment?.leadUserId) statements.push(env.DB.prepare(`INSERT INTO court_case_assignments
      (tenant_id, case_id, user_id, role, assigned_by_user_id, created_at, updated_at)
      SELECT ?1, ?2, ?3, 'lead', ?4, ?5, ?5 WHERE EXISTS
        (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND created_at = ?5)
        AND EXISTS (SELECT 1 FROM tenant_memberships WHERE tenant_id = ?1 AND user_id = ?3)`)
    .bind(auth.tenant.id, id, item.assignment.leadUserId, auth.user.id, now));
  for (const userId of item.assignment?.collaboratorUserIds ?? []) statements.push(env.DB.prepare(`INSERT INTO court_case_assignments
      (tenant_id, case_id, user_id, role, assigned_by_user_id, created_at, updated_at)
      SELECT ?1, ?2, ?3, 'collaborator', ?4, ?5, ?5 WHERE EXISTS
        (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND created_at = ?5)
        AND EXISTS (SELECT 1 FROM tenant_memberships WHERE tenant_id = ?1 AND user_id = ?3)`)
    .bind(auth.tenant.id, id, userId, auth.user.id, now));
  if (item.assignment) statements.push(env.DB.prepare(`INSERT INTO court_case_assignment_audit_events
      (tenant_id, event_id, case_id, actor_user_id, action, created_at, request_id, metadata)
      SELECT ?1, ?2, ?3, ?4, 'created', ?5, ?6, ?7 WHERE EXISTS
        (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?3 AND created_at = ?5)`)
    .bind(auth.tenant.id, crypto.randomUUID(), id, auth.user.id, now, request.headers.get("CF-Ray") ?? crypto.randomUUID(),
      JSON.stringify({ leadCount: Number(Boolean(item.assignment.leadUserId)), collaboratorCount: item.assignment.collaboratorUserIds.length,
        leadUserId: item.assignment.leadUserId, collaboratorUserIds: item.assignment.collaboratorUserIds })));
  statements.push(env.DB.prepare(`INSERT INTO audit_events (tenant_id, event_id, actor_user_id, entity_type, entity_id, action, created_at, request_id, metadata)
    SELECT ?1, ?2, ?3, 'court_case', ?4, 'created', ?5, ?6, ?7 WHERE EXISTS
      (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?4 AND created_at = ?5)`)
    .bind(auth.tenant.id, crypto.randomUUID(), auth.user.id, id, now, request.headers.get("CF-Ray") ?? crypto.randomUUID(), JSON.stringify({ source: "manual", clientLinked: Boolean(item.clientId), matterLinked: Boolean(item.matterId) })));
  try {
    const results = await env.DB.batch(statements);
    if ((results[0]?.meta.changes ?? 0) !== 1 || (results.at(-1)?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "write_failed" }, 500);
    const row = await courtCaseRow(env, auth.tenant.id, id, auth.user.id);
    return row ? jsonResponse({ item: mapRow("court_case", row) }, 201) : jsonResponse({ error: "write_failed" }, 500);
  } catch (error) {
    if (error instanceof Error && error.message.includes("court_case_client_mismatch")) return jsonResponse({ error: "court_case_client_mismatch" }, 409);
    if (error instanceof Error && error.message.includes("FOREIGN KEY")) return jsonResponse({ error: "not_found" }, 404);
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

async function createItem(request: Request, env: Bindings, auth: TenantSession, entity: DomainEntity): Promise<Response> {
  if (entity === "matter") return createMatter(request, env, auth);
  if (entity === "court_case") return createCourtCaseItem(request, env, auth);
  const parsedBody = await readJson(request);
  const schema = entity === "task" ? TaskCreateSchema : entity === "appointment" ? AppointmentCreateSchema : FinancialEntryCreateSchema;
  const parsed = schema.safeParse(parsedBody);
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  const value = parsed.data;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const common = [auth.tenant.id, id];
  let insert: D1PreparedStatement;
  switch (entity) {
    case "task": {
      const item = value as z.infer<typeof TaskCreateSchema>;
      insert = env.DB.prepare(`INSERT INTO tasks (tenant_id, task_id, matter_id, title, notes, status, scheduled_on,
          created_at, updated_at, created_by_user_id, updated_by_user_id, case_id, client_id, origin_hash, origin_case_id, task_time)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8, ?9, ?9, ?10, ?11, ?12, ?14, ?13
        WHERE (?3 IS NULL OR EXISTS (SELECT 1 FROM matters WHERE tenant_id=?1 AND matter_id=?3 AND status='active' AND deleted_at IS NULL))
          AND (?10 IS NULL OR EXISTS (SELECT 1 FROM court_cases WHERE tenant_id=?1 AND case_id=?10 AND status='active' AND deleted_at IS NULL))
          AND (?11 IS NULL OR EXISTS (SELECT 1 FROM clients WHERE tenant_id=?1 AND client_id=?11 AND status='active'))
          AND (?12 IS NULL OR EXISTS (SELECT 1 FROM court_publications p JOIN court_cases c ON c.tenant_id=p.tenant_id AND c.case_id=p.case_id
            WHERE p.tenant_id=?1 AND p.case_id=?14 AND p.source_hash=?12 AND p.deadline_source_inactive=0 AND c.status='active' AND c.deleted_at IS NULL))`)
        .bind(...common, item.matterId ?? null, item.title, item.notes ?? null, item.status ?? "todo", item.scheduledOn ?? null,
          now, auth.user.id, item.caseId ?? null, item.clientId ?? null, item.origin?.sourceHash ?? null, item.taskTime ?? null, item.origin?.caseId ?? null);
      break;
    }
    case "appointment": {
      const item = value as z.infer<typeof AppointmentCreateSchema>;
      if (!validTimezone(item.timezone)) return jsonResponse({ error: "invalid_request", details: [{ path: "timezone", code: "invalid_timezone" }] }, 400);
      insert = env.DB.prepare(`INSERT INTO appointments (tenant_id, appointment_id, matter_id, case_id, title, starts_at, ends_at, timezone, location, notes, status, created_at, updated_at, created_by_user_id, updated_by_user_id, client_id)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'scheduled', ?11, ?11, ?12, ?12, ?13
        WHERE (?3 IS NULL OR EXISTS (SELECT 1 FROM matters WHERE tenant_id=?1 AND matter_id=?3 AND status='active' AND deleted_at IS NULL))
          AND (?4 IS NULL OR EXISTS (SELECT 1 FROM court_cases WHERE tenant_id=?1 AND case_id=?4 AND status='active' AND deleted_at IS NULL))
          AND (?13 IS NULL OR EXISTS (SELECT 1 FROM clients WHERE tenant_id=?1 AND client_id=?13 AND status='active'))`)
        .bind(...common, item.matterId ?? null, item.caseId ?? null, item.title, item.startsAt, item.endsAt, item.timezone,
          item.location ?? null, item.notes ?? null, now, auth.user.id, item.clientId ?? null);
      break;
    }
    case "financial_entry": {
      const item = value as z.infer<typeof FinancialEntryCreateSchema>;
      if (!validTimezone(item.timezone)) return jsonResponse({ error: "invalid_request", details: [{ path: "timezone", code: "invalid_timezone" }] }, 400);
      if (item.occurredAt && !item.timezone) return jsonResponse({ error: "invalid_request", details: [{ path: "timezone", code: "required_with_occurredAt" }] }, 400);
      const isLinked = Boolean(item.clientId || item.caseId || item.matterId);
      if (isLinked && auth.tenant.role !== "owner") return jsonResponse({ error: "owner_required" }, 403);
      let clientId = item.clientId ?? null;
      let matterId = item.matterId ?? null;
      if (item.caseId) {
        const linked = await env.DB.prepare(`SELECT c.status, c.matter_id,
            COALESCE(direct_client.client_id, matter_client.client_id) AS linked_client_id
          FROM court_cases c
          LEFT JOIN court_case_clients direct_client ON direct_client.tenant_id = c.tenant_id AND direct_client.case_id = c.case_id
          LEFT JOIN matter_clients matter_client ON matter_client.tenant_id = c.tenant_id AND matter_client.matter_id = c.matter_id
          WHERE c.tenant_id = ?1 AND c.case_id = ?2 AND c.deleted_at IS NULL`)
          .bind(auth.tenant.id, item.caseId).first<{ status: string; matter_id: string | null; linked_client_id: string | null }>();
        if (!linked || linked.status !== "active") return jsonResponse({ error: "not_found" }, 404);
        if (matterId && matterId !== linked.matter_id) return jsonResponse({ error: "financial_link_mismatch" }, 409);
        matterId = linked.matter_id;
        if (clientId && linked.linked_client_id && clientId !== linked.linked_client_id) return jsonResponse({ error: "financial_link_mismatch" }, 409);
        clientId ??= linked.linked_client_id;
      }
      if (matterId) {
        const linkedMatter = await env.DB.prepare(`SELECT m.status, mc.client_id FROM matters m
          LEFT JOIN matter_clients mc ON mc.tenant_id = m.tenant_id AND mc.matter_id = m.matter_id
          WHERE m.tenant_id = ?1 AND m.matter_id = ?2 AND m.deleted_at IS NULL`)
          .bind(auth.tenant.id, matterId).first<{ status: string; client_id: string | null }>();
        if (!linkedMatter || linkedMatter.status !== "active") return jsonResponse({ error: "not_found" }, 404);
        if (clientId && linkedMatter.client_id && clientId !== linkedMatter.client_id) return jsonResponse({ error: "financial_link_mismatch" }, 409);
        clientId ??= linkedMatter.client_id;
      }
      if (clientId) {
        const activeClient = await env.DB.prepare("SELECT status FROM clients WHERE tenant_id = ?1 AND client_id = ?2")
          .bind(auth.tenant.id, clientId).first<{ status: string }>();
        if (!activeClient || activeClient.status !== "active") return jsonResponse({ error: "not_found" }, 404);
      }
      insert = env.DB.prepare(`INSERT INTO financial_entries (tenant_id, entry_id, matter_id, case_id, client_id, owner_only,
          kind, description, amount_cents, currency, status, due_on, occurred_at, timezone, category, created_at, updated_at, created_by_user_id, updated_by_user_id)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'BRL', 'planned', ?10, ?11, ?12, ?13, ?14, ?14, ?15, ?15)`)
        .bind(...common, matterId, item.caseId ?? null, clientId, Number(isLinked), item.kind, item.description, item.amountCents,
          item.dueOn ?? null, item.occurredAt ?? null, item.timezone ?? null, item.category ?? null, now, auth.user.id);
      break;
    }
  }
  try {
    const requestId = request.headers.get("CF-Ray") ?? crypto.randomUUID();
    const { inserted, row } = await insertWithAudit(env, auth, entity, id, insert, requestId);
    if (!inserted && (entity === "task" || entity === "appointment")) return jsonResponse({ error: "not_found" }, 404);
    if (!row) return jsonResponse({ error: "write_failed" }, 500);
    return jsonResponse({ item: mapRow(entity, row) }, 201);
  } catch (error) {
    if (error instanceof Error && error.message.includes("FOREIGN KEY")) return jsonResponse({ error: "not_found" }, 404);
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

async function createMatter(request: Request, env: Bindings, auth: TenantSession): Promise<Response> {
  const parsed = MatterCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  if (parsed.data.clientId) {
    const activeClient = await env.DB.prepare("SELECT 1 FROM clients WHERE tenant_id = ?1 AND client_id = ?2 AND status = 'active'")
      .bind(auth.tenant.id, parsed.data.clientId).first();
    if (!activeClient) return jsonResponse({ error: "not_found" }, 404);
  }
  const insert = parsed.data.clientId
    ? env.DB.prepare(`INSERT INTO matters (tenant_id, matter_id, title, description, status, created_at, updated_at, created_by_user_id, updated_by_user_id)
       SELECT ?1, ?2, ?3, ?4, 'active', ?5, ?5, ?6, ?6 WHERE EXISTS (SELECT 1 FROM clients WHERE tenant_id = ?1 AND client_id = ?7 AND status = 'active')`)
      .bind(auth.tenant.id, id, parsed.data.title, parsed.data.description ?? null, now, auth.user.id, parsed.data.clientId)
    : env.DB.prepare("INSERT INTO matters (tenant_id, matter_id, title, description, status, created_at, updated_at, created_by_user_id, updated_by_user_id) VALUES (?1, ?2, ?3, ?4, 'active', ?5, ?5, ?6, ?6)")
      .bind(auth.tenant.id, id, parsed.data.title, parsed.data.description ?? null, now, auth.user.id);
  const statements: D1PreparedStatement[] = [insert];
  if (parsed.data.clientId) statements.push(env.DB.prepare("INSERT INTO matter_clients (tenant_id, matter_id, client_id, created_at) SELECT ?1, ?2, ?3, ?4 WHERE changes() = 1 AND EXISTS (SELECT 1 FROM clients WHERE tenant_id = ?1 AND client_id = ?3 AND status = 'active')")
    .bind(auth.tenant.id, id, parsed.data.clientId, now));
  statements.push(env.DB.prepare("INSERT INTO audit_events (tenant_id, event_id, actor_user_id, entity_type, entity_id, action, created_at, request_id, metadata) SELECT ?1, ?2, ?3, 'matter', ?4, 'created', ?5, ?6, '{}' WHERE changes() = 1 AND EXISTS (SELECT 1 FROM matters WHERE tenant_id = ?1 AND matter_id = ?4 AND created_at = ?5)")
    .bind(auth.tenant.id, crypto.randomUUID(), auth.user.id, id, now, request.headers.get("CF-Ray") ?? crypto.randomUUID()));
  try {
    const results = await env.DB.batch(statements);
    if ((results[0]?.meta.changes ?? 0) !== 1 || (parsed.data.clientId && (results[1]?.meta.changes ?? 0) !== 1) || (results.at(-1)?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "write_failed" }, 500);
    const row = await env.DB.prepare(`SELECT m.*, c.client_id AS linked_client_id, c.display_name AS linked_client_display_name, c.status AS linked_client_status
      FROM matters m LEFT JOIN matter_clients mc ON mc.tenant_id = m.tenant_id AND mc.matter_id = m.matter_id
      LEFT JOIN clients c ON c.tenant_id = mc.tenant_id AND c.client_id = mc.client_id WHERE m.tenant_id = ?1 AND m.matter_id = ?2`)
      .bind(auth.tenant.id, id).first<Record<string, unknown>>();
    return row ? jsonResponse({ item: mapRow("matter", row) }, 201) : jsonResponse({ error: "write_failed" }, 500);
  } catch { return jsonResponse({ error: "write_failed" }, 500); }
}

async function changeStatus(request: Request, env: Bindings, auth: TenantSession, entity: DomainEntity, itemId: string, statusValue: string, expectedUpdatedAt: string): Promise<Response> {
  const config = entityTable[entity];
  if (!(config.statusValues as readonly string[]).includes(statusValue)) return jsonResponse({ error: "invalid_request", details: [{ path: "status", code: "invalid_value" }] }, 400);
  const fromStatuses = statusTransitions[entity][statusValue as keyof typeof statusTransitions[typeof entity]] as readonly string[] | undefined;
  if (!fromStatuses?.length) return jsonResponse({ error: "invalid_request", details: [{ path: "status", code: "unsupported_transition" }] }, 400);
  let planId: string | null = null;
  if (entity === "financial_entry") {
    const entry = await env.DB.prepare(`SELECT owner_only, plan_id,
        (SELECT down_payment.plan_id FROM honorarium_plan_down_payments down_payment
          WHERE down_payment.tenant_id = financial_entries.tenant_id AND down_payment.entry_id = financial_entries.entry_id LIMIT 1) AS down_payment_plan_id
      FROM financial_entries
      WHERE tenant_id = ?1 AND entry_id = ?2 AND deleted_at IS NULL LIMIT 1`)
      .bind(auth.tenant.id, itemId).first<{ owner_only: number; plan_id: string | null; down_payment_plan_id: string | null }>();
    if (!entry) return jsonResponse({ error: "not_found" }, 404);
    if (Number(entry.owner_only) === 1 && auth.tenant.role !== "owner") return jsonResponse({ error: "owner_required" }, 403);
    if (entry.down_payment_plan_id) return jsonResponse({ error: "use_honorarium_plan_update" }, 409);
    planId = entry.plan_id;
  }
  const now = new Date(Math.max(Date.now(), Date.parse(expectedUpdatedAt) + 1)).toISOString();
  const deletedAt = null;
  const fromStatusPlaceholders = fromStatuses.map((_, index) => `?${8 + index}`);
  const paymentFields = entity === "financial_entry"
    ? ", occurred_at = CASE WHEN ?1 = 'paid' THEN ?2 ELSE NULL END, timezone = CASE WHEN ?1 = 'paid' THEN 'America/Sao_Paulo' ELSE NULL END"
    : "";
  const update = env.DB.prepare(`UPDATE ${config.table} SET status = ?1, updated_at = ?2, updated_by_user_id = ?3, deleted_at = ?4${paymentFields}
    WHERE tenant_id = ?5 AND ${config.idColumn} = ?6 AND updated_at = ?7 AND deleted_at IS NULL AND status IN (${fromStatusPlaceholders.join(", ")})`)
    .bind(statusValue, now, auth.user.id, deletedAt, auth.tenant.id, itemId, expectedUpdatedAt, ...fromStatuses);
  const audit = env.DB.prepare(
    `INSERT INTO audit_events (tenant_id, event_id, actor_user_id, entity_type, entity_id, action, created_at, request_id, metadata)
     SELECT ?1, ?2, ?3, ?4, ?5, 'status_changed', ?6, ?7, ?9 WHERE changes() = 1 AND EXISTS
       (SELECT 1 FROM ${config.table} WHERE tenant_id = ?1 AND ${config.idColumn} = ?5 AND status = ?8 AND updated_at = ?6 AND updated_by_user_id = ?3)`,
  ).bind(auth.tenant.id, crypto.randomUUID(), auth.user.id, entity, itemId, now, request.headers.get("CF-Ray") ?? crypto.randomUUID(), statusValue, JSON.stringify({ status: statusValue }));
  const statements: D1PreparedStatement[] = [update, audit];
  if (planId) statements.push(env.DB.prepare(`INSERT INTO honorarium_plan_audit_events
      (tenant_id, event_id, plan_id, entry_id, actor_user_id, action, created_at, request_id, metadata)
      SELECT ?1, ?2, ?3, ?4, ?5, 'status_changed', ?6, ?7, ?8 WHERE EXISTS
        (SELECT 1 FROM financial_entries WHERE tenant_id = ?1 AND entry_id = ?4 AND status = ?9 AND updated_at = ?6
          AND (plan_id = ?3 OR EXISTS (SELECT 1 FROM honorarium_plan_down_payments down_payment
            WHERE down_payment.tenant_id = ?1 AND down_payment.plan_id = ?3 AND down_payment.entry_id = ?4)))`)
    .bind(auth.tenant.id, crypto.randomUUID(), planId, itemId, auth.user.id, now, request.headers.get("CF-Ray") ?? crypto.randomUUID(),
      JSON.stringify({ status: statusValue }), statusValue));
  try {
    const results = await env.DB.batch(statements);
    const updateChanges = results[0]?.meta.changes ?? 0;
    const auditChanges = results[1]?.meta.changes ?? 0;
    if (updateChanges !== 1) {
      const current = await env.DB.prepare(`SELECT status FROM ${config.table} WHERE tenant_id = ?1 AND ${config.idColumn} = ?2 AND deleted_at IS NULL`)
        .bind(auth.tenant.id, itemId).first<{ status: string }>();
      return current ? jsonResponse({ error: "conflict" }, 409) : jsonResponse({ error: "not_found" }, 404);
    }
    if (auditChanges !== 1 || (planId && (results[2]?.meta.changes ?? 0) !== 1)) return jsonResponse({ error: "write_failed" }, 500);
    return jsonResponse({ status: statusValue, updatedAt: now }, 200);
  } catch {
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

const permanentDeletion = {
  client: { table: "clients", id: "client_id", eligible: `status = 'archived'
    AND NOT EXISTS (SELECT 1 FROM tasks WHERE tenant_id = ?1 AND client_id = ?2)
    AND NOT EXISTS (SELECT 1 FROM appointments WHERE tenant_id = ?1 AND client_id = ?2)` },
  court_case: { table: "court_cases", id: "case_id", eligible: `status = 'archived' AND deleted_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM tasks WHERE tenant_id = ?1 AND (case_id = ?2 OR origin_case_id = ?2))` },
  financial_entry: { table: "financial_entries", id: "entry_id", eligible: `deleted_at IS NULL AND plan_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM honorarium_plan_down_payments down_payment
      WHERE down_payment.tenant_id = financial_entries.tenant_id AND down_payment.entry_id = financial_entries.entry_id)` },
} as const;

async function deleteOfficeRecord(request: Request, env: Bindings, auth: TenantSession,
  entity: keyof typeof permanentDeletion, id: string): Promise<Response> {
  if (auth.tenant.role !== "owner") return jsonResponse({ error: "owner_required" }, 403);
  const version = ExpectedUpdatedAtSchema.safeParse(await readJson(request));
  if (!version.success) return jsonResponse({ error: "invalid_request" }, 400);
  const rule = permanentDeletion[entity];
  const match = `tenant_id = ?1 AND ${rule.id} = ?2 AND updated_at = ?3 AND ${rule.eligible}`;
  const args = [auth.tenant.id, id, version.data.expectedUpdatedAt] as const;
  const statements: D1PreparedStatement[] = [];
  if (entity === "court_case") {
    statements.push(env.DB.prepare(`UPDATE court_case_discoveries SET
      linked_case_id = NULL, status = CASE WHEN status = 'linked' THEN 'pending' ELSE status END,
      updated_at = ?4, updated_by_user_id = ?5
      WHERE tenant_id = ?1 AND linked_case_id = ?2 AND EXISTS (SELECT 1 FROM court_cases WHERE ${match})`)
      .bind(...args, new Date().toISOString(), auth.user.id));
    for (const table of ["court_case_assignments", "court_case_clients"]) {
      statements.push(env.DB.prepare(`DELETE FROM ${table} WHERE tenant_id = ?1 AND case_id = ?2
        AND EXISTS (SELECT 1 FROM court_cases WHERE ${match})`).bind(...args));
    }
  }
  statements.push(env.DB.prepare(`DELETE FROM ${rule.table} WHERE ${match}`).bind(...args));
  statements.push(env.DB.prepare(`INSERT INTO permanent_deletion_events
    (tenant_id, event_id, actor_user_id, entity_type, entity_id, created_at, request_id)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE changes() = 1`)
    .bind(auth.tenant.id, crypto.randomUUID(), auth.user.id, entity, id, new Date().toISOString(),
      request.headers.get("CF-Ray") ?? crypto.randomUUID()));
  try {
    const results = await env.DB.batch(statements);
    if (results.at(-1)?.meta.changes === 1) return jsonResponse({ deletedId: id }, 200);
    const row = await env.DB.prepare(`SELECT updated_at FROM ${rule.table} WHERE tenant_id = ?1 AND ${rule.id} = ?2`)
      .bind(auth.tenant.id, id).first<{ updated_at: string }>();
    if (!row) return jsonResponse({ error: "not_found" }, 404);
    return jsonResponse({ error: row.updated_at === version.data.expectedUpdatedAt ? "record_delete_blocked" : "conflict" }, 409);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("FOREIGN KEY") || message.includes("client_has_documents")) {
      return jsonResponse({ error: "record_delete_blocked" }, 409);
    }
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

async function updateFinancialEntry(request: Request, env: Bindings, auth: TenantSession, itemId: string): Promise<Response> {
  const parsed = FinancialEntryUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);

  const currentEntry = await env.DB.prepare(`SELECT owner_only, plan_id, matter_id, case_id, client_id,
      (SELECT down_payment.plan_id FROM honorarium_plan_down_payments down_payment
        WHERE down_payment.tenant_id = financial_entries.tenant_id AND down_payment.entry_id = financial_entries.entry_id LIMIT 1) AS down_payment_plan_id
    FROM financial_entries
    WHERE tenant_id = ?1 AND entry_id = ?2 AND deleted_at IS NULL LIMIT 1`)
    .bind(auth.tenant.id, itemId).first<{ owner_only: number; plan_id: string | null; down_payment_plan_id: string | null; matter_id: string | null; case_id: string | null; client_id: string | null }>();
  if (!currentEntry) return jsonResponse({ error: "not_found" }, 404);
  if (Number(currentEntry.owner_only) === 1 && auth.tenant.role !== "owner") return jsonResponse({ error: "owner_required" }, 403);
  if (currentEntry.plan_id || currentEntry.down_payment_plan_id) return jsonResponse({ error: "use_installment_update" }, 409);

  const linksChanged = parsed.data.clientId !== undefined || parsed.data.caseId !== undefined || parsed.data.matterId !== undefined;
  const relatedLinkChanged = (parsed.data.caseId !== undefined && parsed.data.caseId !== currentEntry.case_id)
    || (parsed.data.matterId !== undefined && parsed.data.matterId !== currentEntry.matter_id);
  let clientId = parsed.data.clientId !== undefined ? parsed.data.clientId : relatedLinkChanged ? null : currentEntry.client_id;
  const caseId = parsed.data.caseId !== undefined ? parsed.data.caseId : currentEntry.case_id;
  let matterId = parsed.data.matterId !== undefined ? parsed.data.matterId : relatedLinkChanged ? null : currentEntry.matter_id;
  if (linksChanged && auth.tenant.role !== "owner") return jsonResponse({ error: "owner_required" }, 403);
  if (linksChanged && caseId) {
    const selectedCase = await env.DB.prepare(`SELECT c.status, c.matter_id,
        COALESCE(direct_client.client_id, matter_client.client_id) AS linked_client_id
      FROM court_cases c
      LEFT JOIN court_case_clients direct_client ON direct_client.tenant_id = c.tenant_id AND direct_client.case_id = c.case_id
      LEFT JOIN matter_clients matter_client ON matter_client.tenant_id = c.tenant_id AND matter_client.matter_id = c.matter_id
      WHERE c.tenant_id = ?1 AND c.case_id = ?2 AND c.deleted_at IS NULL`)
      .bind(auth.tenant.id, caseId).first<{ status: string; matter_id: string | null; linked_client_id: string | null }>();
    if (!selectedCase || selectedCase.status !== "active") return jsonResponse({ error: "not_found" }, 404);
    if (matterId && matterId !== selectedCase.matter_id) return jsonResponse({ error: "financial_link_mismatch" }, 409);
    matterId = selectedCase.matter_id;
    if (clientId && selectedCase.linked_client_id && clientId !== selectedCase.linked_client_id) return jsonResponse({ error: "financial_link_mismatch" }, 409);
    clientId ??= selectedCase.linked_client_id;
  }
  if (linksChanged && matterId) {
    const selectedMatter = await env.DB.prepare(`SELECT m.status, mc.client_id FROM matters m
      LEFT JOIN matter_clients mc ON mc.tenant_id = m.tenant_id AND mc.matter_id = m.matter_id
      WHERE m.tenant_id = ?1 AND m.matter_id = ?2 AND m.deleted_at IS NULL`)
      .bind(auth.tenant.id, matterId).first<{ status: string; client_id: string | null }>();
    if (!selectedMatter || selectedMatter.status !== "active") return jsonResponse({ error: "not_found" }, 404);
    if (clientId && selectedMatter.client_id && clientId !== selectedMatter.client_id) return jsonResponse({ error: "financial_link_mismatch" }, 409);
    clientId ??= selectedMatter.client_id;
  }
  if (linksChanged && clientId) {
    const selectedClient = await env.DB.prepare("SELECT status FROM clients WHERE tenant_id = ?1 AND client_id = ?2")
      .bind(auth.tenant.id, clientId).first<{ status: string }>();
    if (!selectedClient || selectedClient.status !== "active") return jsonResponse({ error: "not_found" }, 404);
  }

  const columns = ["kind", "description", "amountCents", "dueOn", "category"] as const;
  const columnNames = { kind: "kind", description: "description", amountCents: "amount_cents", dueOn: "due_on", category: "category" } as const;
  const updates: Array<{ column: string; value: string | number | null }> = [];
  for (const key of columns) {
    const value = parsed.data[key];
    if (value !== undefined) updates.push({ column: columnNames[key], value });
  }
  if (linksChanged) {
    if (parsed.data.matterId !== undefined || parsed.data.caseId !== undefined) updates.push({ column: "matter_id", value: matterId });
    if (parsed.data.caseId !== undefined) updates.push({ column: "case_id", value: caseId });
    if (parsed.data.clientId !== undefined || parsed.data.caseId !== undefined || parsed.data.matterId !== undefined) updates.push({ column: "client_id", value: clientId });
    updates.push({ column: "owner_only", value: Number(Number(currentEntry.owner_only) === 1 || Boolean(clientId || caseId || matterId)) });
  }

  const now = new Date(Math.max(Date.now(), Date.parse(parsed.data.expectedUpdatedAt) + 1)).toISOString();
  const setValues = updates.map((update, index) => `${update.column} = ?${index + 1}`);
  const updatedAtIndex = updates.length + 1;
  const updatedByIndex = updates.length + 2;
  const tenantIndex = updates.length + 3;
  const itemIndex = updates.length + 4;
  const expectedIndex = updates.length + 5;
  const update = env.DB.prepare(
    `UPDATE financial_entries SET ${setValues.join(", ")}, updated_at = ?${updatedAtIndex}, updated_by_user_id = ?${updatedByIndex}
     WHERE tenant_id = ?${tenantIndex} AND entry_id = ?${itemIndex} AND updated_at = ?${expectedIndex} AND status = 'planned' AND deleted_at IS NULL`,
  ).bind(...updates.map((item) => item.value), now, auth.user.id, auth.tenant.id, itemId, parsed.data.expectedUpdatedAt);
  const changedFields = updates.map((item) => item.column);
  const audit = env.DB.prepare(
    `INSERT INTO audit_events (tenant_id, event_id, actor_user_id, entity_type, entity_id, action, created_at, request_id, metadata)
     SELECT ?1, ?2, ?3, 'financial_entry', ?4, 'updated', ?5, ?6, ?7 WHERE changes() = 1 AND EXISTS
       (SELECT 1 FROM financial_entries WHERE tenant_id = ?1 AND entry_id = ?4 AND updated_at = ?5 AND updated_by_user_id = ?3 AND deleted_at IS NULL)`,
  ).bind(auth.tenant.id, crypto.randomUUID(), auth.user.id, itemId, now, request.headers.get("CF-Ray") ?? crypto.randomUUID(), JSON.stringify({ fields: changedFields }));

  try {
    const results = await env.DB.batch([update, audit]);
    if ((results[0]?.meta.changes ?? 0) !== 1) {
      const current = await env.DB.prepare("SELECT status FROM financial_entries WHERE tenant_id = ?1 AND entry_id = ?2 AND deleted_at IS NULL")
        .bind(auth.tenant.id, itemId).first<{ status: string }>();
      return current ? jsonResponse({ error: "conflict" }, 409) : jsonResponse({ error: "not_found" }, 404);
    }
    if ((results[1]?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "write_failed" }, 500);
    const row = await env.DB.prepare("SELECT * FROM financial_entries WHERE tenant_id = ?1 AND entry_id = ?2 AND deleted_at IS NULL")
      .bind(auth.tenant.id, itemId).first<Record<string, unknown>>();
    if (!row) return jsonResponse({ error: "write_failed" }, 500);
    return jsonResponse({ item: mapRow("financial_entry", row) }, 200);
  } catch {
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

async function financialSummary(request: Request, env: Bindings, auth: TenantSession): Promise<Response> {
  if (request.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, OPTIONS" });
  const params = new URL(request.url).searchParams;
  if ([...params.keys()].some((key) => key !== "clientId" && key !== "caseId")
    || params.getAll("clientId").length > 1 || params.getAll("caseId").length > 1) {
    return jsonResponse({ error: "invalid_query" }, 400);
  }
  const clientId = params.get("clientId") ?? null;
  const caseId = params.get("caseId") ?? null;
  if ((clientId && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(clientId))
    || (caseId && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(caseId))) {
    return jsonResponse({ error: "invalid_query" }, 400);
  }
  const today = saoPauloDateOnly();
  try {
    const totals = await env.DB.prepare(`SELECT
        COALESCE(SUM(CASE WHEN kind = 'income' AND status = 'planned' THEN amount_cents ELSE 0 END), 0) AS planned_income_cents,
        COALESCE(SUM(CASE WHEN kind = 'expense' AND status = 'planned' THEN amount_cents ELSE 0 END), 0) AS planned_expense_cents,
        COALESCE(SUM(CASE WHEN kind = 'income' AND status = 'paid' THEN amount_cents ELSE 0 END), 0) AS received_income_cents,
        COALESCE(SUM(CASE WHEN kind = 'expense' AND status = 'paid' THEN amount_cents ELSE 0 END), 0) AS paid_expense_cents,
        COUNT(CASE WHEN status = 'planned' AND due_on < ?5 THEN 1 END) AS overdue_count,
        MIN(CASE WHEN kind = 'income' AND status = 'planned' AND due_on >= ?5 THEN due_on END) AS next_income_due_on
      FROM financial_entries
      WHERE tenant_id = ?1 AND deleted_at IS NULL AND (?2 = 'owner' OR owner_only = 0)
        AND (?3 IS NULL OR client_id = ?3) AND (?4 IS NULL OR case_id = ?4)`)
      .bind(auth.tenant.id, auth.tenant.role, clientId, caseId, today)
      .first<Record<string, unknown>>();
    const amount = (value: unknown) => value === null || value === undefined ? 0 : Number(value);
    const plannedIncomeCents = amount(totals?.planned_income_cents);
    const plannedExpenseCents = amount(totals?.planned_expense_cents);
    const receivedIncomeCents = amount(totals?.received_income_cents);
    const paidExpenseCents = amount(totals?.paid_expense_cents);
    const overdueCount = amount(totals?.overdue_count);
    if (![plannedIncomeCents, plannedExpenseCents, receivedIncomeCents, paidExpenseCents, overdueCount].every(Number.isSafeInteger)
      || [plannedIncomeCents, plannedExpenseCents, receivedIncomeCents, paidExpenseCents, overdueCount].some((value) => value < 0)) {
      return jsonResponse({ error: "financial_total_out_of_range" }, 500);
    }
    return jsonResponse(FinancialSummarySchema.parse({
      clientId, caseId, plannedIncomeCents, plannedExpenseCents, receivedIncomeCents, paidExpenseCents, overdueCount,
      nextIncomeDueOn: totals?.next_income_due_on ?? null,
    }), 200);
  } catch {
    return jsonResponse({ error: "financial_summary_unavailable" }, 500);
  }
}

async function updateMatterOrCourtCase(request: Request, env: Bindings, auth: TenantSession, entity: "court_case", itemId: string): Promise<Response> {
  const schema = CourtCaseUpdateSchema;
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);

  const specs = [
      { key: "matterId", column: "matter_id" },
      { key: "courtName", column: "court_name" },
      { key: "jurisdiction", column: "jurisdiction" },
      { key: "caseNumber", column: "case_number" },
      { key: "label", column: "label" },
    ];
  const data = parsed.data as Record<string, unknown>;
  const updates: Array<{ column: string; value: string | null }> = [];
  for (const spec of specs) {
    const value = data[spec.key];
    if (value !== undefined) updates.push({ column: spec.column, value: value as string | null });
  }
  const clientRequested = data.clientId !== undefined;
  if (!updates.length && !clientRequested) return jsonResponse({ error: "invalid_request" }, 400);

  if (clientRequested && data.clientId) {
    const linked = await env.DB.prepare(`SELECT CASE WHEN ?3 = 1
        THEN (SELECT client_id FROM matter_clients WHERE tenant_id = c.tenant_id AND matter_id = ?4)
        ELSE (SELECT client_id FROM matter_clients WHERE tenant_id = c.tenant_id AND matter_id = c.matter_id)
      END AS expected_client_id FROM court_cases c
      WHERE c.tenant_id = ?1 AND c.case_id = ?2 AND c.deleted_at IS NULL`)
      .bind(auth.tenant.id, itemId, data.matterId === undefined ? 0 : 1, data.matterId ?? null).first<{ expected_client_id: string | null }>();
    const activeClient = await env.DB.prepare("SELECT 1 FROM clients WHERE tenant_id = ?1 AND client_id = ?2 AND status = 'active'")
      .bind(auth.tenant.id, data.clientId).first();
    const existingDirectLink = await env.DB.prepare("SELECT 1 FROM court_case_clients WHERE tenant_id = ?1 AND case_id = ?2 AND client_id = ?3")
      .bind(auth.tenant.id, itemId, data.clientId).first();
    if (!linked) return jsonResponse({ error: "not_found" }, 404);
    if (!activeClient && !existingDirectLink) return jsonResponse({ error: "not_found" }, 404);
    if (linked.expected_client_id && linked.expected_client_id !== data.clientId) return jsonResponse({ error: "court_case_client_mismatch" }, 409);
  }

  const config = entityTable[entity];
  const now = new Date(Math.max(Date.now(), Date.parse(data.expectedUpdatedAt as string) + 1)).toISOString();
  const setValues = updates.map((update, index) => `${update.column} = ?${index + 1}`);
  const updatedAtIndex = updates.length + 1;
  const updatedByIndex = updates.length + 2;
  const tenantIndex = updates.length + 3;
  const itemIndex = updates.length + 4;
  const expectedIndex = updates.length + 5;
  const caseNumberIndex = updates.findIndex((item) => item.column === "case_number") + 1;
  const caseIdentityGuard = caseNumberIndex ? ` AND (
    REPLACE(REPLACE(REPLACE(COALESCE(case_number, ''), '.', ''), '-', ''), ' ', '') = REPLACE(REPLACE(REPLACE(COALESCE(?${caseNumberIndex}, ''), '.', ''), '-', ''), ' ', '')
    OR (NOT EXISTS (SELECT 1 FROM court_publications WHERE tenant_id = ?${tenantIndex} AND case_id = ?${itemIndex})
      AND NOT EXISTS (SELECT 1 FROM court_publication_syncs WHERE tenant_id = ?${tenantIndex} AND case_id = ?${itemIndex})))` : "";
  const update = env.DB.prepare(
    `UPDATE ${config.table} SET ${[...setValues, `updated_at = ?${updatedAtIndex}`, `updated_by_user_id = ?${updatedByIndex}`].join(", ")}
     WHERE tenant_id = ?${tenantIndex} AND ${config.idColumn} = ?${itemIndex} AND updated_at = ?${expectedIndex} AND status = 'active' AND deleted_at IS NULL${caseIdentityGuard}`,
  ).bind(...updates.map((item) => item.value), now, auth.user.id, auth.tenant.id, itemId, data.expectedUpdatedAt as string);
  const statements: D1PreparedStatement[] = [update];
  if (clientRequested) statements.push(data.clientId === null
    ? env.DB.prepare(`DELETE FROM court_case_clients WHERE tenant_id = ?1 AND case_id = ?2 AND EXISTS
        (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND updated_at = ?3)`)
      .bind(auth.tenant.id, itemId, now)
    : env.DB.prepare(`INSERT INTO court_case_clients (tenant_id, case_id, client_id, created_at, created_by_user_id)
        SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS
          (SELECT 1 FROM court_cases WHERE tenant_id = ?1 AND case_id = ?2 AND updated_at = ?4 AND deleted_at IS NULL)
          AND EXISTS (SELECT 1 FROM clients WHERE tenant_id = ?1 AND client_id = ?3 AND (status = 'active' OR EXISTS
            (SELECT 1 FROM court_case_clients existing_link WHERE existing_link.tenant_id = ?1 AND existing_link.case_id = ?2 AND existing_link.client_id = ?3)))
        ON CONFLICT (tenant_id, case_id) DO UPDATE SET client_id = excluded.client_id, created_at = excluded.created_at, created_by_user_id = excluded.created_by_user_id`)
      .bind(auth.tenant.id, itemId, data.clientId as string, now, auth.user.id));
  const audit = env.DB.prepare(
    `INSERT INTO audit_events (tenant_id, event_id, actor_user_id, entity_type, entity_id, action, created_at, request_id, metadata)
     SELECT ?1, ?2, ?3, ?4, ?5, 'updated', ?6, ?7, ?8 WHERE EXISTS
       (SELECT 1 FROM ${config.table} WHERE tenant_id = ?1 AND ${config.idColumn} = ?5 AND updated_at = ?6 AND updated_by_user_id = ?3 AND deleted_at IS NULL)`,
  ).bind(auth.tenant.id, crypto.randomUUID(), auth.user.id, entity, itemId, now, request.headers.get("CF-Ray") ?? crypto.randomUUID(), JSON.stringify({ fields: [...updates.map((item) => item.column), ...(clientRequested ? ["clientId"] : [])] }));
  statements.push(audit);

  try {
    const results = await env.DB.batch(statements);
    if ((results[0]?.meta.changes ?? 0) !== 1) {
      const current = await env.DB.prepare(`SELECT status, updated_at, case_number,
        EXISTS (SELECT 1 FROM court_publications WHERE tenant_id = ?1 AND case_id = ?2)
          OR EXISTS (SELECT 1 FROM court_publication_syncs WHERE tenant_id = ?1 AND case_id = ?2) AS has_publication_history
        FROM ${config.table} WHERE tenant_id = ?1 AND ${config.idColumn} = ?2 AND deleted_at IS NULL`)
        .bind(auth.tenant.id, itemId).first<{ status: string; updated_at: string; case_number: string | null; has_publication_history: number }>();
      const requestedNumber = updates.find((item) => item.column === "case_number");
      const normalized = (value: string | null) => (value ?? "").replace(/[.\- ]/g, "");
      if (current && current.status === "active" && current.updated_at === data.expectedUpdatedAt && current.has_publication_history && requestedNumber
        && normalized(current.case_number) !== normalized(requestedNumber.value)) {
        return jsonResponse({ error: "case_number_has_publication_history" }, 409);
      }
      return current ? jsonResponse({ error: "conflict" }, 409) : jsonResponse({ error: "not_found" }, 404);
    }
    if ((results.at(-1)?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "write_failed" }, 500);
    if (clientRequested && typeof data.clientId === "string" && (results[1]?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "court_case_client_mismatch" }, 409);
    const row = await courtCaseRow(env, auth.tenant.id, itemId);
    if (!row) return jsonResponse({ error: "write_failed" }, 500);
    return jsonResponse({ item: mapRow(entity, row) }, 200);
  } catch (error) {
    if (error instanceof Error && error.message.includes("court_case_client_mismatch")) return jsonResponse({ error: "court_case_client_mismatch" }, 409);
    if (error instanceof Error && error.message.includes("case_number_has_publication_history")) return jsonResponse({ error: "case_number_has_publication_history" }, 409);
    if (error instanceof Error && error.message.includes("FOREIGN KEY")) return jsonResponse({ error: "not_found" }, 404);
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

async function updateMatter(request: Request, env: Bindings, auth: TenantSession, matterId: string): Promise<Response> {
  const parsed = MatterUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  if (parsed.data.clientId) {
    const activeClient = await env.DB.prepare("SELECT 1 FROM clients WHERE tenant_id = ?1 AND client_id = ?2 AND status = 'active'")
      .bind(auth.tenant.id, parsed.data.clientId).first();
    if (!activeClient) return jsonResponse({ error: "not_found" }, 404);
  }
  const now = new Date(Math.max(Date.now(), Date.parse(parsed.data.expectedUpdatedAt) + 1)).toISOString();
  const updateTitle = parsed.data.title !== undefined;
  const set = updateTitle ? "title = ?1, updated_at = ?2, updated_by_user_id = ?3" : "updated_at = ?1, updated_by_user_id = ?2";
  const tenantIndex = updateTitle ? 4 : 3;
  const matterIndex = tenantIndex + 1;
  const expectedIndex = matterIndex + 1;
  const activeGuard = parsed.data.clientId ? ` AND EXISTS (SELECT 1 FROM clients WHERE tenant_id = ?${expectedIndex + 1} AND client_id = ?${expectedIndex + 2} AND status = 'active')` : "";
  const update = env.DB.prepare(`UPDATE matters SET ${set} WHERE tenant_id = ?${tenantIndex} AND matter_id = ?${matterIndex} AND updated_at = ?${expectedIndex} AND status = 'active' AND deleted_at IS NULL${activeGuard}`)
    .bind(...(updateTitle ? [parsed.data.title!, now, auth.user.id] : [now, auth.user.id]), auth.tenant.id, matterId, parsed.data.expectedUpdatedAt, ...(parsed.data.clientId ? [auth.tenant.id, parsed.data.clientId] : []));
  const statements: D1PreparedStatement[] = [update];
  if (parsed.data.clientId !== undefined) {
    statements.push(parsed.data.clientId === null
      ? env.DB.prepare("DELETE FROM matter_clients WHERE tenant_id = ?1 AND matter_id = ?2 AND EXISTS (SELECT 1 FROM matters WHERE tenant_id = ?1 AND matter_id = ?2 AND updated_at = ?3)").bind(auth.tenant.id, matterId, now)
      : env.DB.prepare("INSERT INTO matter_clients (tenant_id, matter_id, client_id, created_at) SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM matters WHERE tenant_id = ?1 AND matter_id = ?2 AND updated_at = ?4) AND EXISTS (SELECT 1 FROM clients WHERE tenant_id = ?1 AND client_id = ?3 AND status = 'active') ON CONFLICT (tenant_id, matter_id) DO UPDATE SET client_id = excluded.client_id, created_at = excluded.created_at")
        .bind(auth.tenant.id, matterId, parsed.data.clientId, now));
  }
  const audit = env.DB.prepare("INSERT INTO audit_events (tenant_id, event_id, actor_user_id, entity_type, entity_id, action, created_at, request_id, metadata) SELECT ?1, ?2, ?3, 'matter', ?4, 'updated', ?5, ?6, ?7 WHERE EXISTS (SELECT 1 FROM matters WHERE tenant_id = ?1 AND matter_id = ?4 AND updated_at = ?5 AND updated_by_user_id = ?3)")
    .bind(auth.tenant.id, crypto.randomUUID(), auth.user.id, matterId, now, request.headers.get("CF-Ray") ?? crypto.randomUUID(), JSON.stringify({ fields: [...(updateTitle ? ["title"] : []), ...(parsed.data.clientId !== undefined ? ["clientId"] : [])] }));
  statements.push(audit);
  try {
    const results = await env.DB.batch(statements);
    if ((results[0]?.meta.changes ?? 0) !== 1) {
      const current = await env.DB.prepare("SELECT 1 FROM matters WHERE tenant_id = ?1 AND matter_id = ?2 AND deleted_at IS NULL").bind(auth.tenant.id, matterId).first();
      return current ? jsonResponse({ error: "conflict" }, 409) : jsonResponse({ error: "not_found" }, 404);
    }
    if ((results.at(-1)?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "write_failed" }, 500);
    const row = await env.DB.prepare(`SELECT m.*, c.client_id AS linked_client_id, c.display_name AS linked_client_display_name, c.status AS linked_client_status
      FROM matters m LEFT JOIN matter_clients mc ON mc.tenant_id = m.tenant_id AND mc.matter_id = m.matter_id
      LEFT JOIN clients c ON c.tenant_id = mc.tenant_id AND c.client_id = mc.client_id WHERE m.tenant_id = ?1 AND m.matter_id = ?2 AND m.deleted_at IS NULL`)
      .bind(auth.tenant.id, matterId).first<Record<string, unknown>>();
    return row ? jsonResponse({ item: mapRow("matter", row) }, 200) : jsonResponse({ error: "write_failed" }, 500);
  } catch { return jsonResponse({ error: "write_failed" }, 500); }
}

async function updateTask(request: Request, env: Bindings, auth: TenantSession, itemId: string): Promise<Response> {
  const parsed = TaskUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  const updates: Array<{ column: string; value: string | null }> = [];
  if (parsed.data.title !== undefined) updates.push({ column: "title", value: parsed.data.title });
  const { caseId, clientId, matterId, notes, taskTime } = parsed.data;
  if (caseId !== undefined || clientId !== undefined || matterId !== undefined) {
    updates.push({ column: "matter_id", value: matterId ?? null }, { column: "case_id", value: caseId ?? null },
      { column: "client_id", value: clientId ?? null });
  }
  if (notes !== undefined) updates.push({ column: "notes", value: notes });
  if (taskTime !== undefined || parsed.data.scheduledOn === null) updates.push({ column: "task_time", value: taskTime ?? null });
  if (parsed.data.scheduledOn !== undefined) updates.push({ column: "scheduled_on", value: parsed.data.scheduledOn });
  const now = new Date(Math.max(Date.now(), Date.parse(parsed.data.expectedUpdatedAt) + 1)).toISOString();
  const setValues = updates.map((update, index) => `${update.column} = ?${index + 1}`);
  const updatedAtIndex = updates.length + 1;
  const updatedByIndex = updates.length + 2;
  const tenantIndex = updates.length + 3;
  const itemIndex = updates.length + 4;
  const expectedIndex = updates.length + 5;
  const targetMatterIndex = updates.length + 6;
  const update = env.DB.prepare(
    `UPDATE tasks SET ${setValues.join(", ")}, updated_at = ?${updatedAtIndex}, updated_by_user_id = ?${updatedByIndex}
     WHERE tenant_id = ?${tenantIndex} AND task_id = ?${itemIndex} AND updated_at = ?${expectedIndex}
       AND status IN ('todo', 'in_progress') AND deleted_at IS NULL AND deadline_publication_hash IS NULL
       AND (?${targetMatterIndex} IS NULL OR EXISTS (
         SELECT 1 FROM matters WHERE tenant_id = ?${tenantIndex} AND matter_id = ?${targetMatterIndex} AND status = 'active' AND deleted_at IS NULL
       ) OR matter_id = ?${targetMatterIndex})
       AND (?${targetMatterIndex + 1} IS NULL OR case_id = ?${targetMatterIndex + 1} OR EXISTS (
         SELECT 1 FROM court_cases WHERE tenant_id=?${tenantIndex} AND case_id=?${targetMatterIndex + 1} AND status='active' AND deleted_at IS NULL))
       AND (?${targetMatterIndex + 2} IS NULL OR client_id = ?${targetMatterIndex + 2} OR EXISTS (
         SELECT 1 FROM clients WHERE tenant_id=?${tenantIndex} AND client_id=?${targetMatterIndex + 2} AND status='active'))`,
  ).bind(...updates.map((item) => item.value), now, auth.user.id, auth.tenant.id, itemId, parsed.data.expectedUpdatedAt, matterId ?? null, caseId ?? null, clientId ?? null);
  const fields = JSON.stringify({ fields: updates.map((item) => item.column) });
  const audit = env.DB.prepare(
    `INSERT INTO audit_events (tenant_id, event_id, actor_user_id, entity_type, entity_id, action, created_at, request_id, metadata)
     SELECT ?1, ?2, ?3, 'task', ?4, 'updated', ?5, ?6, ?7 WHERE changes() = 1 AND EXISTS
       (SELECT 1 FROM tasks WHERE tenant_id = ?1 AND task_id = ?4 AND updated_at = ?5 AND updated_by_user_id = ?3 AND deleted_at IS NULL)`,
  ).bind(auth.tenant.id, crypto.randomUUID(), auth.user.id, itemId, now, request.headers.get("CF-Ray") ?? crypto.randomUUID(), fields);

  try {
    const lookup = env.DB.prepare(`${taskSelect} AND t.task_id=?2`).bind(auth.tenant.id, itemId);
    const results = await env.DB.batch<Record<string, unknown>>([update, audit, lookup]);
    const row = results[2]?.results[0];
    if ((results[0]?.meta.changes ?? 0) !== 1) {
      if (!row) return jsonResponse({ error: "not_found" }, 404);
      if (matterId && matterId !== row.matter_id) {
        const target = await env.DB.prepare("SELECT status FROM matters WHERE tenant_id=?1 AND matter_id=?2 AND deleted_at IS NULL")
          .bind(auth.tenant.id, matterId).first<{ status: string }>();
        if (!target) return jsonResponse({ error: "not_found" }, 404);
        if (target.status !== "active") return jsonResponse({ error: "invalid_request", details: [{ path: "matterId", code: "matter_not_active" }] }, 400);
      }
      return jsonResponse({ error: "conflict" }, 409);
    }
    if ((results[1]?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "write_failed" }, 500);
    if (!row) return jsonResponse({ error: "write_failed" }, 500);
    return jsonResponse({ item: mapRow("task", row) }, 200);
  } catch (error) {
    if (error instanceof Error && error.message.includes("FOREIGN KEY")) return jsonResponse({ error: "not_found" }, 404);
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

async function updateAppointment(request: Request, env: Bindings, auth: TenantSession, itemId: string): Promise<Response> {
  const parsed = AppointmentUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);
  const current = await env.DB.prepare("SELECT * FROM appointments WHERE tenant_id = ?1 AND appointment_id = ?2 AND deleted_at IS NULL")
    .bind(auth.tenant.id, itemId).first<Record<string, unknown>>();
  if (!current) return jsonResponse({ error: "not_found" }, 404);
  if (current.status !== "scheduled" || current.updated_at !== parsed.data.expectedUpdatedAt) return jsonResponse({ error: "conflict" }, 409);
  const timezone = String(current.timezone);
  if (!validTimezone(timezone)) return jsonResponse({ error: "write_failed" }, 500);
  const merged = AppointmentCreateSchema.safeParse({
    title: parsed.data.title ?? current.title,
    startsAt: parsed.data.startsAt ?? current.starts_at, endsAt: parsed.data.endsAt ?? current.ends_at,
    timezone, location: parsed.data.location === undefined ? current.location : parsed.data.location,
    notes: parsed.data.notes === undefined ? current.notes : parsed.data.notes,
  });
  if (!merged.success) return jsonResponse({ error: "invalid_request", details: merged.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400);

  const specs = [
    { key: "title", column: "title" },
    { key: "startsAt", column: "starts_at" },
    { key: "endsAt", column: "ends_at" },
    { key: "location", column: "location" },
    { key: "notes", column: "notes" },
  ] as const;
  const updates: Array<{ column: string; value: string | null }> = [];
  for (const spec of specs) {
    const value = parsed.data[spec.key];
    if (value !== undefined) updates.push({ column: spec.column, value });
  }
  // A supplied context replaces the previous one. Omission preserves legacy links.
  const { caseId, matterId, clientId } = parsed.data;
  if (caseId !== undefined || matterId !== undefined || clientId !== undefined) {
    updates.push({ column: "case_id", value: caseId ?? null }, { column: "matter_id", value: matterId ?? null },
      { column: "client_id", value: clientId ?? null });
  }
  const now = new Date(Math.max(Date.now(), Date.parse(parsed.data.expectedUpdatedAt) + 1)).toISOString();
  const setValues = updates.map((update, index) => `${update.column} = ?${index + 1}`);
  const updatedAtIndex = updates.length + 1;
  const updatedByIndex = updates.length + 2;
  const tenantIndex = updates.length + 3;
  const itemIndex = updates.length + 4;
  const expectedIndex = updates.length + 5;
  const update = env.DB.prepare(
    `UPDATE appointments SET ${setValues.join(", ")}, updated_at = ?${updatedAtIndex}, updated_by_user_id = ?${updatedByIndex}
     WHERE tenant_id = ?${tenantIndex} AND appointment_id = ?${itemIndex} AND updated_at = ?${expectedIndex} AND status = 'scheduled' AND deleted_at IS NULL
       AND (?${expectedIndex + 1} IS NULL OR matter_id = ?${expectedIndex + 1} OR EXISTS (
         SELECT 1 FROM matters WHERE tenant_id=?${tenantIndex} AND matter_id=?${expectedIndex + 1} AND status='active' AND deleted_at IS NULL))
       AND (?${expectedIndex + 2} IS NULL OR case_id = ?${expectedIndex + 2} OR EXISTS (
         SELECT 1 FROM court_cases WHERE tenant_id=?${tenantIndex} AND case_id=?${expectedIndex + 2} AND status='active' AND deleted_at IS NULL))
       AND (?${expectedIndex + 3} IS NULL OR client_id = ?${expectedIndex + 3} OR EXISTS (
         SELECT 1 FROM clients WHERE tenant_id=?${tenantIndex} AND client_id=?${expectedIndex + 3} AND status='active'))`,
  ).bind(...updates.map((item) => item.value), now, auth.user.id, auth.tenant.id, itemId, parsed.data.expectedUpdatedAt,
    matterId ?? null, caseId ?? null, clientId ?? null);
  const audit = env.DB.prepare(
    `INSERT INTO audit_events (tenant_id, event_id, actor_user_id, entity_type, entity_id, action, created_at, request_id, metadata)
     SELECT ?1, ?2, ?3, 'appointment', ?4, 'updated', ?5, ?6, ?7 WHERE changes() = 1 AND EXISTS
       (SELECT 1 FROM appointments WHERE tenant_id = ?1 AND appointment_id = ?4 AND updated_at = ?5 AND updated_by_user_id = ?3 AND deleted_at IS NULL)`,
  ).bind(auth.tenant.id, crypto.randomUUID(), auth.user.id, itemId, now, request.headers.get("CF-Ray") ?? crypto.randomUUID(), JSON.stringify({ fields: updates.map((item) => item.column) }));

  try {
    const lookup = env.DB.prepare(`${appointmentSelect} AND t.appointment_id=?2`).bind(auth.tenant.id, itemId);
    const results = await env.DB.batch<Record<string, unknown>>([update, audit, lookup]);
    if ((results[0]?.meta.changes ?? 0) !== 1) {
      const existing = results[2]?.results[0];
      if (!existing || existing.updated_at === parsed.data.expectedUpdatedAt && existing.status === "scheduled") {
        return jsonResponse({ error: "not_found" }, 404);
      }
      return jsonResponse({ error: "conflict" }, 409);
    }
    if ((results[1]?.meta.changes ?? 0) !== 1) return jsonResponse({ error: "write_failed" }, 500);
    const row = results[2]?.results[0];
    if (!row) return jsonResponse({ error: "write_failed" }, 500);
    return jsonResponse({ item: mapRow("appointment", row) }, 200);
  } catch (error) {
    if (error instanceof Error && error.message.includes("FOREIGN KEY")) return jsonResponse({ error: "not_found" }, 404);
    return jsonResponse({ error: "write_failed" }, 500);
  }
}

function createAuth(env: Bindings, allowSignup = false, executionContext?: ExecutionContext) {
  const e2eResetFixtureEnabled = isLoopbackE2eAuthFixture(env, new URL(env.AUTH_BASE_URL));
  const resetEmailConfigured = env.PASSWORD_RESET_ENABLED === "true"
    && Boolean(env.AUTH_EMAIL_FROM?.trim())
    && (Boolean(env.EMAIL) || e2eResetFixtureEnabled);
  return betterAuth({
    appName: "Marcia Escritório",
    baseURL: env.AUTH_BASE_URL,
    secret: env.AUTH_SECRET,
    database: env.DB,
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const active = await env.DB.prepare("SELECT id FROM user WHERE id = ?1 AND disabledAt IS NULL").bind(session.userId).first();
            if (!active) return false;
          },
        },
      },
    },
    trustedOrigins: origins(env),
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/request-password-reset": { window: 900, max: 3 },
        "/reset-password": { window: 900, max: 5 },
        "/reset-password/*": { window: 900, max: 5 },
        "/two-factor/enable": { window: 60, max: 5 },
        "/two-factor/verify-totp": { window: 60, max: 10 },
        "/two-factor/verify-backup-code": { window: 60, max: 5 },
        "/two-factor/generate-backup-codes": { window: 60, max: 5 },
        "/two-factor/disable": { window: 60, max: 5 },
      },
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: !allowSignup,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      ...(resetEmailConfigured ? {
        revokeSessionsOnPasswordReset: true,
        resetPasswordTokenExpiresIn: 60 * 60,
        sendResetPassword: async ({ url, token, user }) => {
          if (e2eResetFixtureEnabled) {
            pendingE2ePasswordReset = { url, token, expiresAt: Date.now() + 5 * 60 * 1000 };
            return;
          }
          await env.EMAIL!.send({
            to: user.email,
            from: env.AUTH_EMAIL_FROM!.trim(),
            subject: "Redefinir senha · Márcia Escritório",
            text: `Recebemos uma solicitação para redefinir a senha da sua conta.\n\nAbra este link para escolher uma nova senha (válido por até uma hora):\n${url}\n\nSe você não solicitou a troca, ignore esta mensagem. Não encaminhe este link.`,
          });
        },
      } : {}),
    },
    session: {
      expiresIn: 60 * 60 * 12,
      updateAge: 60 * 60 * 3,
      freshAge: 60 * 15,
    },
    advanced: {
      ipAddress: { ipAddressHeaders: ["CF-Connecting-IP"] },
      useSecureCookies: env.AUTH_BASE_URL.startsWith("https://"),
      ...(executionContext ? { backgroundTasks: { handler: (promise: Promise<unknown>) => executionContext.waitUntil(promise) } } : {}),
    },
    plugins: [
      expo(),
      twoFactor({
        issuer: "Márcia Escritório",
        trustDeviceMaxAge: 0,
        accountLockout: { enabled: true, maxFailedAttempts: 5, durationSeconds: 900 },
        backupCodeOptions: { amount: 10, length: 10, storeBackupCodes: "encrypted" },
      }),
    ],
  });
}

type ApiRateLimitPolicy = (typeof apiRateLimitPolicies)[keyof typeof apiRateLimitPolicies];

async function mutationRateLimitResponse(
  env: Bindings,
  dimensions: readonly string[],
  policy: ApiRateLimitPolicy,
): Promise<Response | null> {
  try {
    const result = await consumeD1RateLimit(env.DB, env.AUTH_SECRET, dimensions, policy);
    if (result.allowed) return null;
    return jsonResponse(
      { error: "rate_limited", retryAfterSeconds: result.retryAfterSeconds },
      429,
      { "Retry-After": String(result.retryAfterSeconds) },
    );
  } catch {
    return jsonResponse({ error: "rate_limit_unavailable" }, 503, { "Retry-After": "5" });
  }
}

async function passwordResetAddressRateLimitResponse(request: Request, env: Bindings): Promise<Response | null> {
  let payload: unknown;
  try {
    payload = await request.clone().json();
  } catch {
    return null;
  }
  if (!payload || typeof payload !== "object" || !("email" in payload) || typeof payload.email !== "string") return null;
  const email = payload.email.trim().toLowerCase();
  if (!email || email.length > 320 || !email.includes("@")) return null;
  try {
    const result = await consumeD1RateLimit(
      env.DB,
      env.AUTH_SECRET,
      ["password-reset-email", email],
      { maxRequests: 3, windowSeconds: 60 * 60 },
    );
    if (result.allowed) return null;
    return jsonResponse(
      { error: "rate_limited", retryAfterSeconds: result.retryAfterSeconds },
      429,
      { "Retry-After": String(result.retryAfterSeconds) },
    );
  } catch {
    return jsonResponse({ error: "rate_limit_unavailable" }, 503, { "Retry-After": "5" });
  }
}

function mutationRateLimitScopes(pathname: string, method: string): Array<{ scope: string; policy: ApiRateLimitPolicy }> {
  const scopes: Array<{ scope: string; policy: ApiRateLimitPolicy }> = [
    { scope: "authenticated-write", policy: apiRateLimitPolicies.authenticatedWrites },
  ];
  if (method === "POST" && pathname === "/api/data-export") {
    scopes.push({ scope: "data-export", policy: apiRateLimitPolicies.dataExports });
  }
  if (method === "POST" && (pathname === "/api/documents"
    || /^\/api\/integrations\/(google-drive|microsoft-graph)\/import$/.test(pathname))) {
    scopes.push({ scope: "document-import", policy: apiRateLimitPolicies.documentImports });
  }
  if (method === "POST" && (pathname === "/api/court-cases/discover-djen" || pathname === "/api/court-cases/djen-recipients"
    || /^\/api\/court-cases\/[A-Za-z0-9][A-Za-z0-9_-]{0,127}\/publications\/sync$/.test(pathname)
    || /^\/api\/court-cases\/[A-Za-z0-9][A-Za-z0-9_-]{0,127}\/movements$/.test(pathname))) {
    scopes.push({ scope: "court-sync", policy: apiRateLimitPolicies.courtSync });
  }
  return scopes;
}

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  let mismatch = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    mismatch |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return mismatch === 0;
}

async function readSetupPayload(request: Request) {
  try {
    if (!request.body) return null;
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16_384) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const bodyBytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bodyBytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const body = new TextDecoder().decode(bodyBytes);
    return setupPayloadSchema.parse(JSON.parse(body));
  } catch {
    return null;
  }
}

async function claimSetup(db: D1Database, email: string, claimId: string): Promise<boolean> {
  const now = new Date().toISOString();
  const lease = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const result = await db.prepare(
    `UPDATE setup_control
       SET status = 'pending', candidate_email = COALESCE(candidate_email, ?1),
           claim_id = ?2, lease_expires_at = ?3
     WHERE id = 1 AND status != 'complete'
       AND (claim_id IS NULL OR lease_expires_at < ?4)
       AND (candidate_email IS NULL OR candidate_email = ?1)`,
  ).bind(email, claimId, lease, now).run();
  return (result.meta.changes ?? 0) === 1;
}

async function completeSetup(db: D1Database, userId: string, claimId: string): Promise<boolean> {
  const tenantId = crypto.randomUUID();
  const results = await db.batch([
    db.prepare(
      `INSERT INTO organizations (tenant_id)
       SELECT ?1 WHERE EXISTS (
         SELECT 1 FROM setup_control WHERE id = 1 AND status = 'pending' AND claim_id = ?2
       )`,
    ).bind(tenantId, claimId),
    db.prepare(
      `INSERT INTO tenant_memberships (tenant_id, user_id, role)
       SELECT ?1, ?2, 'owner' WHERE EXISTS (
         SELECT 1 FROM setup_control WHERE id = 1 AND status = 'pending' AND claim_id = ?3
       )`,
    ).bind(tenantId, userId, claimId),
    db.prepare(
      `UPDATE setup_control SET status = 'complete', candidate_email = NULL, claim_id = NULL, lease_expires_at = NULL,
         completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = 1 AND status = 'pending' AND claim_id = ?1`,
    ).bind(claimId),
  ]);
  return (results[0]?.meta.changes ?? 0) === 1
    && (results[1]?.meta.changes ?? 0) === 1
    && (results[2]?.meta.changes ?? 0) === 1;
}

async function setupOwner(request: Request, env: Bindings): Promise<Response> {
  const headers = corsHeaders(request, env);
  if (request.method !== "POST") {
    headers.set("Allow", "POST, OPTIONS");
    return jsonResponse({ error: "method_not_allowed" }, 405, headers);
  }
  const sourceIp = request.headers.get("CF-Connecting-IP")?.trim().slice(0, 128) || "unknown-source";
  const setupRateLimit = await mutationRateLimitResponse(
    env,
    ["setup-owner", sourceIp],
    apiRateLimitPolicies.setupOwner,
  );
  if (setupRateLimit) return secureApiResponse(setupRateLimit, headers);
  const payload = await readSetupPayload(request);
  const configuredToken = env.SETUP_OWNER_TOKEN;
  if (!payload || !configuredToken || configuredToken.length < 32
    || !constantTimeEqual(await sha256(payload.setupToken), await sha256(configuredToken))) {
    return jsonResponse({ error: "invalid_setup_request" }, 400, headers);
  }

  const claimId = crypto.randomUUID();
  let claimed = false;
  try {
    claimed = await claimSetup(env.DB, payload.email, claimId);
    if (!claimed) return jsonResponse({ error: "setup_unavailable" }, 409, headers);

    const setupAuth = createAuth(env, true);
    const origin = request.headers.get("Origin") ?? env.WEB_ORIGIN;
    const userExists = await env.DB.prepare("SELECT id FROM user WHERE email = ?1 LIMIT 1")
      .bind(payload.email).first<{ id: string }>();
    const authPath = userExists ? "/api/auth/sign-in/email" : "/api/auth/sign-up/email";
    const authBody = userExists
      ? { email: payload.email, password: payload.password }
      : { name: payload.name, email: payload.email, password: payload.password };
    const authResponse = await setupAuth.handler(new Request(`${env.AUTH_BASE_URL}${authPath}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        "CF-Connecting-IP": request.headers.get("CF-Connecting-IP") ?? "",
        "User-Agent": request.headers.get("User-Agent") ?? "",
      },
      body: JSON.stringify(authBody),
    }));
    if (!authResponse.ok) {
      await env.DB.prepare("UPDATE setup_control SET claim_id = NULL, lease_expires_at = NULL WHERE id = 1 AND claim_id = ?1")
        .bind(claimId).run();
      return jsonResponse({ error: "owner_creation_failed" }, authResponse.status === 409 ? 409 : 400, headers);
    }

    const authResult = await authResponse.clone().json() as { user?: { id?: string } };
    const userId = authResult.user?.id;
    if (!userId || !(await completeSetup(env.DB, userId, claimId))) {
      return jsonResponse({ error: "setup_completion_failed_retry_same_email" }, 503, headers);
    }

    return secureApiResponse(authResponse, headers);
  } catch {
    if (claimed) {
      await env.DB.prepare("UPDATE setup_control SET claim_id = NULL, lease_expires_at = NULL WHERE id = 1 AND claim_id = ?1")
        .bind(claimId).run().catch(() => undefined);
    }
    return jsonResponse({ error: "setup_unavailable_retry_same_email" }, 503, headers);
  }
}

const responseHeadersForHealth = {
  ...responseHeaders,
};

export default {
  async scheduled(_controller: ScheduledController, env: Bindings, executionContext: ExecutionContext): Promise<void> {
    executionContext.waitUntil(Promise.all([runScheduledCourtPolling(env), cleanupPrivateMcpProposals(env)]).then(() => undefined));
  },
  async fetch(request: Request, env: Bindings, executionContext: ExecutionContext): Promise<Response> {
    try {
    const requestUrl = new URL(request.url);
    const { pathname } = requestUrl;
    if (pathname === "/health") {
      const headOnly = request.method === "HEAD";
      if (request.method !== "GET" && !headOnly) {
        const response = jsonResponse({ error: "method_not_allowed" }, 405);
        response.headers.set("Allow", "GET, HEAD");
        return response;
      }
      return secureApiResponse(new Response(headOnly ? null : JSON.stringify({
        status: "ok", service: "marcia-api", stage: "auth-mvp", productionReady: false,
        maintenanceMode: serviceMaintenanceEnabled(env), database: "not_checked",
      }), { status: 200, headers: responseHeadersForHealth }), corsHeaders(request, env));
    }

    // Private MCP is fail-closed. The OAuth provider owns /mcp, OAuth endpoints and
    // discovery; the public connection smoke test uses a separate local-only route.
    const isMcpOAuthRoute = pathname === "/mcp" || pathname === "/authorize" || pathname.startsWith("/oauth/")
      || pathname.startsWith("/.well-known/oauth-");
    if (isMcpOAuthRoute) {
      if (serviceMaintenanceEnabled(env)) return serviceMaintenanceResponse(request, env);
      if (String(env.MCP_OAUTH_ENABLED) !== "true") return jsonResponse({ error: "not_found" }, 404);
      if (!env.OAUTH_KV || !env.MCP_RESOURCE_URL || !env.MCP_ISSUER_URL) {
        return jsonResponse({ error: "mcp_not_configured" }, 503);
      }
      let resource: URL;
      let issuer: URL;
      try {
        resource = new URL(env.MCP_RESOURCE_URL);
        issuer = new URL(env.MCP_ISSUER_URL);
        const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
        const validHttp = (url: URL) => url.protocol === "https:" || (url.protocol === "http:" && loopbackHosts.has(url.hostname));
        if (!validHttp(resource) || !validHttp(issuer) || !resource.pathname.endsWith("/mcp")
          || resource.username || resource.password || resource.search || resource.hash
          || issuer.username || issuer.password || issuer.pathname !== "/" || issuer.search || issuer.hash) {
          return jsonResponse({ error: "mcp_not_configured" }, 503);
        }
      } catch { return jsonResponse({ error: "mcp_not_configured" }, 503); }

      const mcpEnv = { ...env, OAUTH_KV: privateMcpProviderStorage(env.DB, env.OAUTH_KV) } as Bindings & { OAUTH_KV: KVNamespace };
      const provider = createPrivateOfficeMcpProvider<Bindings & { OAUTH_KV: KVNamespace }>({
        resource: resource.toString(),
        issuer: issuer.origin,
        clientIdMetadataDocumentEnabled: env.MCP_CHATGPT_STATIC_CLIENT_ENABLED !== "true" && env.MCP_CIMD_ENABLED !== "false",
        authorize: privateMcpAuthorize,
        exchange: exchangePrivateMcpToken,
        apiHandler: {
          async fetch(mcpRequest, requestEnv, mcpContext) {
            if (!mcpContext.auth.scope.includes("office:connect")) return insufficientScope(mcpContext.auth as OAuthResourceAuth, ["office:connect"]);
            try {
              if (!await resolvePrivateMcpActor(requestEnv, mcpContext.props, mcpContext.auth)) {
                return jsonResponse({ error: "invalid_token", error_description: "Office authorization is no longer active" }, 401, { "WWW-Authenticate": `Bearer error="invalid_token", resource_metadata="${resource.origin}/.well-known/oauth-protected-resource${resource.pathname}"` });
              }
            } catch {
              console.warn("mcp_grant_lookup_failed");
              return jsonResponse({ error: "temporarily_unavailable" }, 503);
            }
            const handler = createOfficeMcpHttpHandler(privateMcpServices(requestEnv), mcpContext.props, `${resource.origin}/.well-known/oauth-protected-resource${resource.pathname}`);
            return handler(mcpRequest, requestEnv, mcpContext);
          },
        },
      });
      try {
        return await withPrivateMcpRefreshLease(request, mcpEnv, () => provider.fetch(request, mcpEnv, executionContext));
      } catch {
        console.warn("mcp_oauth_request_unavailable");
        return jsonResponse({ error: "temporarily_unavailable" }, 503);
      }
    }

    // Public, no-data MCP connection smoke test is local-only and separate from /mcp.
    if (pathname === "/mcp-test") {
      if (env.MCP_TEST_ENABLED !== "true") return jsonResponse({ error: "not_found" }, 404);
      return mcpTestHandler(request, env, executionContext);
    }

    // Pause all API and local fixture routes before authentication, D1 or R2 access.
    // /health remains a liveness-only endpoint and does not query D1.
    if (serviceMaintenanceEnabled(env) && (pathname.startsWith("/api/") || pathname.startsWith("/__e2e/"))) {
      return serviceMaintenanceResponse(request, env);
    }

    if (pathname === "/__e2e/auth/reset-email" || pathname === "/__e2e/auth/expire-reset-email") {
      if (!isLoopbackE2eAuthFixture(env, requestUrl)
        || request.headers.get("X-Ma-E2E-Control") !== env.MARCIA_E2E_AUTH_CONTROL_SECRET) {
        return jsonResponse({ error: "not_found" }, 404);
      }
      if (pathname === "/__e2e/auth/expire-reset-email") {
        if (request.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "POST" });
        if (!pendingE2ePasswordReset || pendingE2ePasswordReset.expiresAt <= Date.now()) {
          pendingE2ePasswordReset = undefined;
          return jsonResponse({ error: "not_ready" }, 425, { "Retry-After": "1" });
        }
        try {
          const expiredAt = new Date(Date.now() - 1_000).toISOString();
          const result = await env.DB.prepare("UPDATE verification SET expiresAt = ?1 WHERE identifier = ?2")
            .bind(expiredAt, `reset-password:${pendingE2ePasswordReset.token}`).run();
          if (result.meta.changes !== 1) return jsonResponse({ error: "fixture_not_found" }, 404);
          return jsonResponse({ expired: true }, 200);
        } catch {
          return jsonResponse({ error: "fixture_unavailable" }, 503);
        }
      }
      if (request.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET" });
      if (!pendingE2ePasswordReset || pendingE2ePasswordReset.expiresAt <= Date.now()) {
        pendingE2ePasswordReset = undefined;
        return jsonResponse({ error: "not_ready" }, 425, { "Retry-After": "1" });
      }
      const { url } = pendingE2ePasswordReset;
      pendingE2ePasswordReset = undefined;
      return jsonResponse({ url }, 200);
    }

    if (pathname === "/api/setup/owner" || pathname.startsWith("/api/auth/") || pathname.startsWith("/api/")) {
      const cors = corsHeaders(request, env);
      const origin = request.headers.get("Origin");
      if (origin && !origins(env).includes(origin)) return jsonResponse({ error: "origin_not_allowed" }, 403);
      if (request.method === "OPTIONS") {
        if (!origin) return jsonResponse({ error: "origin_required" }, 400);
        return new Response(null, { status: 204, headers: cors });
      }
      const isMutation = request.method === "POST" || request.method === "PUT" || request.method === "PATCH" || request.method === "DELETE";
      const isTrustedOrigin = Boolean(origin && origins(env).includes(origin));
      if (pathname.startsWith("/api/") && isMutation && request.headers.get("Sec-Fetch-Site") === "cross-site" && !isTrustedOrigin) {
        return jsonResponse({ error: "cross_site_request_blocked" }, 403, cors);
      }
      if (pathname === "/api/mcp/connections" || /^\/api\/mcp\/connections\/[^/]+\/revoke$/.test(pathname)) {
        return secureApiResponse(await privateMcpConnections(request, env, executionContext, cors), cors);
      }
      if (pathname === "/api/mcp/pending-actions" || /^\/api\/mcp\/pending-actions\/[^/]+\/(approve|deny|revoke)$/.test(pathname)) {
        return secureApiResponse(await privateMcpPendingActions(request, env, executionContext, cors), cors);
      }
      if (pathname === "/api/auth/request-password-reset" && request.method === "POST"
        && env.PASSWORD_RESET_ENABLED === "true" && (env.EMAIL || isLoopbackE2eAuthFixture(env, requestUrl)) && env.AUTH_EMAIL_FROM?.trim()) {
        const limited = await passwordResetAddressRateLimitResponse(request, env);
        if (limited) return secureApiResponse(limited, cors);
      }
      if (pathname.startsWith("/api/") && isMutation
        && pathname !== "/api/setup/owner" && !pathname.startsWith("/api/auth/")) {
        const auth = await tenantSession(request, env);
        if (auth) {
          for (const { scope, policy } of mutationRateLimitScopes(pathname, request.method)) {
            const limited = await mutationRateLimitResponse(
              env,
              ["tenant", auth.tenant.id, "user", auth.user.id, scope],
              policy,
            );
            if (limited) return secureApiResponse(limited, cors);
          }
        }
      }
      if (pathname === "/api/setup/owner") return setupOwner(request, env);
      if (pathname.startsWith("/api/auth/")) {
        const response = await createAuth(env, false, executionContext).handler(request);
        return secureApiResponse(response, cors);
      }
      if (pathname === "/api/session") {
        if (request.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, OPTIONS" });
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        const profile = requestUrl.searchParams.get("profile") === "1"
          ? { professionalOab: await readProfessionalOab(env, auth) } : {};
        return jsonResponse(SessionResponseSchema.parse({ user: auth.user, tenant: auth.tenant, ...profile }), 200, cors);
      }
      if (pathname === "/api/office-members") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        if (request.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405, { ...Object.fromEntries(cors.entries()), Allow: "GET, OPTIONS" });
        return secureApiResponse(await listOfficeMembers(env, auth), cors);
      }
      const caseAssignmentSegments = pathname.split("/").filter(Boolean);
      if (caseAssignmentSegments[0] === "api" && caseAssignmentSegments[1] === "court-cases" && caseAssignmentSegments[3] === "assignments") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        const caseId = caseAssignmentSegments[2] ?? "";
        if (caseAssignmentSegments.length !== 4 || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(caseId)) return jsonResponse({ error: "not_found" }, 404, cors);
        if (request.method === "GET") return secureApiResponse(await readCourtCaseAssignments(env, auth, caseId), cors);
        if (request.method === "PUT") return secureApiResponse(await saveCourtCaseAssignments(request, env, auth, caseId), cors);
        return jsonResponse({ error: "method_not_allowed" }, 405, { ...Object.fromEntries(cors.entries()), Allow: "GET, PUT, OPTIONS" });
      }
      if (pathname === "/api/honorarium-plans") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        return secureApiResponse(await honorariumPlans(request, env, auth), cors);
      }
      if (pathname === "/api/financial-summary") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        return secureApiResponse(await financialSummary(request, env, auth), cors);
      }
      const honorariumSegments = pathname.split("/").filter(Boolean);
      if (honorariumSegments[0] === "api" && honorariumSegments[1] === "honorarium-plans" && honorariumSegments[3] === "installments") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        const planId = honorariumSegments[2] ?? "";
        const entryId = honorariumSegments[4] ?? "";
        if (honorariumSegments.length !== 5 || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(planId) || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(entryId)) {
          return jsonResponse({ error: "not_found" }, 404, cors);
        }
        if (request.method !== "PATCH") return jsonResponse({ error: "method_not_allowed" }, 405, { ...Object.fromEntries(cors.entries()), Allow: "PATCH, OPTIONS" });
        return secureApiResponse(await updateHonorariumInstallment(request, env, auth, planId, entryId), cors);
      }
      if (honorariumSegments[0] === "api" && honorariumSegments[1] === "honorarium-plans" && honorariumSegments[3] === "down-payment") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        const planId = honorariumSegments[2] ?? "";
        const entryId = honorariumSegments[4] ?? "";
        if (honorariumSegments.length !== 5 || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(planId) || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(entryId)) {
          return jsonResponse({ error: "not_found" }, 404, cors);
        }
        if (request.method !== "PATCH") return jsonResponse({ error: "method_not_allowed" }, 405, { ...Object.fromEntries(cors.entries()), Allow: "PATCH, OPTIONS" });
        return secureApiResponse(await updateHonorariumDownPayment(request, env, auth, planId, entryId), cors);
      }
      if (pathname === "/api/profile/professional-oab") {
        if (request.method !== "PUT") return jsonResponse({ error: "method_not_allowed" }, 405, { ...Object.fromEntries(cors.entries()), Allow: "PUT, OPTIONS" });
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        return secureApiResponse(await saveProfessionalOab(request, env, auth), cors);
      }
      if (pathname === "/api/data-export") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        const result = await createOfficeDataExport(request, await readJson(request), env.DB, auth);
        if (!result.ok) {
          const headers = result.error === "method_not_allowed" ? { Allow: "POST, OPTIONS" } : undefined;
          return secureApiResponse(jsonResponse({ error: result.error }, result.status, headers), cors);
        }
        return secureApiResponse(result.response, cors);
      }
      if (pathname === "/api/onboarding/office-tour-v1") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        if (request.method === "GET") return secureApiResponse(await readGuidedTourProgress(env, auth), cors);
        if (request.method === "PUT") return secureApiResponse(await saveGuidedTourProgress(request, env, auth), cors);
        return secureApiResponse(jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, PUT, OPTIONS" }), cors);
      }
      if (pathname === "/api/onboarding/office-screens-v1") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        if (request.method === "GET") return secureApiResponse(await readGuidedTourScreenProgress(env, auth), cors);
        if (request.method === "POST") return secureApiResponse(await markGuidedTourScreenSeen(request, env, auth), cors);
        return secureApiResponse(jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, POST, OPTIONS" }), cors);
      }
      const documentSegments = pathname.split("/").filter(Boolean);
      if (documentSegments[0] === "api" && documentSegments[1] === "documents") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        return secureApiResponse(await handleDocuments(request, env, auth, documentSegments.slice(2)), cors);
      }
      if (pathname === "/api/integrations") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        if (auth.tenant.role !== "owner") return jsonResponse({ error: "forbidden" }, 403, cors);
        if (request.method === "GET") return secureApiResponse(await readIntegrationSettings(env, auth), cors);
        return secureApiResponse(jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, OPTIONS" }), cors);
      }
      if (pathname === "/api/court-polling-settings") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        return secureApiResponse(await courtPollingSettings(request, env, auth), cors);
      }
      if (pathname === "/api/court-jobs") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        if (auth.tenant.role !== "owner") return jsonResponse({ error: "forbidden" }, 403, cors);
        return secureApiResponse(await courtJobsOverview(request, env, auth), cors);
      }
      const integrationSegments = pathname.split("/").filter(Boolean);
      if (integrationSegments[0] === "api" && integrationSegments[1] === "integrations" && integrationSegments.length >= 3) {
        const provider: IntegrationProvider | null = integrationSegments[2] === "google-drive"
          ? "google_drive" : integrationSegments[2] === "microsoft-graph" ? "microsoft_graph" : null;
        if (!provider) return jsonResponse({ error: "not_found" }, 404, cors);
        if (integrationSegments.length === 4 && integrationSegments[3] === "callback" && request.method === "GET") {
          return completeIntegrationAuthorization(request, env, provider);
        }
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        if (auth.tenant.role !== "owner") return jsonResponse({ error: "forbidden" }, 403, cors);
        if (integrationSegments.length === 4 && integrationSegments[3] === "picker-session" && provider === "google_drive" && request.method === "GET") {
          return secureApiResponse(await googlePickerSession(request, env, auth), cors);
        }
        if (integrationSegments.length === 4 && integrationSegments[3] === "files" && provider === "microsoft_graph" && request.method === "GET") {
          return secureApiResponse(await listMicrosoftDriveFiles(request, env, auth), cors);
        }
        if (integrationSegments.length === 4 && integrationSegments[3] === "import" && request.method === "POST") {
          return secureApiResponse(await importCloudDriveFile(request, env, auth, provider), cors);
        }
        if (integrationSegments.length === 3 && request.method === "PATCH") return secureApiResponse(await saveIntegrationSettings(request, env, auth, provider), cors);
        if (integrationSegments.length === 4 && integrationSegments[3] === "clear" && request.method === "POST") return secureApiResponse(await clearIntegrationSettings(request, env, auth, provider), cors);
        if (integrationSegments.length === 4 && integrationSegments[3] === "connect" && request.method === "POST") return secureApiResponse(await startIntegrationAuthorization(request, env, auth, provider), cors);
        if (integrationSegments.length === 4 && integrationSegments[3] === "disconnect" && request.method === "POST") return secureApiResponse(await disconnectIntegration(request, env, auth, provider), cors);
        return secureApiResponse(jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, PATCH, POST, OPTIONS" }), cors);
      }
      if (pathname === "/api/court-case-discoveries") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        if (auth.tenant.role !== "owner") return jsonResponse({ error: "forbidden" }, 403, cors);
        return secureApiResponse(await listCourtCaseDiscoveries(request, env, auth), cors);
      }
      const discoverySegments = pathname.split("/").filter(Boolean);
      if (discoverySegments[0] === "api" && discoverySegments[1] === "court-case-discoveries" && discoverySegments.length === 4) {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        if (auth.tenant.role !== "owner") return jsonResponse({ error: "forbidden" }, 403, cors);
        const discoveryId = discoverySegments[2] ?? "";
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(discoveryId)) return jsonResponse({ error: "not_found" }, 404, cors);
        if (discoverySegments[3] === "resolve" && request.method === "POST") {
          return secureApiResponse(await resolveCourtCaseDiscovery(request, env, auth, discoveryId), cors);
        }
        if (discoverySegments[3] === "dismiss" && request.method === "POST") {
          return secureApiResponse(await dismissCourtCaseDiscovery(request, env, auth, discoveryId), cors);
        }
        return jsonResponse({ error: "method_not_allowed" }, 405, { ...Object.fromEntries(cors.entries()), Allow: "POST, OPTIONS" });
      }
      if (pathname === "/api/court-cases/discover-djen" || pathname === "/api/court-cases/djen-recipients") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        if (auth.tenant.role !== "owner") return jsonResponse({ error: "forbidden" }, 403, cors);
        if (request.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405, { ...Object.fromEntries(cors.entries()), Allow: "POST, OPTIONS" });
        return secureApiResponse(pathname.endsWith("/djen-recipients")
          ? await lookupDjenRecipients(request, env) : await searchDjenCasesByOab(request, env, auth), cors);
      }
      const movementSegments = pathname.split("/").filter(Boolean);
      if (movementSegments[0] === "api" && movementSegments[1] === "court-cases" && movementSegments[3] === "movements") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        const caseId = movementSegments[2] ?? "";
        if (movementSegments.length !== 4 || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(caseId)) {
          return jsonResponse({ error: "not_found" }, 404, cors);
        }
        return secureApiResponse(await courtMovements(request, env, auth, caseId), cors);
      }
      const caseNoteSegments = pathname.split("/").filter(Boolean);
      if (caseNoteSegments[0] === "api" && caseNoteSegments[1] === "court-cases" && caseNoteSegments[3] === "notes") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        const caseId = caseNoteSegments[2] ?? "";
        if (caseNoteSegments.length !== 4 || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(caseId)) {
          return jsonResponse({ error: "not_found" }, 404, cors);
        }
        return secureApiResponse(await courtCaseNotes(request, env, auth, caseId), cors);
      }
      const publicationSegments = pathname.split("/").filter(Boolean);
      if (publicationSegments[0] === "api" && publicationSegments[1] === "court-cases" && publicationSegments[3] === "publications") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        const caseId = publicationSegments[2] ?? "";
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(caseId)) return jsonResponse({ error: "not_found" }, 404, cors);
        if (publicationSegments.length === 4 && request.method === "GET") {
          const query = new URL(request.url).searchParams;
          if ([...query.keys()].some((key) => key !== "cursor" && key !== "order" && key !== "details" && key !== "task" && key !== "pending")
            || (query.has("pending") && (query.getAll("pending").length !== 1 || query.get("pending") !== "1" || query.has("task")))
            || query.getAll("task").length > 1 || (query.has("task") && (query.has("cursor") || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(query.get("task")!)))
            || query.getAll("cursor").length > 1 || query.getAll("order").length > 1
            || query.getAll("details").length > 1 || (query.has("details") && query.get("details") !== "1")
            || (query.has("order") && query.get("order") !== "event")) return jsonResponse({ error: "invalid_request" }, 400, cors);
          return secureApiResponse(await readCourtPublications(env, auth, caseId, query.get("cursor"), query.get("order") === "event", query.get("details") === "1", query.get("task"), query.get("pending") === "1"), cors);
        }
        if (publicationSegments.length === 5 && publicationSegments[4] === "sync" && request.method === "POST") {
          if (auth.tenant.role !== "owner") return jsonResponse({ error: "forbidden" }, 403, cors);
          return secureApiResponse(await syncCourtPublications(request, env, auth, caseId), cors);
        }
        if (publicationSegments.length === 6 && publicationSegments[5] === "deadline" && request.method === "POST"
          && /^[A-Za-z0-9_-]{12,128}$/.test(publicationSegments[4] ?? "")) {
          return secureApiResponse(await saveCourtPublicationDeadline(request, env, auth, caseId, publicationSegments[4]!), cors);
        }
        if (publicationSegments.length === 6 && publicationSegments[5] === "review" && request.method === "POST"
          && /^[A-Za-z0-9_-]{12,128}$/.test(publicationSegments[4] ?? "")) {
          return secureApiResponse(await updateCourtPublicationReview(request, env, auth, caseId, publicationSegments[4]!), cors);
        }
        return secureApiResponse(jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, POST, OPTIONS" }), cors);
      }
      const legalResearchSegments = pathname.split("/").filter(Boolean);
      if (legalResearchSegments[0] === "api" && legalResearchSegments[1] === "legal-researches") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        if (legalResearchSegments.length === 2) return secureApiResponse(await legalResearches(request, env, auth), cors);
        const researchId = legalResearchSegments[2] ?? "";
        if (legalResearchSegments.length >= 3 && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(researchId)) return jsonResponse({ error: "not_found" }, 404, cors);
        if (legalResearchSegments.length === 3 && request.method === "GET") return secureApiResponse(await getLegalResearch(env, auth, researchId), cors);
        if (legalResearchSegments.length === 3 && request.method === "PATCH") return secureApiResponse(await updateLegalResearch(request, env, auth, researchId), cors);
        if (legalResearchSegments.length === 4 && legalResearchSegments[3] === "status" && request.method === "POST") {
          return secureApiResponse(await changeLegalResearchStatus(request, env, auth, researchId), cors);
        }
        return secureApiResponse(jsonResponse({ error: "method_not_allowed" }, 405, { Allow: legalResearchSegments.length === 3 ? "PATCH, OPTIONS" : "POST, OPTIONS" }), cors);
      }
      const socialDraftSegments = pathname.split("/").filter(Boolean);
      if (socialDraftSegments[0] === "api" && socialDraftSegments[1] === "social-drafts") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        if (socialDraftSegments.length === 2) return secureApiResponse(await socialContentDrafts(request, env, auth), cors);
        const draftId = socialDraftSegments[2] ?? "";
        if (socialDraftSegments.length !== 3 || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(draftId)) return jsonResponse({ error: "not_found" }, 404, cors);
        return secureApiResponse(await socialContentDrafts(request, env, auth, draftId), cors);
      }
      if (pathname === "/api/workspace-search" && request.method === "POST") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        const item = await workspaceSearch(env.DB, auth.tenant.id, auth.user.id, auth.tenant.role, await readJson(request));
        return secureApiResponse(item ? jsonResponse({ item }, 200) : jsonResponse({ error: "invalid_query" }, 400), cors);
      }
      if (pathname === "/api/agenda-window" && request.method === "POST") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        return secureApiResponse(await agendaWindow(request, env, auth), cors);
      }
      const record = /^\/api\/workspace-record\/(client|matter)\/([A-Za-z0-9_-]{1,128})$/.exec(pathname);
      if (record && request.method === "GET") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        const client = record[1] === "client";
        const row = await env.DB.prepare(client ? "SELECT * FROM clients WHERE tenant_id=?1 AND client_id=?2" :
          `SELECT m.*, cl.client_id AS linked_client_id, cl.display_name AS linked_client_display_name, cl.status AS linked_client_status
           FROM matters m LEFT JOIN matter_clients mc ON mc.tenant_id=m.tenant_id AND mc.matter_id=m.matter_id
           LEFT JOIN clients cl ON cl.tenant_id=m.tenant_id AND cl.client_id=mc.client_id
           WHERE m.tenant_id=?1 AND m.matter_id=?2 AND m.deleted_at IS NULL`)
          .bind(auth.tenant.id, record[2]!).first<Record<string, unknown>>();
        return secureApiResponse(row ? jsonResponse({ item: client ? clientFromRow(row) : mapRow("matter", row) }, 200)
          : jsonResponse({ error: "not_found" }, 404), cors);
      }
      if (pathname === "/api/clients") {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        return secureApiResponse(await clients(request, env, auth), cors);
      }
      const clientSegments = pathname.split("/").filter(Boolean);
      if (clientSegments[0] === "api" && clientSegments[1] === "clients" && clientSegments.length >= 3) {
        const auth = await tenantSession(request, env);
        if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
        const clientId = clientSegments[2]!;
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(clientId)) return jsonResponse({ error: "not_found" }, 404, cors);
        if (clientSegments.length === 4 && clientSegments[3] === "overview" && request.method === "GET") {
          return secureApiResponse(await clientOverview(env, auth, clientId, request), cors);
        }
        if (clientSegments.length === 3 && request.method === "DELETE") return secureApiResponse(await deleteOfficeRecord(request, env, auth, "client", clientId), cors);
        if (clientSegments.length === 3 && request.method === "PATCH") return secureApiResponse(await updateClient(request, env, auth, clientId), cors);
        if (clientSegments.length === 4 && clientSegments[3] === "status" && request.method === "POST") return secureApiResponse(await changeClientStatus(request, env, auth, clientId), cors);
        return secureApiResponse(jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "PATCH, POST, DELETE, OPTIONS" }), cors);
      }
      if (pathname === "/api/google-calendar" || pathname.startsWith("/api/google-calendar/")) {
        const auth = await tenantSession(request, env);
        const session = auth ? await privateMcpCurrentSession(request, env, executionContext) : null;
        if (!auth || !session || auth.user.id !== session.user.id) return jsonResponse({ error: "unauthorized" }, 401, cors);
        if (request.method === "POST") {
          const limited = await mutationRateLimitResponse(env, ["tenant", auth.tenant.id, "user", auth.user.id, "calendar-write"], apiRateLimitPolicies.authenticatedWrites);
          if (limited) return secureApiResponse(limited, cors);
        }
        return secureApiResponse(await handleGoogleCalendar(request, env, {
          tenantId: auth.tenant.id, userId: auth.user.id, sessionId: session.session.id,
        }, await integrationEncryptionKey(env)), cors);
      }

      const resources: Record<string, DomainEntity> = {
        matters: "matter",
        "court-cases": "court_case",
        tasks: "task",
        appointments: "appointment",
        "financial-entries": "financial_entry",
      };
      const segments = pathname.split("/").filter(Boolean);
      const entity = segments.length === 2 && segments[0] === "api" ? resources[segments[1]!] : undefined;
      const entityById = segments.length === 3 && segments[0] === "api" ? resources[segments[1]!] : undefined;
      const itemAction = segments.length === 4 && segments[0] === "api" ? resources[segments[1]!] : undefined;
      if (!entity && !entityById && !itemAction) return jsonResponse({ error: "not_found" }, 404, cors);
      const auth = await tenantSession(request, env);
      if (!auth) return jsonResponse({ error: "unauthorized" }, 401, cors);
      if (entity) {
        if (request.method === "GET") return secureApiResponse(await listItems(request, env, auth, entity), cors);
        if (request.method === "POST") return secureApiResponse(await createItem(request, env, auth, entity), cors);
        return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, POST, OPTIONS" });
      }
      if (entityById) {
        const id = segments[2]!;
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id)) return jsonResponse({ error: "not_found" }, 404, cors);
        if ((entityById === "court_case" || entityById === "financial_entry") && request.method === "DELETE") {
          return secureApiResponse(await deleteOfficeRecord(request, env, auth, entityById, id), cors);
        }
        if (entityById === "court_case" && request.method === "GET") return secureApiResponse(await getCourtCase(env, auth, id), cors);
        if (request.method !== "PATCH") return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: entityById === "court_case" ? "GET, PATCH, DELETE, OPTIONS"
          : entityById === "financial_entry" ? "PATCH, DELETE, OPTIONS" : "PATCH, OPTIONS" });
        if (entityById === "financial_entry") return secureApiResponse(await updateFinancialEntry(request, env, auth, id), cors);
        if (entityById === "matter") return secureApiResponse(await updateMatter(request, env, auth, id), cors);
        if (entityById === "court_case") return secureApiResponse(await updateMatterOrCourtCase(request, env, auth, entityById, id), cors);
        if (entityById === "task") return secureApiResponse(await updateTask(request, env, auth, id), cors);
        if (entityById === "appointment") return secureApiResponse(await updateAppointment(request, env, auth, id), cors);
        return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET, OPTIONS" });
      }
      const id = segments[2]!;
      const action = segments[3]!;
      if (request.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "POST, OPTIONS" });
      if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id)) return jsonResponse({ error: "not_found" }, 404, cors);
      if ((action === "archive" && (itemAction === "matter" || itemAction === "court_case")) ||
        (action === "cancel" && (itemAction === "appointment" || itemAction === "financial_entry"))) {
        const parsedVersion = ExpectedUpdatedAtSchema.safeParse(await readJson(request));
        if (!parsedVersion.success) return jsonResponse({ error: "invalid_request", details: parsedVersion.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400, cors);
        return secureApiResponse(await changeStatus(request, env, auth, itemAction!, id,
          action === "archive" ? "archived" : "cancelled", parsedVersion.data.expectedUpdatedAt), cors);
      }
      if (action === "status") {
        const parsed = StatusChangeSchema.safeParse(await readJson(request));
        if (!parsed.success) return jsonResponse({ error: "invalid_request", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })) }, 400, cors);
        return secureApiResponse(await changeStatus(request, env, auth, itemAction!, id, parsed.data.status, parsed.data.expectedUpdatedAt), cors);
      }
      return jsonResponse({ error: "not_found" }, 404, cors);
    }
    return jsonResponse({ error: "not_found" }, 404);
    } catch {
      const failure = jsonResponse({ error: "internal_error" }, 500);
      return new URL(request.url).pathname.startsWith("/api/")
        ? secureApiResponse(failure, corsHeaders(request, env))
        : failure;
    }
  },
} satisfies ExportedHandler<Bindings>;
