import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  E2E_API_BASE_URL,
  E2E_SETUP_TOKEN,
  E2E_USER,
  E2E_WEB_BASE_URL,
} from "./constants";

const SYNTHETIC_CLIENT_NAME = "Pessoa fictícia";
const SYNTHETIC_OAB_BY_PROJECT: Record<string, string> = {
  "desktop-chromium": "444444",
  "mobile-chromium": "444445",
  "mobile-webkit": "444446",
};
const OWNER_PASSWORD = E2E_USER.password;

async function activeVisible(locator: Locator, description: string): Promise<Locator> {
  for (let index = 0; index < await locator.count(); index += 1) {
    const candidate = locator.nth(index);
    if (await candidate.isVisible().catch(() => false)
      && await candidate.evaluate((element) => !element.closest("[inert]"))) return candidate;
  }
  throw new Error(`Não encontrei ${description} visível na aba ativa.`);
}

async function waitForActiveVisible(locator: Locator, description: string): Promise<Locator> {
  await expect.poll(async () => {
    for (let index = 0; index < await locator.count(); index += 1) {
      const candidate = locator.nth(index);
      if (await candidate.isVisible().catch(() => false)
        && await candidate.evaluate((element) => !element.closest("[inert]")).catch(() => false)) return true;
    }
    return false;
  }).toBe(true);
  return activeVisible(locator, description);
}

async function activeSessionBar(page: Page): Promise<Locator> {
  return waitForActiveVisible(page.getByTestId("workspace-session-bar"), "a barra da sessão");
}

async function dismissGuides(page: Page) {
  const skipTour = page.getByRole("button", { name: "Pular tour", exact: true });
  if (await skipTour.isVisible().catch(() => false)) {
    await skipTour.click();
    await expect(skipTour).toHaveCount(0);
  }
  const closeScreenGuide = page.getByRole("button", { name: "Fechar guia desta tela", exact: true });
  if (await closeScreenGuide.isVisible().catch(() => false)) {
    await closeScreenGuide.click();
    await expect(closeScreenGuide).toHaveCount(0);
  }
}

async function signInAsOwner(page: Page) {
  const setup = await page.request.post(`${E2E_API_BASE_URL}/api/setup/owner`, {
    headers: { Origin: E2E_WEB_BASE_URL },
    data: { name: E2E_USER.name, email: E2E_USER.email, password: OWNER_PASSWORD, setupToken: E2E_SETUP_TOKEN },
  });
  expect([200, 409]).toContain(setup.status());

  await page.goto("/");
  const signedIn = page.getByRole("button", { name: "Sair da conta", exact: true });
  const welcome = page.getByRole("heading", { name: "Acesse o escritório", exact: true });
  await expect.poll(async () => {
    if (await signedIn.isVisible().catch(() => false)) return "signed-in";
    if (await welcome.isVisible().catch(() => false)) return "sign-in";
    return "loading";
  }, { timeout: 20_000 }).not.toBe("loading");
  if (await signedIn.isVisible().catch(() => false)) {
    await dismissGuides(page);
    return;
  }
  await page.getByRole("button", { name: /Entrar com e-mail/ }).click();
  await page.getByLabel("E-mail", { exact: true }).fill(E2E_USER.email);
  await page.getByLabel("Senha", { exact: true }).fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(await activeSessionBar(page)).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
  await dismissGuides(page);
}

async function openTab(page: Page, name: "Processos") {
  const viewport = page.viewportSize();
  const navigationLabel = viewport && viewport.width < 1024 ? "Navegação principal" : "Áreas do escritório";
  const navigation = await activeVisible(page.getByRole("tablist", { name: navigationLabel }), "a navegação principal");
  const selectedTab = navigation.getByRole("tab", { name, exact: true });
  const processTab = await activeVisible(selectedTab, "a aba Processos");
  if (await processTab.getAttribute("aria-selected") !== "true") await processTab.click();
  await expect(processTab).toHaveAttribute("aria-selected", "true");
  await expect(await activeVisible(page.getByTestId("court-case-scope-picker-trigger"), "a lista de processos")).toBeVisible();
  await dismissGuides(page);
}

async function searchOabWithRetryAfter(page: Page) {
  const button = page.getByTestId("djen-search-button");
  const send = async () => {
    const responsePromise = page.waitForResponse((response) =>
      response.request().method() === "POST" && new URL(response.url()).pathname === "/api/court-cases/discover-djen");
    await button.click();
    return responsePromise;
  };

  let response = await send();
  if (response.status() === 429) {
    const retryAfter = Number(response.headers()["retry-after"]);
    expect(Number.isInteger(retryAfter) && retryAfter > 0 && retryAfter <= 60).toBe(true);
    // The provider cooldown is shared by desktop/mobile projects using this local D1.
    await page.waitForTimeout((retryAfter + 1) * 1_000);
    response = await send();
  }
  return response;
}

