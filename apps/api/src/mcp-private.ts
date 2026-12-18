import { officeMcpBulkRemovalSchema, type OfficeMcpBulkRemoval } from "./mcp-inputs";
import { OAuthProvider, type OAuthHelpers, type OAuthResourceContext } from "@cloudflare/workers-oauth-provider";
import { McpServer, requireScopes } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import {
  OpaqueIdSchema,
} from "../../../packages/contracts/src/index";
import { z } from "zod";
import {
  officeMcpDeadlineInputSchema,
  officeMcpMutationInputSchema,
  type OfficeMcpDeadlineInput,
  type OfficeMcpMutationInput,
} from "./mcp-inputs";
import { privateMcpRefreshTokenPolicy, privateMcpRefreshTokenTtlSeconds } from "./mcp-pure";

export { officeMcpDeadlineInputSchema, officeMcpMutationInputSchema } from "./mcp-inputs";
export type { OfficeMcpDeadlineInput, OfficeMcpMutationInput } from "./mcp-inputs";

export const officeMcpScopes = [
  "office:connect",
  "cases:read",
  "publications:read",
  "clients:read",
  "matters:read",
  "agenda:read",
  "finance:read",
  "office:write",
  "deadlines:write",
  "datajud:query",
  "djen:query",
  "offline_access",
] as const;

/**
 * OpenAI's official ChatGPT OAuth client. The local Quick Tunnel's outbound
 * route receives HTTP 403 from this metadata URL, so a local-only pilot can
 * explicitly pre-register this one client instead of weakening CIMD checks.
 * Production keeps CIMD enabled unless its operator opts into this mode.
 */
export const trustedChatGptOAuthClient = {
  clientId: "https://chatgpt.com/oauth/client.json",
  clientName: "ChatGPT",
  clientUri: "https://chatgpt.com/",
  logoUri: "https://persistent.oaistatic.com/sonic/misc/openai-logo.png",
  redirectUris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
  grantTypes: ["authorization_code", "refresh_token"],
  responseTypes: ["code"],
  tokenEndpointAuthMethod: "none",
  authMethodExplicit: true,
} as const;

export async function ensureTrustedChatGptOAuthClient(kv: Pick<KVNamespace, "get" | "put">): Promise<boolean> {
  const key = `client:${trustedChatGptOAuthClient.clientId}`;
  const existing = await kv.get(key, { type: "json" });
  if (existing !== null) {
    if (!existing || typeof existing !== "object") return false;
    const record = existing as Record<string, unknown>;
    return record.clientId === trustedChatGptOAuthClient.clientId
      && record.clientName === trustedChatGptOAuthClient.clientName
      && record.clientUri === trustedChatGptOAuthClient.clientUri
      && record.logoUri === trustedChatGptOAuthClient.logoUri
      && JSON.stringify(record.redirectUris) === JSON.stringify(trustedChatGptOAuthClient.redirectUris)
      && JSON.stringify(record.grantTypes) === JSON.stringify(trustedChatGptOAuthClient.grantTypes)
      && JSON.stringify(record.responseTypes) === JSON.stringify(trustedChatGptOAuthClient.responseTypes)
      && record.tokenEndpointAuthMethod === trustedChatGptOAuthClient.tokenEndpointAuthMethod
      && record.authMethodExplicit === true
      && !("clientSecret" in record);
  }

  await kv.put(key, JSON.stringify({
    ...trustedChatGptOAuthClient,
    registrationDate: Math.floor(Date.now() / 1000),
  }));
  return true;
}

export type OfficeMcpIdentity = {
  userId: string;
  tenantId: string;
  role: "owner" | "member";
  sessionId: string;
  sessionCreatedAt: string;
};

