import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type PropsWithChildren } from "react";
import { Platform } from "react-native";
import { apiBaseUrl, authClient, type AuthSession } from "@/auth-client";
import { useAuth } from "@/auth";
import {
  CourtCaseNoteSchema,
  CourtCaseNotesResponseSchema,
  CourtCaseScopeSchema,
  OfficeMembersResponseSchema,
  CourtCaseAssignmentSchema,
  CourtCaseAssignmentsUpdateSchema,
  CourtCaseListResponseSchema,
  CourtCaseSchema,
  ClientOverviewSchema, ClientOverviewGroupSchema,
  ClientSchema,
  MatterSchema,
  AppointmentSchema,
  AppointmentCreateSchema,
  AppointmentUpdateSchema,
  FinancialEntrySchema,
  FinancialEntryListResponseSchema,
  FinancialSummarySchema,
  HonorariumPlanSchema,
  HonorariumPlansResponseSchema,
  HonorariumInstallmentUpdateSchema,
  HonorariumPlanDownPaymentUpdateSchema,
  HonorariumPlanCreateSchema,
  CourtPollingSettingsSchema,
  CourtPollingSettingsUpdateSchema,
  CourtJobsOverviewSchema,
  CourtMovementsResponseSchema,
  CourtPublicationReviewStateSchema,
  CourtPublicationDeadlineSchema,
  CourtPublicationDeadlineSaveSchema,
  AgendaWindowRequestSchema, AgendaWindowSchema, WorkspaceSearchSchema, WorkspaceSearchPageSchema,
  TaskRecordSchema,
  type TaskCreateSchema,
  type TaskUpdateSchema,
  CourtPublicationsResponseSchema,
  DjenDiscoveryRequestSchema,
  DjenRecipientLookupResponseSchema,
  DjenDiscoveryResponseSchema,
  CourtCaseDiscoverySchema,
  CourtCaseDiscoveryListResponseSchema,
  CourtCaseDiscoveryDismissSchema,
  CourtCaseDiscoveryDismissResponseSchema,
  CourtCaseDiscoveryResolveSchema,
  CourtCaseDiscoveryResolveResponseSchema,
  ProfessionalOabPreferenceSchema,
  ProfessionalOabSchema,
  CloudDriveFilesResponseSchema,
  DocumentConsentVersion,
  DocumentSigningCreateSchema,
  DocumentSigningReceiptSchema,
  DocumentSigningReceiptsResponseSchema,
  DocumentFileSchema,
  DocumentsResponseSchema,
  DocumentStatusResponseSchema,
  GooglePickerSessionSchema,
  GuidedTourProgressSchema,
  GuidedTourProgressUpdateSchema,
  GuidedTourScreenProgressSchema,
  GuidedTourScreenSeenUpdateSchema,
  LegalResearchListResponseSchema,
  LegalResearchPageSize,
  LegalResearchSchema,
  IntegrationAuthorizationResponseSchema,
  IntegrationProviderSettingsSchema,
  IntegrationSettingsSchema,
  IntegrationSettingsUpdateSchema,
  McpPendingActionDecisionResponseSchema,
  McpPendingActionsResponseSchema,
  McpConnectionsResponseSchema,
  SocialContentDraftSchema,
  SocialContentDraftsResponseSchema,
} from "@marcia/contracts";
import { z } from "zod";

export type ProfessionalOab = z.infer<typeof ProfessionalOabSchema>;
type SessionInfo = { user: Record<string, unknown>; tenant: { id: string; role: string }; professionalOab?: ProfessionalOab | null };
type GuidedTourProgress = z.infer<typeof GuidedTourProgressSchema>;
type GuidedTourScreenId = z.infer<typeof GuidedTourScreenSeenUpdateSchema>["screenId"];
type IntegrationSettings = z.infer<typeof IntegrationSettingsSchema>;
type IntegrationSettingsUpdate = z.infer<typeof IntegrationSettingsUpdateSchema>;
type IntegrationProvider = "google_drive" | "microsoft_graph";
type CourtPublications = z.infer<typeof CourtPublicationsResponseSchema>;
type CourtPollingSettings = z.infer<typeof CourtPollingSettingsSchema>;
type CourtMovements = z.infer<typeof CourtMovementsResponseSchema>;
type CourtCaseNotes = z.infer<typeof CourtCaseNotesResponseSchema>;
type Documents = z.infer<typeof DocumentsResponseSchema>;
export type DocumentFilter = { field: "itemId" | "clientId" | "relatedClientId" | "caseId" | "matterId"; id: string };
type DocumentLink = { caseId?: string | null; matterId?: string | null; clientId?: string | null };
type DocumentFile = z.infer<typeof DocumentFileSchema>;
type DocumentSigningReceipts = z.infer<typeof DocumentSigningReceiptsResponseSchema>;
type DocumentSigningReceipt = z.infer<typeof DocumentSigningReceiptSchema>;
type PickedDocument = { uri: string; name: string; mimeType?: string | null; size?: number | null; file?: Blob | null };
export type ClientOverview = z.infer<typeof ClientOverviewSchema>;
export type ClientOverviewSection = Exclude<keyof ClientOverview, "client">;
export type ClientItem = { id: string; tenantId: string; displayName: string; email: string | null; phone: string | null; status: "active" | "archived"; createdAt: string; updatedAt: string };
export type MatterItem = { id: string; title: string; status?: string; description?: string | null; client: { id: string; displayName: string; status: "active" | "archived" } | null; updatedAt: string };
export type CourtCaseItem = z.infer<typeof CourtCaseSchema>;
export type CourtCaseScope = z.infer<typeof CourtCaseScopeSchema>;
export type OfficeMember = z.infer<typeof OfficeMembersResponseSchema>["items"][number];
export type CourtCaseAssignment = z.infer<typeof CourtCaseAssignmentSchema>;
export type CourtCaseAssignmentsUpdate = z.infer<typeof CourtCaseAssignmentsUpdateSchema>;
export type CourtCaseDiscovery = z.infer<typeof CourtCaseDiscoverySchema>;
export type CourtCaseDiscoveryResolution = z.infer<typeof CourtCaseDiscoveryResolveSchema>;
export type TaskItem = z.infer<typeof TaskRecordSchema>;
export type AppointmentItem = z.infer<typeof AppointmentSchema>;
type AppointmentInput = z.infer<typeof AppointmentCreateSchema>;
type AppointmentEdit = Omit<z.infer<typeof AppointmentUpdateSchema>, "expectedUpdatedAt">;
export type FinancialItem = z.infer<typeof FinancialEntrySchema>;
export type FinancialEntryFilter = { clientId?: string; caseId?: string; entryId?: string };
export type FinancialSummary = z.infer<typeof FinancialSummarySchema>;
export type HonorariumPlan = z.infer<typeof HonorariumPlanSchema>;
export type FinancialEntryUpdate = Pick<FinancialItem, "description" | "amountCents" | "kind" | "dueOn" | "category" | "clientId" | "caseId" | "matterId">;
export type LegalResearchItem = z.infer<typeof LegalResearchSchema>;
export type SocialContentDraftItem = { id: string; platform: "instagram" | "facebook" | "tiktok"; topic: string; content: string; createdAt: string; updatedAt: string };
export type McpConnection = z.infer<typeof McpConnectionsResponseSchema>["items"][number];
export type McpPendingAction = z.infer<typeof McpPendingActionsResponseSchema>["items"][number];
type MutationScope = { sessionId: string; tenantId: string };
type ListResponse<T> = { items: T[] };
function financialEntryListPath(filter: FinancialEntryFilter = {}, cursor?: string | null) {
  const query = new URLSearchParams();
  if (filter.clientId) query.set("clientId", filter.clientId);
  if (filter.caseId) query.set("caseId", filter.caseId);
  if (filter.entryId) query.set("entryId", filter.entryId);
  if (cursor) query.set("cursor", cursor);
  const queryString = query.toString();
  return `/api/financial-entries${queryString ? `?${queryString}` : ""}`;
}
function matchesFinancialEntryFilter(item: FinancialItem, filter: FinancialEntryFilter) {
  return (!filter.entryId || item.id === filter.entryId) && (!filter.clientId || item.clientId === filter.clientId) && (!filter.caseId || item.caseId === filter.caseId);
}
type WorkContextValue = {
  sessionInfo: SessionInfo | null;
  saveProfessionalOab: (professionalOab: ProfessionalOab | null) => Promise<void>;
  guidedTour: GuidedTourProgress | null;
  guidedTourReady: boolean;
  guidedTourScreenIds: GuidedTourScreenId[];
  guidedTourScreenProgressReady: boolean;
  saveGuidedTourProgress: (status: "in_progress" | "skipped" | "completed", stepIndex: number) => Promise<GuidedTourProgress>;
  replayGuidedTour: () => Promise<GuidedTourProgress>;
  markGuidedTourScreenSeen: (screenId: GuidedTourScreenId) => Promise<void>;
  clients: ClientItem[];
  matters: MatterItem[];
  courtCases: CourtCaseItem[];
  courtCaseScope: CourtCaseScope;
  setCourtCaseScope: (scope: CourtCaseScope) => Promise<void>;
  officeMembers: OfficeMember[];
  canManageCourtAssignments: boolean;
  loadCourtCaseAssignments: (caseId: string) => Promise<CourtCaseAssignment>;
  saveCourtCaseAssignments: (caseId: string, input: Pick<CourtCaseAssignmentsUpdate, "leadUserId" | "collaboratorUserIds">, expectedUpdatedAt: string) => Promise<CourtCaseAssignment>;
  courtCasesLoading: boolean;
  courtCasesNextCursor: string | null;
  courtCasesIssue: string | null;
  loadMoreCourtCases: () => Promise<void>;
  loadCourtCase: (id: string) => Promise<CourtCaseItem>;
  searchOffice: (input: z.infer<typeof WorkspaceSearchSchema>, signal: AbortSignal) => Promise<z.infer<typeof WorkspaceSearchPageSchema>>;
  loadClientOverview: (clientId: string) => Promise<ClientOverview>;
  loadClientOverviewPage: (clientId: string, section: ClientOverviewSection, offset: number) => Promise<ClientOverview["cases"]>;
  fetchRecord: (type: "client" | "matter", id: string) => Promise<"active" | "archived">;
  readAgenda: (input: z.infer<typeof AgendaWindowRequestSchema>, signal?: AbortSignal) => Promise<z.infer<typeof AgendaWindowSchema>>;
  tasks: TaskItem[];
  appointments: AppointmentItem[];
  financialEntries: FinancialItem[];
  financialRevision: number;
  financialEntriesLoading: boolean;
  financialEntriesLoadingMore: boolean;
  financialEntriesNextCursor: string | null;
  financialEntriesIssue: string | null;
  loadFinancialEntries: (filter?: FinancialEntryFilter) => Promise<void>;
  loadMoreFinancialEntries: () => Promise<void>;
  loadFinancialSummary: (filter?: { clientId?: string; caseId?: string }) => Promise<FinancialSummary>;
  honorariumPlans: HonorariumPlan[];
  canManageFinance: boolean;
  loadHonorariumPlans: (filter?: { clientId?: string; caseId?: string }) => Promise<HonorariumPlan[]>;
  createHonorariumPlan: (input: z.infer<typeof HonorariumPlanCreateSchema>) => Promise<HonorariumPlan>;
  updateHonorariumInstallment: (entryId: string, input: Pick<z.infer<typeof HonorariumInstallmentUpdateSchema>, "dueOn">, expectedUpdatedAt: string) => Promise<HonorariumPlan>;
  updateHonorariumDownPayment: (planId: string, input: Pick<z.infer<typeof HonorariumPlanDownPaymentUpdateSchema>, "status" | "dueOn" | "receivedOn">, expectedUpdatedAt: string) => Promise<HonorariumPlan>;
  legalResearches: LegalResearchItem[];
  legalResearchesLoading: boolean;
  legalResearchesNextCursor: string | null;
  loadLegalResearches: (includeArchived?: boolean) => Promise<void>;
  loadMoreLegalResearches: () => Promise<void>;
  updateLegalResearch: (id: string, input: Pick<LegalResearchItem, "query" | "courtId">, expectedUpdatedAt: string) => Promise<void>;
  setLegalResearchStatus: (id: string, status: "active" | "archived", expectedUpdatedAt: string) => Promise<void>;
  socialContentDrafts: SocialContentDraftItem[];
  loadSocialDrafts: () => Promise<void>;
  loading: boolean;
  issue: string | null;
  refresh: () => Promise<void>;
  createMatter: (title: string, clientId: string | null) => Promise<void>;
  updateMatter: (id: string, title: string, clientId: string | null, expectedUpdatedAt: string) => Promise<void>;
  setMatterStatus: (id: string, status: "active" | "archived", expectedUpdatedAt: string) => Promise<void>;
  createClient: (input: Pick<ClientItem, "displayName" | "email" | "phone">) => Promise<ClientItem | null>;
  updateClient: (id: string, input: Pick<ClientItem, "displayName" | "email" | "phone">, expectedUpdatedAt: string) => Promise<void>;
  permanentlyDeleteRecord: (resource: DeletableResource, id: string, expectedUpdatedAt: string) => Promise<void>;
  setClientStatus: (id: string, status: "active" | "archived", expectedUpdatedAt: string) => Promise<void>;
  createCourtCase: (input: Pick<CourtCaseItem, "matterId" | "clientId" | "courtName" | "jurisdiction" | "caseNumber" | "label"> & { assignment?: Pick<CourtCaseAssignmentsUpdate, "leadUserId" | "collaboratorUserIds"> }) => Promise<void>;
  updateCourtCase: (id: string, input: Pick<CourtCaseItem, "matterId" | "clientId" | "courtName" | "jurisdiction" | "caseNumber" | "label">, expectedUpdatedAt: string) => Promise<void>;
  setCourtCaseStatus: (id: string, status: "active" | "archived", expectedUpdatedAt: string) => Promise<void>;
  createTask: (input: z.infer<typeof TaskCreateSchema>) => Promise<{ id: string } | undefined>;
  updateTask: (id: string, input: z.infer<typeof TaskUpdateSchema>) => Promise<void>;
  setTaskStatus: (id: string, status: "todo" | "in_progress" | "done", expectedUpdatedAt: string) => Promise<void>;
  createAppointment: (input: AppointmentInput) => Promise<{ id: string } | undefined>;
  updateAppointment: (id: string, input: AppointmentEdit, expectedUpdatedAt: string) => Promise<void>;
  cancelAppointment: (id: string, expectedUpdatedAt: string) => Promise<void>;
  createFinancialEntry: (entry: Pick<FinancialItem, "description" | "amountCents" | "kind" | "dueOn" | "category"> & Partial<Pick<FinancialItem, "clientId" | "caseId" | "matterId">>) => Promise<void>;
  updateFinancialEntry: (id: string, entry: FinancialEntryUpdate, expectedUpdatedAt: string) => Promise<void>;
  setFinancialStatus: (id: string, status: "planned" | "paid" | "cancelled", expectedUpdatedAt: string) => Promise<void>;
  createLegalResearch: (input: Pick<LegalResearchItem, "query" | "courtId">) => Promise<void>;
  createSocialContentDraft: (input: Pick<SocialContentDraftItem, "platform" | "topic" | "content">) => Promise<SocialContentDraftItem>;
  updateSocialContentDraft: (id: string, input: Pick<SocialContentDraftItem, "platform" | "topic" | "content">, expectedUpdatedAt: string) => Promise<SocialContentDraftItem>;
  loadIntegrationSettings: () => Promise<IntegrationSettings>;
  loadCourtJobsOverview: () => Promise<z.infer<typeof CourtJobsOverviewSchema>>;
  googleCalendarRequest: <T>(action?: "connect" | "disconnect" | "events", body?: unknown) => Promise<T>;
  loadMcpConnections: () => Promise<McpConnection[]>;
  revokeMcpConnection: (grantId: string) => Promise<void>;
  loadMcpPendingActions: () => Promise<McpPendingAction[]>;
  decideMcpPendingAction: (proposalId: string, decision: "approve" | "deny" | "revoke") => Promise<void>;
  saveCourtPollingSettings: (settings: z.infer<typeof CourtPollingSettingsUpdateSchema>) => Promise<CourtPollingSettings>;
  loadMicrosoftDriveFiles: (parentId?: string | null, pageToken?: string | null) => Promise<z.infer<typeof CloudDriveFilesResponseSchema>>;
  loadGooglePickerSession: () => Promise<z.infer<typeof GooglePickerSessionSchema>>;
  importCloudDriveFile: (provider: IntegrationProvider, fileId: string, link: DocumentLink, displayName?: string) => Promise<DocumentFile>;
  saveIntegrationSettings: (input: IntegrationSettingsUpdate) => Promise<unknown>;
  clearIntegrationSettings: (provider: IntegrationProvider) => Promise<void>;
  startIntegrationConnection: (provider: IntegrationProvider) => Promise<string>;
  disconnectIntegration: (provider: IntegrationProvider) => Promise<{ disconnected: boolean; providerRevocation: "confirmed" | "not_confirmed" | "not_supported" }>;
  loadCourtPublications: (caseId: string, cursor?: string, originTaskId?: string, pendingOnly?: boolean) => Promise<CourtPublications>;
  loadCourtMovements: (caseId: string) => Promise<CourtMovements>;
  syncCourtMovements: (caseId: string) => Promise<CourtMovements>;
  lookupDjenRecipients: (caseNumber: string, page: number) => Promise<z.infer<typeof DjenRecipientLookupResponseSchema>>;
  discoverCourtCases: (query: z.infer<typeof DjenDiscoveryRequestSchema>) => Promise<z.infer<typeof DjenDiscoveryResponseSchema>>;
  loadCourtCaseDiscoveries: () => Promise<CourtCaseDiscovery[]>;
  resolveCourtCaseDiscovery: (id: string, input: CourtCaseDiscoveryResolution) => Promise<z.infer<typeof CourtCaseDiscoveryResolveResponseSchema>>;
  dismissCourtCaseDiscovery: (id: string, expectedUpdatedAt: string) => Promise<void>;
  syncCourtPublications: (caseId: string) => Promise<CourtPublications>;
  saveCourtPublicationDeadline: (caseId: string, hash: string, input: z.infer<typeof CourtPublicationDeadlineSaveSchema>) => Promise<z.infer<typeof CourtPublicationDeadlineSchema>>;
  setCourtPublicationReview: (caseId: string, sourceHash: string, status: "pending" | "reviewed", expectedUpdatedAt: string | null) => Promise<z.infer<typeof CourtPublicationReviewStateSchema>>;
  loadCourtCaseNotes: (caseId: string) => Promise<CourtCaseNotes>;
  createCourtCaseNote: (caseId: string, body: string) => Promise<z.infer<typeof CourtCaseNoteSchema>>;
  loadDocuments: (includeArchived?: boolean, cursor?: string, filter?: DocumentFilter) => Promise<Documents>;
  loadDocumentSigningRecords: (documentId: string) => Promise<DocumentSigningReceipts>;
  createDocumentSigningRecord: (documentId: string, confirmName: string) => Promise<DocumentSigningReceipt>;
  uploadDocument: (asset: PickedDocument, displayName: string, link: DocumentLink) => Promise<DocumentFile>;
  setDocumentStatus: (documentId: string, status: "ready" | "archived", expectedUpdatedAt: string) => Promise<z.infer<typeof DocumentStatusResponseSchema>>;
  downloadDocument: (documentId: string) => Promise<ArrayBuffer>;
  exportOfficeData: () => Promise<string>;
};