test("triagem por OAB sugere a responsável da sessão sem inferir o cliente pelo destinatário", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const syntheticOab = SYNTHETIC_OAB_BY_PROJECT[testInfo.project.name] ?? SYNTHETIC_OAB_BY_PROJECT["desktop-chromium"];
  await signInAsOwner(page);

  const matchingClient = await page.request.post(`${E2E_API_BASE_URL}/api/clients`, {
    headers: { Origin: E2E_WEB_BASE_URL },
    data: { displayName: SYNTHETIC_CLIENT_NAME, email: null, phone: null },
  });
  expect(matchingClient.status()).toBe(201);

  await openTab(page, "Processos");
  await (await activeVisible(page.getByRole("button", { name: "Buscar processos por OAB", exact: true }), "a ação de busca por OAB")).click();
  await page.getByLabel("Número da OAB", { exact: true }).fill(syntheticOab);
  await page.getByLabel("UF da inscrição. Busque por sigla ou nome do estado.").fill("PR");
  await page.getByTestId("djen-uf-PR").click();

  const searchResponse = await searchOabWithRetryAfter(page);
  expect(searchResponse.status()).toBe(200);
  const searchBody = await searchResponse.json() as {
    items: Array<{ discoveryId?: string; caseNumber: string; recipients?: Array<{ name: string }> }>;
  };
  const target = searchBody.items.find((item) => item.recipients?.some((recipient) => recipient.name === SYNTHETIC_CLIENT_NAME));
  expect(target?.discoveryId).toBeTruthy();

  await (await activeVisible(page.getByTestId("oab-discovery-load-pending"), "a ação de carregar pendências")).click();
  await (await activeVisible(page.getByTestId(`oab-discovery-open-${target!.discoveryId}`), "a ação de organizar o processo encontrado")).click();
  const dialog = await waitForActiveVisible(page.getByTestId("oab-discovery-organize-dialog"), "o formulário de organização do processo");

  const recipientPicker = dialog.getByTestId("djen-recipient-picker");
  await expect(recipientPicker.getByRole("button", { name: SYNTHETIC_CLIENT_NAME, exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Buscar destinatários no DJEN" })).toHaveCount(0);
  const clientPicker = dialog.getByTestId(`oab-discovery-client-${target!.discoveryId}-trigger`);
  await expect(clientPicker).toHaveAccessibleName("Cliente (opcional): Sem cliente por enquanto");
  const assignmentPicker = dialog.getByTestId(`oab-discovery-assignment-${target!.discoveryId}-lead-trigger`);
  await expect(assignmentPicker).toHaveAccessibleName(`Responsável principal: ${E2E_USER.name}`);

  const sessionResponse = await page.request.get(`${E2E_API_BASE_URL}/api/session`);
  expect(sessionResponse.status()).toBe(200);
  const session = await sessionResponse.json() as { user: { id: string } };

  const resolveResponsePromise = page.waitForResponse((response) =>
    response.request().method() === "POST"
      && new URL(response.url()).pathname.endsWith(`/api/court-case-discoveries/${target!.discoveryId}/resolve`));
  await dialog.getByTestId(`oab-discovery-resolve-${target!.discoveryId}`).click();
  const resolveResponse = await resolveResponsePromise;
  expect(resolveResponse.status()).toBe(200);
  const resolved = await resolveResponse.json() as { courtCase: { id: string; clientId: string | null } };
  expect(resolved.courtCase.clientId).toBeNull();

  const assignmentResponse = await page.request.get(
    `${E2E_API_BASE_URL}/api/court-cases/${encodeURIComponent(resolved.courtCase.id)}/assignments`,
  );
  expect(assignmentResponse.status()).toBe(200);
  expect(await assignmentResponse.json()).toMatchObject({
    caseId: resolved.courtCase.id,
    leadUserId: session.user.id,
    collaborators: [],
  });

  const casesResponse = await page.request.get(`${E2E_API_BASE_URL}/api/court-cases?scope=all`);
  expect(casesResponse.status()).toBe(200);
  const cases = await casesResponse.json() as { items: Array<{ id: string; caseNumber: string | null; clientId: string | null }> };
  const persistedCase = cases.items.find((item) => item.id === resolved.courtCase.id);
  expect(persistedCase).toMatchObject({ clientId: null });
  expect(persistedCase?.caseNumber?.replace(/\D/g, "")).toBe(target!.caseNumber.replace(/\D/g, ""));
});
