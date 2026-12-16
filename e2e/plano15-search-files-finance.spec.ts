import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { expect, test, type APIRequestContext } from "@playwright/test";
import isolationUser from "./isolation-user.json" with { type: "json" };
import { E2E_API_BASE_URL, E2E_D1_DIR, E2E_WEB_BASE_URL } from "./constants";
import { apiCookieHeader, dismissGuides, signInOwner } from "./office-session";

const PASSWORD = "Senha-E2E12!";
const MEMBER_PASSWORD = "Membro-E2E12!";
const PDF_BYTES = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
  "utf8",
);
const apiRequire = createRequire(resolve(process.cwd(), "apps/api/package.json"));
const { hashPassword } = apiRequire("better-auth/crypto") as { hashPassword(password: string): Promise<string> };

type SearchItem = { type: "document" | "financial"; id: string; title: string; archived: boolean };
type SearchPage = { items: SearchItem[]; nextCursor: string | null; checkedAt: string };
type SearchBody = {
  term: string;
  purpose: "find";
  includeArchived: false;
  scope: "all";
  types: ["financial", "document"];
};
type UiSearchBody = {
  term: string;
  purpose: "find";
  includeArchived: boolean;
  scope: "all" | "mine" | "working";
  types: string[];
};

function sqlText(value: string) {
  return `'${value.replaceAll("'", "''")}'`;
}

