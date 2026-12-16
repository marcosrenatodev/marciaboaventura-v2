import { expect, test, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  E2E_API_BASE_URL,
  E2E_D1_DIR,
  E2E_SETUP_TOKEN,
  E2E_USER,
  E2E_WEB_BASE_URL,
} from "./constants";

const OWNER_PASSWORD = E2E_USER.password;
const MEMBER = {
  name: "Equipe Fictícia E2E",
  password: "Conta-Membro-E2E-2026-Somente",
};
const CLIENT_NAME = "Cliente de teste fictício E2E";

const apiRequire = createRequire(resolve(process.cwd(), "apps/api/package.json"));
const { hashPassword } = apiRequire("better-auth/crypto") as { hashPassword: (password: string) => Promise<string> };

function sqlText(value: string) {
  return `'${value.replaceAll("'", "''")}'`;
}

function executeE2eSql(sql: string) {
  execFileSync("pnpm", ["exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to", E2E_D1_DIR, "--command", sql], {
    cwd: resolve(process.cwd(), "apps/api"),
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
    stdio: "pipe",
  });
}

async function createOwnerIfNeeded(page: Page) {
  const response = await page.request.post(`${E2E_API_BASE_URL}/api/setup/owner`, {
    headers: { Origin: E2E_WEB_BASE_URL },
    data: { name: E2E_USER.name, email: E2E_USER.email, password: OWNER_PASSWORD, setupToken: E2E_SETUP_TOKEN },
  });
  if (response.status() !== 200 && response.status() !== 409) {
    throw new Error(`Não foi possível preparar a conta sintética do E2E (${response.status()}).`);
  }
}

async function createSyntheticClient(page: Page, displayName: string) {
  const response = await page.request.post(`${E2E_API_BASE_URL}/api/clients`, {
    headers: { Origin: E2E_WEB_BASE_URL },
    data: { displayName, email: null, phone: null },
  });
  expect(response.status()).toBe(201);
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/");
  const signedIn = page.getByRole("button", { name: "Sair da conta", exact: true });
  const welcome = page.getByRole("heading", { name: "Acesse o escritório", exact: true });
  await expect.poll(async () => {
    if (await signedIn.isVisible().catch(() => false)) return "signed-in";
    if (await welcome.isVisible().catch(() => false)) return "sign-in";
    return "loading";
  }, { timeout: 20_000 }).not.toBe("loading");
  if (await signedIn.isVisible().catch(() => false)) return;
  await expect(welcome).toBeVisible();
  await page.getByRole("button", { name: "Entrar com e-mail" }).click();
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
}

async function seedMember(page: Page, email: string, name: string) {
  const response = await page.request.get(`${E2E_API_BASE_URL}/api/session`);
  expect(response.status()).toBe(200);
  const session = await response.json() as { user: { id: string }; tenant: { id: string } };
  const userId = randomUUID();
  const accountId = randomUUID();
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(MEMBER.password);
  executeE2eSql(`
    INSERT INTO user (id, name, email, emailVerified, image, createdAt, updatedAt)
      VALUES (${sqlText(userId)}, ${sqlText(name)}, ${sqlText(email)}, 0, NULL, ${sqlText(now)}, ${sqlText(now)});
    INSERT INTO account (id, accountId, providerId, userId, password, createdAt, updatedAt)
      VALUES (${sqlText(accountId)}, ${sqlText(userId)}, 'credential', ${sqlText(userId)}, ${sqlText(passwordHash)}, ${sqlText(now)}, ${sqlText(now)});
    INSERT INTO tenant_memberships (tenant_id, user_id, role)
      VALUES (${sqlText(session.tenant.id)}, ${sqlText(userId)}, 'member');
  `);
  return { tenantId: session.tenant.id, userId };
}

async function openProcesses(page: Page) {
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
  await dismissGuides(page);
  const viewport = page.viewportSize();
  const label = viewport && viewport.width < 1024 ? "Navegação principal" : "Áreas do escritório";
  const navigation = page.getByRole("tablist", { name: label }).filter({ visible: true });
  const tab = navigation.getByRole("tab", { name: "Processos", exact: true });
  if (await tab.isVisible().catch(() => false)) await tab.click();
  await expect(visibleByTestId(page, "court-case-scope-picker-trigger")).toBeVisible();
  await dismissGuides(page);
}