type DeletableResource = "clients" | "court-cases" | "financial-entries";

const WorkContext = createContext<WorkContextValue | null>(null);
const requestInit = { credentials: "include" as const, headers: { Accept: "application/json" } };

export class WorkApiError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string, readonly retryAfterSeconds?: number) {
    super(message);
    this.name = "WorkApiError";
  }
}

async function throwIfRateLimitError(response: Response): Promise<void> {
  if (response.status !== 429 && response.status !== 503) return;
  const failure = await response.clone().json().catch(() => null) as { error?: string; retryAfterSeconds?: number } | null;
  if (response.status === 429 && failure?.error === "rate_limited") {
    const headerSeconds = Number(response.headers.get("Retry-After"));
    const retryAfterSeconds = Number.isSafeInteger(failure.retryAfterSeconds)
      ? Math.max(1, failure.retryAfterSeconds!)
      : Number.isSafeInteger(headerSeconds) ? Math.max(1, headerSeconds) : 60;
    const wait = retryAfterSeconds >= 60
      ? `${Math.ceil(retryAfterSeconds / 60)} minuto(s)`
      : `${retryAfterSeconds} segundo(s)`;
    throw new WorkApiError(429, `Muitas alterações em pouco tempo. Aguarde ${wait} e tente novamente.`);
  }
  if (response.status === 503 && failure?.error === "rate_limit_unavailable") {
    throw new WorkApiError(503, "O controle de segurança está temporariamente indisponível. Nenhuma alteração foi salva; tente novamente em alguns instantes.");
  }
}

async function throwIfMaintenanceResponse(response: Response): Promise<void> {
  if (response.status !== 503) return;
  const failure = await response.clone().json().catch(() => null) as { error?: string } | null;
  if (failure?.error === "maintenance") {
    throw new WorkApiError(503, "O sistema do escritório está em manutenção temporária. Nenhuma operação nova foi aceita; quando voltar, confira ações iniciadas pouco antes.");
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  // A caller with a narrower deadline owns cancellation. Cover body decoding as well as headers.
  if (init?.signal) return readJsonResponse<T>(path, init);
  const controller = new AbortController();
  const reading = !init?.method || init.method === "GET";
  const external = (path === "/api/documents" && !reading) || path.includes("/sync") || path.includes("/import") || path.includes("/discover");
  const timeout = setTimeout(() => controller.abort(), external ? 60000 : reading ? 15000 : 30000);
  try {
    return await readJsonResponse<T>(path, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) throw new WorkApiError(408, reading
      ? "A consulta demorou demais. Tente novamente."
      : "A confirmação demorou demais. Confira o registro antes de repetir a operação.");
    throw error;
  } finally { clearTimeout(timeout); }
}

async function readJsonResponse<T>(path: string, init?: RequestInit): Promise<T> {
  if (!apiBaseUrl) throw new Error("A conexão com o escritório está indisponível. Procure a administração.");
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...requestInit,
    ...init,
    credentials: "include",
    headers: { ...requestInit.headers, ...init?.headers },
  });
  if (!response.ok) {
    await throwIfMaintenanceResponse(response);
    await throwIfRateLimitError(response);
    if (path.startsWith("/api/documents")) {
      if (response.status === 401 || response.status === 403) throw new WorkApiError(response.status, "Sua sessão expirou ou não tem acesso a este escritório. Entre novamente.");
      const failure = await response.json().catch(() => null) as { error?: string } | null;
      if (path.endsWith("/signatures")) {
        if (failure?.error === "document_already_recorded") throw new WorkApiError(409, "Sua manifestação para este PDF já está registrada.");
        if (failure?.error === "document_not_ready") throw new WorkApiError(409, "Este documento precisa estar ativo no cofre antes de registrar a manifestação.");
        if (failure?.error === "signer_name_mismatch") throw new WorkApiError(422, "Digite seu nome como aparece na conta do escritório.");
        if (failure?.error === "document_integrity_unavailable") throw new WorkApiError(503, "Não foi possível conferir o PDF guardado. Nenhuma manifestação foi registrada; tente baixar o arquivo e procure a administração se o problema continuar.");
        if (failure?.error === "document_integrity_mismatch") throw new WorkApiError(503, "O PDF guardado não corresponde ao hash original. A manifestação foi bloqueada; procure a administração.");
        if (failure?.error === "document_signing_receipt_corrupt") throw new WorkApiError(503, "O recibo não passou na verificação de integridade. Não registre outro; procure a administração.");
        if (response.status === 400) throw new WorkApiError(400, "Confirme a declaração e confira o nome antes de registrar.");
        if (response.status === 404) throw new WorkApiError(404, "Este documento não está mais disponível neste escritório.");
        if (response.status >= 500) throw new WorkApiError(response.status, "Não foi possível verificar os registros deste documento agora.");
      }
      if (response.status === 413 || failure?.error === "document_too_large") throw new WorkApiError(413, "O PDF excede o limite de 10 MB.");
      if (failure?.error === "pdf_file_required" || failure?.error?.startsWith("pdf_")) throw new WorkApiError(response.status, "Selecione um arquivo PDF válido.");
      if (failure?.error === "document_vault_not_configured") throw new WorkApiError(503, "O cofre de documentos ainda não está disponível. Procure a administração.");
      if (failure?.error === "document_link_unavailable") throw new WorkApiError(404, "O cadastro não está ativo. Revise o vínculo do PDF.");
      if (failure?.error === "case_not_found_or_archived") throw new WorkApiError(404, "O processo selecionado não está ativo. Atualize a lista e tente novamente.");
      if (response.status === 409) throw new WorkApiError(409, "O documento mudou em outra tela. Atualize a lista antes de tentar novamente.");
      if (response.status === 404) throw new WorkApiError(404, "Esse documento não está mais disponível neste escritório.");
      if (response.status >= 500) throw new WorkApiError(response.status, "Não foi possível acessar o cofre agora. Tente novamente.");
      throw new WorkApiError(response.status, "Não foi possível enviar esse arquivo. Confira se é um PDF e tente novamente.");
    }
    if (path.startsWith("/api/integrations")) {
      const failure = await response.json().catch(() => null) as { error?: string; retryAfterSeconds?: number } | null;
      if (response.status === 401 || response.status === 403) {
        if (failure?.error === "google_picker_origin_denied") throw new WorkApiError(403, "O Google Drive não está disponível neste endereço. Avise quem administra o escritório.");
        throw new WorkApiError(response.status, "Sua sessão expirou ou não tem acesso às integrações deste escritório. Entre novamente.");
      }
      if (response.status === 413 || failure?.error === "document_too_large") throw new WorkApiError(413, "O PDF excede o limite de 10 MB.");
      if (failure?.error === "pdf_signature_invalid") throw new WorkApiError(response.status, "O arquivo selecionado não é um PDF válido.");
      if (failure?.error === "document_link_unavailable" || failure?.error === "case_not_found_or_archived") throw new WorkApiError(404, "O cadastro não está ativo. Revise o vínculo do PDF.");
      if (failure?.error === "drive_file_unavailable") throw new WorkApiError(404, "Este arquivo não está mais acessível na conta conectada. Atualize a lista e tente novamente.");
      if (failure?.error === "integration_refresh_pending") throw new WorkApiError(503, "A conexão está sendo atualizada. Aguarde alguns segundos e tente novamente.");
      if (failure?.error === "integration_refresh_uncertain") throw new WorkApiError(409, "Não foi possível confirmar a atualização da conexão. Reconecte a conta em Configurações → Integrações.");
      if (failure?.error === "drive_download_unavailable" || failure?.error === "drive_provider_unavailable" || failure?.error === "integration_unavailable") throw new WorkApiError(response.status, "O Google Drive ou OneDrive não respondeu. Tente novamente em alguns instantes.");
      if (failure?.error === "drive_rate_limited") throw new WorkApiError(429, `O Drive pediu uma pausa. Tente novamente em ${failure.retryAfterSeconds ?? 30} segundos.`);
      if (failure?.error === "integration_reauthorize_required") throw new WorkApiError(409, "A autorização expirou ou foi revogada. Reconecte a conta em Configurações → Integrações.");
      if (failure?.error === "google_picker_key_missing") throw new WorkApiError(409, "A seleção de arquivos do Google Drive ainda não está disponível. Confira Configurações → Integrações.");
      if (failure?.error === "google_drive_file_scope_missing") throw new WorkApiError(409, "Reconecte o Google Drive e aceite a permissão de seleção de arquivos.");
      if (failure?.error === "pdf_file_required") throw new WorkApiError(415, "Escolha um arquivo PDF ou documento Google compatível.");
      if (failure?.error === "integration_settings_disabled") throw new WorkApiError(503, "A configuração de integrações está desativada neste ambiente até concluir a revisão de segurança.", failure.error);
      if (failure?.error === "integration_oauth_disabled") throw new WorkApiError(503, "A conexão OAuth está desligada até configurar os endereços de retorno e concluir a revisão de segurança.");
      if (failure?.error === "vault_not_configured") throw new WorkApiError(503, "O cofre de credenciais ainda não foi configurado nesta instalação.");
      if (failure?.error === "integration_connected_disconnect_first") throw new WorkApiError(409, "Desconecte a conta antes de trocar ou remover as credenciais OAuth.");
      if (failure?.error === "integration_oauth_in_progress") throw new WorkApiError(409, "Finalize ou cancele a autorização que está aberta antes de trocar as credenciais.");
      if (failure?.error === "integration_credentials_incomplete") throw new WorkApiError(409, "Salve primeiro o Client ID e o Client Secret do aplicativo.");
      if (failure?.error === "microsoft_tenant_not_configured") throw new WorkApiError(409, "Informe um Tenant ID Microsoft válido antes de conectar.");
      if (response.status === 502) throw new WorkApiError(502, "O serviço de arquivos não conseguiu concluir a importação. O original não foi alterado.");
      if (response.status === 503) throw new WorkApiError(503, "O cofre privado não está disponível nesta instalação.");
      if (response.status === 429) throw new WorkApiError(429, "Muitas tentativas de conexão. Aguarde alguns minutos antes de tentar novamente.");
      if (response.status === 409) throw new WorkApiError(409, "A conexão mudou em outra tela. Atualize as configurações e tente novamente.");
      if (response.status >= 500) throw new WorkApiError(response.status, "Não foi possível acessar o Drive agora. Tente novamente.");
      throw new WorkApiError(response.status, "Não foi possível concluir a operação com o Drive. Atualize e tente novamente.");
    }
    if (response.status === 401 || response.status === 403) throw new WorkApiError(response.status, "Sua sessão expirou ou não tem acesso ao escritório. Entre novamente.");
    if (response.status === 404 && /^\/api\/(tasks|appointments)(\/|$)/.test(path)) {
      throw new WorkApiError(404, "O registro ou vínculo não está disponível. Atualize a agenda ou escolha outro vínculo.");
    }
    if (path.startsWith("/api/court-cases/") && init?.method === "PATCH" && response.status === 409) {
      const failure = await response.json().catch(() => null) as { error?: string } | null;
      if (failure?.error === "case_number_has_publication_history") throw new WorkApiError(409, "Este processo já tem histórico de consulta ao DJEN. Para preservar o histórico, cadastre outro processo com o número correto.");
      throw new WorkApiError(409, "Este registro foi alterado em outra tela. Atualize a lista antes de tentar novamente.");
    }
    if (path.endsWith("/movements")) {
      const failure = await response.json().catch(() => null) as { error?: string; retryAfterSeconds?: number } | null;
      if (failure?.error === "court_case_archived") throw new WorkApiError(409, "Reative o processo antes de consultar novos andamentos.");
      if (failure?.error === "court_case_changed_during_query") throw new WorkApiError(409, "O processo mudou durante a consulta. O resultado não foi associado à ficha; atualize e tente novamente.");
      if (response.status === 429) throw new WorkApiError(429, `Aguarde pelo menos ${failure?.retryAfterSeconds ?? 10} segundos antes de outra consulta judicial.`);
      throw new WorkApiError(response.status, "Não foi possível carregar ou consultar os andamentos. As movimentações salvas foram preservadas.");
    }
    if (path === "/api/court-polling-settings" && response.status === 503) {
      throw new WorkApiError(503, "Configure a integração pública DataJud no Worker antes de ativar as consultas automáticas.");
    }
    if (init?.method === "DELETE" && response.status === 409) {
      const failure = await response.clone().json().catch(() => null) as { error?: string } | null;
      if (failure?.error === "record_delete_blocked") {
        throw new WorkApiError(409, "O registro ainda tem vínculos ou histórico protegido, ou o estado atual não permite a exclusão. Confira a ficha antes de tentar novamente.");
      }
    }
    if (path === "/api/court-cases/discover-djen") {
      const failure = await response.json().catch(() => null) as { error?: string; retryAfterSeconds?: number } | null;
      if (failure?.error === "djen_discovery_disabled") throw new WorkApiError(response.status, "A busca por OAB ainda não está liberada neste ambiente. Você pode usar o portal oficial.");
      if (failure?.error === "djen_discovery_invalid_query") throw new WorkApiError(response.status, "Confira a OAB, a UF e o período de até 1 ano (365 dias).");
      if (failure?.error === "djen_triage_unavailable") throw new WorkApiError(response.status, "O DJEN respondeu, mas não foi possível guardar esta busca na fila. Aguarde antes de consultar novamente e confira a fonte oficial.");
      if (failure?.error === "djen_rate_limited") {
        const seconds = Number.isSafeInteger(failure.retryAfterSeconds) ? Math.max(1, failure.retryAfterSeconds!) : 60;
        throw new WorkApiError(response.status, `A fonte pediu uma pausa de ${seconds} segundos.`, failure.error, seconds);
      }
      throw new WorkApiError(response.status, "Não foi possível carregar esta página do DJEN. Confira a fonte oficial ou tente mais tarde.");
    }
    if (path.startsWith("/api/court-case-discoveries")) {
      const failure = await response.json().catch(() => null) as { error?: string } | null;
      if (failure?.error === "court_case_client_mismatch") throw new WorkApiError(409, "O cliente escolhido não corresponde ao cliente vinculado ao assunto ou processo existente.");
      if (failure?.error === "court_case_already_linked") throw new WorkApiError(409, "Este processo já está vinculado a outro assunto. Abra a ficha do processo para revisar o vínculo.");
      if (failure?.error === "court_case_archived") throw new WorkApiError(409, "Este número já está cadastrado em um processo arquivado. Reative esse processo antes de concluir a triagem.");
      if (failure?.error === "matter_not_found") throw new WorkApiError(404, "O assunto escolhido não está mais ativo. Atualize a lista e tente novamente.");
      if (failure?.error === "client_not_found") throw new WorkApiError(404, "O cliente escolhido não está mais ativo. Atualize a lista e tente novamente.");
      if (response.status === 409) throw new WorkApiError(409, "Este resultado mudou em outra tela. Atualize a fila de triagem antes de continuar.");
      if (response.status === 404) throw new WorkApiError(404, "Este resultado não está mais pendente na fila de triagem.");
      throw new WorkApiError(response.status, "Não foi possível atualizar a triagem agora. O resultado continua salvo para você tentar novamente.");
    }
    if (path.endsWith("/deadline")) {
      if (response.status === 404) throw new WorkApiError(404, "A publicação não está disponível para registrar um prazo.");
      if (response.status === 409) throw new WorkApiError(409, "O prazo já existe ou mudou em outra tela. Reabra a ficha para consultar a versão mais recente.");
      if (response.status === 400) throw new WorkApiError(400, "Confira o título, as datas e a confirmação.");
      if (response.status !== 401 && response.status !== 403) throw new WorkApiError(response.status, "Não foi possível salvar o prazo. Tente novamente.");
    }
    if (path.includes("/publications")) {
      const failure = await response.json().catch(() => null) as { error?: string; retryAfterSeconds?: number } | null;
      if (failure?.error === "invalid_cursor") throw new WorkApiError(400, "Não foi possível continuar esta lista. Feche e abra as publicações para começar novamente.");
      if (path.endsWith("/review") && response.status === 409) {
        if (failure?.error === "court_case_archived") throw new WorkApiError(response.status, "Reative o processo antes de alterar a conferência interna da publicação.");
        throw new WorkApiError(response.status, "A conferência foi alterada em outra tela. Atualize a lista antes de continuar.");
      }
      if (path.endsWith("/review") && response.status === 404) throw new WorkApiError(response.status, "Esta publicação não está mais disponível neste processo.");
      if (failure?.error === "djen_disabled") throw new WorkApiError(response.status, "A consulta ao DJEN está desligada neste ambiente até a validação final do conector.");
      if (failure?.error === "djen_schema_unverified") throw new WorkApiError(response.status, "A consulta real ao DJEN continua bloqueada até a conferência manual dos filtros, paginação e limites oficiais.");
      if (failure?.error === "djen_configuration_invalid") throw new WorkApiError(response.status, "O ambiente do DJEN está configurado com um valor inválido. A consulta foi bloqueada.");
      if (failure?.error === "djen_rate_limited") throw new WorkApiError(response.status, `A fonte pediu uma pausa. Tente novamente em ${failure.retryAfterSeconds ?? 3} segundos.`);
      if (failure?.error === "djen_source_unavailable") throw new WorkApiError(response.status, "O DJEN não respondeu. O app manteve as publicações salvas e não tratou a falha como ausência de publicações.");
      if (failure?.error === "djen_invalid_response") throw new WorkApiError(response.status, "A resposta do DJEN mudou ou veio incompleta. Nada foi substituído; confira diretamente a fonte oficial.");
      if (failure?.error === "djen_environment_conflict") throw new WorkApiError(409, "Há um registro com o mesmo identificador em outro ambiente do DJEN. A consulta não foi salva; confira a fonte oficial e peça suporte.");
      if (failure?.error === "court_case_changed_during_query") throw new WorkApiError(409, "O número ou estado do processo mudou durante a consulta. O resultado não foi salvo; atualize o processo antes de consultar novamente.");
      if (failure?.error === "process_number_required") throw new WorkApiError(response.status, "Informe um número de processo CNJ válido para consultar o DJEN.");
      if (failure?.error === "court_case_archived") throw new WorkApiError(response.status, "Reative o processo antes de consultar novas publicações.");
      throw new WorkApiError(response.status, "Não foi possível consultar as publicações agora. As informações já salvas continuam disponíveis.");
    }
    if ((path.startsWith("/api/financial-entries") || path.startsWith("/api/honorarium-plans")) && response.status === 409) {
      const failure = await response.json().catch(() => null) as { error?: string } | null;
      if (failure?.error === "financial_link_mismatch") throw new WorkApiError(409, "O cliente não corresponde ao assunto ou processo escolhido. Confira os vínculos e tente novamente.");
      if (failure?.error === "court_case_client_required") throw new WorkApiError(409, "Vincule um cliente ao processo antes de criar honorários para ele, ou escolha apenas o cliente.");
      if (failure?.error === "idempotency_conflict") throw new WorkApiError(409, "A operação já foi registrada com outros dados. Atualize a lista antes de tentar novamente.");
      if (failure?.error === "installment_not_open") throw new WorkApiError(409, "A parcela mudou em outra tela. Atualize o plano para conferir o estado atual.");
      if (failure?.error === "down_payment_not_open") throw new WorkApiError(409, "A entrada mudou em outra tela. Atualize o plano para conferir o estado atual.");
      if (failure?.error === "use_installment_update") throw new WorkApiError(409, "Esta parcela é editada pela ficha do plano de honorários. Abra o plano e altere somente o vencimento.");
      throw new WorkApiError(409, "Este dado financeiro mudou em outra tela. Atualize a lista antes de tentar novamente.");
    }
    if (response.status === 409) throw new WorkApiError(response.status, "Esse registro mudou em outra tela. A lista foi atualizada; saia desta edição e abra novamente para carregar os dados atuais.");
    if (response.status === 503 && path.startsWith("/api/integrations")) {
      const failure = await response.json().catch(() => null) as { error?: string } | null;
      if (failure?.error === "integration_settings_disabled") throw new WorkApiError(503, "A configuração de integrações está desativada neste ambiente até concluir a revisão de segurança.", failure.error);
      if (failure?.error === "integration_oauth_disabled") throw new WorkApiError(503, "A conexão OAuth está desligada até configurar os endereços de retorno e concluir a revisão de segurança.");
      if (failure?.error === "oauth_callback_requires_https" || failure?.error === "oauth_app_return_requires_https" || failure?.error === "oauth_callback_not_configured") throw new WorkApiError(503, "A administração precisa configurar os endereços HTTPS de retorno do app e do provedor.");
      if (failure?.error === "vault_not_configured") throw new WorkApiError(503, "O cofre de credenciais ainda não foi configurado nesta instalação. A administração precisa provisionar a chave de cifragem no Worker.");
      throw new WorkApiError(503, "Não foi possível abrir o cofre de credenciais. A chave pode estar indisponível ou precisar de recuperação pela administração.");
    }
    if (response.status === 429 && path.startsWith("/api/integrations")) throw new WorkApiError(429, "Muitas tentativas de conexão abertas. Aguarde alguns minutos antes de tentar novamente.");
    if (response.status === 409 && path.startsWith("/api/integrations")) {
      const failure = await response.json().catch(() => null) as { error?: string } | null;
      if (failure?.error === "integration_connected_disconnect_first") throw new WorkApiError(409, "Desconecte a conta antes de trocar ou remover as credenciais OAuth.");
      if (failure?.error === "integration_oauth_in_progress") throw new WorkApiError(409, "Finalize ou cancele a autorização que está aberta antes de trocar as credenciais.");
      if (failure?.error === "integration_credentials_incomplete") throw new WorkApiError(409, "Salve primeiro o Client ID e o Client Secret do aplicativo.");
      if (failure?.error === "microsoft_tenant_not_configured") throw new WorkApiError(409, "Informe um Tenant ID Microsoft válido antes de conectar.");
    }
    if (response.status >= 500) throw new WorkApiError(response.status, "Não foi possível acessar o escritório agora. Tente novamente.");
    throw new WorkApiError(response.status, "O sistema não aceitou a solicitação. Confira os campos e tente novamente.");
  }
  return response.json() as Promise<T>;
}

