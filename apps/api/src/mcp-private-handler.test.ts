import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import { describe, expect, it, vi } from "vitest";

// The HTTP handler does not need an OAuth provider instance; mock this Cloudflare
// runtime package so Vitest can load the real MCP handler in Node.
vi.mock("@cloudflare/workers-oauth-provider", () => ({ OAuthProvider: class {} }));

import { createOfficeMcpHttpHandler, ensureTrustedChatGptOAuthClient, type OfficeMcpIdentity, type OfficeMcpServices } from "./mcp-private";

const actor: OfficeMcpIdentity = {
  userId: "user-synthetic-mcp",
  tenantId: "tenant-synthetic-mcp",
  role: "owner",
  grantId: "grant-synthetic-mcp",
};

function responseJson(text: string) {
  const dataLines = text.split(/\r?\n/).filter((line) => line.startsWith("data:"));
  const payload = dataLines.length > 0
    ? dataLines.map((line) => line.slice("data:".length).trim()).join("\n")
    : text;
  return JSON.parse(payload) as {
    result?: { protocolVersion?: string; tools?: Array<{ name: string }>; content?: Array<{ type: string; text?: string }>; isError?: boolean };
    error?: { message?: string };
  };
}

describe("MCP HTTP handler protocol", () => {
  it("initializes, lists tools, reads synthetic cases, and exposes app-approval rejection on confirm", async () => {
    const preparedProposalId = "00000000-0000-4000-8000-000000000048";
    const services: OfficeMcpServices = {
      resolveActor: vi.fn(async () => actor),
      searchProcesses: vi.fn(async () => [{ caseNumber: "CNJ-SINTÉTICO-001", label: "Processo fictício" }]),
      searchRecords: vi.fn(async () => []),
      readTimeline: vi.fn(async () => null),
      listPublications: vi.fn(async () => null),
      listRecords: vi.fn(async () => []),
      readFinancialSummary: vi.fn(async () => ({ incomeCents: 0, expenseCents: 0 })),
      listDeadlines: vi.fn(async () => []),
      refreshMovements: vi.fn(async () => ({ source: "fixture", items: [] })),
      refreshPublications: vi.fn(async () => ({ source: "fixture", items: [] })),
      prepareMutation: vi.fn(async () => ({ proposalId: preparedProposalId, status: "pending" })),
      confirmMutation: vi.fn(async () => ({ ok: false, error: "app_approval_required_open_approval_url" })),
      prepareDeadline: vi.fn(async () => ({ proposalId: preparedProposalId, status: "pending" })),
      confirmDeadline: vi.fn(async () => ({ ok: false, error: "app_approval_required_open_approval_url" })),
    };
    const handler = createOfficeMcpHttpHandler(services, { synthetic: true }, "http://127.0.0.1/.well-known/oauth-protected-resource/mcp");
    const authInfo = {
      token: "synthetic-token",
      clientId: "synthetic-client",
      scopes: ["office:connect", "cases:read", "office:write", "datajud:query"],
      resource: new URL("http://127.0.0.1/mcp"),
    };

    async function rpc(method: string, id: number, params: Record<string, unknown>) {
      const response = await handler.fetch(new Request("http://127.0.0.1/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Host: "127.0.0.1",
          "MCP-Protocol-Version": LATEST_PROTOCOL_VERSION,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
      }), { authInfo });
      const body = responseJson(await response.text());
      return { response, body };
    }

    const initialized = await rpc("initialize", 1, {
      protocolVersion: LATEST_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "synthetic-protocol-test", version: "1.0.0" },
    });
    expect(initialized.response.status, JSON.stringify(initialized.body)).toBe(200);
    expect(initialized.body.result?.protocolVersion).toBe(LATEST_PROTOCOL_VERSION);

    const listed = await rpc("tools/list", 2, {});
    expect(listed.response.status).toBe(200);
    const toolNames = listed.body.result?.tools?.map((tool) => tool.name) ?? [];
    expect(new Set(toolNames).size).toBe(toolNames.length);
    expect(toolNames).toContain("buscar_processos");
    expect(toolNames).toContain("atualizar_movimentacoes_do_processo");
    expect(toolNames).toContain("preparar_alteracao");
    expect(toolNames).toContain("confirmar_alteracao");

    const searched = await rpc("tools/call", 3, {
      name: "buscar_processos",
      arguments: { query: "fictício" },
    });
    expect(searched.response.status).toBe(200);
    expect(JSON.stringify(searched.body.result)).toContain("CNJ-SINTÉTICO-001");
    expect(services.searchProcesses).toHaveBeenCalledWith(actor, {
      query: "fictício",
      includeArchived: false,
      limit: 10,
    });

    vi.mocked(services.resolveActor).mockResolvedValueOnce({ ...actor, role: "member" });
    const memberCourtRefresh = await rpc("tools/call", 6, {
      name: "atualizar_movimentacoes_do_processo",
      arguments: { caseId: "case-synthetic-mcp" },
    });
    expect(memberCourtRefresh.response.status).toBe(200);
    expect(memberCourtRefresh.body.result?.isError).toBe(true);
    expect(JSON.stringify(memberCourtRefresh.body.result)).toContain("owner_required");
    expect(services.refreshMovements).not.toHaveBeenCalled();

    const prepared = await rpc("tools/call", 7, {
      name: "preparar_alteracao",
      arguments: { operation: "client.create", data: { displayName: "Cliente fictício" } },
    });
    expect(prepared.response.status).toBe(200);
    expect(JSON.stringify(prepared.body.result)).toContain(preparedProposalId);
    expect(services.prepareMutation).toHaveBeenCalledWith(actor, {
      operation: "client.create",
      data: { displayName: "Cliente fictício" },
    });

    const confirmedWithoutAppApproval = await rpc("tools/call", 8, {
      name: "confirmar_alteracao",
      arguments: { proposalId: preparedProposalId },
    });
    expect(confirmedWithoutAppApproval.response.status).toBe(200);
    expect(confirmedWithoutAppApproval.body.result?.isError).toBe(true);
    expect(JSON.stringify(confirmedWithoutAppApproval.body.result)).toContain("app_approval_required_open_approval_url");
    expect(services.confirmMutation).toHaveBeenCalledWith(actor, preparedProposalId, "office:write");

    vi.mocked(services.resolveActor).mockResolvedValueOnce(null);
    const revoked = await rpc("tools/call", 9, { name: "buscar_processos", arguments: { query: "fictício" } });
    expect(revoked.body.result?.isError).toBe(true);
    expect(JSON.stringify(revoked.body.result)).toContain("mcp/www_authenticate");
    expect(JSON.stringify(revoked.body.result)).toContain("invalid_token");

    authInfo.scopes = ["office:connect", "cases:read"];
    const insufficient = await rpc("tools/call", 10, { name: "preparar_alteracao", arguments: { operation: "client.create", data: { displayName: "Cliente fictício" } } });
    expect(insufficient.response.status).toBe(403);
    expect(insufficient.response.headers.get("WWW-Authenticate")).toContain("insufficient_scope");
    expect(services.prepareMutation).toHaveBeenCalledTimes(1);

  });
});

