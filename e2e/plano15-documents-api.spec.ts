import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, test, type APIRequestContext } from "@playwright/test";
import isolationUser from "./isolation-user.json" with { type: "json" };
import { E2E_API_BASE_URL, E2E_D1_DIR, E2E_SETUP_TOKEN, E2E_USER, E2E_WEB_BASE_URL } from "./constants";

const OWNER_PASSWORD = "Senha-E2E12!";
const PDF_BYTES = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
  "utf8",
);

function sqlText(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function executeD1(sql: string): string {
  return execFileSync("pnpm", [
    "exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to", E2E_D1_DIR,
    "--json", "--command", sql,
  ], {
    cwd: resolve(process.cwd(), "apps/api"),
    env: {
      ...process.env,
      CI: "1",
      WRANGLER_SEND_METRICS: "false",
      XDG_CONFIG_HOME: resolve(process.cwd(), ".local/visual-review/plano-15/wrangler-config"),
    },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function queryD1(sql: string): Array<Record<string, unknown>> {
  const output = executeD1(sql);
  const parsed = JSON.parse(output) as Array<{ results?: Array<Record<string, unknown>> }>
    | { results?: Array<Record<string, unknown>> };
  return (Array.isArray(parsed) ? parsed : [parsed]).flatMap((result) => result.results ?? []);
}

function expectD1TriggerFailure(sql: string, message: string) {
  let output = "";
  try {
    output = executeD1(sql);
  } catch (error) {
    const details = error instanceof Error && "stderr" in error
      ? `${error.message}\n${String("stdout" in error ? error.stdout : "")}\n${String(error.stderr)}`
      : String(error);
    expect(details).toContain(message);
    return;
  }
  throw new Error(`A operação D1 deveria falhar com ${message}; saída: ${output}`);
}

async function signIn(api: APIRequestContext, email: string, password: string) {
  const response = await api.post("/api/auth/sign-in/email", {
    headers: { Origin: E2E_WEB_BASE_URL },
    data: { email, password },
  });
  expect(response.status()).toBe(200);
  const session = await api.get("/api/session");
  expect(session.status()).toBe(200);
  return await session.json() as { user: { id: string }; tenant: { id: string } };
}

async function createDocument(api: APIRequestContext, fileName: string, target: { clientId?: string; matterId?: string }) {
  const response = await api.post("/api/documents", {
    headers: { Origin: E2E_WEB_BASE_URL },
    multipart: {
      ...target,
      file: { name: fileName, mimeType: "application/pdf", buffer: PDF_BYTES },
    },
  });
  return response;
}

test("P06: persiste PDFs para cliente e assunto, mantém contexto e nega acesso cruzado", async ({ playwright }) => {
  test.setTimeout(120_000);
  const ownerApi = await playwright.request.newContext({ baseURL: E2E_API_BASE_URL });
  const otherApi = await playwright.request.newContext({ baseURL: E2E_API_BASE_URL });
  try {
    const setup = await ownerApi.post("/api/setup/owner", {
      headers: { Origin: E2E_WEB_BASE_URL, "CF-Connecting-IP": "203.0.113.215" },
      data: { name: E2E_USER.name, email: E2E_USER.email, password: OWNER_PASSWORD, setupToken: E2E_SETUP_TOKEN },
    });
    expect([200, 409]).toContain(setup.status());
    const owner = await signIn(ownerApi, E2E_USER.email, OWNER_PASSWORD);
    const other = await signIn(otherApi, isolationUser.email, isolationUser.password);
    expect(other.tenant.id).not.toBe(owner.tenant.id);

    const clientName = "Cliente fictício P06 documentos";
    const matterTitle = "Assunto fictício P06 documentos";
    const clientResponse = await ownerApi.post("/api/clients", {
      headers: { Origin: E2E_WEB_BASE_URL },
      data: { displayName: clientName, email: null, phone: null },
    });
    expect(clientResponse.status()).toBe(201);
    const client = (await clientResponse.json() as { item: { id: string; updatedAt: string } }).item;
    const matterResponse = await ownerApi.post("/api/matters", {
      headers: { Origin: E2E_WEB_BASE_URL },
      data: { title: matterTitle, description: "Fixture sintética P06", clientId: client.id },
    });
    expect(matterResponse.status()).toBe(201);
    const matter = (await matterResponse.json() as { item: { id: string } }).item;

    const clientUpload = await createDocument(ownerApi, "p06-cliente.pdf", { clientId: client.id });
    expect(clientUpload.status()).toBe(201);
    const clientDocument = (await clientUpload.json() as { item: { id: string; updatedAt: string; clientId: string | null; matterId: string | null } }).item;
    expect(clientDocument).toMatchObject({ clientId: client.id, matterId: null });

    const matterUpload = await createDocument(ownerApi, "p06-assunto.pdf", { matterId: matter.id });
    expect(matterUpload.status()).toBe(201);
    const matterDocument = (await matterUpload.json() as { item: { id: string; updatedAt: string; clientId?: string | null; matterId: string | null } }).item;
    expect(matterDocument).toMatchObject({ matterId: matter.id, clientId: null });

    const persisted = queryD1(`SELECT document_id, tenant_id, client_id, matter_id, status FROM documents
      WHERE tenant_id = ${sqlText(owner.tenant.id)} AND document_id IN (${sqlText(clientDocument.id)}, ${sqlText(matterDocument.id)})
      ORDER BY document_id`);
    expect(persisted).toEqual(expect.arrayContaining([
      { document_id: clientDocument.id, tenant_id: owner.tenant.id, client_id: client.id, matter_id: null, status: "ready" },
      { document_id: matterDocument.id, tenant_id: owner.tenant.id, client_id: null, matter_id: matter.id, status: "ready" },
    ]));

    const listed = await ownerApi.get("/api/documents");
    expect(listed.status()).toBe(200);
    const documents = (await listed.json() as { items: Array<{ id: string; contextLabel?: string; status: string }> }).items;
    expect(documents.find((item) => item.id === clientDocument.id)).toMatchObject({ contextLabel: clientName, status: "ready" });
    expect(documents.find((item) => item.id === matterDocument.id)?.contextLabel).toContain(matterTitle);
    expect(documents.find((item) => item.id === matterDocument.id)?.contextLabel).toContain(clientName);

    const listIds = async (api: typeof ownerApi, query: string) => {
      const response = await api.get(`/api/documents?${query}`);
      expect(response.status()).toBe(200);
      return (await response.json() as { items: { id: string }[] }).items.map(item => item.id);
    };
    expect(await listIds(ownerApi, `clientId=${client.id}`)).toEqual([clientDocument.id]);
    expect(await listIds(ownerApi, `relatedClientId=${client.id}`)).toEqual([matterDocument.id]);
    expect(await listIds(ownerApi, `matterId=${matter.id}`)).toEqual([matterDocument.id]);
    expect(await listIds(otherApi, `relatedClientId=${client.id}`)).toEqual([]);
    expect(await listIds(otherApi, `clientId=${client.id}`)).toEqual([]);
    expect((await ownerApi.get(`/api/documents?clientId=${client.id}&matterId=${matter.id}`)).status()).toBe(400);
    expect((await ownerApi.get(`/api/documents?clientId=${client.id}&clientId=${client.id}`)).status()).toBe(400);

    const archive = await ownerApi.post(`/api/documents/${clientDocument.id}/status`, {
      headers: { Origin: E2E_WEB_BASE_URL },
      data: { status: "archived", expectedUpdatedAt: clientDocument.updatedAt },
    });
    expect(archive.status()).toBe(200);
    expect(await listIds(ownerApi, `clientId=${client.id}`)).toEqual([]);
    expect(await listIds(ownerApi, `clientId=${client.id}&includeArchived=true`)).toEqual([clientDocument.id]);
    const defaultList = await ownerApi.get("/api/documents");
    const defaultDocumentIds = (await defaultList.json() as { items: Array<{ id: string }> }).items.map((item) => item.id);
    expect(defaultDocumentIds).toContain(matterDocument.id);
    expect(defaultDocumentIds).not.toContain(clientDocument.id);
    const withArchived = await ownerApi.get("/api/documents?includeArchived=true");
    const archivedItems = (await withArchived.json() as { items: Array<{ id: string; contextLabel?: string; status: string }> }).items;
    expect(archivedItems.find((item) => item.id === clientDocument.id)).toMatchObject({
      contextLabel: clientName,
      status: "archived",
    });
    expect(queryD1(`SELECT status FROM documents WHERE tenant_id = ${sqlText(owner.tenant.id)} AND document_id = ${sqlText(clientDocument.id)}`))
      .toEqual([{ status: "archived" }]);

    const emptyForeignList = await otherApi.get("/api/documents");
    expect(emptyForeignList.status()).toBe(200);
    expect((await emptyForeignList.json() as { items: unknown[] }).items).toEqual([]);
    for (const documentId of [clientDocument.id, matterDocument.id]) {
      const download = await otherApi.get(`/api/documents/${documentId}/download`);
      expect(download.status()).toBe(404);
      const statusChange = await otherApi.post(`/api/documents/${documentId}/status`, {
        headers: { Origin: E2E_WEB_BASE_URL },
        data: { status: "archived", expectedUpdatedAt: matterDocument.updatedAt },
      });
      expect(statusChange.status()).toBe(404);
    }
    for (const target of [{ clientId: client.id }, { matterId: matter.id }]) {
      const foreignLink = await createDocument(otherApi, "p06-vinculo-cruzado.pdf", target);
      expect(foreignLink.status()).toBe(404);
      expect(await foreignLink.json()).toMatchObject({ error: "document_link_unavailable" });
    }

    const archivedClientResponse = await ownerApi.post("/api/clients", {
      headers: { Origin: E2E_WEB_BASE_URL },
      data: { displayName: "Cliente arquivado fictício P06", email: null, phone: null },
    });
    expect(archivedClientResponse.status()).toBe(201);
    const archivedClient = (await archivedClientResponse.json() as { item: { id: string; updatedAt: string } }).item;
    const archiveClientResponse = await ownerApi.post(`/api/clients/${archivedClient.id}/status`, {
      headers: { Origin: E2E_WEB_BASE_URL },
      data: { status: "archived", expectedUpdatedAt: archivedClient.updatedAt },
    });
    expect(archiveClientResponse.status()).toBe(200);

    const migration = queryD1(`SELECT name FROM d1_migrations WHERE name = '0047_document_client.sql'`);
    expect(migration).toEqual([{ name: "0047_document_client.sql" }]);
    expect(queryD1("SELECT name FROM pragma_table_info('documents') WHERE name = 'client_id'")).toEqual([{ name: "client_id" }]);
    expect(queryD1("SELECT name FROM sqlite_schema WHERE type = 'trigger' AND name GLOB 'document_client_*' ORDER BY name"))
      .toEqual([
        { name: "document_client_delete" },
        { name: "document_client_insert" },
        { name: "document_client_move" },
        { name: "document_client_update" },
      ]);

    expectD1TriggerFailure(`INSERT INTO documents (
      tenant_id, document_id, matter_id, case_id, object_key, file_name, mime_type, byte_size, sha256,
      encryption_key_version, encryption_iv, status, created_at, updated_at, created_by_user_id, updated_by_user_id, client_id
    ) VALUES (
      ${sqlText(owner.tenant.id)}, 'p06-invalid-client-insert', NULL, NULL,
      ${sqlText(`tenants/${owner.tenant.id}/documents/p06-invalid-client-insert.enc`)}, 'invalid.pdf',
      'application/pdf', 8, ${sqlText("0".repeat(64))}, 1, 'AAAAAAAAAAAAAAAA', 'failed',
      '2026-12-13T12:00:00.000Z', '2026-12-13T12:00:00.000Z', ${sqlText(owner.user.id)}, ${sqlText(owner.user.id)}, ${sqlText(archivedClient.id)}
    )`, "invalid_document_client");
    expectD1TriggerFailure(`UPDATE documents SET client_id = ${sqlText(archivedClient.id)}
      WHERE tenant_id = ${sqlText(owner.tenant.id)} AND document_id = ${sqlText(clientDocument.id)}`, "invalid_document_client");
    expectD1TriggerFailure(`DELETE FROM clients WHERE tenant_id = ${sqlText(owner.tenant.id)} AND client_id = ${sqlText(client.id)}`, "client_has_documents");
    expectD1TriggerFailure(`UPDATE clients SET client_id = 'p06-client-renamed'
      WHERE tenant_id = ${sqlText(owner.tenant.id)} AND client_id = ${sqlText(client.id)}`, "client_has_documents");
  } finally {
    await ownerApi.dispose();
    await otherApi.dispose();
  }
});