export type OfficeMcpServices = {
  resolveActor(props: unknown): Promise<OfficeMcpIdentity | null>;
  searchProcesses(actor: OfficeMcpIdentity, input: { query: string; includeArchived: boolean; cursor?: string; limit: number }): Promise<unknown>;
  searchRecords(actor: OfficeMcpIdentity, kind: "clients" | "matters" | "tasks" | "appointments" | "financial_entries", input: { query: string; includeArchived: boolean; cursor?: string; limit: number }): Promise<unknown>;
  readTimeline(actor: OfficeMcpIdentity, caseId: string, limit: number): Promise<unknown | null>;
  listPublications(actor: OfficeMcpIdentity, caseId: string, cursor: string | null, limit: number): Promise<unknown | null>;
  listRecords(actor: OfficeMcpIdentity, kind: "clients" | "matters" | "cases" | "tasks" | "appointments" | "financial_entries", limit: number): Promise<unknown>;
  readFinancialSummary(actor: OfficeMcpIdentity): Promise<unknown>;
  listDeadlines(actor: OfficeMcpIdentity, limit: number): Promise<unknown>;
  refreshMovements(actor: OfficeMcpIdentity, caseId: string): Promise<unknown>;
  refreshPublications(actor: OfficeMcpIdentity, caseId: string): Promise<unknown>;
  prepareBulkRemoval?(actor: OfficeMcpIdentity, input: OfficeMcpBulkRemoval): Promise<unknown>;
  prepareMutation(actor: OfficeMcpIdentity, input: OfficeMcpMutationInput): Promise<unknown>;
  confirmMutation(actor: OfficeMcpIdentity, proposalId: string, scope: "office:write"): Promise<unknown>;
  prepareDeadline(actor: OfficeMcpIdentity, input: OfficeMcpDeadlineInput): Promise<unknown>;
  confirmDeadline(actor: OfficeMcpIdentity, proposalId: string): Promise<unknown>;
};

export type OfficeMcpAuthorize<Env> = (request: Request, env: Env, ctx: ExecutionContext, oauth: OAuthHelpers) => Promise<Response>;
export type OfficeMcpApiHandler<Env> = {
  fetch(request: Request, env: Env, ctx: ExecutionContext & { props: unknown; auth: { scope: string[] } }): Promise<Response> | Response;
};

export function createPrivateOfficeMcpProvider<Env extends { OAUTH_KV: KVNamespace }>(options: {
  resource: string;
  issuer: string;
  clientIdMetadataDocumentEnabled?: boolean;
  authorize: OfficeMcpAuthorize<Env>;
  apiHandler: OfficeMcpApiHandler<Env>;
}): OAuthProvider<Env> {
  return new OAuthProvider<Env>({
    apiRoute: "/mcp",
    apiHandler: {
      fetch(request, env, ctx) {
        // OAuthProvider's apiHandler option type omits these authenticated context
        // fields, although the protected-resource handler receives them at runtime.
        return options.apiHandler.fetch(request, env, ctx as OAuthResourceContext<unknown>);
      },
    },
    defaultHandler: {
      fetch(request, env, ctx) {
        const oauth = (env as Env & { OAUTH_PROVIDER: OAuthHelpers }).OAUTH_PROVIDER;
        return options.authorize(request, env, ctx, oauth);
      },
    },
    authorizeEndpoint: "/authorize",
    tokenEndpoint: "/oauth/token",
    resourceMetadata: {
      resource: options.resource,
      authorization_servers: [options.issuer],
      resource_name: "Márcia Escritório · dados salvos",
    },
    requiredScopes: ["office:connect"],
    scopesSupported: [...officeMcpScopes],
    accessTokenTTL: 900,
    refreshTokenTTL: privateMcpRefreshTokenTtlSeconds,
    tokenExchangeCallback: ({ grantType, requestedScope }) => privateMcpRefreshTokenPolicy(grantType, requestedScope),
    clientIdMetadataDocumentEnabled: options.clientIdMetadataDocumentEnabled ?? true,
    // Dynamic Client Registration remains disabled.
  });
}

function textResult(value: unknown, isError = false) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }], ...(isError ? { isError: true } : {}) };
}

function errorResult(message: string) {
  return textResult({ error: message }, true);
}

function mutationResult(value: unknown) {
  if (value && typeof value === "object" && "ok" in value && (value as { ok?: unknown }).ok === false) {
    return errorResult(JSON.stringify(value));
  }
  return textResult(value);
}

function scopeConfig(scopes: readonly [string, ...string[]]) {
  const required = [...new Set(["office:connect", ...scopes])] as [string, ...string[]];
  return {
    scopeChallenge: requireScopes(...required),
    _meta: { securitySchemes: [{ type: "oauth2", scopes: required }] },
  };
}

async function actorOrError(services: OfficeMcpServices, props: unknown) {
  const actor = await services.resolveActor(props);
  return actor ?? null;
}