function isSessionInfo(value: unknown): value is SessionInfo {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<SessionInfo>;
  return Boolean(candidate.user && typeof candidate.user === "object" && candidate.tenant &&
    typeof candidate.tenant.id === "string" && typeof candidate.tenant.role === "string" &&
    (candidate.professionalOab == null || ProfessionalOabSchema.safeParse(candidate.professionalOab).success));
}

function isList<T>(value: unknown): value is ListResponse<T> {
  return Boolean(value && typeof value === "object" && Array.isArray((value as { items?: unknown }).items));
}

type RecentRecord = { id: string; updatedAt: string; createdAt?: string };

function sortRecent<T extends RecentRecord>(items: T[], field: "createdAt" | "updatedAt"): T[] {
  return [...items].sort((left, right) => {
    const byDate = (right[field] ?? "").localeCompare(left[field] ?? "");
    return byDate || right.id.localeCompare(left.id);
  });
}

function upsertRecent<T extends RecentRecord>(items: T[], item: T, field: "createdAt" | "updatedAt"): T[] {
  const current = items.find((candidate) => candidate.id === item.id);
  if (current && current.updatedAt > item.updatedAt) return items;
  return sortRecent([...items.filter((candidate) => candidate.id !== item.id), item], field);
}

function mergeRecent<T extends RecentRecord>(current: T[], incoming: T[], field: "createdAt" | "updatedAt"): T[] {
  const byId = new Map(current.map((item) => [item.id, item]));
  for (const item of incoming) {
    const existing = byId.get(item.id);
    if (!existing || existing.updatedAt <= item.updatedAt) byId.set(item.id, item);
  }
  return sortRecent([...byId.values()], field);
}

function patchRecordStatus<T extends RecentRecord>(items: T[], id: string, status: string, updatedAt: string, sortField: "createdAt" | "updatedAt"): T[] {
  const existing = items.find((candidate) => candidate.id === id);
  // A confirmed status change outside the first page must invalidate the paginated view too.
  if (!existing) return [...items];
  if (existing.updatedAt > updatedAt) return items;
  return sortRecent(items.map((candidate) => candidate.id === id ? { ...candidate, status, updatedAt } as T : candidate), sortField);
}

function upsertResearchPage(items: LegalResearchItem[], item: LegalResearchItem, status: "active" | "archived"): LegalResearchItem[] {
  const belongs = (item.archivedAt !== null) === (status === "archived");
  const existing = items.find((candidate) => candidate.id === item.id);
  if (!belongs) return items.filter((candidate) => candidate.id !== item.id);
  if (existing && existing.updatedAt > item.updatedAt) return items;
  const next = [...items.filter((candidate) => candidate.id !== item.id), item].sort((left, right) => {
    const leftPrimary = status === "archived" ? left.archivedAt ?? "" : left.createdAt;
    const rightPrimary = status === "archived" ? right.archivedAt ?? "" : right.createdAt;
    return rightPrimary.localeCompare(leftPrimary) || right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id);
  });
  if (!existing && items.length >= LegalResearchPageSize && next.indexOf(item) >= items.length) return items;
  return next;
}

async function authCookieHeaders(authSession: AuthSession | null): Promise<Record<string, string>> {
  if (!authSession || Platform.OS === "web") return {};
  // The Expo Better Auth plugin stores the session cookie in SecureStore and
  // exposes it for authenticated calls outside the Better Auth client.
  const cookie = await authClient.getCookie();
  return cookie ? { Cookie: cookie } : {};
}