async function dismissGuides(page: Page) {
  const skipTour = page.getByRole("button", { name: "Pular tour", exact: true });
  await skipTour.waitFor({ state: "visible", timeout: 1_000 }).catch(() => undefined);
  if (await skipTour.isVisible().catch(() => false)) {
    await skipTour.click();
    await expect(skipTour).toHaveCount(0);
  }
  const closeScreenGuide = page.getByRole("button", { name: "Fechar guia desta tela", exact: true });
  await closeScreenGuide.waitFor({ state: "visible", timeout: 1_000 }).catch(() => undefined);
  if (await closeScreenGuide.isVisible().catch(() => false)) {
    await closeScreenGuide.click();
    await expect(closeScreenGuide).toHaveCount(0);
  }
}

async function openWorkspaceTab(page: Page, name: "Processos" | "Financeiro") {
  await dismissGuides(page);
  const viewport = page.viewportSize();
  const label = viewport && viewport.width < 1024 ? "Navegação principal" : "Áreas do escritório";
  const tab = page.getByRole("tablist", { name: label }).filter({ visible: true }).getByRole("tab", { name, exact: true }).filter({ visible: true });
  await expect(tab).toBeVisible();
  await tab.click();
  if (name === "Processos") await expect(visibleByTestId(page, "court-case-scope-picker-trigger")).toBeVisible();
  else await expect(visibleByTestId(page, "finance-scope-filter")).toBeVisible();
  await dismissGuides(page);
}

async function chooseScope(page: Page, scope: "mine" | "working" | "all") {
  const picker = page.getByTestId("court-case-scope-picker").filter({ visible: true }).last();
  const trigger = picker.getByTestId("court-case-scope-picker-trigger");
  await trigger.click();
  const option = scope === "mine" ? "Meus processos" : scope === "working" ? "Processos em que trabalho" : "Todos do escritório";
  const scopeResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/court-cases" && url.searchParams.get("scope") === scope;
  });
  const optionIndex = scope === "mine" ? 1 : scope === "working" ? 2 : 3;
  const selectedOption = picker.getByTestId(`court-case-scope-picker-option-${optionIndex}`);
  await expect(selectedOption).toHaveAccessibleName(option);
  await selectedOption.click();
  expect((await scopeResponse).status()).toBe(200);
  await expect(trigger).toHaveAccessibleName(`Visão dos processos: ${option}`);
}

async function createProcess(page: Page, label: string, leadName: string | null, clientName?: string) {
  await page.getByRole("button", { name: "Novo processo", exact: true }).click();
  await expect(page.getByTestId("court-case-form")).toBeVisible();
  await page.getByTestId("court-picker-trigger").click();
  await page.getByTestId("court-option-TJPR").click();
  await page.getByLabel("Estado ou região do processo").fill("Demonstração E2E");
  await page.getByLabel("Identificação curta, opcional").fill(label);
  if (clientName) {
    await page.getByTestId("court-case-client-picker-trigger").click();
    await fillRelationSearchIfVisible(page, "court-case-client-picker", clientName);
    await page.getByRole("option", { name: clientName, exact: true }).click();
  }
  await page.getByTestId("court-case-assignment-picker").scrollIntoViewIfNeeded();
  const leadPicker = page.getByTestId("court-case-assignment-picker-lead-trigger");
  if (leadName === null) {
    await leadPicker.click();
    await page.getByRole("option", { name: "Sem responsável", exact: true }).click();
  } else if (leadName !== E2E_USER.name) {
    await leadPicker.click();
    await fillRelationSearchIfVisible(page, "court-case-assignment-picker-lead", leadName);
    await page.getByRole("option", { name: leadName, exact: true }).click();
  }
  await expect(leadPicker).toHaveAccessibleName(`Responsável principal: ${leadName ?? "Sem responsável"}`);
  await page.getByRole("button", { name: "Cadastrar processo", exact: true }).click();
  await expect(page.getByText("Processo cadastrado.", { exact: true })).toBeVisible({ timeout: 15_000 });
}

