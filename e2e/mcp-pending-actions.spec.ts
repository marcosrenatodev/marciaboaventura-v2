import { expect, request as playwrightRequest, test, type APIRequestContext, type Page, type TestInfo } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  E2E_API_BASE_URL,
  E2E_D1_DIR,
  E2E_MAINTENANCE_API_BASE_URL,
  E2E_SETUP_TOKEN,
  E2E_USER,
  E2E_WEB_BASE_URL,
} from "./constants";

const password = E2E_USER.password;
const localWranglerHome = resolve(".local/mcp-piloto/xdg-config");
const localWranglerCache = resolve(".local/mcp-piloto/xdg-cache");

function executeSyntheticD1Sql(sql: string) {
  execFileSync("pnpm", ["exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to", E2E_D1_DIR, "--command", sql], {
    cwd: resolve("apps/api"),
    env: {
      ...process.env,
      CI: "1",
      WRANGLER_SEND_METRICS: "false",
      XDG_CONFIG_HOME: localWranglerHome,
      XDG_CACHE_HOME: localWranglerCache,
    },
    stdio: "pipe",
  });
}

function quoteSql(value: string) {
  return `'${value.replaceAll("'", "''")}'`;
}

function querySyntheticD1(sql: string): Array<Record<string, unknown>> {
  const output = execFileSync("pnpm", ["exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to", E2E_D1_DIR, "--json", "--command", sql], {
    cwd: resolve("apps/api"),
    env: {
      ...process.env,
      CI: "1",
      WRANGLER_SEND_METRICS: "false",
      XDG_CONFIG_HOME: localWranglerHome,
      XDG_CACHE_HOME: localWranglerCache,
    },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const parsed = JSON.parse(output) as Array<{ results?: Array<Record<string, unknown>> }> | { results?: Array<Record<string, unknown>> };
  return (Array.isArray(parsed) ? parsed : [parsed]).flatMap((result) => result.results ?? []);
}

function proposalRow(options: {
  proposalId: string;
  tenantId: string;
  userId: string;
  grantId: string;
  createdAt: string;
  expiresAt: string;
  preview: Record<string, unknown>;
  proposalKind?: "office" | "deadline";
  operation?: string;
  payload?: Record<string, unknown>;
}) {
  const payload = JSON.stringify(options.payload ?? {
    operation: options.operation ?? "client.create",
    data: { displayName: "Conteúdo sintético que não pode aparecer na prévia" },
  });
  return `INSERT INTO mcp_mutation_proposals
    (tenant_id, proposal_id, user_id, grant_id, proposal_kind, operation, payload_json, preview_json, created_at, expires_at)
    VALUES (${quoteSql(options.tenantId)}, ${quoteSql(options.proposalId)}, ${quoteSql(options.userId)}, ${quoteSql(options.grantId)},
      ${quoteSql(options.proposalKind ?? "office")}, ${quoteSql(options.operation ?? "client.create")}, ${quoteSql(payload)}, ${quoteSql(JSON.stringify(options.preview))},
      ${quoteSql(options.createdAt)}, ${quoteSql(options.expiresAt)});`;
}

async function ensureSyntheticOwner(request: APIRequestContext) {
  if (querySyntheticD1("SELECT status FROM setup_control WHERE id = 1;")[0]?.status === "complete") return;
  const response = await request.post(`${E2E_API_BASE_URL}/api/setup/owner`, {
    headers: { Origin: E2E_WEB_BASE_URL, "CF-Connecting-IP": "198.51.100.220" },
    data: { name: E2E_USER.name, email: E2E_USER.email, password, setupToken: E2E_SETUP_TOKEN },
  });
  expect(response.status()).toBe(200);
}

async function signInWithSyntheticOwner(page: Page, request: APIRequestContext) {
  await ensureSyntheticOwner(request);
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar com e-mail" }).click();
  await page.getByLabel("E-mail", { exact: true }).fill(E2E_USER.email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
  const cookies = await page.context().cookies(E2E_API_BASE_URL);
  const cookieHeader = cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
  const sessionResponse = await request.get(`${E2E_API_BASE_URL}/api/session`, { headers: { Cookie: cookieHeader } });
  expect(sessionResponse.status()).toBe(200);
  const sessionInfo = await sessionResponse.json() as { user: { id: string }; tenant: { id: string; role: string } };
  expect(sessionInfo.tenant.role).toBe("owner");
  const sessionId = querySyntheticD1(`SELECT id FROM session WHERE userId = ${quoteSql(sessionInfo.user.id)} ORDER BY createdAt DESC LIMIT 1;`)[0]?.id;
  expect(typeof sessionId).toBe("string");
  return { cookieHeader, userId: sessionInfo.user.id, tenantId: sessionInfo.tenant.id, sessionId: sessionId as string };
}

test("revisa, aprova, recusa e impede replay de pedidos MCP no app", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000);
  const actor = await signInWithSyntheticOwner(page, request);
  // Desktop and mobile projects share the disposable local D1; remove only this
  // synthetic owner's prior MCP fixture rows so each viewport starts isolated.
  executeSyntheticD1Sql(`DELETE FROM mcp_mutation_proposals WHERE user_id = ${quoteSql(actor.userId)}; DELETE FROM mcp_oauth_grants WHERE user_id = ${quoteSql(actor.userId)};`);
  const grantId = randomUUID();
  const originHeaders = { Cookie: actor.cookieHeader, Origin: E2E_WEB_BASE_URL };
  const now = Date.now();
  const expiresAt = new Date(now + 5 * 60_000).toISOString();
  const proposals = {
    approve: randomUUID(),
    deny: randomUUID(),
    race: randomUUID(),
    publication: randomUUID(),
    opaque: randomUUID(),
    expired: randomUUID(),
    wrongUser: randomUUID(),
    noMembership: randomUUID(),
  };
  const fixtureSql = [
    [proposals.approve, "Cliente MCP fictício para aprovar", 0],
    [proposals.deny, "Cliente MCP fictício para recusar", 1],
    [proposals.race, "Cliente MCP fictício para corrida", 2],
    [proposals.publication, "Prazo sintético ligado a publicação", 3],
    [proposals.opaque, "Cliente MCP fictício para prévia incompleta", 4],
  ].map(([proposalId, label, offset]) => proposalRow({
    proposalId: String(proposalId),
    tenantId: actor.tenantId,
    userId: actor.userId,
    grantId: grantId,
    createdAt: new Date(now + Number(offset) * 1_000).toISOString(),
    expiresAt,
    proposalKind: Number(offset) === 3 ? "deadline" : "office",
    operation: Number(offset) === 3 ? "deadline.update" : "client.create",
    payload: Number(offset) === 3 ? {
      operation: "deadline.create",
      caseId: "processo-sintetico",
      publicationHash: "hash-sintetico",
      data: { title: "Prazo conferido pela advogada", baseOn: "2026-12-15", dueOn: "2026-12-22", expectedUpdatedAt: "2026-12-10T12:00:00.000Z" },
    } : undefined,
    preview: Number(offset) === 3 ? {
      record: {
        title: "Prazo anterior sintético",
        baseOn: "2026-12-10",
        dueOn: "2026-12-17",
        status: "todo",
        updatedAt: "2026-12-10T12:00:00.000Z",
      },
      proposed: {
        title: "Prazo conferido pela advogada",
        baseOn: "2026-12-15",
        dueOn: "2026-12-22",
      },
      source: {
        source: "DJEN",
        tribunal: "TJ-SINTÉTICO",
        communicationType: "Intimação",
        availableOn: "2026-12-16",
        movementTitle: "EXPEDIÇÃO DE AGENDAR EXAME DE DNA",
        movementSequence: "42",
        movementDate: "2026-12-15",
        documentType: "Intimação",
        courtUnit: "Vara de Família Sintética",
        sourceUpdatedAt: "2026-12-16T15:30:00.000Z",
      },
      links: [{ type: "processo", label: "Processo CNJ sintético" }],
    } : Number(offset) === 4
      ? { proposed: { futureOpaqueField: "não autorizável" } }
      : { proposed: { displayName: String(label) } },
  }));
  fixtureSql.push(proposalRow({
    proposalId: proposals.expired,
    tenantId: actor.tenantId,
    userId: actor.userId,
    grantId: grantId,
    createdAt: new Date(now - 10 * 60_000).toISOString(),
    expiresAt: new Date(now - 1_000).toISOString(),
    preview: { proposed: { displayName: "Pedido vencido" } },
  }));
  fixtureSql.push(proposalRow({
    proposalId: proposals.wrongUser,
    tenantId: actor.tenantId,
    userId: "usuario-sintetico-diferente",
    grantId: grantId,
    createdAt: new Date(now + 5_000).toISOString(),
    expiresAt,
    preview: { proposed: { displayName: "Pedido de outra pessoa" } },
  }));
  fixtureSql.push(proposalRow({
    proposalId: proposals.noMembership,
    tenantId: "escritorio-sintetico-sem-membership",
    userId: actor.userId,
    grantId: grantId,
    createdAt: new Date(now + 6_000).toISOString(),
    expiresAt,
    preview: { proposed: { displayName: "Pedido sem vínculo ativo" } },
  }));
  fixtureSql.unshift(`INSERT INTO mcp_oauth_grants (grant_id, provider_grant_id, user_id, tenant_id, client_id, scopes_json, authorized_at, expires_at)
    VALUES (${quoteSql(grantId)}, ${quoteSql(randomUUID())}, ${quoteSql(actor.userId)}, ${quoteSql(actor.tenantId)}, 'synthetic-client', '["office:connect","office:write"]', ${quoteSql(new Date(now).toISOString())}, ${quoteSql(expiresAt)});`);
  executeSyntheticD1Sql(fixtureSql.join("\n"));

  const anonymousRequest = await playwrightRequest.newContext();
  try {
    const unauthenticated = await anonymousRequest.get(`${E2E_API_BASE_URL}/api/mcp/pending-actions`, { headers: { Origin: E2E_WEB_BASE_URL } });
    const unauthenticatedBody = await unauthenticated.text();
    expect(unauthenticated.status(), unauthenticatedBody).toBe(401);
  } finally {
    await anonymousRequest.dispose();
  }
  const pending = await request.get(`${E2E_API_BASE_URL}/api/mcp/pending-actions`, { headers: originHeaders });
  const pendingBody = await pending.text();
  expect(pending.status(), pendingBody).toBe(200);
  const body = JSON.parse(pendingBody) as { items: Array<{ proposalId: string; status: string; preview: Record<string, unknown> }> };
  expect(body.items.map((item) => item.proposalId)).toContain(proposals.approve);
  expect(body.items.map((item) => item.proposalId)).toContain(proposals.publication);
  expect(body.items.map((item) => item.proposalId)).toContain(proposals.opaque);
  expect(body.items.map((item) => item.proposalId)).not.toContain(proposals.expired);
  expect(body.items.map((item) => item.proposalId)).not.toContain(proposals.wrongUser);
  expect(body.items.map((item) => item.proposalId)).not.toContain(proposals.noMembership);
  expect(JSON.stringify(body)).not.toContain("Conteúdo sintético que não pode aparecer na prévia");

  await page.goto("/configuracoes?section=mcp-actions");
  await expect(page.getByRole("heading", { name: "Pedidos do ChatGPT" })).toBeVisible();
  await expect(page.getByText("Cliente MCP fictício para aprovar", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Cliente MCP fictício para recusar", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("EXPEDIÇÃO DE AGENDAR EXAME DE DNA", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Ato vinculado", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Última atualização", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Fonte atualizada em", { exact: true })).toBeVisible();
  await expect(page.getByText(/Solicitada em \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}/).first()).toBeVisible();
  await expect(page.getByText("15/12/2026", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("16/12/2026", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("10/12/2026, 09:00", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/16\/12\/2026/).filter({ hasText: ", 12:30" })).toBeVisible();
  await expect(page.getByText(/2026-12-16T15:30:00/)).toHaveCount(0);
  await expect(page.getByText("Esta prévia tem dados que a tela não consegue conferir com segurança.")).toBeVisible();
  await expect(page.getByTestId(`mcp-proposal-${proposals.opaque}`).getByRole("button", { name: "Autorizar esta ação" })).toBeDisabled();

  const evidenceDirectory = resolve(".local/mcp-piloto/evidence");
  await mkdir(evidenceDirectory, { recursive: true });
  const approveButton = page.getByTestId(`mcp-proposal-${proposals.approve}`).getByRole("button", { name: "Autorizar esta ação" });
  await approveButton.scrollIntoViewIfNeeded();
  await expect(approveButton).toBeInViewport();
  await page.screenshot({
    path: join(evidenceDirectory, `mcp-pending-actions-${testInfo.project.name}.png`),
    fullPage: true,
  });
  await testInfo.attach("mcp-pending-actions", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });

  const approveRequest = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith(`/${proposals.approve}/approve`));
  await approveButton.click();
  expect((await approveRequest).status()).toBe(200);
  await expect(page.getByText("Autorização registrada. Volte à conversa do ChatGPT para concluir a ação. Nada foi gravado ainda.")).toBeVisible();
  const revokeRequest = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith(`/${proposals.approve}/revoke`));
  const revokeButton = page.getByTestId(`mcp-proposal-${proposals.approve}`).getByRole("button", { name: "Cancelar autorização" });
  await revokeButton.scrollIntoViewIfNeeded();
  await expect(revokeButton).toBeInViewport();
  await revokeButton.click();
  expect((await revokeRequest).status()).toBe(200);
  await expect(page.getByText("Autorização cancelada antes da execução. Nenhuma alteração foi feita no escritório.")).toBeVisible();
  const replayApproval = await request.post(`${E2E_API_BASE_URL}/api/mcp/pending-actions/${proposals.approve}/approve`, {
    headers: { ...originHeaders, "Content-Type": "application/json" },
    data: {},
  });
  expect(replayApproval.status()).toBe(409);

  const denyRequest = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith(`/${proposals.deny}/deny`));
  await page.getByTestId(`mcp-proposal-${proposals.deny}`).getByRole("button", { name: "Recusar" }).click();
  expect((await denyRequest).status()).toBe(200);
  await expect(page.getByText("Pedido recusado. Nenhuma alteração foi feita no escritório.")).toBeVisible();

  const expiredDecision = await request.post(`${E2E_API_BASE_URL}/api/mcp/pending-actions/${proposals.expired}/approve`, {
    headers: { ...originHeaders, "Content-Type": "application/json" },
    data: {},
  });
  expect(expiredDecision.status()).toBe(409);

  const inaccessible = await Promise.all([
    request.post(`${E2E_API_BASE_URL}/api/mcp/pending-actions/${proposals.wrongUser}/approve`, {
      headers: { ...originHeaders, "Content-Type": "application/json" }, data: {},
    }),
    request.post(`${E2E_API_BASE_URL}/api/mcp/pending-actions/${proposals.noMembership}/approve`, {
      headers: { ...originHeaders, "Content-Type": "application/json" }, data: {},
    }),
  ]);
  expect(inaccessible.map((response) => response.status())).toEqual([404, 404]);

  const race = await Promise.all([
    request.post(`${E2E_API_BASE_URL}/api/mcp/pending-actions/${proposals.race}/approve`, {
      headers: { ...originHeaders, "Content-Type": "application/json" }, data: {},
    }),
    request.post(`${E2E_API_BASE_URL}/api/mcp/pending-actions/${proposals.race}/deny`, {
      headers: { ...originHeaders, "Content-Type": "application/json" }, data: {},
    }),
  ]);
  expect(race.map((response) => response.status()).sort()).toEqual([200, 409]);
  const raceState = querySyntheticD1(`SELECT approved_at, denied_at FROM mcp_mutation_proposals WHERE proposal_id = ${quoteSql(proposals.race)};`)[0];
  expect(Boolean(raceState?.approved_at) !== Boolean(raceState?.denied_at)).toBe(true);
  await page.goto("/configuracoes?section=mcp-connections");
  await expect(page.getByText("Conexões autorizadas", { exact: true })).toBeVisible();
  await expect(page.getByText("synthetic-client", { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("mcp-connections.png"), fullPage: true });
  await page.getByRole("button", { name: "Revogar conexão", exact: true }).click();
  const grantRevocation = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith(`/connections/${grantId}/revoke`));
  await page.getByRole("button", { name: "Confirmar revogação", exact: true }).click();
  expect((await grantRevocation).status()).toBe(200);
  await expect(page.getByText("Revogada", { exact: true })).toBeVisible();
  expect(querySyntheticD1(`SELECT revocation_reason FROM mcp_oauth_grants WHERE grant_id = ${quoteSql(grantId)};`)[0]?.revocation_reason).toBe("user_revoked");
});