export function WorkDataProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const sessionId = session?.session.id;
  const currentSessionId = useRef(sessionId);
  useLayoutEffect(() => {
    currentSessionId.current = sessionId;
    return () => { currentSessionId.current = undefined; };
  }, [sessionId]);
  const [sessionInfo, setSessionInfo] = useState<SessionInfo | null>(null);
  const [guidedTour, setGuidedTour] = useState<GuidedTourProgress | null>(null);
  const [guidedTourReady, setGuidedTourReady] = useState(false);
  const [guidedTourScreenIds, setGuidedTourScreenIds] = useState<GuidedTourScreenId[]>([]);
  const [guidedTourScreenProgressReady, setGuidedTourScreenProgressReady] = useState(false);
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [matters, setMatters] = useState<MatterItem[]>([]);
  const [courtCases, setCourtCases] = useState<z.infer<typeof CourtCaseSchema>[]>([]);
  const [courtCaseScope, setCourtCaseScopeState] = useState<CourtCaseScope>("all");
  const courtCaseScopeRef = useRef<CourtCaseScope>("all");
  const courtCaseListRequestId = useRef(0);
  const [officeMembers, setOfficeMembers] = useState<OfficeMember[]>([]);
  const [courtCasesLoading, setCourtCasesLoading] = useState(false);
  const [courtCasesNextCursor, setCourtCasesNextCursor] = useState<string | null>(null);
  const [courtCasesIssue, setCourtCasesIssue] = useState<string | null>(null);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [financialEntries, setFinancialEntries] = useState<FinancialItem[]>([]);
  const [financialEntriesLoading, setFinancialEntriesLoading] = useState(false);
  const [financialEntriesLoadingMore, setFinancialEntriesLoadingMore] = useState(false);
  const [financialEntriesNextCursor, setFinancialEntriesNextCursor] = useState<string | null>(null);
  const [financialEntriesIssue, setFinancialEntriesIssue] = useState<string | null>(null);
  const financialEntryFilterRef = useRef<FinancialEntryFilter>({});
  const financialEntryListRequestId = useRef(0);
  const [honorariumPlans, setHonorariumPlans] = useState<HonorariumPlan[]>([]);
  const [financialRevision, setFinancialRevision] = useState(0);
  const [legalResearches, setLegalResearches] = useState<LegalResearchItem[]>([]);
  const [legalResearchesLoading, setLegalResearchesLoading] = useState(false);
  const [legalResearchesNextCursor, setLegalResearchesNextCursor] = useState<string | null>(null);
  const [legalResearchesStatus, setLegalResearchesStatus] = useState<"active" | "archived">("active");
  const legalResearchListRequestId = useRef(0);
  const [socialContentDrafts, setSocialContentDrafts] = useState<SocialContentDraftItem[]>([]);
  const [loadingState, setLoading] = useState(false);
  const [issue, setIssue] = useState<string | null>(null);
  const [loadedSessionKey, setLoadedSessionKey] = useState<string | undefined>(undefined);
  const [requestedSessionKey, setRequestedSessionKey] = useState<string | undefined>(undefined);
  const loadedSessionId = useRef<string | undefined>(undefined);
  const requestedSessionId = useRef<string | undefined>(undefined);
  const loading = Boolean(session) && (loadingState || requestedSessionKey !== sessionId);

  const refreshVersion = useRef(0);
  const refresh = useCallback(async () => {
    const version = ++refreshVersion.current;
    const current = () => refreshVersion.current === version && currentSessionId.current === session?.session.id;
    if (!session) {
      setSessionInfo(null); setGuidedTour(null); setGuidedTourReady(false); setGuidedTourScreenIds([]); setGuidedTourScreenProgressReady(false); setClients([]); setMatters([]); setCourtCases([]); setCourtCasesLoading(false); setCourtCasesNextCursor(null); setCourtCasesIssue(null); setTasks([]); setAppointments([]); setFinancialEntries([]); setFinancialEntriesLoading(false); setFinancialEntriesLoadingMore(false); setFinancialEntriesNextCursor(null); setFinancialEntriesIssue(null); setLegalResearches([]); setLegalResearchesLoading(false); setLegalResearchesNextCursor(null); setLegalResearchesStatus("active"); setSocialContentDrafts([]); setIssue(null); setLoading(false);
      financialEntryFilterRef.current = {}; financialEntryListRequestId.current += 1;
      setCourtCaseScopeState("all"); courtCaseScopeRef.current = "all"; setOfficeMembers([]); setHonorariumPlans([]);
      loadedSessionId.current = undefined;
      requestedSessionId.current = undefined;
      setLoadedSessionKey(undefined);
      setRequestedSessionKey(undefined);
      return;
    }
    const requestedCourtCaseScope = courtCaseScopeRef.current;
    const courtCaseRequestId = ++courtCaseListRequestId.current;
    requestedSessionId.current = session.session.id;
    setRequestedSessionKey(session.session.id);
    setLoading(true); setIssue(null);
    if (loadedSessionId.current !== session.session.id) {
      setSessionInfo(null); setGuidedTour(null); setGuidedTourReady(false); setGuidedTourScreenIds([]); setGuidedTourScreenProgressReady(false);
      setClients([]); setMatters([]); setCourtCases([]); setCourtCasesLoading(false); setCourtCasesNextCursor(null); setCourtCasesIssue(null);
      setOfficeMembers([]); setHonorariumPlans([]); setTasks([]); setAppointments([]); setFinancialEntries([]); setFinancialEntriesLoading(false); setFinancialEntriesLoadingMore(false); setFinancialEntriesNextCursor(null); setFinancialEntriesIssue(null); setLegalResearches([]); setLegalResearchesLoading(false);
      financialEntryFilterRef.current = {}; financialEntryListRequestId.current += 1;
      setLegalResearchesNextCursor(null); setLegalResearchesStatus("active"); setSocialContentDrafts([]);
    }
    const requestedFinancialFilter = { ...financialEntryFilterRef.current };
    const financialEntryRequestId = ++financialEntryListRequestId.current;
    setFinancialEntriesLoading(false); setFinancialEntriesLoadingMore(false);
    try {
      const cookieHeaders = await authCookieHeaders(session);
      const info = await requestJson<unknown>("/api/session?profile=1", { headers: cookieHeaders });
      if (!current()) return;
      if (!isSessionInfo(info)) throw new Error("Não foi possível identificar sua conta e escritório. Nenhum dado foi carregado.");
      const guidedTourPromise = requestJson<unknown>("/api/onboarding/office-tour-v1", { headers: cookieHeaders })
        .then((result) => GuidedTourProgressSchema.safeParse(result))
        .catch(() => null);
      const guidedTourScreensPromise = requestJson<unknown>("/api/onboarding/office-screens-v1", { headers: cookieHeaders })
        .then((result) => GuidedTourScreenProgressSchema.safeParse(result))
        .catch(() => null);
      const officeMembersPromise = info.tenant.role === "owner"
        ? requestJson<unknown>("/api/office-members", { headers: cookieHeaders })
        : Promise.resolve({ items: [] });
      const [clientsResult, mattersResult, casesResult, tasksResult, appointmentsResult, financialResult, officeMembersResult] = await Promise.all([
        requestJson<unknown>("/api/clients", { headers: cookieHeaders }), requestJson<unknown>("/api/matters", { headers: cookieHeaders }),
        requestJson<unknown>(`/api/court-cases?scope=${requestedCourtCaseScope}`, { headers: cookieHeaders }),
        requestJson<unknown>("/api/tasks", { headers: cookieHeaders }), requestJson<unknown>("/api/appointments", { headers: cookieHeaders }),
        requestJson<unknown>(financialEntryListPath(requestedFinancialFilter), { headers: cookieHeaders }), officeMembersPromise,
      ]);
      if (!current()) return;
      const courtCasesParsed = CourtCaseListResponseSchema.safeParse(casesResult);
      const financialEntriesParsed = FinancialEntryListResponseSchema.safeParse(financialResult);
      const officeMembersParsed = OfficeMembersResponseSchema.safeParse(officeMembersResult);
      if (!isList<ClientItem>(clientsResult) || !isList<MatterItem>(mattersResult) || !courtCasesParsed.success || !isList<TaskItem>(tasksResult) || !isList<AppointmentItem>(appointmentsResult) || !financialEntriesParsed.success || !officeMembersParsed.success) {
        throw new Error("Não foi possível ler os dados do escritório. Tente novamente.");
      }
      const taskItems = TaskRecordSchema.array().max(100).parse(tasksResult.items);
      const appointmentItems = AppointmentSchema.array().max(100).parse(appointmentsResult.items);
      setClients(clientsResult.items); setMatters(mattersResult.items);
      if (courtCaseRequestId === courtCaseListRequestId.current && requestedCourtCaseScope === courtCaseScopeRef.current) {
        setCourtCases(courtCasesParsed.data.items); setCourtCasesNextCursor(courtCasesParsed.data.nextCursor);
      }
      setTasks(taskItems); setAppointments(appointmentItems);
      setOfficeMembers(officeMembersParsed.data.items);
      if (financialEntryRequestId === financialEntryListRequestId.current) {
        setFinancialEntries(financialEntriesParsed.data.items);
        setFinancialEntriesNextCursor(financialEntriesParsed.data.nextCursor ?? null);
        setFinancialEntriesIssue(null);
      }
      setSessionInfo(info);
      loadedSessionId.current = session.session.id;
      setLoadedSessionKey(session.session.id);
      setLoading(false);
      const guidedTourResult = await guidedTourPromise;
      if (!current()) return;
      let progress = guidedTourResult?.success ? guidedTourResult.data : null;
      if (progress?.status === "not_started") {
        const start = GuidedTourProgressUpdateSchema.parse({ status: "in_progress", stepIndex: 0, expectedUpdatedAt: null });
        try {
          const started = GuidedTourProgressSchema.safeParse(await requestJson<unknown>("/api/onboarding/office-tour-v1", {
            method: "PUT", headers: { "Content-Type": "application/json", ...cookieHeaders }, body: JSON.stringify(start),
          }));
          if (started.success) progress = started.data;
        } catch (error) {
          if (error instanceof WorkApiError && error.status === 409) {
            try {
              const latest = GuidedTourProgressSchema.safeParse(await requestJson<unknown>("/api/onboarding/office-tour-v1", { headers: cookieHeaders }));
              if (latest.success) progress = latest.data;
            } catch {
              // A progress race must not prevent the rest of the workspace from loading.
            }
          }
        }
      }
      if (!current()) return;
      setGuidedTour(progress);
      setGuidedTourReady(Boolean(progress));
      const guidedTourScreensResult = await guidedTourScreensPromise;
      if (!current()) return;
      setGuidedTourScreenIds(guidedTourScreensResult?.success ? guidedTourScreensResult.data.seenScreenIds : []);
      setGuidedTourScreenProgressReady(Boolean(guidedTourScreensResult?.success));
    } catch (error) {
      if (!current()) return;
      setIssue(error instanceof TypeError ? "Não foi possível conectar ao escritório. Confira a internet e tente novamente." : error instanceof Error ? error.message : "Não foi possível carregar os dados.");
    } finally { if (current()) setLoading(false); }
  }, [session]);

  useEffect(() => { void Promise.resolve().then(refresh); }, [refresh]);

  const captureMutationScope = useCallback((): MutationScope => {
    if (!sessionId || !sessionInfo || currentSessionId.current !== sessionId) {
      throw new Error("A sessão do escritório ainda está sendo confirmada. Tente novamente em instantes.");
    }
    return { sessionId, tenantId: sessionInfo.tenant.id };
  }, [sessionId, sessionInfo]);

  const isMutationScopeCurrent = useCallback((scope: MutationScope) =>
    currentSessionId.current === scope.sessionId && sessionId === scope.sessionId && sessionInfo?.tenant.id === scope.tenantId,
  [sessionId, sessionInfo]);

  const revalidateMutation = useCallback(async (path: string, scope: MutationScope) => {
    if (!isMutationScopeCurrent(scope)) return;
    const segments = path.split("?", 1)[0]!.split("/").filter(Boolean);
    const resource = segments[1];
    const itemId = segments[2];
    const headers = await authCookieHeaders(session);
    const checked = (value: unknown, tenantId: string) => {
      if (tenantId !== scope.tenantId || !isMutationScopeCurrent(scope)) throw new Error("A sessão mudou durante a atualização. Entre novamente para continuar.");
      return value;
    };

    try {
      if (resource === "court-cases" && itemId) {
        const item = CourtCaseSchema.parse(await requestJson<unknown>(`/api/court-cases/${encodeURIComponent(itemId)}`, { headers }));
        checked(item, item.tenantId);
        setCourtCases((current) => upsertRecent(current, item, "createdAt"));
        return;
      }
      if (resource === "legal-researches" && itemId) {
        const item = LegalResearchSchema.parse(await requestJson<unknown>(`/api/legal-researches/${encodeURIComponent(itemId)}`, { headers }));
        checked(item, item.tenantId);
        setLegalResearches((current) => upsertResearchPage(current, item, legalResearchesStatus));
        return;
      }
      if (resource === "social-drafts" && itemId) {
        const item = SocialContentDraftSchema.parse(await requestJson<unknown>(`/api/social-drafts/${encodeURIComponent(itemId)}`, { headers }));
        checked(item, item.tenantId);
        setSocialContentDrafts((current) => upsertRecent(current, item, "updatedAt"));
        return;
      }

      const collectionPath: Record<string, string> = {
        clients: "/api/clients", matters: "/api/matters", tasks: "/api/tasks",
        appointments: "/api/appointments", "financial-entries": "/api/financial-entries",
      };
      const listPath = resource ? collectionPath[resource] : undefined;
      if (!listPath) throw new Error("Não foi possível identificar a lista atualizada. Use Atualizar para conferir os dados.");
      const financialEntryRequestId = resource === "financial-entries" ? ++financialEntryListRequestId.current : null;
      if (financialEntryRequestId !== null) {
        setFinancialEntriesLoading(false);
        setFinancialEntriesLoadingMore(false);
      }
      const requestedPath = resource === "financial-entries"
        ? financialEntryListPath(financialEntryFilterRef.current)
        : listPath;
      const result = await requestJson<unknown>(requestedPath, { headers });
      if (!isList<unknown>(result)) throw new Error("A lista atualizada veio em formato inesperado. Use Atualizar para conferir os dados.");
      if (resource === "clients") {
        const items = ClientSchema.array().max(100).parse(result.items);
        if (items.some((item) => item.tenantId !== scope.tenantId) || !isMutationScopeCurrent(scope)) return;
        setClients((current) => mergeRecent(current, items, "updatedAt"));
      } else if (resource === "matters") {
        const items = MatterSchema.array().max(100).parse(result.items);
        if (items.some((item) => item.tenantId !== scope.tenantId) || !isMutationScopeCurrent(scope)) return;
        setMatters((current) => mergeRecent(current, items, "createdAt"));
      } else if (resource === "tasks") {
        const items = TaskRecordSchema.array().max(100).parse(result.items);
        if (items.some((item) => item.tenantId !== scope.tenantId) || !isMutationScopeCurrent(scope)) return;
        setTasks((current) => mergeRecent(current, items, "createdAt"));
      } else if (resource === "appointments") {
        const items = AppointmentSchema.array().max(100).parse(result.items);
        if (items.some((item) => item.tenantId !== scope.tenantId) || !isMutationScopeCurrent(scope)) return;
        setAppointments((current) => mergeRecent(current, items, "createdAt"));
      } else {
        const page = FinancialEntryListResponseSchema.parse(result);
        if (page.items.some((item) => item.tenantId !== scope.tenantId) || !isMutationScopeCurrent(scope)
          || financialEntryRequestId !== financialEntryListRequestId.current) return;
        setFinancialEntries(page.items);
        setFinancialEntriesNextCursor(page.nextCursor ?? null);
        setFinancialEntriesIssue(null);
        setFinancialRevision((value) => value + 1);
      }
    } catch (error) {
      if (isMutationScopeCurrent(scope)) {
        setIssue(error instanceof Error ? `A alteração foi detectada, mas a lista não pôde ser atualizada. ${error.message} Use Tentar novamente para conferir os dados.` : "A lista não pôde ser atualizada. Use Tentar novamente para conferir os dados.");
      }
      throw error;
    }
  }, [isMutationScopeCurrent, legalResearchesStatus, session]);

  const isMutationItemCurrent = useCallback((item: { tenantId: string }, scope: MutationScope) => {
    if (item.tenantId !== scope.tenantId) throw new Error("Os dados recebidos pertencem a outro escritório. A alteração não foi aplicada.");
    return isMutationScopeCurrent(scope);
  }, [isMutationScopeCurrent]);

  const loadFinancialEntries = useCallback(async (filter: FinancialEntryFilter = {}) => {
    const normalizedFilter = {
      ...(filter.entryId ? { entryId: filter.entryId } : {}),
      ...(filter.clientId ? { clientId: filter.clientId } : {}),
      ...(filter.caseId ? { caseId: filter.caseId } : {}),
    };
    financialEntryFilterRef.current = normalizedFilter;
    const requestId = ++financialEntryListRequestId.current;
    setFinancialEntries([]);
    setFinancialEntriesNextCursor(null);
    setFinancialEntriesIssue(null);
    setFinancialEntriesLoadingMore(false);
    setFinancialEntriesLoading(true);
    if (!session) {
      setFinancialEntriesLoading(false);
      return;
    }
    try {
      const scope = captureMutationScope();
      const parsed = FinancialEntryListResponseSchema.parse(await requestJson<unknown>(financialEntryListPath(normalizedFilter), {
        headers: await authCookieHeaders(session),
      }));
      if (parsed.items.some((item) => item.tenantId !== scope.tenantId)) throw new Error("Os dados recebidos pertencem a outro escritório.");
      if (requestId !== financialEntryListRequestId.current || !isMutationScopeCurrent(scope)) return;
      setFinancialEntries(parsed.items);
      setFinancialEntriesNextCursor(parsed.nextCursor ?? null);
    } catch (error) {
      if (requestId === financialEntryListRequestId.current) {
        setFinancialEntriesIssue(error instanceof Error ? error.message : "Não foi possível carregar os lançamentos financeiros.");
      }
    } finally {
      if (requestId === financialEntryListRequestId.current) setFinancialEntriesLoading(false);
    }
  }, [captureMutationScope, isMutationScopeCurrent, session]);

  const loadMoreFinancialEntries = useCallback(async () => {
    const cursor = financialEntriesNextCursor;
    if (!cursor || financialEntriesLoading || financialEntriesLoadingMore || !session) return;
    const requestId = financialEntryListRequestId.current;
    const filter = { ...financialEntryFilterRef.current };
    setFinancialEntriesLoadingMore(true);
    setFinancialEntriesIssue(null);
    try {
      const scope = captureMutationScope();
      const parsed = FinancialEntryListResponseSchema.parse(await requestJson<unknown>(financialEntryListPath(filter, cursor), {
        headers: await authCookieHeaders(session),
      }));
      if (parsed.items.some((item) => item.tenantId !== scope.tenantId)) throw new Error("Os dados recebidos pertencem a outro escritório.");
      if (requestId !== financialEntryListRequestId.current || !isMutationScopeCurrent(scope)) return;
      setFinancialEntries((current) => {
        const seen = new Set(current.map((item) => item.id));
        return [...current, ...parsed.items.filter((item) => !seen.has(item.id))];
      });
      setFinancialEntriesNextCursor(parsed.nextCursor ?? null);
    } catch (error) {
      if (requestId === financialEntryListRequestId.current) {
        setFinancialEntriesIssue(error instanceof Error ? error.message : "Não foi possível carregar mais lançamentos financeiros.");
      }
    } finally {
      if (requestId === financialEntryListRequestId.current) setFinancialEntriesLoadingMore(false);
    }
  }, [captureMutationScope, financialEntriesLoading, financialEntriesLoadingMore, financialEntriesNextCursor, isMutationScopeCurrent, session]);

  const loadMoreCourtCases = useCallback(async () => {
    if (!courtCasesNextCursor || courtCasesLoading) return;
    const requestId = courtCaseListRequestId.current;
    const requestedScope = courtCaseScopeRef.current;
    setCourtCasesLoading(true);
    setCourtCasesIssue(null);
    try {
      const parsed = CourtCaseListResponseSchema.parse(await requestJson<unknown>(
        `/api/court-cases?scope=${requestedScope}&cursor=${encodeURIComponent(courtCasesNextCursor)}`,
        { headers: await authCookieHeaders(session) },
      ));
      if (requestId !== courtCaseListRequestId.current || requestedScope !== courtCaseScopeRef.current) return;
      setCourtCases((current) => {
        const byId = new Map(current.map((item) => [item.id, item]));
        parsed.items.forEach((item) => byId.set(item.id, item));
        return [...byId.values()];
      });
      setCourtCasesNextCursor(parsed.nextCursor);
    } catch (error) {
      setCourtCasesIssue(error instanceof Error ? error.message : "Não foi possível carregar mais processos.");
    } finally {
      if (requestId === courtCaseListRequestId.current) setCourtCasesLoading(false);
    }
  }, [courtCaseListRequestId, courtCasesLoading, courtCasesNextCursor, session]);

  const setCourtCaseScope = useCallback(async (scope: CourtCaseScope) => {
    const parsedScope = CourtCaseScopeSchema.parse(scope);
    courtCaseScopeRef.current = parsedScope;
    setCourtCaseScopeState(parsedScope);
    const requestId = ++courtCaseListRequestId.current;
    setCourtCases([]); setCourtCasesNextCursor(null); setCourtCasesIssue(null);
    if (!session) return;
    setCourtCasesLoading(true);
    try {
      const parsed = CourtCaseListResponseSchema.parse(await requestJson<unknown>(
        `/api/court-cases?scope=${parsedScope}`,
        { headers: await authCookieHeaders(session) },
      ));
      if (requestId !== courtCaseListRequestId.current || parsedScope !== courtCaseScopeRef.current || currentSessionId.current !== session.session.id) return;
      setCourtCases(parsed.items); setCourtCasesNextCursor(parsed.nextCursor);
    } catch (error) {
      if (requestId === courtCaseListRequestId.current) setCourtCasesIssue(error instanceof Error ? error.message : "Não foi possível carregar esta visão de processos.");
    } finally {
      if (requestId === courtCaseListRequestId.current) setCourtCasesLoading(false);
    }
  }, [session]);

  const saveGuidedTourProgress = useCallback(async (status: "in_progress" | "skipped" | "completed", stepIndex: number) => {
    if (!guidedTourReady || !guidedTour) throw new Error("O progresso do tour ainda não foi carregado. Tente novamente.");
    const update = GuidedTourProgressUpdateSchema.parse({ status, stepIndex, expectedUpdatedAt: guidedTour.updatedAt });
    try {
      const result = await requestJson<unknown>("/api/onboarding/office-tour-v1", {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) },
        body: JSON.stringify(update),
      });
      const parsed = GuidedTourProgressSchema.safeParse(result);
      if (!parsed.success) throw new Error("O sistema não confirmou o progresso do tour. Tente novamente.");
      setGuidedTour(parsed.data);
      return parsed.data;
    } catch (error) {
      if (error instanceof WorkApiError && error.status === 409) {
        try {
          const current = GuidedTourProgressSchema.parse(await requestJson<unknown>("/api/onboarding/office-tour-v1", {
            headers: await authCookieHeaders(session),
          }));
          setGuidedTour(current);
          throw new Error("O tour foi atualizado em outra sessão. O progresso atual foi carregado; confira a etapa antes de continuar.");
        } catch (refreshError) {
          if (refreshError instanceof Error && refreshError.message.startsWith("O tour foi atualizado")) throw refreshError;
        }
      }
      throw error;
    }
  }, [guidedTour, guidedTourReady, session]);

  const replayGuidedTour = useCallback(async () => {
    if (!guidedTourReady || !guidedTour) throw new Error("Não foi possível carregar o tour. Confira a conexão e tente novamente.");
    return saveGuidedTourProgress("in_progress", guidedTour.status === "in_progress" ? guidedTour.stepIndex : 0);
  }, [guidedTour, guidedTourReady, saveGuidedTourProgress]);

  const markGuidedTourScreenSeen = useCallback(async (screenId: GuidedTourScreenId) => {
    if (!guidedTourReady || !guidedTour) throw new Error("Não foi possível carregar o progresso da ajuda. Tente novamente.");
    const update = GuidedTourScreenSeenUpdateSchema.parse({ screenId });
    const result = await requestJson<unknown>("/api/onboarding/office-screens-v1", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) },
      body: JSON.stringify(update),
    });
    const parsed = GuidedTourScreenProgressSchema.safeParse(result);
    if (!parsed.success) throw new Error("O sistema não confirmou que esta orientação foi vista. Tente novamente.");
    setGuidedTourScreenIds(parsed.data.seenScreenIds);
  }, [guidedTour, guidedTourReady, session]);

  const post = useCallback(async <T,>(path: string, body: unknown, signal?: AbortSignal): Promise<T> => {
    const result = await requestJson<{ item: T }>(path, {
      method: "POST", headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) }, body: JSON.stringify(body), signal,
    });
    if (!result || !("item" in result)) throw new Error("O sistema não confirmou o registro. Atualize a lista para conferir.");
    return result.item;
  }, [session]);

  const googleCalendarRequest = useCallback(async <T,>(action?: "connect" | "disconnect" | "events", body?: unknown) => {
    const headers = await authCookieHeaders(session);
    return requestJson<T>("/api/google-calendar" + (action ? "/" + action : ""), action
      ? { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) }
      : { headers });
  }, [session]);

  const searchOffice = useCallback(async (input: z.infer<typeof WorkspaceSearchSchema>, signal: AbortSignal) => {
    const scope = captureMutationScope();
    const result = WorkspaceSearchPageSchema.parse(await post("/api/workspace-search", WorkspaceSearchSchema.parse(input), signal));
    if (!isMutationScopeCurrent(scope)) throw new Error("A sessão mudou.");
    return result;
  }, [captureMutationScope, isMutationScopeCurrent, post]);

  const loadClientOverview = useCallback(async (clientId: string) => {
    const scope = captureMutationScope();
    const response = await requestJson<{ item: unknown }>(`/api/clients/${encodeURIComponent(clientId)}/overview`, {
      headers: await authCookieHeaders(session),
    });
    const item = ClientOverviewSchema.parse(response.item);
    if (item.client.id !== clientId || !isMutationItemCurrent(item.client, scope)) throw new Error("Cliente indisponível.");
    setClients(current => current.some(client => client.id === clientId && client.updatedAt >= item.client.updatedAt)
      ? current : upsertRecent(current, item.client, "updatedAt"));
    return item;
  }, [captureMutationScope, isMutationItemCurrent, session]);

  const loadClientOverviewPage = useCallback(async (clientId: string, section: ClientOverviewSection, offset: number) => {
    const scope = captureMutationScope();
    const query = new URLSearchParams({ section, offset: String(offset) });
    const response = await requestJson<{ item: unknown }>(`/api/clients/${encodeURIComponent(clientId)}/overview?${query}`, {
      headers: await authCookieHeaders(session),
    });
    if (!isMutationScopeCurrent(scope)) throw new Error("A sessão mudou.");
    return ClientOverviewGroupSchema.parse(response.item);
  }, [captureMutationScope, isMutationScopeCurrent, session]);

  const fetchRecord = useCallback(async (type: "client" | "matter", id: string) => {
    const scope = captureMutationScope();
    const result = await requestJson<{ item: unknown }>(`/api/workspace-record/${type}/${encodeURIComponent(id)}`,
      { headers: await authCookieHeaders(session) });
    if (type === "client") {
      const item = ClientSchema.parse(result.item);
      if (item.id !== id || !isMutationItemCurrent(item, scope)) throw new Error("Cliente indisponível.");
      setClients(current => upsertRecent(current, item, "updatedAt"));
      return item.status;
    }
    const item = MatterSchema.parse(result.item);
    if (item.id !== id || !isMutationItemCurrent(item, scope)) throw new Error("Assunto indisponível.");
    setMatters(current => upsertRecent(current, item, "createdAt"));
    return item.status;
  }, [captureMutationScope, isMutationItemCurrent, session]);

  const readAgenda = useCallback(async (input: z.infer<typeof AgendaWindowRequestSchema>, signal?: AbortSignal) => {
    const scope = captureMutationScope();
    const data = AgendaWindowSchema.parse(await post("/api/agenda-window", AgendaWindowRequestSchema.parse(input), signal));
    if (!isMutationScopeCurrent(scope) || [...data.tasks, ...data.appointments].some(item => item.tenantId !== scope.tenantId)) {
      throw new Error("A sessão mudou. Atualize a agenda.");
    }
    return data;
  }, [captureMutationScope, isMutationScopeCurrent, post]);

  const patchItem = useCallback(async <T,>(path: string, body: unknown): Promise<T> => {
    const scope = captureMutationScope();
    try {
      const result = await requestJson<{ item: T }>(path, {
        method: "PATCH", headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) }, body: JSON.stringify(body),
      });
      if (!result || !("item" in result)) throw new Error("O sistema não confirmou a edição. Atualize a lista para conferir.");
      return result.item;
    } catch (error) {
      if (error instanceof WorkApiError && error.status === 409) {
        if (!error.message.includes("já tem histórico de consulta ao DJEN")) {
          try { await revalidateMutation(path, scope); }
          catch { throw new WorkApiError(409, "Esse registro mudou em outra tela. Não foi possível atualizar a lista; confira o aviso de conexão e tente novamente."); }
        }
        throw new WorkApiError(409, "Esse registro mudou em outra tela. A lista correspondente foi atualizada; confira o estado antes de tentar novamente.");
      }
      throw error;
    }
  }, [captureMutationScope, revalidateMutation, session]);

  const postVersionedAction = useCallback(async (path: string, body: Record<string, string>) => {
    const scope = captureMutationScope();
    try {
      return await requestJson<{ status: string; updatedAt: string }>(path, { method: "POST", headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) }, body: JSON.stringify(body) });
    } catch (error) {
      if (error instanceof WorkApiError && error.status === 409) {
        try { await revalidateMutation(path, scope); }
        catch { throw new WorkApiError(409, "Esse registro mudou em outra tela. Não foi possível atualizar a lista; confira o aviso de conexão e tente novamente."); }
        throw new WorkApiError(409, "Esse registro mudou em outra tela. A lista correspondente foi atualizada; confira o estado antes de tentar novamente.");
      }
      throw error;
    }
  }, [captureMutationScope, revalidateMutation, session]);

  const createMatter = useCallback(async (title: string, clientId: string | null) => {
    const scope = captureMutationScope();
    const item = MatterSchema.parse(await post<unknown>("/api/matters", { title: title.trim(), clientId }));
    if (!isMutationItemCurrent(item, scope)) return;
    setMatters((current) => upsertRecent(current, item, "createdAt"));
  }, [captureMutationScope, isMutationItemCurrent, post]);
  const updateMatter = useCallback(async (id: string, title: string, clientId: string | null, expectedUpdatedAt: string) => {
    const current = matters.find((item) => item.id === id);
    if (!current || current.status === "archived") throw new Error("O assunto não está mais ativo. Atualize e tente novamente.");
    const scope = captureMutationScope();
    const item = MatterSchema.parse(await patchItem<unknown>(`/api/matters/${encodeURIComponent(id)}`, { title: title.trim(), clientId, expectedUpdatedAt }));
    if (!isMutationItemCurrent(item, scope)) return;
    setMatters((items) => upsertRecent(items, item, "createdAt"));
  }, [captureMutationScope, isMutationItemCurrent, matters, patchItem]);
  const setMatterStatus = useCallback(async (id: string, status: "active" | "archived", expectedUpdatedAt: string) => {
    const current = matters.find((item) => item.id === id);
    if (!current || current.updatedAt !== expectedUpdatedAt) throw new Error("O assunto mudou. Atualize a lista antes de alterar o status.");
    const scope = captureMutationScope();
    const result = await postVersionedAction(`/api/matters/${encodeURIComponent(id)}/status`, { status, expectedUpdatedAt });
    if (result.status !== status || !isMutationScopeCurrent(scope)) throw new Error("O sistema não confirmou a mudança de status do assunto.");
    setMatters((items) => patchRecordStatus(items, id, status, result.updatedAt, "createdAt"));
  }, [captureMutationScope, isMutationScopeCurrent, matters, postVersionedAction]);
  const createClient = useCallback(async (input: Pick<ClientItem, "displayName" | "email" | "phone">) => {
    const scope = captureMutationScope();
    const item = ClientSchema.parse(await post<unknown>("/api/clients", { ...input, displayName: input.displayName.trim(), email: input.email?.trim() || null, phone: input.phone?.trim() || null }));
    if (!isMutationItemCurrent(item, scope)) return null;
    setClients((current) => upsertRecent(current, item, "updatedAt"));
    return item;
  }, [captureMutationScope, isMutationItemCurrent, post]);
  const updateClient = useCallback(async (id: string, input: Pick<ClientItem, "displayName" | "email" | "phone">, expectedUpdatedAt: string) => {
    const current = clients.find((item) => item.id === id);
    if (!current || current.status !== "active") throw new Error("O cliente não está mais ativo. Atualize e tente novamente.");
    const scope = captureMutationScope();
    const item = ClientSchema.parse(await patchItem<unknown>(`/api/clients/${encodeURIComponent(id)}`, { ...input, displayName: input.displayName.trim(), email: input.email?.trim() || null, phone: input.phone?.trim() || null, expectedUpdatedAt }));
    if (!isMutationItemCurrent(item, scope)) return;
    setClients((items) => upsertRecent(items, item, "updatedAt"));
    setMatters((items) => items.map((matter) => matter.client?.id === item.id
      ? { ...matter, client: { id: item.id, displayName: item.displayName, status: item.status } }
      : matter));
  }, [captureMutationScope, clients, isMutationItemCurrent, patchItem]);
  const setClientStatus = useCallback(async (id: string, status: "active" | "archived", expectedUpdatedAt: string) => {
    const current = clients.find((item) => item.id === id);
    if (!current || current.updatedAt !== expectedUpdatedAt) throw new Error("O cliente mudou. Atualize a lista antes de alterar o status.");
    const scope = captureMutationScope();
    const result = await postVersionedAction(`/api/clients/${encodeURIComponent(id)}/status`, { status, expectedUpdatedAt });
    if (result.status !== status || !isMutationScopeCurrent(scope)) throw new Error("O sistema não confirmou a mudança de status do cliente.");
    setClients((items) => patchRecordStatus(items, id, status, result.updatedAt, "updatedAt"));
    setMatters((items) => items.map((matter) => matter.client?.id === id && matter.client.status !== status
      ? { ...matter, client: { ...matter.client, status } }
      : matter));
  }, [captureMutationScope, clients, isMutationScopeCurrent, postVersionedAction]);
  const createCourtCase = useCallback(async (input: Pick<CourtCaseItem, "matterId" | "clientId" | "courtName" | "jurisdiction" | "caseNumber" | "label"> & { assignment?: Pick<CourtCaseAssignmentsUpdate, "leadUserId" | "collaboratorUserIds"> }) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const result = await post<unknown>("/api/court-cases", {
        ...input, courtName: input.courtName.trim(), jurisdiction: input.jurisdiction?.trim() || null,
        caseNumber: input.caseNumber?.trim() || null, label: input.label?.trim() || null,
      }, controller.signal);
      const parsed = CourtCaseSchema.safeParse(result);
      if (!parsed.success || parsed.data.tenantId !== sessionInfo?.tenant.id || sessionId !== currentSessionId.current) {
        throw new Error("Não foi possível confirmar o cadastro. Confira a lista de processos antes de tentar novamente.");
      }
      const created = parsed.data;
      setCourtCases((current) => {
        const belongsToScope = courtCaseScopeRef.current === "all"
          || (courtCaseScopeRef.current === "mine" ? created.myAssignmentRole === "lead" : created.myAssignmentRole !== null);
        if (!belongsToScope) return current.filter((item) => item.id !== created.id);
        const items = current.filter((item) => item.id !== created.id);
        const index = items.findIndex((item) => item.createdAt < created.createdAt
          || (item.createdAt === created.createdAt && item.id < created.id));
        items.splice(index === -1 ? items.length : index, 0, created);
        return items;
      });
    } catch (error) {
      if (controller.signal.aborted || error instanceof TypeError) {
        throw new Error("O sistema não confirmou o cadastro. Confira a lista de processos antes de tentar novamente.");
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }, [post, sessionId, sessionInfo]);
  const loadCourtCaseAssignments = useCallback(async (caseId: string) => {
    const result = CourtCaseAssignmentSchema.parse(await requestJson<unknown>(`/api/court-cases/${encodeURIComponent(caseId)}/assignments`, {
      headers: await authCookieHeaders(session),
    }));
    if (result.caseId !== caseId || currentSessionId.current !== sessionId) throw new Error("A sessão mudou durante a leitura das atribuições. Atualize a ficha antes de continuar.");
    return result;
  }, [session, sessionId]);
  const saveCourtCaseAssignments = useCallback(async (
    caseId: string,
    input: Pick<CourtCaseAssignmentsUpdate, "leadUserId" | "collaboratorUserIds">,
    expectedUpdatedAt: string,
  ) => {
    const scope = captureMutationScope();
    const parsedInput = CourtCaseAssignmentsUpdateSchema.parse({ ...input, expectedUpdatedAt });
    const result = CourtCaseAssignmentSchema.parse(await requestJson<unknown>(`/api/court-cases/${encodeURIComponent(caseId)}/assignments`, {
      method: "PUT", headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) }, body: JSON.stringify(parsedInput),
    }));
    if (result.caseId !== caseId || !isMutationScopeCurrent(scope)) throw new Error("A sessão mudou durante a gravação. Atualize a ficha antes de continuar.");
    const selfUserId = typeof sessionInfo?.user.id === "string" ? sessionInfo.user.id : null;
    const myAssignmentRole = result.leadUserId === selfUserId ? "lead"
      : result.collaborators.some((member) => member.userId === selfUserId) ? "collaborator" : null;
    setCourtCases((items) => items.map((item) => item.id === caseId ? {
      ...item, updatedAt: result.updatedAt, myAssignmentRole, leadDisplayName: result.leadDisplayName,
      collaboratorCount: result.collaborators.length,
    } : item));
    return result;
  }, [captureMutationScope, isMutationScopeCurrent, session, sessionInfo]);
  const updateCourtCase = useCallback(async (id: string, input: Pick<CourtCaseItem, "matterId" | "clientId" | "courtName" | "jurisdiction" | "caseNumber" | "label">, expectedUpdatedAt: string) => {
    const current = courtCases.find((item) => item.id === id);
    if (!current || current.status === "archived") throw new Error("O processo não está mais ativo. Atualize e tente novamente.");
    const scope = captureMutationScope();
    const item = CourtCaseSchema.parse(await patchItem<unknown>(`/api/court-cases/${encodeURIComponent(id)}`, {
      ...input, courtName: input.courtName.trim(), jurisdiction: input.jurisdiction?.trim() || null,
      caseNumber: input.caseNumber?.trim() || null, label: input.label?.trim() || null,
      expectedUpdatedAt,
    }));
    if (!isMutationItemCurrent(item, scope)) return;
    setCourtCases((items) => upsertRecent(items, item, "createdAt"));
  }, [captureMutationScope, courtCases, isMutationItemCurrent, patchItem]);
  const setCourtCaseStatus = useCallback(async (id: string, status: "active" | "archived", expectedUpdatedAt: string) => {
    const current = courtCases.find((item) => item.id === id);
    if (!current || current.updatedAt !== expectedUpdatedAt) throw new Error("O processo mudou. Atualize a lista antes de alterar o status.");
    const scope = captureMutationScope();
    const result = await postVersionedAction(`/api/court-cases/${encodeURIComponent(id)}/status`, { status, expectedUpdatedAt });
    if (result.status !== status || !isMutationScopeCurrent(scope)) throw new Error("O sistema não confirmou a mudança de status do processo.");
    setCourtCases((items) => patchRecordStatus(items, id, status, result.updatedAt, "createdAt"));
  }, [captureMutationScope, courtCases, isMutationScopeCurrent, postVersionedAction]);
  const createTask = useCallback(async (input: z.infer<typeof TaskCreateSchema>) => {
    const scope = captureMutationScope();
    const item = TaskRecordSchema.parse(await post<unknown>("/api/tasks", input));
    if (!isMutationItemCurrent(item, scope)) return;
    setTasks((items) => upsertRecent(items, item, "createdAt"));
    return { id: item.id };
  }, [captureMutationScope, isMutationItemCurrent, post]);
  const updateTask = useCallback(async (id: string, input: z.infer<typeof TaskUpdateSchema>) => {
    // A paged edit can originate outside the initial list. The API checks status and expectedUpdatedAt.
    const scope = captureMutationScope();
    const item = TaskRecordSchema.parse(await patchItem<unknown>(`/api/tasks/${encodeURIComponent(id)}`, input));
    if (!isMutationItemCurrent(item, scope)) return;
    setTasks((items) => upsertRecent(items, item, "createdAt"));
  }, [captureMutationScope, isMutationItemCurrent, patchItem]);
  const setTaskStatus = useCallback(async (id: string, status: "todo" | "in_progress" | "done", expectedUpdatedAt: string) => {
    const scope = captureMutationScope();
    const result = await postVersionedAction(`/api/tasks/${encodeURIComponent(id)}/status`, { status, expectedUpdatedAt });
    if (result.status !== status || !isMutationScopeCurrent(scope)) throw new Error("O sistema não confirmou a mudança de status da tarefa.");
    setTasks((items) => patchRecordStatus(items, id, status, result.updatedAt, "createdAt"));
  }, [captureMutationScope, isMutationScopeCurrent, postVersionedAction]);
  const createAppointment = useCallback(async (input: AppointmentInput) => {
    const scope = captureMutationScope();
    const item = AppointmentSchema.parse(await post<unknown>("/api/appointments", { ...input, title: input.title.trim() }));
    if (!isMutationItemCurrent(item, scope)) return;
    setAppointments((items) => upsertRecent(items, item, "createdAt"));
    return { id: item.id };
  }, [captureMutationScope, isMutationItemCurrent, post]);
  const updateAppointment = useCallback(async (id: string, input: AppointmentEdit, expectedUpdatedAt: string) => {
    const scope = captureMutationScope();
    const item = AppointmentSchema.parse(await patchItem<unknown>(`/api/appointments/${encodeURIComponent(id)}`, {
      ...input, expectedUpdatedAt,
    }));
    if (!isMutationItemCurrent(item, scope)) return;
    setAppointments((items) => upsertRecent(items, item, "createdAt"));
  }, [captureMutationScope, isMutationItemCurrent, patchItem]);
  const cancelAppointment = useCallback(async (id: string, expectedUpdatedAt: string) => {
    const scope = captureMutationScope();
    const result = await postVersionedAction(`/api/appointments/${encodeURIComponent(id)}/cancel`, { expectedUpdatedAt });
    if (result.status !== "cancelled" || !isMutationScopeCurrent(scope)) throw new Error("O sistema não confirmou o cancelamento do compromisso.");
    setAppointments((items) => patchRecordStatus(items, id, "cancelled", result.updatedAt, "createdAt"));
  }, [captureMutationScope, isMutationScopeCurrent, postVersionedAction]);
  const loadHonorariumPlans = useCallback(async (filter: { clientId?: string; caseId?: string } = {}) => {
    if (!sessionInfo || sessionInfo.tenant.role !== "owner") {
      setHonorariumPlans([]);
      if (sessionInfo) throw new WorkApiError(403, "Somente a pessoa responsável pelo escritório pode ver os honorários vinculados.");
      return [];
    }
    const scope = captureMutationScope();
    const query = new URLSearchParams();
    if (filter.clientId) query.set("clientId", filter.clientId);
    if (filter.caseId) query.set("caseId", filter.caseId);
    const queryString = query.toString();
    const response = HonorariumPlansResponseSchema.parse(await requestJson<unknown>(`/api/honorarium-plans${queryString ? `?${queryString}` : ""}`, {
      headers: await authCookieHeaders(session),
    }));
    if (!isMutationScopeCurrent(scope)) {
      throw new Error("A sessão mudou durante a leitura dos honorários. Atualize a tela antes de continuar.");
    }
    setHonorariumPlans(response.items);
    return response.items;
  }, [captureMutationScope, isMutationScopeCurrent, session, sessionInfo]);
  const createHonorariumPlan = useCallback(async (input: z.infer<typeof HonorariumPlanCreateSchema>) => {
    const scope = captureMutationScope();
    const parsedInput = HonorariumPlanCreateSchema.parse(input);
    const plan = HonorariumPlanSchema.parse(await post<unknown>("/api/honorarium-plans", parsedInput));
    if (!isMutationScopeCurrent(scope)) throw new Error("A sessão mudou durante a criação do plano. Atualize o Financeiro antes de continuar.");
    setHonorariumPlans((items) => [plan, ...items.filter((item) => item.id !== plan.id)]);
    const entries = plan.installments.map((installment) => FinancialEntrySchema.parse({
      id: installment.id,
      tenantId: scope.tenantId,
      matterId: null,
      caseId: plan.caseId,
      clientId: plan.clientId,
      planId: plan.id,
      installmentNo: installment.installmentNo,
      installmentCount: installment.installmentCount,
      ownerOnly: true,
      kind: "income",
      description: `${plan.description.slice(0, 136)} · Parcela ${installment.installmentNo}/${installment.installmentCount}`,
      amountCents: installment.amountCents,
      currency: "BRL",
      status: installment.status,
      dueOn: installment.dueOn,
      occurredAt: installment.occurredAt,
      timezone: installment.occurredAt ? "America/Sao_Paulo" : null,
      category: "Honorários",
      createdAt: plan.createdAt,
      updatedAt: installment.updatedAt,
    }));
    if (plan.downPayment) entries.push(FinancialEntrySchema.parse({
      id: plan.downPayment.id,
      tenantId: scope.tenantId,
      matterId: null,
      caseId: plan.caseId,
      clientId: plan.clientId,
      planId: plan.id,
      installmentNo: null,
      installmentCount: null,
      ownerOnly: true,
      kind: "income",
      description: `${plan.description.slice(0, 136)} · Entrada`,
      amountCents: plan.downPayment.amountCents,
      currency: "BRL",
      status: plan.downPayment.status,
      dueOn: plan.downPayment.dueOn,
      occurredAt: plan.downPayment.receivedOn ? `${plan.downPayment.receivedOn}T12:00:00.000Z` : null,
      timezone: plan.downPayment.receivedOn ? "America/Sao_Paulo" : null,
      category: "Honorários",
      createdAt: plan.createdAt,
      updatedAt: plan.downPayment.updatedAt,
    }));
    setFinancialRevision(value => value + 1);
    setFinancialEntries((items) => mergeRecent(items.filter((item) => !entries.some((entry) => entry.id === item.id)),
      entries.filter((entry) => matchesFinancialEntryFilter(entry, financialEntryFilterRef.current)), "createdAt"));
    return plan;
  }, [captureMutationScope, isMutationScopeCurrent, post]);
  const updateHonorariumInstallment = useCallback(async (
    entryId: string,
    input: Pick<z.infer<typeof HonorariumInstallmentUpdateSchema>, "dueOn">,
    expectedUpdatedAt: string,
  ) => {
    const scope = captureMutationScope();
    const plan = honorariumPlans.find((item) => item.installments.some((installment) => installment.id === entryId));
    if (!plan) throw new Error("Atualize o plano antes de editar esta parcela.");
    const body = HonorariumInstallmentUpdateSchema.parse({ ...input, expectedUpdatedAt });
    const response = await requestJson<{ item: unknown }>(`/api/honorarium-plans/${encodeURIComponent(plan.id)}/installments/${encodeURIComponent(entryId)}`, {
      method: "PATCH", headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) }, body: JSON.stringify(body),
    });
    const updatedPlan = HonorariumPlanSchema.parse(response.item);
    if (!isMutationScopeCurrent(scope)) throw new Error("A sessão mudou durante a edição. Atualize o plano antes de continuar.");
    setHonorariumPlans((items) => items.map((item) => item.id === updatedPlan.id ? updatedPlan : item));
    setFinancialRevision(value => value + 1);
    setFinancialEntries((items) => items.map((item) => item.id === entryId ? {
      ...item, dueOn: body.dueOn, updatedAt: updatedPlan.installments.find((installment) => installment.id === entryId)?.updatedAt ?? item.updatedAt,
    } : item));
    return updatedPlan;
  }, [captureMutationScope, honorariumPlans, isMutationScopeCurrent, session]);
  const updateHonorariumDownPayment = useCallback(async (
    planId: string,
    input: Pick<z.infer<typeof HonorariumPlanDownPaymentUpdateSchema>, "status" | "dueOn" | "receivedOn">,
    expectedUpdatedAt: string,
  ) => {
    const scope = captureMutationScope();
    const plan = honorariumPlans.find((item) => item.id === planId && item.downPayment);
    if (!plan?.downPayment) throw new Error("Atualize o plano antes de editar a entrada.");
    const body = HonorariumPlanDownPaymentUpdateSchema.parse({ ...input, expectedUpdatedAt });
    const response = await requestJson<{ item: unknown }>(`/api/honorarium-plans/${encodeURIComponent(plan.id)}/down-payment/${encodeURIComponent(plan.downPayment.id)}`, {
      method: "PATCH", headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) }, body: JSON.stringify(body),
    });
    const updatedPlan = HonorariumPlanSchema.parse(response.item);
    if (!isMutationScopeCurrent(scope)) throw new Error("A sessão mudou durante a edição da entrada. Atualize o plano antes de continuar.");
    setHonorariumPlans((items) => items.map((item) => item.id === updatedPlan.id ? updatedPlan : item));
    setFinancialRevision((value) => value + 1);
    const updatedDownPayment = updatedPlan.downPayment;
    if (updatedDownPayment) setFinancialEntries((items) => items.map((item) => item.id === updatedDownPayment.id ? {
      ...item,
      status: updatedDownPayment.status,
      dueOn: updatedDownPayment.dueOn,
      occurredAt: updatedDownPayment.receivedOn ? `${updatedDownPayment.receivedOn}T12:00:00.000Z` : null,
      timezone: updatedDownPayment.receivedOn ? "America/Sao_Paulo" : null,
      updatedAt: updatedDownPayment.updatedAt,
    } : item));
    return updatedPlan;
  }, [captureMutationScope, honorariumPlans, isMutationScopeCurrent, session]);
  const createFinancialEntry = useCallback(async (entry: Pick<FinancialItem, "description" | "amountCents" | "kind" | "dueOn" | "category"> & Partial<Pick<FinancialItem, "clientId" | "caseId" | "matterId">>) => {
    const scope = captureMutationScope();
    const item = FinancialEntrySchema.parse(await post<unknown>("/api/financial-entries", { ...entry, description: entry.description.trim() }));
    if (!isMutationItemCurrent(item, scope)) return;
    setFinancialRevision(value => value + 1);
    setFinancialEntries((items) => matchesFinancialEntryFilter(item, financialEntryFilterRef.current)
      ? upsertRecent(items, item, "createdAt") : items.filter((currentItem) => currentItem.id !== item.id));
  }, [captureMutationScope, isMutationItemCurrent, post]);
  const updateFinancialEntry = useCallback(async (id: string, entry: FinancialEntryUpdate, expectedUpdatedAt: string) => {
    const current = financialEntries.find((item) => item.id === id);
    if (!current || current.status !== "planned") throw new Error("O lançamento não está mais previsto. Atualize e tente novamente.");
    const scope = captureMutationScope();
    const item = FinancialEntrySchema.parse(await patchItem<unknown>(`/api/financial-entries/${encodeURIComponent(id)}`, {
      ...entry, description: entry.description.trim(), expectedUpdatedAt,
    }));
    if (!isMutationItemCurrent(item, scope)) return;
    setFinancialRevision(value => value + 1);
    setFinancialEntries((items) => matchesFinancialEntryFilter(item, financialEntryFilterRef.current)
      ? upsertRecent(items, item, "createdAt") : items.filter((currentItem) => currentItem.id !== item.id));
  }, [captureMutationScope, financialEntries, isMutationItemCurrent, patchItem]);
  const permanentlyDeleteRecord = useCallback(async (resource: DeletableResource, id: string, expectedUpdatedAt: string) => {
    const scope = captureMutationScope();
    const result = await requestJson<{ deletedId: string }>(`/api/${resource}/${encodeURIComponent(id)}`, {
      method: "DELETE", headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) },
      body: JSON.stringify({ expectedUpdatedAt }),
    });
    if (!isMutationScopeCurrent(scope) || result.deletedId !== id) throw new Error("Não foi possível confirmar a exclusão nesta sessão.");
    if (resource === "clients") setClients((items) => items.filter((item) => item.id !== id));
    if (resource === "court-cases") setCourtCases((items) => items.filter((item) => item.id !== id));
    if (resource === "financial-entries") {
      setFinancialEntries((items) => items.filter((item) => item.id !== id));
      setFinancialRevision((value) => value + 1);
    }
  }, [captureMutationScope, isMutationScopeCurrent, session]);
  const setFinancialStatus = useCallback(async (id: string, status: "planned" | "paid" | "cancelled", expectedUpdatedAt: string) => {
    const scope = captureMutationScope();
    const result = await postVersionedAction(`/api/financial-entries/${encodeURIComponent(id)}/status`, { status, expectedUpdatedAt });
    if (result.status !== status || !isMutationScopeCurrent(scope)) throw new Error("O sistema não confirmou a mudança do lançamento financeiro.");
    const paidAt = status === "paid" ? new Date().toISOString() : null;
    setFinancialRevision(value => value + 1);
    setFinancialEntries((items) => patchRecordStatus(items.map((item) => item.id === id ? {
      ...item, occurredAt: paidAt, timezone: paidAt ? "America/Sao_Paulo" : null,
    } : item), id, status, result.updatedAt, "createdAt"));
  }, [captureMutationScope, isMutationScopeCurrent, postVersionedAction]);
  const loadFinancialSummary = useCallback(async (filter: { clientId?: string; caseId?: string } = {}) => {
    if (!session || !sessionInfo) throw new Error("Entre no escritório para consultar os totais financeiros.");
    const scope = captureMutationScope();
    const query = new URLSearchParams();
    if (filter.clientId) query.set("clientId", filter.clientId);
    if (filter.caseId) query.set("caseId", filter.caseId);
    const queryString = query.toString();
    const result = FinancialSummarySchema.parse(await requestJson<unknown>(`/api/financial-summary${queryString ? `?${queryString}` : ""}`, {
      headers: await authCookieHeaders(session),
    }));
    if (!isMutationScopeCurrent(scope)) throw new Error("A sessão mudou durante a leitura dos totais financeiros. Atualize a tela.");
    return result;
  }, [captureMutationScope, isMutationScopeCurrent, session, sessionInfo]);
  const loadLegalResearches = useCallback(async (includeArchived = false) => {
    const scope = captureMutationScope();
    const requestId = ++legalResearchListRequestId.current;
    setLegalResearchesLoading(true);
    try {
      const status = includeArchived ? "archived" : "active";
      const parsed = LegalResearchListResponseSchema.parse(await requestJson<unknown>(`/api/legal-researches?status=${status}`, {
        headers: await authCookieHeaders(session),
      }));
      if (requestId !== legalResearchListRequestId.current || !isMutationScopeCurrent(scope)
        || parsed.items.some((item) => item.tenantId !== scope.tenantId)) return;
      setLegalResearches(parsed.items);
      setLegalResearchesNextCursor(parsed.nextCursor);
      setLegalResearchesStatus(status);
    } finally {
      if (requestId === legalResearchListRequestId.current) setLegalResearchesLoading(false);
    }
  }, [captureMutationScope, isMutationScopeCurrent, session]);
  const loadMoreLegalResearches = useCallback(async () => {
    if (!legalResearchesNextCursor || legalResearchesLoading) return;
    const scope = captureMutationScope();
    const requestId = legalResearchListRequestId.current;
    const status = legalResearchesStatus;
    setLegalResearchesLoading(true);
    try {
      const parsed = LegalResearchListResponseSchema.parse(await requestJson<unknown>(
        `/api/legal-researches?status=${status}&cursor=${encodeURIComponent(legalResearchesNextCursor)}`,
        { headers: await authCookieHeaders(session) },
      ));
      if (requestId !== legalResearchListRequestId.current || !isMutationScopeCurrent(scope)
        || legalResearchesStatus !== status || parsed.items.some((item) => item.tenantId !== scope.tenantId)) return;
      setLegalResearches((current) => {
        const byId = new Map(current.map((item) => [item.id, item]));
        parsed.items.forEach((item) => byId.set(item.id, item));
        return [...byId.values()];
      });
      setLegalResearchesNextCursor(parsed.nextCursor);
    } finally { if (requestId === legalResearchListRequestId.current) setLegalResearchesLoading(false); }
  }, [captureMutationScope, isMutationScopeCurrent, legalResearchesNextCursor, legalResearchesLoading, legalResearchesStatus, session]);
  const createLegalResearch = useCallback(async (input: Pick<LegalResearchItem, "query" | "courtId">) => {
    const scope = captureMutationScope();
    const item = LegalResearchSchema.parse(await post<unknown>("/api/legal-researches", { ...input, query: input.query.trim() }));
    if (!isMutationItemCurrent(item, scope)) return;
    setLegalResearches((items) => upsertResearchPage(items, item, legalResearchesStatus));
  }, [captureMutationScope, isMutationItemCurrent, legalResearchesStatus, post]);
  const updateLegalResearch = useCallback(async (id: string, input: Pick<LegalResearchItem, "query" | "courtId">, expectedUpdatedAt: string) => {
    const scope = captureMutationScope();
    const item = LegalResearchSchema.parse(await patchItem<unknown>(`/api/legal-researches/${encodeURIComponent(id)}`, { ...input, expectedUpdatedAt }));
    if (!isMutationItemCurrent(item, scope)) return;
    setLegalResearches((current) => upsertResearchPage(current, item, legalResearchesStatus));
  }, [captureMutationScope, isMutationItemCurrent, legalResearchesStatus, patchItem]);
  const setLegalResearchStatus = useCallback(async (id: string, status: "active" | "archived", expectedUpdatedAt: string) => {
    const scope = captureMutationScope();
    let result: LegalResearchItem;
    try {
      result = LegalResearchSchema.parse(await post<unknown>(`/api/legal-researches/${encodeURIComponent(id)}/status`, { status, expectedUpdatedAt }));
    } catch (error) {
      if (error instanceof WorkApiError && error.status === 409) {
        try { await revalidateMutation(`/api/legal-researches/${encodeURIComponent(id)}/status`, scope); }
        catch { throw new WorkApiError(409, "A pesquisa mudou em outra tela. Não foi possível atualizar a lista; tente novamente."); }
        throw new WorkApiError(409, "A pesquisa mudou em outra tela. A consulta atual foi atualizada; confira antes de tentar novamente.");
      }
      throw error;
    }
    const item = result;
    if ((item.archivedAt !== null) !== (status === "archived")) throw new Error("O sistema não confirmou a mudança da consulta salva.");
    if (!isMutationItemCurrent(item, scope)) return;
    if (status === "active" && legalResearchesStatus === "archived") {
      await loadLegalResearches(false);
    } else {
      setLegalResearches((current) => upsertResearchPage(current, item, legalResearchesStatus));
    }
  }, [captureMutationScope, isMutationItemCurrent, legalResearchesStatus, loadLegalResearches, post, revalidateMutation]);
  const loadSocialDrafts = useCallback(async () => {
    const scope = captureMutationScope();
    const page = SocialContentDraftsResponseSchema.parse(await requestJson<unknown>("/api/social-drafts", {
      headers: await authCookieHeaders(session),
    }));
    if (!isMutationScopeCurrent(scope) || page.items.some(item => item.tenantId !== scope.tenantId)) throw new Error("A sessão mudou.");
    setSocialContentDrafts(current => mergeRecent(current, page.items, "updatedAt"));
  }, [captureMutationScope, isMutationScopeCurrent, session]);

  const createSocialContentDraft = useCallback(async (input: Pick<SocialContentDraftItem, "platform" | "topic" | "content">) => {
    const scope = captureMutationScope();
    const parsed = SocialContentDraftSchema.pick({ platform: true, topic: true, content: true }).parse(input);
    const item = SocialContentDraftSchema.parse(await post<unknown>("/api/social-drafts", parsed));
    if (isMutationItemCurrent(item, scope)) setSocialContentDrafts((current) => upsertRecent(current, item, "updatedAt"));
    return item;
  }, [captureMutationScope, isMutationItemCurrent, post]);
  const updateSocialContentDraft = useCallback(async (id: string, input: Pick<SocialContentDraftItem, "platform" | "topic" | "content">, expectedUpdatedAt: string) => {
    const scope = captureMutationScope();
    const parsed = SocialContentDraftSchema.pick({ platform: true, topic: true, content: true }).parse(input);
    const item = SocialContentDraftSchema.parse(await patchItem<unknown>(`/api/social-drafts/${encodeURIComponent(id)}`, { ...parsed, expectedUpdatedAt }));
    if (isMutationItemCurrent(item, scope)) setSocialContentDrafts((current) => upsertRecent(current, item, "updatedAt"));
    return item;
  }, [captureMutationScope, isMutationItemCurrent, patchItem]);

  const loadIntegrationSettings = useCallback(async () => {
    const result = await requestJson<unknown>("/api/integrations", { headers: await authCookieHeaders(session) });
    return IntegrationSettingsSchema.parse(result);
  }, [session]);
  const loadCourtJobsOverview = useCallback(async () => {
    const result = await requestJson<unknown>("/api/court-jobs", { headers: await authCookieHeaders(session) });
    return CourtJobsOverviewSchema.parse(result);
  }, [session]);
  const loadMcpConnections = useCallback(async () => {
    return McpConnectionsResponseSchema.parse(await requestJson<unknown>("/api/mcp/connections", {
      headers: await authCookieHeaders(session),
    })).items;
  }, [session]);
  const revokeMcpConnection = useCallback(async (grantId: string) => {
    await requestJson(`/api/mcp/connections/${z.string().uuid().parse(grantId)}/revoke`, {
      method: "POST", headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) }, body: "{}",
    });
  }, [session]);
  const loadMcpPendingActions = useCallback(async () => {
    const result = McpPendingActionsResponseSchema.safeParse(await requestJson<unknown>("/api/mcp/pending-actions", {
      headers: await authCookieHeaders(session),
    }));
    if (!result.success) throw new WorkApiError(502, "A lista de confirmações do ChatGPT veio em formato inesperado.");
    return result.data.items;
  }, [session]);
  const decideMcpPendingAction = useCallback(async (proposalId: string, decision: "approve" | "deny" | "revoke") => {
    const safeId = z.string().uuid().parse(proposalId);
    const result = await requestJson<unknown>(`/api/mcp/pending-actions/${encodeURIComponent(safeId)}/${decision}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) },
      body: "{}",
    });
    const response = McpPendingActionDecisionResponseSchema.safeParse(result);
    const expectedStatus = decision === "approve" ? "approved" : decision === "revoke" ? "revoked" : "denied";
    if (!response.success || response.data.status !== expectedStatus) {
      throw new WorkApiError(502, "Não foi possível confirmar a decisão do app. Atualize a lista antes de continuar.");
    }
  }, [session]);
  const saveCourtPollingSettings = useCallback(async (settings: z.infer<typeof CourtPollingSettingsUpdateSchema>) => {
    const result = await requestJson<unknown>("/api/court-polling-settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) },
      body: JSON.stringify(CourtPollingSettingsUpdateSchema.parse(settings)),
    });
    return CourtPollingSettingsSchema.parse(result);
  }, [session]);
  const loadMicrosoftDriveFiles = useCallback(async (parentId: string | null = null, pageToken: string | null = null) => {
    const params = new URLSearchParams();
    if (parentId) params.set("parentId", parentId);
    if (pageToken) params.set("pageToken", pageToken);
    const suffix = params.size ? `?${params.toString()}` : "";
    const result = await requestJson<unknown>(`/api/integrations/microsoft-graph/files${suffix}`, {
      headers: await authCookieHeaders(session),
    });
    return CloudDriveFilesResponseSchema.parse(result);
  }, [session]);
  const loadGooglePickerSession = useCallback(async () => {
    const result = await requestJson<unknown>("/api/integrations/google-drive/picker-session", {
      headers: await authCookieHeaders(session),
    });
    return GooglePickerSessionSchema.parse(result);
  }, [session]);
  const importCloudDriveFile = useCallback(async (provider: IntegrationProvider, fileId: string, link: DocumentLink, displayName?: string) => {
    const scope = captureMutationScope();
    const providerPath = provider === "google_drive" ? "google-drive" : "microsoft-graph";
    const result = await requestJson<{ item: unknown }>(`/api/integrations/${providerPath}/import`, {
      method: "POST", headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) },
      body: JSON.stringify({ fileId, caseId: link.caseId, clientId: link.clientId, matterId: link.matterId, displayName: displayName?.trim() || undefined }),
    });
    const item = DocumentFileSchema.parse(result.item);
    if (!isMutationItemCurrent(item, scope)) throw new Error("A sessão mudou. Confira o documento no escritório de origem.");
    return item;
  }, [captureMutationScope, isMutationItemCurrent, session]);

  const saveIntegrationSettings = useCallback(async (input: IntegrationSettingsUpdate) => {
    const providerPath = input.provider === "google_drive" ? "google-drive" : "microsoft-graph";
    const result = await requestJson<{ item: unknown }>(`/api/integrations/${providerPath}`, {
      method: "PATCH", headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) }, body: JSON.stringify(input),
    });
    return IntegrationProviderSettingsSchema.parse(result.item);
  }, [session]);
  const clearIntegrationSettings = useCallback(async (provider: IntegrationProvider) => {
    const providerPath = provider === "google_drive" ? "google-drive" : "microsoft-graph";
    const result = await requestJson<{ item: unknown }>(`/api/integrations/${providerPath}/clear`, {
      method: "POST", headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) }, body: "{}",
    });
    IntegrationProviderSettingsSchema.parse(result.item);
  }, [session]);
  const startIntegrationConnection = useCallback(async (provider: IntegrationProvider) => {
    const providerPath = provider === "google_drive" ? "google-drive" : "microsoft-graph";
    const result = await requestJson<unknown>(`/api/integrations/${providerPath}/connect`, {
      method: "POST", headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) },
      body: JSON.stringify({ platform: Platform.OS === "web" ? "web" : "native" }),
    });
    return IntegrationAuthorizationResponseSchema.parse(result).authorizationUrl;
  }, [session]);
  const disconnectIntegration = useCallback(async (provider: IntegrationProvider) => {
    const providerPath = provider === "google_drive" ? "google-drive" : "microsoft-graph";
    return requestJson<{ disconnected: boolean; providerRevocation: "confirmed" | "not_confirmed" | "not_supported" }>(`/api/integrations/${providerPath}/disconnect`, {
      method: "POST", headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) }, body: "{}",
    });
  }, [session]);

  const saveProfessionalOab = useCallback(async (professionalOab: ProfessionalOab | null) => {
    const scope = captureMutationScope();
    const saved = ProfessionalOabPreferenceSchema.parse(await requestJson<unknown>("/api/profile/professional-oab", {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) },
      body: JSON.stringify({ professionalOab }),
    }));
    if (isMutationScopeCurrent(scope)) {
      setSessionInfo((current) => current ? { ...current, professionalOab: saved.professionalOab } : current);
    }
  }, [captureMutationScope, isMutationScopeCurrent, session]);

  const loadCourtPublications = useCallback(async (caseId: string, cursor?: string, originTaskId?: string, pendingOnly = false) => {
    const query = new URLSearchParams({ order: "event", details: "1" });
    if (originTaskId) query.set("task", originTaskId);
    if (pendingOnly) query.set("pending", "1");
    if (cursor) query.set("cursor", cursor);
    const result = await requestJson<unknown>(`/api/court-cases/${encodeURIComponent(caseId)}/publications?${query}`, {
      headers: await authCookieHeaders(session),
    });
    return CourtPublicationsResponseSchema.parse(result);
  }, [session]);
  const loadCourtMovements = useCallback(async (caseId: string) => {
    const result = await requestJson<unknown>(`/api/court-cases/${encodeURIComponent(caseId)}/movements`, {
      headers: await authCookieHeaders(session),
    });
    return CourtMovementsResponseSchema.parse(result);
  }, [session]);
  const syncCourtMovements = useCallback(async (caseId: string) => {
    const result = await requestJson<unknown>(`/api/court-cases/${encodeURIComponent(caseId)}/movements`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) },
      body: "{}",
    });
    return CourtMovementsResponseSchema.parse(result);
  }, [session]);
  const loadCourtCase = useCallback(async (id: string) => {
    const scope = captureMutationScope();
    const result = await requestJson<unknown>(`/api/court-cases/${encodeURIComponent(id)}`, {
      headers: await authCookieHeaders(session),
    });
    const record = CourtCaseSchema.parse(result);
    if (record.id !== id || !isMutationItemCurrent(record, scope)) throw new Error("Processo indisponível.");
    return record;
  }, [captureMutationScope, isMutationItemCurrent, session]);
  const lookupDjenRecipients = useCallback(async (caseNumber: string, page: number) => {
    const response = await requestJson<unknown>("/api/court-cases/djen-recipients", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) },
      body: JSON.stringify({ caseNumber, page }),
    });
    return DjenRecipientLookupResponseSchema.parse(response);
  }, [session]);
  const discoverCourtCases = useCallback(async (query: z.infer<typeof DjenDiscoveryRequestSchema>) => {
    const result = await requestJson<unknown>("/api/court-cases/discover-djen", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) },
      body: JSON.stringify(query),
    });
    return DjenDiscoveryResponseSchema.parse(result);
  }, [session]);
  const loadCourtCaseDiscoveries = useCallback(async () => {
    const result = await requestJson<unknown>("/api/court-case-discoveries", { headers: await authCookieHeaders(session) });
    return CourtCaseDiscoveryListResponseSchema.parse(result).items;
  }, [session]);
  const resolveCourtCaseDiscovery = useCallback(async (id: string, input: CourtCaseDiscoveryResolution) => {
    const scope = captureMutationScope();
    const response = await requestJson<unknown>(`/api/court-case-discoveries/${encodeURIComponent(id)}/resolve`, {
      method: "POST", headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) }, body: JSON.stringify(input),
    });
    const result = CourtCaseDiscoveryResolveResponseSchema.parse(response);
    if (result.courtCase.tenantId !== scope.tenantId || !isMutationScopeCurrent(scope)) {
      throw new Error("A resposta chegou após a sessão mudar. Confira os processos do escritório antes de continuar.");
    }
    setCourtCases((items) => upsertRecent(items, result.courtCase, "createdAt"));
    if (result.client) setClients((items) => upsertRecent(items, result.client!, "updatedAt"));
    if (result.matter) setMatters((items) => upsertRecent(items, result.matter!, "createdAt"));
    return result;
  }, [captureMutationScope, isMutationScopeCurrent, session]);
  const dismissCourtCaseDiscovery = useCallback(async (id: string, expectedUpdatedAt: string) => {
    const body = CourtCaseDiscoveryDismissSchema.parse({ expectedUpdatedAt });
    const result = await requestJson<unknown>(`/api/court-case-discoveries/${encodeURIComponent(id)}/dismiss`, {
      method: "POST", headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) }, body: JSON.stringify(body),
    });
    const parsed = CourtCaseDiscoveryDismissResponseSchema.safeParse(result);
    if (!parsed.success || parsed.data.item.status !== "dismissed") throw new Error("O sistema não confirmou a retirada deste resultado da fila.");
  }, [session]);
  const syncCourtPublications = useCallback(async (caseId: string) => {
    const result = await requestJson<unknown>(`/api/court-cases/${encodeURIComponent(caseId)}/publications/sync?order=event&details=1`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) },
      body: "{}",
    });
    return CourtPublicationsResponseSchema.parse(result);
  }, [session]);
  const saveCourtPublicationDeadline = useCallback(async (
    caseId: string, hash: string, input: z.infer<typeof CourtPublicationDeadlineSaveSchema>,
  ) => {
    const response = await requestJson<{ deadline: unknown; task: unknown }>(
      `/api/court-cases/${encodeURIComponent(caseId)}/publications/${encodeURIComponent(hash)}/deadline`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) },
        body: JSON.stringify(input),
      });
    const deadline = CourtPublicationDeadlineSchema.parse(response.deadline);
    const task = TaskRecordSchema.parse(response.task);
    setTasks((current) => [task, ...current.filter((item) => item.id !== task.id)]);
    return deadline;
  }, [session]);
  const setCourtPublicationReview = useCallback(async (
    caseId: string,
    sourceHash: string,
    status: "pending" | "reviewed",
    expectedUpdatedAt: string | null,
  ) => {
    const result = await requestJson<unknown>(`/api/court-cases/${encodeURIComponent(caseId)}/publications/${encodeURIComponent(sourceHash)}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) },
      body: JSON.stringify({ status, expectedUpdatedAt }),
    });
    return CourtPublicationReviewStateSchema.parse(result);
  }, [session]);
  const loadCourtCaseNotes = useCallback(async (caseId: string) => {
    const result = await requestJson<unknown>(`/api/court-cases/${encodeURIComponent(caseId)}/notes`, {
      headers: await authCookieHeaders(session),
    });
    return CourtCaseNotesResponseSchema.parse(result);
  }, [session]);
  const createCourtCaseNote = useCallback(async (caseId: string, body: string) => {
    const item = await post<unknown>(`/api/court-cases/${encodeURIComponent(caseId)}/notes`, { body: body.trim() });
    return CourtCaseNoteSchema.parse(item);
  }, [post]);

  const loadDocuments = useCallback(async (includeArchived = false, cursor?: string, filter?: DocumentFilter) => {
    const scope = captureMutationScope();
    const query = new URLSearchParams();
    if (includeArchived) query.set("includeArchived", "true");
    if (filter) query.set(filter.field, filter.id);
    if (cursor) query.set("cursor", cursor);
    const result = await requestJson<unknown>(`/api/documents${query.toString() ? "?" + query.toString() : ""}`, {
      headers: await authCookieHeaders(session),
    });
    const page = DocumentsResponseSchema.parse(result);
    if (!isMutationScopeCurrent(scope) || page.items.some(item => item.tenantId !== scope.tenantId)) throw new Error("A sessão mudou.");
    return page;
  }, [captureMutationScope, isMutationScopeCurrent, session]);

  const loadDocumentSigningRecords = useCallback(async (documentId: string) => {
    const result = await requestJson<unknown>(`/api/documents/${encodeURIComponent(documentId)}/signatures`, {
      headers: await authCookieHeaders(session),
    });
    return DocumentSigningReceiptsResponseSchema.parse(result);
  }, [session]);

  const createDocumentSigningRecord = useCallback(async (documentId: string, confirmName: string) => {
    const input = DocumentSigningCreateSchema.parse({ consentAccepted: true, consentVersion: DocumentConsentVersion, confirmName });
    const result = await requestJson<unknown>(`/api/documents/${encodeURIComponent(documentId)}/signatures`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) },
      body: JSON.stringify(input),
    });
    const response = result as { item?: unknown };
    return DocumentSigningReceiptSchema.parse(response?.item);
  }, [session]);

  const uploadDocument = useCallback(async (asset: PickedDocument, displayName: string, link: DocumentLink) => {
    const scope = captureMutationScope();
    if (!apiBaseUrl) throw new Error("O sistema não está disponível para receber documentos.");
    const body = new FormData();
    let filePart: Blob;
    if (Platform.OS === "web") {
      if (asset.file) filePart = asset.file;
      else {
        const fileResponse = await fetch(asset.uri);
        if (!fileResponse.ok) throw new Error("Não foi possível ler o PDF escolhido neste navegador.");
        filePart = await fileResponse.blob();
      }
    } else {
      filePart = { uri: asset.uri, name: asset.name, type: asset.mimeType || "application/pdf" } as unknown as Blob;
    }
    body.append("file", filePart, asset.name);
    if (displayName.trim()) body.append("fileName", displayName.trim());
    if (link.caseId) body.append("caseId", link.caseId);
    if (link.matterId) body.append("matterId", link.matterId);
    if (link.clientId) body.append("clientId", link.clientId);
    if (!isMutationScopeCurrent(scope)) throw new Error("A sessão mudou. Selecione o arquivo novamente.");

    const result = await requestJson<{ item: unknown }>("/api/documents", {
      method: "POST", headers: await authCookieHeaders(session), body,
    });
    const item = DocumentFileSchema.parse(result.item);
    if (!isMutationItemCurrent(item, scope)) throw new Error("A sessão mudou. Confira o documento no escritório de origem.");
    return item;
  }, [captureMutationScope, isMutationItemCurrent, isMutationScopeCurrent, session]);

  const setDocumentStatus = useCallback(async (documentId: string, status: "ready" | "archived", expectedUpdatedAt: string) => {
    const scope = captureMutationScope();
    const changed = DocumentStatusResponseSchema.parse(await requestJson<unknown>(`/api/documents/${encodeURIComponent(documentId)}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...await authCookieHeaders(session) },
      body: JSON.stringify({ status, expectedUpdatedAt }),
    }));
    if (!isMutationScopeCurrent(scope) || changed.status !== status) throw new Error("Confira o estado atual do documento.");
    return changed;
  }, [captureMutationScope, isMutationScopeCurrent, session]);

  const downloadDocument = useCallback(async (documentId: string) => {
    if (!apiBaseUrl) throw new Error("O sistema não está disponível para baixar documentos.");
    const response = await fetch(`${apiBaseUrl}/api/documents/${encodeURIComponent(documentId)}/download`, {
      ...requestInit,
      credentials: "include",
      headers: await authCookieHeaders(session),
    });
    if (!response.ok) {
      await throwIfMaintenanceResponse(response);
      if (response.status === 401 || response.status === 403) throw new WorkApiError(response.status, "Sua sessão expirou ou não tem acesso a este escritório. Entre novamente.");
      if (response.status === 404) throw new WorkApiError(404, "Esse documento não está mais disponível neste escritório.");
      if (response.status >= 500) throw new WorkApiError(response.status, "Não foi possível baixar o documento agora. Tente novamente.");
      throw new WorkApiError(response.status, "Não foi possível baixar este documento.");
    }
    return response.arrayBuffer();
  }, [session]);

  const exportOfficeData = useCallback(async () => {
    if (!apiBaseUrl) throw new Error("O sistema não está disponível para exportar os dados.");
    const response = await fetch(`${apiBaseUrl}/api/data-export`, {
      ...requestInit,
      method: "POST",
      headers: { ...requestInit.headers, "Content-Type": "application/json", ...await authCookieHeaders(session) },
      body: JSON.stringify({ acknowledgeSensitiveData: true, formatVersion: 1 }),
    });
    if (!response.ok) {
      await throwIfMaintenanceResponse(response);
      const failure = await response.json().catch(() => null) as { error?: string; retryAfterSeconds?: number } | null;
      if (response.status === 401) throw new WorkApiError(401, "Sua sessão terminou. Entre novamente e tente exportar.");
      if (failure?.error === "recent_login_required") throw new WorkApiError(403, "Para proteger esses dados, saia da conta e entre novamente antes de exportar.");
      if (failure?.error === "owner_required") throw new WorkApiError(403, "Somente a pessoa responsável pelo escritório pode exportar os dados.");
      if (failure?.error === "export_too_large") throw new WorkApiError(413, "O volume passou do limite desta exportação. Não foi criado arquivo; será necessário um procedimento administrativo de exportação.");
      if (response.status === 429) throw new WorkApiError(429, `Limite de exportação atingido. Tente novamente em ${failure?.retryAfterSeconds ?? 3600} segundos.`);
      if (failure?.error === "export_unavailable" || response.status >= 500) throw new WorkApiError(response.status, "Não foi possível preparar a exportação agora. Tente novamente mais tarde.");
      throw new WorkApiError(response.status, "Não foi possível exportar os dados deste escritório.");
    }
    return response.text();
  }, [session]);

  const currentSessionReady = Boolean(session && loadedSessionKey === session.session.id);
  const currentIssue = session && requestedSessionKey === session.session.id ? issue : null;
  const value = useMemo(() => ({
    sessionInfo: currentSessionReady ? sessionInfo : null,
    saveProfessionalOab,
    guidedTour: currentSessionReady ? guidedTour : null,
    guidedTourReady: currentSessionReady && guidedTourReady,
    guidedTourScreenIds: currentSessionReady ? guidedTourScreenIds : [],
    guidedTourScreenProgressReady: currentSessionReady && guidedTourScreenProgressReady,
    saveGuidedTourProgress, replayGuidedTour, markGuidedTourScreenSeen,
    clients: currentSessionReady ? clients : [],
    matters: currentSessionReady ? matters : [],
    courtCases: currentSessionReady ? courtCases : [],
    courtCaseScope,
    setCourtCaseScope,
    officeMembers: currentSessionReady ? officeMembers : [],
    canManageCourtAssignments: Boolean(currentSessionReady && sessionInfo?.tenant.role === "owner"),
    loadCourtCaseAssignments, saveCourtCaseAssignments,
    courtCasesLoading: currentSessionReady && courtCasesLoading,
    courtCasesNextCursor: currentSessionReady ? courtCasesNextCursor : null,
    courtCasesIssue: currentSessionReady ? courtCasesIssue : null,
    loadMoreCourtCases, loadCourtCase,
    readAgenda, searchOffice, fetchRecord, loadClientOverview, loadClientOverviewPage,
    tasks: currentSessionReady ? tasks : [],
    appointments: currentSessionReady ? appointments : [],
    financialEntries: currentSessionReady ? financialEntries : [], financialRevision,
    financialEntriesLoading: currentSessionReady && financialEntriesLoading,
    financialEntriesLoadingMore: currentSessionReady && financialEntriesLoadingMore,
    financialEntriesNextCursor: currentSessionReady ? financialEntriesNextCursor : null,
    financialEntriesIssue: currentSessionReady ? financialEntriesIssue : null,
    loadFinancialEntries, loadMoreFinancialEntries,
    loadFinancialSummary,
    honorariumPlans: currentSessionReady ? honorariumPlans : [],
    canManageFinance: Boolean(currentSessionReady && sessionInfo?.tenant.role === "owner"),
    loadHonorariumPlans, createHonorariumPlan, updateHonorariumInstallment, updateHonorariumDownPayment,
    legalResearches: currentSessionReady ? legalResearches : [],
    legalResearchesLoading: currentSessionReady && legalResearchesLoading,
    legalResearchesNextCursor: currentSessionReady ? legalResearchesNextCursor : null,
    loadLegalResearches, loadMoreLegalResearches,
    loadSocialDrafts, socialContentDrafts: currentSessionReady ? socialContentDrafts : [],
    loading, issue: currentIssue, refresh,
    createMatter, updateMatter, setMatterStatus, permanentlyDeleteRecord, createClient, updateClient, setClientStatus, createCourtCase, updateCourtCase, setCourtCaseStatus,
    createTask, updateTask, setTaskStatus, createAppointment, updateAppointment, cancelAppointment, createFinancialEntry, updateFinancialEntry, setFinancialStatus,
    createLegalResearch, updateLegalResearch, setLegalResearchStatus, createSocialContentDraft, updateSocialContentDraft,
    loadIntegrationSettings, loadCourtJobsOverview, googleCalendarRequest, loadMcpConnections, revokeMcpConnection, loadMcpPendingActions, decideMcpPendingAction, saveCourtPollingSettings, loadMicrosoftDriveFiles, loadGooglePickerSession, importCloudDriveFile,
    saveIntegrationSettings, clearIntegrationSettings, startIntegrationConnection, disconnectIntegration, lookupDjenRecipients, discoverCourtCases, loadCourtCaseDiscoveries,
    resolveCourtCaseDiscovery, dismissCourtCaseDiscovery, loadCourtPublications,
    loadCourtMovements, syncCourtMovements, syncCourtPublications, saveCourtPublicationDeadline, setCourtPublicationReview, loadCourtCaseNotes,
    createCourtCaseNote, loadDocuments, loadDocumentSigningRecords, createDocumentSigningRecord, uploadDocument, setDocumentStatus, downloadDocument, exportOfficeData,
  }), [
    currentSessionReady, sessionInfo, saveProfessionalOab, guidedTour, guidedTourReady, guidedTourScreenIds, guidedTourScreenProgressReady, saveGuidedTourProgress,
    replayGuidedTour, markGuidedTourScreenSeen, clients, matters, courtCases, courtCasesLoading, courtCasesNextCursor, courtCasesIssue,
    courtCaseScope, setCourtCaseScope, officeMembers, loadCourtCaseAssignments, saveCourtCaseAssignments,
    loadMoreCourtCases, loadCourtCase, readAgenda, searchOffice, fetchRecord, loadClientOverview, loadClientOverviewPage, tasks, appointments, financialEntries, financialRevision, honorariumPlans, loadHonorariumPlans, createHonorariumPlan,
    updateHonorariumInstallment, updateHonorariumDownPayment, financialEntriesLoading, financialEntriesLoadingMore, financialEntriesNextCursor, financialEntriesIssue,
    loadFinancialEntries, loadMoreFinancialEntries, loadFinancialSummary, legalResearches, legalResearchesLoading, legalResearchesNextCursor,
    loadLegalResearches, loadMoreLegalResearches, loadSocialDrafts, socialContentDrafts, loading, currentIssue, refresh, createMatter, updateMatter, setMatterStatus,
    permanentlyDeleteRecord, createClient, updateClient, setClientStatus, createCourtCase, updateCourtCase, setCourtCaseStatus, createTask, updateTask, setTaskStatus,
    createAppointment, updateAppointment, cancelAppointment, createFinancialEntry, updateFinancialEntry, setFinancialStatus, createLegalResearch,
    updateLegalResearch, setLegalResearchStatus, createSocialContentDraft, updateSocialContentDraft, loadIntegrationSettings, loadCourtJobsOverview, googleCalendarRequest, loadMcpConnections, revokeMcpConnection, loadMcpPendingActions, decideMcpPendingAction,
    saveCourtPollingSettings, loadMicrosoftDriveFiles, loadGooglePickerSession, importCloudDriveFile, saveIntegrationSettings, clearIntegrationSettings,
    startIntegrationConnection, disconnectIntegration, lookupDjenRecipients, discoverCourtCases, loadCourtCaseDiscoveries, resolveCourtCaseDiscovery,
    dismissCourtCaseDiscovery, loadCourtPublications, loadCourtMovements, syncCourtMovements,
    syncCourtPublications, saveCourtPublicationDeadline, setCourtPublicationReview, loadCourtCaseNotes, createCourtCaseNote, loadDocuments,
    loadDocumentSigningRecords, createDocumentSigningRecord, uploadDocument, setDocumentStatus, downloadDocument, exportOfficeData,
  ]);
  return <WorkContext.Provider value={value}>{children}</WorkContext.Provider>;
}

export function useWorkData() {
  const value = useContext(WorkContext);
  if (!value) throw new Error("useWorkData precisa de WorkDataProvider");
  return value;
}