async function createSyntheticHonorariumPlan(page: Page, clientName: string, caseLabel: string) {
  const [clientResponse, caseResponse] = await Promise.all([
    page.request.get(`${E2E_API_BASE_URL}/api/clients`),
    page.request.get(`${E2E_API_BASE_URL}/api/court-cases?scope=all`),
  ]);
  expect(clientResponse.status()).toBe(200);
  expect(caseResponse.status()).toBe(200);
  const clients = await clientResponse.json() as { items: { id: string; displayName: string }[] };
  const cases = await caseResponse.json() as { items: { id: string; label: string | null }[] };
  const clientId = clients.items.find((item) => item.displayName === clientName)?.id;
  const caseId = cases.items.find((item) => item.label === caseLabel)?.id;
  expect(clientId).toBeTruthy();
  expect(caseId).toBeTruthy();
  const firstDue = new Date();
  firstDue.setUTCDate(firstDue.getUTCDate() + 7);
  const firstDueOn = `${firstDue.getUTCFullYear()}-${String(firstDue.getUTCMonth() + 1).padStart(2, "0")}-${String(firstDue.getUTCDate()).padStart(2, "0")}`;
  const response = await page.request.post(`${E2E_API_BASE_URL}/api/honorarium-plans`, {
    headers: { Origin: E2E_WEB_BASE_URL },
    data: {
      clientId, caseId, description: "Plano sintético vinculado ao processo E2E", totalCents: 30_000,
      installmentCount: 1, firstDueOn, idempotencyKey: randomUUID(),
    },
  });
  expect(response.status()).toBe(201);
}

async function capture(page: Page, testInfo: TestInfo, name: string) {
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const bytes = await page.screenshot({ fullPage: false, animations: "disabled" });
  const path = resolve(".local/visual-review/processos-honorarios/frente-a", `${name}-${testInfo.project.name}.png`);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
  await testInfo.attach(name, { body: bytes, contentType: "image/png" });
}

async function expectNoHorizontalOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport + 1);
}

function visibleByTestId(page: Page, testId: string) {
  return page.getByTestId(testId).filter({ visible: true });
}

async function fillRelationSearchIfVisible(page: Page, pickerTestId: string, query: string) {
  const search = page.getByTestId(`${pickerTestId}-search`);
  if (await search.isVisible().catch(() => false)) await search.fill(query);
}

function visibleCaseRow(page: Page, label: string) {
  return page.getByRole("button", { name: `Abrir ficha do processo: ${label}`, exact: true }).filter({ visible: true });
}

async function newMemberContext(browserContext: BrowserContext, viewport: { width: number; height: number }) {
  const browser = browserContext.browser();
  if (!browser) throw new Error("O navegador Playwright não está disponível.");
  const mobile = viewport.width < 480;
  return browser.newContext({
    baseURL: E2E_WEB_BASE_URL,
    viewport,
    isMobile: mobile,
    hasTouch: mobile,
    timezoneId: "America/Sao_Paulo",
  });
}