function executeD1(sql: string) {
  return execFileSync("pnpm", [
    "exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to", E2E_D1_DIR,
    "--json", "--command", sql,
  ], {
    cwd: resolve(process.cwd(), "apps/api"),
    env: {
      ...process.env,
      CI: "1",
      WRANGLER_SEND_METRICS: "false",
      XDG_CONFIG_HOME: resolve(process.cwd(), ".local/visual-review/plano-15/P03/wrangler-config"),
    },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function todayInSaoPaulo() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: "year" | "month" | "day") => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

async function workspaceSearch(api: APIRequestContext, term: string) {
  const body: SearchBody = {
    term,
    purpose: "find",
    includeArchived: false,
    scope: "all",
    types: ["financial", "document"],
  };
  const response = await api.post(`${E2E_API_BASE_URL}/api/workspace-search`, {
    headers: { Origin: E2E_WEB_BASE_URL },
    data: body,
  });
  expect(response.status()).toBe(200);
  return (await response.json() as { item: SearchPage }).item;
}

async function createMember(tenantId: string, suffix: string) {
  const userId = `p15-search-member-${suffix}`;
  const email = `${userId}@example.test`;
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(MEMBER_PASSWORD);
  executeD1(`INSERT INTO user (id, name, email, emailVerified, image, createdAt, updatedAt)
      VALUES (${sqlText(userId)}, 'Membro fictício da busca', ${sqlText(email)}, 0, NULL, ${sqlText(now)}, ${sqlText(now)});
    INSERT INTO account (id, accountId, providerId, userId, accessToken, refreshToken, idToken,
      accessTokenExpiresAt, refreshTokenExpiresAt, scope, password, createdAt, updatedAt)
      VALUES (${sqlText(userId)}, ${sqlText(userId)}, 'credential', ${sqlText(userId)}, NULL, NULL, NULL,
        NULL, NULL, NULL, ${sqlText(passwordHash)}, ${sqlText(now)}, ${sqlText(now)});
    INSERT INTO tenant_memberships (tenant_id, user_id, role) VALUES (${sqlText(tenantId)}, ${sqlText(userId)}, 'member');`);
  return { userId, email };
}

async function signInApi(api: APIRequestContext, email: string, password: string) {
  const response = await api.post(`${E2E_API_BASE_URL}/api/auth/sign-in/email`, {
    headers: { Origin: E2E_WEB_BASE_URL },
    data: { email, password },
  });
  expect(response.status()).toBe(200);
  const sessionResponse = await api.get(`${E2E_API_BASE_URL}/api/session`);
  expect(sessionResponse.status()).toBe(200);
  return await sessionResponse.json() as { tenant: { id: string; role: string }; user: { id: string } };
}

test("P03: Hoje encontra PDF e lançamento fora da lista, abre pelo ID e remove o filtro", async ({ page, request, playwright }, testInfo) => {
  test.setTimeout(180_000);
  const suffix = `${Date.now()}-${testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop"}`;
  const searchTerm = `P15 ${suffix}`;
  const fileName = `${searchTerm} arquivo.pdf`;
  const financialDescription = `${searchTerm} receita do dia`;
  const memberApi = await playwright.request.newContext({ baseURL: E2E_API_BASE_URL });
  const otherOfficeApi = await playwright.request.newContext({ baseURL: E2E_API_BASE_URL });

  try {
    await signInOwner(page, request);
    await dismissGuides(page);
    const cookie = await apiCookieHeader(page);
    const sessionResponse = await request.get(`${E2E_API_BASE_URL}/api/session`, { headers: { Cookie: cookie } });
    expect(sessionResponse.status()).toBe(200);
    const owner = await sessionResponse.json() as { tenant: { id: string }; user: { id: string } };

    const upload = await request.post(`${E2E_API_BASE_URL}/api/documents`, {
      headers: { Cookie: cookie, Origin: E2E_WEB_BASE_URL },
      multipart: { file: { name: fileName, mimeType: "application/pdf", buffer: PDF_BYTES } },
    });
    expect(upload.status()).toBe(201);
    const document = (await upload.json() as { item: { id: string; fileName: string; status: string } }).item;
    expect(document).toMatchObject({ fileName, status: "ready" });

    const entryId = `p15-search-fin-${suffix}`;
    const today = todayInSaoPaulo();
    const now = new Date().toISOString();
    executeD1(`INSERT INTO financial_entries (
      tenant_id, entry_id, matter_id, case_id, client_id, plan_id, installment_no, installment_count, owner_only,
      kind, description, amount_cents, currency, status, due_on, occurred_at, timezone, category,
      created_at, updated_at, deleted_at, created_by_user_id, updated_by_user_id
    ) VALUES (
      ${sqlText(owner.tenant.id)}, ${sqlText(entryId)}, NULL, NULL, NULL, NULL, NULL, NULL, 1,
      'income', ${sqlText(financialDescription)}, 12500, 'BRL', 'planned', ${sqlText(today)}, NULL,
      'America/Sao_Paulo', 'Fixture sintética P03', ${sqlText(now)}, ${sqlText(now)}, NULL,
      ${sqlText(owner.user.id)}, ${sqlText(owner.user.id)}
    );`);

    // The direct API check uses exactly the narrow document/finance query specified for this route.
    const ownerApiSearch = await workspaceSearch(page.request, searchTerm);
    expect(ownerApiSearch.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: "document", id: document.id, title: fileName, archived: false }),
      expect.objectContaining({ type: "financial", id: entryId, title: financialDescription, archived: false }),
    ]));

    const uiSearchRequests: UiSearchBody[] = [];
    page.on("request", (event) => {
      const url = new URL(event.url());
      if (url.origin !== new URL(E2E_API_BASE_URL).origin || url.pathname !== "/api/workspace-search" || event.method() !== "POST") return;
      try { uiSearchRequests.push(event.postDataJSON() as UiSearchBody); } catch { /* A malformed request is asserted by the visible result timeout. */ }
    });

    const todaySearch = page.getByPlaceholder("Nome, processo ou palavra-chave");
    await expect(todaySearch).toBeVisible();
    await todaySearch.fill(searchTerm);
    const openFile = page.getByRole("button", { name: `Abrir arquivo: ${fileName}`, exact: true });
    await expect(openFile).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => uiSearchRequests.some((body) => body.term === searchTerm)).toBe(true);
    const uiSearch = uiSearchRequests.find((body) => body.term === searchTerm)!;
    expect(uiSearch).toMatchObject({ purpose: "find", includeArchived: false });
    expect(["all", "mine", "working"]).toContain(uiSearch.scope);
    expect(uiSearch.types).toContain("document");
    expect(uiSearch.types).toContain("financial");
    await expect(page.getByRole("button", { name: `Abrir receita: ${financialDescription}`, exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("hoje-busca-pdf-financeiro.png"), fullPage: true });

    await openFile.click();
    await expect(page).toHaveURL((url) => url.pathname === "/arquivos" && url.searchParams.get("item") === document.id);
    await dismissGuides(page);
    await expect(page.getByText("Arquivo selecionado em Hoje", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: fileName, exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("arquivo-selecionado.png"), fullPage: true });
    await page.getByRole("button", { name: "Ver todos os arquivos", exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/arquivos" && !url.searchParams.has("item"));
    await expect(page.getByRole("heading", { name: fileName, exact: true })).toBeVisible();

    await page.goto("/");
    await dismissGuides(page);
    await page.getByPlaceholder("Nome, processo ou palavra-chave").fill(searchTerm);
    const openFinancial = page.getByRole("button", { name: `Abrir receita: ${financialDescription}`, exact: true });
    await expect(openFinancial).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: testInfo.outputPath("hoje-busca-lancamento.png"), fullPage: true });
    await openFinancial.click();
    await expect(page).toHaveURL((url) => url.pathname === "/financeiro" && url.searchParams.get("entryId") === entryId);
    await dismissGuides(page);
    await expect(page.getByText("Lançamento selecionado em Hoje", { exact: true })).toBeVisible();
    const selectedEntry = page.getByTestId("financial-entry-row").filter({ hasText: financialDescription });
    await expect(selectedEntry).toBeVisible();
    await expect(selectedEntry).toContainText(financialDescription);
    await page.screenshot({ path: testInfo.outputPath("lancamento-selecionado.png"), fullPage: true });
    await page.getByRole("button", { name: "Ver todos os lançamentos", exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/financeiro" && !url.searchParams.has("entryId"));
    await expect(page.getByTestId("financial-entry-row").filter({ hasText: financialDescription })).toBeVisible();

    if (testInfo.project.name === "desktop-chromium") {
      const member = await createMember(owner.tenant.id, suffix);
      const memberSession = await signInApi(memberApi, member.email, MEMBER_PASSWORD);
      expect(memberSession.tenant).toMatchObject({ id: owner.tenant.id, role: "member" });
      const memberSearch = await workspaceSearch(memberApi, searchTerm);
      expect(memberSearch.items.map((item) => item.type)).toContain("document");
      expect(memberSearch.items.some((item) => item.type === "financial" && item.id === entryId)).toBe(false);
      const memberEntryList = await memberApi.get(`${E2E_API_BASE_URL}/api/financial-entries?entryId=${encodeURIComponent(entryId)}`);
      expect(memberEntryList.status()).toBe(200);
      expect((await memberEntryList.json() as { items: unknown[] }).items).toEqual([]);

      const otherSession = await signInApi(otherOfficeApi, isolationUser.email, isolationUser.password);
      expect(otherSession.tenant.id).not.toBe(owner.tenant.id);
      const otherOfficeSearch = await workspaceSearch(otherOfficeApi, searchTerm);
      expect(otherOfficeSearch.items.some((item) => item.type === "document" && item.id === document.id)).toBe(false);
      expect(otherOfficeSearch.items).toEqual([]);
      const otherEntryList = await otherOfficeApi.get(`${E2E_API_BASE_URL}/api/financial-entries?entryId=${encodeURIComponent(entryId)}`);
      expect(otherEntryList.status()).toBe(200);
      expect((await otherEntryList.json() as { items: unknown[] }).items).toEqual([]);
      const otherDocumentList = await otherOfficeApi.get(`${E2E_API_BASE_URL}/api/documents?itemId=${encodeURIComponent(document.id)}`);
      expect(otherDocumentList.status()).toBe(200);
      expect((await otherDocumentList.json() as { items: unknown[] }).items).toEqual([]);
    }
  } finally {
    await memberApi.dispose();
    await otherOfficeApi.dispose();
  }
});