describe("trusted ChatGPT OAuth client fallback", () => {
  it("registers only the official ChatGPT callback as a public client", async () => {
    const values = new Map<string, string>();
    const kv = {
      get: vi.fn(async (key: string) => {
        const value = values.get(key);
        return value ? JSON.parse(value) as unknown : null;
      }),
      put: vi.fn(async (key: string, value: string) => { values.set(key, value); }),
    } as unknown as Pick<KVNamespace, "get" | "put">;

    expect(await ensureTrustedChatGptOAuthClient(kv)).toBe(true);
    expect(kv.put).toHaveBeenCalledTimes(1);
    const record = values.get("client:https://chatgpt.com/oauth/client.json");
    expect(record).toBeDefined();
    expect(JSON.parse(record ?? "{}")).toMatchObject({
      clientId: "https://chatgpt.com/oauth/client.json",
      redirectUris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
      tokenEndpointAuthMethod: "none",
    });
    expect(await ensureTrustedChatGptOAuthClient(kv)).toBe(true);
    expect(kv.put).toHaveBeenCalledTimes(1);
  });

  it("fails closed when the registered ChatGPT client has a different redirect", async () => {
    const key = "client:https://chatgpt.com/oauth/client.json";
    const values = new Map([[key, JSON.stringify({
      clientId: "https://chatgpt.com/oauth/client.json",
      clientName: "ChatGPT",
      clientUri: "https://chatgpt.com/",
      logoUri: "https://persistent.oaistatic.com/sonic/misc/openai-logo.png",
      redirectUris: ["https://attacker.example/callback"],
      grantTypes: ["authorization_code", "refresh_token"],
      responseTypes: ["code"],
      tokenEndpointAuthMethod: "none",
      authMethodExplicit: true,
    })]]);
    const kv = {
      get: vi.fn(async (storedKey: string) => {
        const value = values.get(storedKey);
        return value ? JSON.parse(value) as unknown : null;
      }),
      put: vi.fn(async () => undefined),
    } as unknown as Pick<KVNamespace, "get" | "put">;

    expect(await ensureTrustedChatGptOAuthClient(kv)).toBe(false);
    expect(kv.put).not.toHaveBeenCalled();
  });
});