test("atribuições manuais filtram as três visões em desktop e celular", async ({ page, context, browser }, testInfo) => {
  test.setTimeout(240_000);
  const fixtureSuffix = testInfo.project.name;
  const clientName = `${CLIENT_NAME} ${fixtureSuffix}`;
  const memberName = `${MEMBER.name} ${fixtureSuffix}`;
  await createOwnerIfNeeded(page);
  await signIn(page, E2E_USER.email, OWNER_PASSWORD);
  await createSyntheticClient(page, clientName);
  const memberEmail = `equipe-processos-${testInfo.project.name}@example.test`;
  const member = await seedMember(page, memberEmail, memberName);
  await page.reload();
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
  await openProcesses(page);
  const teamProcess = `E2E processo da equipe fictícia ${fixtureSuffix}`;
  const sharedProcess = `E2E processo com colaboração fictícia ${fixtureSuffix}`;
  const unassignedProcess = `E2E processo sem atribuição ${fixtureSuffix}`;
  await createProcess(page, teamProcess, memberName);
  await chooseScope(page, "all");
  await expect(visibleCaseRow(page, teamProcess)).toBeVisible();
  await createProcess(page, sharedProcess, E2E_USER.name, clientName);
  await createProcess(page, unassignedProcess, null);
  await expect(visibleCaseRow(page, unassignedProcess)).toBeVisible();
  await createSyntheticHonorariumPlan(page, clientName, sharedProcess);

  await visibleCaseRow(page, sharedProcess).click();
  await expect(visibleByTestId(page, "court-case-assignments-panel")).toBeVisible();
  await page.getByTestId("court-case-assignments-edit").click();
  const collaborator = page.getByRole("checkbox", { name: memberName, exact: true });
  await expect(collaborator).toBeVisible();
  const target = await collaborator.boundingBox();
  expect(target?.height).toBeGreaterThanOrEqual(48);
  await collaborator.click();
  await expect(collaborator).toHaveAttribute("aria-checked", "true");

  let assignmentWrites = 0;
  const failedWrite = `${E2E_API_BASE_URL}/api/court-cases/*/assignments`;
  await page.route(failedWrite, async (route) => {
    if (route.request().method() !== "PUT" || assignmentWrites > 0) return route.continue();
    assignmentWrites += 1;
    return route.fulfill({
      status: 503,
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": E2E_WEB_BASE_URL, "Access-Control-Allow-Credentials": "true" },
      body: JSON.stringify({ error: "synthetic_assignment_unavailable" }),
    });
  });
  await page.getByTestId("court-case-assignments-save").click();
  await expect(page.getByText(/rascunho continua aberto/u)).toBeVisible();
  await expect(collaborator).toHaveAttribute("aria-checked", "true");
  await page.unroute(failedWrite);
  await page.getByTestId("court-case-assignments-save").click();
  await expect(page.getByText("Responsabilidades atualizadas.", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(`Colaboradores: ${memberName}`, { exact: true })).toBeVisible();
  await expect(visibleByTestId(page, "court-case-finance-summary")).toBeVisible();
  await expect(visibleByTestId(page, "court-case-financial-totals")).toBeVisible();
  await expect(visibleByTestId(page, "court-case-finance-summary").getByText("Plano sintético vinculado ao processo E2E", { exact: true })).toBeVisible();
  await expect(visibleByTestId(page, "court-case-financial-totals").getByText(/300,00/u)).toBeVisible();
  await page.getByRole("button", { name: "Ver financeiro filtrado por este processo", exact: true }).click();
  await dismissGuides(page);
  const financeFilter = visibleByTestId(page, "finance-scope-filter");
  await expect(financeFilter).toBeVisible();
  await expect(financeFilter).toContainText(`Processo: ${sharedProcess}`);
  await openWorkspaceTab(page, "Processos");
  await visibleCaseRow(page, sharedProcess).click();
  await expect(visibleByTestId(page, "court-case-finance-summary")).toBeVisible();
  await visibleByTestId(page, "court-case-finance-summary").scrollIntoViewIfNeeded();
  await capture(page, testInfo, "ficha-resumo-financeiro");
  await visibleByTestId(page, "court-case-assignments-panel").scrollIntoViewIfNeeded();
  await expectNoHorizontalOverflow(page);
  await capture(page, testInfo, "ficha-atribuicoes");

  await page.getByRole("button", { name: "Voltar para processos", exact: true }).filter({ visible: true }).click();
  const caseSearch = page.getByRole("textbox", { name: "Buscar processos cadastrados" }).filter({ visible: true });
  await caseSearch.fill("E2E processo");
  await chooseScope(page, "mine");
  await expect(visibleCaseRow(page, sharedProcess)).toBeVisible();
  await expect(visibleCaseRow(page, sharedProcess)).toHaveCount(1);
  await expect(visibleCaseRow(page, teamProcess)).toHaveCount(0);
  await expect(caseSearch).toHaveValue("E2E processo");
  await expect(page.getByRole("tablist", { name: "Status dos processos" }).filter({ visible: true })
    .getByRole("tab", { name: "Ativos" }).filter({ visible: true })).toHaveAttribute("aria-selected", "true");
  await expectNoHorizontalOverflow(page);
  await capture(page, testInfo, "meus-processos");

  await chooseScope(page, "working");
  await expect(visibleCaseRow(page, sharedProcess)).toHaveCount(1);
  await expect(visibleCaseRow(page, teamProcess)).toHaveCount(0);
  await expect(visibleCaseRow(page, unassignedProcess)).toHaveCount(0);
  await chooseScope(page, "all");
  await expect(visibleCaseRow(page, sharedProcess)).toBeVisible();
  await expect(visibleCaseRow(page, teamProcess)).toBeVisible();
  await expect(visibleCaseRow(page, unassignedProcess)).toBeVisible();

  await visibleCaseRow(page, teamProcess).click();
  await expect(page.getByText("Não há planos de honorários vinculados a este processo.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Voltar para processos", exact: true }).filter({ visible: true }).click();
  await chooseScope(page, "all");

  await page.getByRole("tablist", { name: "Coleções do escritório" }).filter({ visible: true })
    .getByRole("tab", { name: "Clientes", exact: true }).filter({ visible: true }).click();
  const clientFinanceAction = page.getByRole("button", { name: `Ver financeiro: ${clientName}`, exact: true }).filter({ visible: true });
  await expect(clientFinanceAction).toBeVisible();
  expect((await clientFinanceAction.boundingBox())?.height).toBeGreaterThanOrEqual(48);
  await capture(page, testInfo, "clientes-ver-financeiro");
  await clientFinanceAction.click();
  await dismissGuides(page);
  const clientFinanceFilter = visibleByTestId(page, "finance-scope-filter");
  await expect(clientFinanceFilter).toBeVisible();
  await expect(clientFinanceFilter).toContainText(`Cliente: ${clientName}`);

  const viewport = page.viewportSize();
  if (!viewport) throw new Error("Viewport Playwright não configurado.");
  const memberContext = await newMemberContext(context, viewport);
  try {
    const memberPage = await memberContext.newPage();
    await signIn(memberPage, memberEmail, MEMBER.password);
    await openProcesses(memberPage);
    await memberPage.getByRole("textbox", { name: "Buscar processos cadastrados" }).filter({ visible: true }).fill("E2E processo");
    await expect(visibleCaseRow(memberPage, teamProcess)).toBeVisible();
    await expect(visibleCaseRow(memberPage, sharedProcess)).toHaveCount(0);
    await expect(visibleCaseRow(memberPage, unassignedProcess)).toHaveCount(0);
    await capture(memberPage, testInfo, "meus-processos-equipe");

    await chooseScope(memberPage, "working");
    await expect(visibleCaseRow(memberPage, teamProcess)).toBeVisible();
    await expect(visibleCaseRow(memberPage, unassignedProcess)).toHaveCount(0);
    const sharedRow = visibleCaseRow(memberPage, sharedProcess);
    await expect(sharedRow).toBeVisible();
    await expect(memberPage.getByText(/Você: colaboração/u)).toBeVisible();
    await expect(sharedRow).toBeInViewport();
    await expectNoHorizontalOverflow(memberPage);
    await capture(memberPage, testInfo, "processos-em-que-trabalho");

    await chooseScope(memberPage, "all");
    await expect(visibleCaseRow(memberPage, sharedProcess)).toBeVisible();
    await expect(visibleCaseRow(memberPage, teamProcess)).toBeVisible();
    await expect(visibleCaseRow(memberPage, unassignedProcess)).toBeVisible();
    await capture(memberPage, testInfo, "todos-do-escritorio");

    await chooseScope(memberPage, "working");
    await visibleCaseRow(memberPage, sharedProcess).click();
    await expect(visibleByTestId(memberPage, "court-case-assignments-panel")).toBeVisible();
    await expect(memberPage.getByTestId("court-case-assignments-edit")).toHaveCount(0);
    await expect(memberPage.getByText(`Responsável principal: ${E2E_USER.name}`, { exact: true })).toBeVisible();
    await expect(memberPage.getByText(`Colaboradores: ${memberName}`, { exact: true })).toBeVisible();
    await expect(visibleByTestId(memberPage, "court-case-finance-summary")).toHaveCount(0);
    await memberPage.getByRole("button", { name: "Voltar para processos", exact: true }).filter({ visible: true }).click();
    await memberPage.getByRole("tablist", { name: "Coleções do escritório" }).filter({ visible: true })
      .getByRole("tab", { name: "Clientes", exact: true }).filter({ visible: true }).click();
    await expect(memberPage.getByText(clientName, { exact: true })).toBeVisible();
    await expect(memberPage.getByRole("button", { name: `Ver financeiro: ${clientName}`, exact: true })).toHaveCount(0);
  } finally {
    await memberContext.close();
  }

  expect(member.userId).toBeTruthy();
});