test("OAuth MCP real no Worker sobrevive à remoção da sessão de consentimento", async ({ page, request }) => {
  test.skip(process.env.MARCIA_E2E_MCP_OAUTH !== "1", "Fixture OAuth MCP local desabilitada");
  test.setTimeout(120_000);
  const paused = await request.get(`${E2E_MAINTENANCE_API_BASE_URL}/mcp`);
  expect(paused.status()).toBe(503);
  const actor = await signInWithSyntheticOwner(page, request);
  const clientId = "https://chatgpt.com/oauth/client.json";
  const redirectUri = "https://chatgpt.com/connector_platform_oauth_redirect";
  const resource = `${E2E_API_BASE_URL}/mcp`;
  const verifier = randomUUID() + randomUUID();
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const params = new URLSearchParams({ client_id: clientId, response_type: "code", redirect_uri: redirectUri,
    resource, scope: "office:connect cases:read office:write offline_access", state: randomUUID(), code_challenge: challenge, code_challenge_method: "S256" });
  const callback = new URL(redirectUri);
  // Intercept the known redirect before any request goes to the real service.
  await page.route(`${redirectUri}**`, (route) => route.fulfill({ status: 200, body: "Synthetic OAuth callback" }));
  await page.goto(`${E2E_API_BASE_URL}/authorize?${params}`);
  await expect(page.getByRole("heading", { name: "Autorizar acesso do ChatGPT" })).toBeVisible();
  const callbackRequest = page.waitForRequest((candidate) => {
    const url = new URL(candidate.url());
    return url.origin === callback.origin && url.pathname === callback.pathname;
  });
  await page.getByRole("button", { name: "Autorizar permissões selecionadas" }).click();
  const code = new URL((await callbackRequest).url()).searchParams.get("code");
  expect(Boolean(code)).toBe(true);
  async function exchange(fields: Record<string, string>) {
    const response = await request.post(`${E2E_API_BASE_URL}/oauth/token`, { form: { client_id: clientId, resource, ...fields } });
    expect(response.status()).toBe(200);
    return await response.json() as { access_token: string; refresh_token: string; expires_in: number };
  }
  async function callTool(token: string, name: string, args: object) {
    const response = await request.post(resource, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json, text/event-stream" },
      data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } } });
    const text = await response.text();
    return { status: response.status(), text };
  }
  const initial = await exchange({ grant_type: "authorization_code", code: code!, code_verifier: verifier, redirect_uri: redirectUri });
  expect(initial.expires_in).toBe(900);
  expect(Boolean(initial.refresh_token)).toBe(true);
  expect((await callTool(initial.access_token, "buscar_processos", { query: "sintético" })).status).toBe(200);
  executeSyntheticD1Sql(`DELETE FROM session WHERE id = ${quoteSql(actor.sessionId)};`);
  const prepared = await callTool(initial.access_token, "preparar_alteracao", { operation: "client.create", data: { displayName: "Cliente OAuth sintético" } });
  expect(prepared.status).toBe(200);
  expect(prepared.text).toContain("proposalId");
  const candidate = querySyntheticD1(`SELECT grant_id, user_id, tenant_id FROM mcp_oauth_grants WHERE user_id = ${quoteSql(actor.userId)} AND provider_grant_id IS NOT NULL AND revoked_at IS NULL ORDER BY authorized_at DESC LIMIT 1;`)[0];
  expect(candidate?.tenant_id).toBe(actor.tenantId);
  // Reset only the exchange cooldown to exercise renewal without a real sleep.
  executeSyntheticD1Sql(`UPDATE mcp_oauth_grants SET last_exchange_at = '2000-01-01T00:00:00.000Z' WHERE grant_id = ${quoteSql(String(candidate?.grant_id))};`);
  const renewed = await exchange({ grant_type: "refresh_token", refresh_token: initial.refresh_token });
  expect(renewed.refresh_token === initial.refresh_token).toBe(false);
  const searched = await callTool(renewed.access_token, "buscar_processos", { query: "sintético" });
  expect(searched.status).toBe(200);
  expect(searched.text).toContain("Acervo salvo do escritório");
  const denied = await callTool(renewed.access_token, "buscar_clientes", { query: "sintético" });
  expect(denied.status).toBe(403);
  executeSyntheticD1Sql(`UPDATE mcp_oauth_grants SET revoked_at = '2026-01-01T00:00:00.000Z' WHERE grant_id = ${quoteSql(String(candidate?.grant_id))};`);
  expect((await callTool(renewed.access_token, "buscar_processos", { query: "sintético" })).status).toBe(401);
});