function createOfficeMcpServer(services: OfficeMcpServices, props: unknown): McpServer {
  const server = new McpServer({
    name: "marcia-escritorio",
    version: "0.3.0",
  }, {
    instructions: "Ajude a advogada com os registros do escritório. Diferencie dados salvos e consulta externa. Para alteração explícita e com dados suficientes, prepare e execute no mesmo turno se requiresAppApproval for false. Se for true, aguarde aprovação no escritório. Um pedido pode criar ou editar registros relacionados e deve informar o resultado de cada etapa. Se o pedido remover dois ou mais registros, ou usar seleção por filtro para remover, não divida em chamadas individuais. Use preparar_remocao_em_massa e aguarde aprovação no escritório. Arquivar e cancelar são reversíveis. Consultas a tribunais exigem solicitação expressa. Nunca deduza datas de prazo de uma publicação.",
  });

  server.registerTool("buscar_processos", {
    title: "Buscar processos do escritório",
    description: "Encontra processos já cadastrados por número CNJ, título ou tribunal. Não consulta os tribunais. Retorna no máximo 10 resultados por chamada.",
    inputSchema: z.object({
      query: z.string().trim().min(2).max(120),
      includeArchived: z.boolean().optional(),
      cursor: z.string().min(1).max(512).optional(),
      limit: z.number().int().min(1).max(10).optional(),
    }).strict(),
    ...scopeConfig(["cases:read"]),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (input) => {
    const actor = await actorOrError(services, props);
    if (!actor) return errorResult("A conexão do escritório expirou ou foi revogada. Reconecte o plugin ao app.");
    return textResult(await services.searchProcesses(actor, {
      query: input.query,
      includeArchived: input.includeArchived ?? false,
      ...(input.cursor ? { cursor: input.cursor } : {}),
      limit: input.limit ?? 10,
    }));
  });

  const searchTools = [
    ["buscar_clientes", "Clientes", "clients", "clients:read"],
    ["buscar_assuntos", "Assuntos", "matters", "matters:read"],
    ["buscar_tarefas", "Tarefas", "tasks", "agenda:read"],
    ["buscar_compromissos", "Compromissos", "appointments", "agenda:read"],
    ["buscar_lancamentos_financeiros", "Lançamentos financeiros", "financial_entries", "finance:read"],
  ] as const;
  for (const [name, label, kind, scope] of searchTools) {
    server.registerTool(name, {
      title: `Buscar ${label.toLocaleLowerCase("pt-BR")}`,
      description: `Busca ${label.toLocaleLowerCase("pt-BR")} já salvos no escritório usando texto e paginação por cursor. Limite de 16 resultados por chamada; envie o próximo cursor para continuar. Não consulta fonte externa nem altera registros.`,
      inputSchema: z.object({
        query: z.string().trim().min(2).max(120),
        includeArchived: z.boolean().optional(),
        cursor: z.string().min(1).max(512).optional(),
        limit: z.number().int().min(1).max(16).optional(),
      }).strict(),
      ...scopeConfig([scope]),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, async (input) => {
      const actor = await actorOrError(services, props);
      if (!actor) return errorResult("A conexão do escritório expirou ou foi revogada. Reconecte o plugin ao app.");
      return textResult(await services.searchRecords(actor, kind, {
        query: input.query,
        includeArchived: input.includeArchived ?? false,
        ...(input.cursor ? { cursor: input.cursor } : {}),
        limit: input.limit ?? 10,
      }));
    });
  }

  server.registerTool("ver_ficha_e_timeline", {
    title: "Ver ficha e linha do tempo do processo",
    description: "Reúne ficha, movimentações DataJud/CNJ e publicações DJEN já persistidas no app. Não dispara consulta externa.",
    inputSchema: z.object({ caseId: OpaqueIdSchema, limit: z.number().int().min(1).max(30).optional() }).strict(),
    ...scopeConfig(["cases:read", "publications:read"]),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (input) => {
    const actor = await actorOrError(services, props);
    if (!actor) return errorResult("A conexão do escritório expirou ou foi revogada. Reconecte o plugin ao app.");
    const result = await services.readTimeline(actor, input.caseId, input.limit ?? 20);
    return result ? textResult(result) : errorResult("Processo não encontrado neste escritório.");
  });

  server.registerTool("listar_publicacoes_salvas", {
    title: "Listar publicações DJEN salvas",
    description: "Lista publicações já persistidas, com tribunal, datas, situação de conferência e link oficial. Não busca novamente nem calcula prazo.",
    inputSchema: z.object({ caseId: OpaqueIdSchema, cursor: z.string().min(1).max(1024).optional(), limit: z.number().int().min(1).max(20).optional() }).strict(),
    ...scopeConfig(["publications:read"]),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (input) => {
    const actor = await actorOrError(services, props);
    if (!actor) return errorResult("A conexão do escritório expirou ou foi revogada. Reconecte o plugin ao app.");
    const result = await services.listPublications(actor, input.caseId, input.cursor ?? null, input.limit ?? 20);
    return result ? textResult(result) : errorResult("Processo não encontrado neste escritório.");
  });

  const listTools = [
    ["listar_clientes", "Clientes", "clients", "clients:read"],
    ["listar_assuntos", "Assuntos", "matters", "matters:read"],
    ["listar_processos", "Processos", "cases", "cases:read"],
    ["listar_tarefas", "Tarefas", "tasks", "agenda:read"],
    ["listar_compromissos", "Compromissos", "appointments", "agenda:read"],
    ["listar_lancamentos_financeiros", "Lançamentos financeiros", "financial_entries", "finance:read"],
  ] as const;
  for (const [name, label, kind, scope] of listTools) {
    server.registerTool(name, {
      title: `Listar ${label.toLocaleLowerCase("pt-BR")}`,
      description: `Lê até 30 ${label.toLocaleLowerCase("pt-BR")} que já estão salvos no escritório. Não altera registros nem consulta fonte externa.`,
      inputSchema: z.object({ limit: z.number().int().min(1).max(30).optional() }).strict(),
      ...scopeConfig([scope]),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, async ({ limit }) => {
      const actor = await actorOrError(services, props);
      if (!actor) return errorResult("A conexão do escritório expirou ou foi revogada. Reconecte o plugin ao app.");
      return textResult(await services.listRecords(actor, kind, limit ?? 20));
    });
  }

  server.registerTool("ver_resumo_financeiro", {
    title: "Ver resumo financeiro",
    description: "Lê totais financeiros do escritório, respeitando os lançamentos que o perfil pode acessar. Valores vêm da base salva e são expressos em centavos de BRL.",
    inputSchema: z.object({}).strict(),
    ...scopeConfig(["finance:read"]),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    const actor = await actorOrError(services, props);
    if (!actor) return errorResult("A conexão do escritório expirou ou foi revogada. Reconecte o plugin ao app.");
    return textResult(await services.readFinancialSummary(actor));
  });

  server.registerTool("listar_prazos_confirmados", {
    title: "Listar prazos confirmados pela advogada",
    description: "Lista tarefas de prazo cuja base e data final foram confirmadas pela advogada, incluindo origem DJEN. Uma publicação isolada não é prazo confirmado.",
    inputSchema: z.object({ limit: z.number().int().min(1).max(30).optional() }).strict(),
    ...scopeConfig(["agenda:read", "publications:read"]),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ limit }) => {
    const actor = await actorOrError(services, props);
    if (!actor) return errorResult("A conexão do escritório expirou ou foi revogada. Reconecte o plugin ao app.");
    return textResult(await services.listDeadlines(actor, limit ?? 20));
  });

  server.registerTool("atualizar_movimentacoes_do_processo", {
    title: "Consultar agora as movimentações do tribunal",
    description: "Ação externa e explícita: consulta o DataJud/CNJ agora para um processo ativo salvo no escritório e persiste o resultado com fonte e horário. Só use quando a advogada pedir. Aplica o limite global de chamadas do app; não lê sigilo nem substitui o portal oficial.",
    inputSchema: z.object({ caseId: OpaqueIdSchema }).strict(),
    ...scopeConfig(["datajud:query"]),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async ({ caseId }) => {
    const actor = await actorOrError(services, props);
    if (!actor) return errorResult("A conexão do escritório expirou ou foi revogada. Reconecte o plugin ao app.");
    if (actor.role !== "owner") return errorResult("owner_required");
    return textResult(await services.refreshMovements(actor, caseId));
  });

  server.registerTool("atualizar_publicacoes_djen", {
    title: "Consultar agora as publicações DJEN",
    description: "Ação externa e explícita: consulta publicações de um processo ativo já salvo e persiste o resultado. Só use quando a advogada pedir. Aplica o limite global de chamadas do app, pode estar desligada por configuração e não confirma ciência nem prazo.",
    inputSchema: z.object({ caseId: OpaqueIdSchema }).strict(),
    ...scopeConfig(["djen:query"]),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async ({ caseId }) => {
    const actor = await actorOrError(services, props);
    if (!actor) return errorResult("A conexão do escritório expirou ou foi revogada. Reconecte o plugin ao app.");
    return textResult(await services.refreshPublications(actor, caseId));
  });

  server.registerTool("preparar_alteracao", {
    title: "Preparar alteração no escritório",
    description: "Prepara uma alteração em um registro sem gravá-la. Se requiresAppApproval for false e os dados corresponderem ao pedido explícito, chame confirmar_alteracao no mesmo turno. Pode preparar o próximo registro relacionado após a confirmação do anterior. Para tarefa com data ou compromisso, marque addToGoogleCalendar somente quando houver pedido explícito de envio ao Google Agenda. Ao criar processo, mostre o responsável principal da proposta, separado do cliente. O servidor sugere a conta conectada se ela puder atribuir e nenhum responsável for indicado. Se o usuário quiser deixar a definir, use leadUserId nulo e colaboradores vazios quando a conta tiver permissão. Se ele indicar outra pessoa e houver dúvida de identidade, pergunte antes de preparar. Nunca use sequências de chamadas individuais para remover dois ou mais registros nem para remoção por filtro.",
    inputSchema: officeMcpMutationInputSchema,
    ...scopeConfig(["office:write"]),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (input) => {
    const actor = await actorOrError(services, props);
    if (!actor) return errorResult("A conexão do escritório expirou ou foi revogada. Reconecte o plugin ao app.");
    return mutationResult(await services.prepareMutation(actor, input));
  });

  if (services.prepareBulkRemoval) server.registerTool("preparar_remocao_em_massa", {
    title: "Preparar remoção em massa",
    description: "Prepara o arquivamento ou cancelamento de dois a dez registros identificados. Mostre o total e a lista, abra approvalUrl e aguarde aprovação no escritório para chamar confirmar_alteracao. Se a seleção não couber, deixe o restante explícito e aguarde uma nova decisão.",
    inputSchema: officeMcpBulkRemovalSchema,
    ...scopeConfig(["office:write"]),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (input) => {
    const actor = await actorOrError(services, props);
    if (!actor || !services.prepareBulkRemoval) return errorResult("Sem acesso ao escritório.");
    return mutationResult(await services.prepareBulkRemoval(actor, input));
  });

  server.registerTool("confirmar_alteracao", {
    title: "Confirmar alteração no escritório",
    description: "Executa uma alteração preparada. Para requiresAppApproval true, a aprovação no escritório é obrigatória. Para false, execute quando o usuário tiver pedido a alteração e os dados conferirem. A proposta é de uso único e expira em cinco minutos. Em resultado incerto, confira o registro antes de tentar novamente.",
    inputSchema: z.object({ proposalId: z.string().uuid() }).strict(),
    ...scopeConfig(["office:write"]),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  }, async ({ proposalId }) => {
    const actor = await actorOrError(services, props);
    if (!actor) return errorResult("A conexão do escritório expirou ou foi revogada. Reconecte o plugin ao app.");
    return mutationResult(await services.confirmMutation(actor, proposalId, "office:write"));
  });

  server.registerTool("preparar_confirmacao_de_prazo", {
    title: "Preparar prazo a partir de publicação",
    description: "Prepara prazo vinculado a uma publicação salva. Peça à advogada que informe e confirme a data-base, o vencimento e o título antes de preparar. A data da publicação por si só não é prazo. Se requiresAppApproval for false, pode executar a proposta com as datas confirmadas no mesmo turno.",
    inputSchema: officeMcpDeadlineInputSchema,
    ...scopeConfig(["deadlines:write"]),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (input) => {
    const actor = await actorOrError(services, props);
    if (!actor) return errorResult("A conexão do escritório expirou ou foi revogada. Reconecte o plugin ao app.");
    return mutationResult(await services.prepareDeadline(actor, input));
  });

  server.registerTool("confirmar_prazo", {
    title: "Confirmar prazo",
    description: "Executa a proposta com datas já confirmadas pela advogada. Exige aprovação no escritório apenas para propostas que indicarem requiresAppApproval true. A proposta é de uso único; em resultado incerto confira a agenda antes de tentar novamente.",
    inputSchema: z.object({ proposalId: z.string().uuid() }).strict(),
    ...scopeConfig(["deadlines:write"]),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  }, async ({ proposalId }) => {
    const actor = await actorOrError(services, props);
    if (!actor) return errorResult("A conexão do escritório expirou ou foi revogada. Reconecte o plugin ao app.");
    return mutationResult(await services.confirmDeadline(actor, proposalId));
  });

  return server;
}

export function createOfficeMcpHttpHandler(services: OfficeMcpServices, props: unknown) {
  return createMcpHandler(() => createOfficeMcpServer(services, props), {
    route: "/mcp",
    corsOptions: false,
  });
}
