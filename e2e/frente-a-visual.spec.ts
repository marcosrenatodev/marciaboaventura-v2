import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { E2E_API_BASE_URL, E2E_SETUP_TOKEN, E2E_USER, E2E_WEB_BASE_URL } from "./constants";

async function capture(page: Page, testInfo: TestInfo, name: string) {
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const body = await page.screenshot({ fullPage: true, animations: "disabled" });
  const path = testInfo.outputPath(`${name}.png`);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, body);
  const reviewDirectory = resolve(process.env.MARCIA_E2E_VISUAL_DIR ?? ".local/visual-review/execucao-lovable/frente-a/capturas");
  await mkdir(reviewDirectory, { recursive: true });
  await writeFile(resolve(reviewDirectory, `${name}-${testInfo.project.name}.png`), body);
  await testInfo.attach(name, { body, contentType: "image/png" });
}

async function expectNoHorizontalOverflow(page: Page) {
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
    offenders: Array.from(document.querySelectorAll<HTMLElement>("*"))
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return { tag: element.tagName, label: (element.getAttribute("aria-label") ?? element.textContent ?? "").trim().slice(0, 60), left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width), minWidth: getComputedStyle(element).minWidth };
      })
      .filter((element) => element.right > document.documentElement.clientWidth + 1 || element.width > document.documentElement.clientWidth + 1)
      .slice(0, 8),
  }));
  expect(dimensions.content, JSON.stringify(dimensions.offenders)).toBeLessThanOrEqual(dimensions.viewport + 1);
}

async function openArea(page: Page, label: string, width: number) {
  if (width >= 1024) {
    if (label === "Conta") {
      await page.getByRole("tab", { name: label, exact: true }).click();
      return;
    }
    await page.getByRole("tablist", { name: "Áreas do escritório" }).getByRole("tab", { name: label, exact: true }).click();
    return;
  }
  const primary = page.getByRole("tablist", { name: "Navegação principal" }).getByRole("tab", { name: label, exact: true });
  if (await primary.isVisible().catch(() => false)) {
    await primary.click();
    return;
  }
  await page.getByRole("button", { name: "Mais áreas", exact: true }).click();
  await page.getByRole("dialog", { name: "Mais áreas" }).getByRole("button", { name: label, exact: true }).click();
}

test("Frente A: shell, acesso e áreas gerais renderizam sem corte nos viewports-alvo", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  let releaseSessionRead: (() => void) | undefined;
  const sessionReadGate = new Promise<void>((resolve) => { releaseSessionRead = resolve; });
  await page.route(`${E2E_API_BASE_URL}/api/auth/get-session*`, async (route) => {
    await sessionReadGate;
    await route.continue();
  });
  const openingResponse = await page.goto("/");
  expect(openingResponse).not.toBeNull();
  const openingHtml = await openingResponse!.text();
  expect(openingHtml).toContain("auth-opening-shell");
  expect(openingHtml).not.toContain("auth-opening-status");
  await expect(page.getByTestId("auth-opening-shell")).toBeVisible();
  const openingLogo = page.getByRole("img", { name: "Logotipo MB Advocacia de Márcia Boaventura" });
  await expect(openingLogo).toBeVisible();
  const openingStatus = page.getByTestId("auth-opening-status");
  await expect(openingStatus).toBeVisible({ timeout: 1_500 });
  await expect(page.getByText("Verificando acesso", { exact: true })).toHaveCount(0);
  await capture(page, testInfo, "frente-a-abertura-mb-1440x900");
  const sessionResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/auth/get-session");
  releaseSessionRead?.();
  await sessionResponse;
  await page.unroute(`${E2E_API_BASE_URL}/api/auth/get-session*`);
  await expect(page.getByRole("heading", { name: "Acesse o escritório" })).toBeVisible();
  await expect(page.getByText(/Advocacia · escritório/u)).toBeVisible();
  await expect(page.getByRole("button", { name: /Entrar com e-mail/u })).toBeVisible();
  const logo = page.getByRole("img", { name: "Logotipo MB Advocacia de Márcia Boaventura" });
  await expect(logo).toBeVisible();
  await expect(logo).toHaveJSProperty("complete", true);
  await capture(page, testInfo, "frente-a-acesso-1440x900");
  await page.goto("/processos");
  await expect(page.getByTestId("auth-opening-shell")).toBeVisible();
  await expect(page.getByRole("img", { name: "Logotipo MB Advocacia de Márcia Boaventura" })).toBeVisible();
  await expect(page.getByText("Verificando acesso", { exact: true })).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Acesse o escritório" })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 740 }]) {
    await page.setViewportSize(viewport);
    await expectNoHorizontalOverflow(page);
    await expect(logo).toBeVisible();
    await capture(page, testInfo, `frente-a-acesso-${viewport.width}x${viewport.height}`);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Explorar demonstração local" }).click();
  await expect(page.getByRole("heading", { name: /^(Bom dia|Boa tarde|Boa noite), Márcia$/u })).toBeVisible();
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 360, height: 740 }]) {
    await page.setViewportSize(viewport);
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `frente-a-hoje-${viewport.width}x${viewport.height}`);
    if (viewport.width === 1440) {
      const todayRailTab = page.getByRole("tablist", { name: "Áreas do escritório" }).getByRole("tab", { name: "Hoje", exact: true });
      await todayRailTab.focus();
      await expect(todayRailTab).toBeFocused();
      expect(await todayRailTab.evaluate((element) => getComputedStyle(element).borderColor)).toBe("rgb(232, 170, 78)");
      await capture(page, testInfo, "frente-a-rail-foco-1440x900");
    }
  }

  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 740 }]) {
    await page.setViewportSize(viewport);
    await page.getByRole("button", { name: "Mais áreas", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Mais áreas" })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `frente-a-menu-mais-${viewport.width}x${viewport.height}`);
    const firstMoreItem = page.getByRole("dialog", { name: "Mais áreas" }).getByRole("button", { name: "Arquivos", exact: true });
    await firstMoreItem.focus();
    await expect(firstMoreItem).toBeFocused();
    expect(await firstMoreItem.evaluate((element) => getComputedStyle(element).borderColor)).toBe("rgb(113, 73, 31)");
    await capture(page, testInfo, `frente-a-menu-mais-foco-${viewport.width}x${viewport.height}`);
    await page.getByRole("button", { name: "Fechar menu Mais áreas" }).click();
    await expect(page.getByRole("button", { name: "Mais áreas", exact: true })).toBeFocused();
  }
  await page.emulateMedia({ reducedMotion: "no-preference" });

  await page.setViewportSize({ width: 360, height: 740 });
  for (const [label, title, slug] of [
    ["Arquivos", "Arquivos", "arquivos"],
    ["Pesquisa", "Pesquisa jurídica", "pesquisa"],
    ["Conteúdo", "Conteúdo para compartilhar", "conteudo"],
  ] as const) {
    await openArea(page, label, 360);
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `frente-a-${slug}-360x740`);

    await page.setViewportSize({ width: 1440, height: 900 });
    await openArea(page, label, 1440);
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `frente-a-${slug}-1440x900`);
    await page.setViewportSize({ width: 360, height: 740 });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await openArea(page, "Pesquisa", 390);
  await expect(page.getByRole("heading", { name: "Pesquisa jurídica" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, testInfo, "frente-a-pesquisa-390x844");
});

test("Frente A: /login direto reusa a abertura MB e mantém sessão, espera e recuperação", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const setup = await request.post(`${E2E_API_BASE_URL}/api/setup/owner`, {
    headers: { Origin: E2E_WEB_BASE_URL, "Sec-Fetch-Site": "same-origin", "CF-Connecting-IP": "203.0.113.47" },
    data: { name: E2E_USER.name, email: E2E_USER.email, password: E2E_USER.password, setupToken: E2E_SETUP_TOKEN },
  });
  expect([200, 409]).toContain(setup.status());

  const apiRequests: string[] = [];
  page.on("request", (networkRequest) => {
    const url = new URL(networkRequest.url());
    if (url.origin === E2E_API_BASE_URL) apiRequests.push(`${networkRequest.method()} ${url.pathname}`);
  });
  const sessionReads = () => apiRequests.filter((entry) => entry === "GET /api/auth/get-session").length;
  const sessionPath = `${E2E_API_BASE_URL}/api/auth/get-session*`;

  await page.emulateMedia({ reducedMotion: "reduce" });
  let releaseAbsentSession: (() => void) | undefined;
  const absentSessionGate = new Promise<void>((resolve) => { releaseAbsentSession = resolve; });
  await page.route(sessionPath, async (route) => {
    await absentSessionGate;
    await route.continue();
  });
  const absentSessionResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/auth/get-session");
  await page.goto("/login");
  await expect(page.getByTestId("auth-opening-shell")).toBeVisible();
  const openingLogo = page.getByTestId("auth-opening-logo");
  await expect(openingLogo).toBeVisible();
  const openingStatus = page.getByTestId("auth-opening-status");
  await expect(openingStatus).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Entrar", exact: true })).toHaveCount(0);
  await expect(openingStatus).toBeVisible({ timeout: 1_500 });
  await expect.poll(() => openingLogo.evaluate((element) => getComputedStyle(element).opacity)).toBe("1");
  await capture(page, testInfo, "frente-a-login-abertura-espera-390x844");
  const absentSessionReads = sessionReads();
  releaseAbsentSession?.();
  expect((await absentSessionResponse).status()).toBe(200);
  await page.unroute(sessionPath);
  await expect(page.getByRole("heading", { name: "Entrar", exact: true })).toBeVisible();
  expect(absentSessionReads).toBe(1);
  expect(sessionReads()).toBe(1);
  expect(apiRequests.filter((entry) => entry === "GET /api/session")).toHaveLength(0);
  await capture(page, testInfo, "frente-a-login-sem-sessao-390x844");

  await page.getByRole("textbox", { name: "E-mail" }).fill(E2E_USER.email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_USER.password);
  const signInResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/auth/sign-in/email" && response.request().method() === "POST");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  expect((await signInResponse).status()).toBe(200);
  await expect(page.getByTestId("workspace-session-bar").first()).toBeVisible({ timeout: 20_000 });

  await page.emulateMedia({ reducedMotion: "no-preference" });
  const readsBeforeActiveLogin = sessionReads();
  let releaseActiveSession: (() => void) | undefined;
  const activeSessionGate = new Promise<void>((resolve) => { releaseActiveSession = resolve; });
  await page.route(sessionPath, async (route) => {
    await activeSessionGate;
    await route.continue();
  });
  const activeSessionResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/auth/get-session");
  await page.goto("/login");
  await expect(page.getByTestId("auth-opening-shell")).toBeVisible();
  const activeOpeningLogo = page.getByTestId("auth-opening-logo");
  await expect(activeOpeningLogo).toBeVisible();
  await expect(page.getByTestId("auth-opening-status")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Entrar", exact: true })).toHaveCount(0);
  await expect(page.getByTestId("auth-opening-status")).toBeVisible({ timeout: 1_500 });
  await expect.poll(async () => Number(await activeOpeningLogo.evaluate((element) => getComputedStyle(element).opacity)), { timeout: 1_800, intervals: [50, 80, 120] }).toBeLessThan(0.999);
  const activeReadsPending = sessionReads();
  releaseActiveSession?.();
  expect((await activeSessionResponse).status()).toBe(200);
  await page.unroute(sessionPath);
  await expect(page.getByTestId("workspace-session-bar").first()).toBeVisible({ timeout: 20_000 });
  expect(activeReadsPending).toBe(readsBeforeActiveLogin + 1);
  expect(sessionReads()).toBe(readsBeforeActiveLogin + 1);

  const readsBeforeFailure = sessionReads();
  await page.route(sessionPath, async (route) => route.fulfill({
    status: 503,
    headers: { "access-control-allow-origin": E2E_WEB_BASE_URL, "access-control-allow-credentials": "true" },
    contentType: "application/json",
    body: JSON.stringify({ error: "synthetic_session_check_failure" }),
  }));
  const failedSessionResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/auth/get-session");
  await page.goto("/login");
  expect((await failedSessionResponse).status()).toBe(503);
  await expect(page.getByText("Não foi possível verificar sua sessão. Confira a conexão e tente entrar novamente.", { exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "E-mail" })).toBeVisible();
  expect(sessionReads()).toBe(readsBeforeFailure + 1);

  const retrySessionResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/auth/get-session");
  await page.unroute(sessionPath);
  await page.reload();
  expect((await retrySessionResponse).status()).toBe(200);
  await expect(page.getByTestId("workspace-session-bar").first()).toBeVisible({ timeout: 20_000 });
  expect(sessionReads()).toBe(readsBeforeFailure + 2);
});

test("Frente A: conta conectada e drawer de Arquivos mantêm a hierarquia nos viewports principais", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000);
  const hydrationErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /Minified React error #418|react\.dev\/errors\/418/u.test(message.text())) hydrationErrors.push(message.text());
  });
  page.on("pageerror", (error) => {
    if (/Minified React error #418|react\.dev\/errors\/418/u.test(`${error.message}\n${error.stack ?? ""}`)) hydrationErrors.push(`${error.message}\n${error.stack ?? ""}`);
  });
  const setup = await request.post(`${E2E_API_BASE_URL}/api/setup/owner`, {
    headers: { Origin: E2E_WEB_BASE_URL, "Sec-Fetch-Site": "same-origin", "CF-Connecting-IP": "203.0.113.46" },
    data: { name: E2E_USER.name, email: E2E_USER.email, password: E2E_USER.password, setupToken: E2E_SETUP_TOKEN },
  });
  expect([200, 409]).toContain(setup.status());

  const collectionReads: string[] = [];
  const collectionPaths = ["/api/clients", "/api/matters", "/api/court-cases", "/api/tasks", "/api/appointments", "/api/financial-entries", "/api/legal-researches", "/api/social-drafts"];
  page.on("request", (networkRequest) => {
    const url = new URL(networkRequest.url());
    if (networkRequest.method() === "GET" && url.origin === E2E_API_BASE_URL && collectionPaths.includes(url.pathname)) {
      collectionReads.push(url.pathname);
    }
  });
  let releaseDelayedTaskReads: (() => void) | undefined;
  const delayedTaskReads = new Promise<void>((resolve) => { releaseDelayedTaskReads = resolve; });
  await page.route(`${E2E_API_BASE_URL}/api/tasks`, async (route) => {
    await delayedTaskReads;
    await route.continue();
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Entrar com e-mail" }).click();
  await page.getByRole("textbox", { name: "E-mail" }).fill(E2E_USER.email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_USER.password);
  const tourProgressRead = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/onboarding/office-tour-v1" && response.request().method() === "GET");
  const screenProgressRead = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/onboarding/office-screens-v1" && response.request().method() === "GET");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByTestId("today-first-load-skeleton")).toBeVisible({ timeout: 20_000 });
  expect(await page.getByText("0", { exact: true }).count()).toBe(0);
  const loadWidth = testInfo.project.name === "desktop-chromium" ? 1440 : 390;
  const loadHeight = loadWidth === 1440 ? 900 : 844;
  await capture(page, testInfo, `frente-a-hoje-primeira-carga-${loadWidth}x${loadHeight}`);
  await openArea(page, "Arquivos", loadWidth);
  await expect(page.getByTestId("documents-first-load-skeleton")).toBeVisible();
  await capture(page, testInfo, `frente-a-arquivos-primeira-carga-${loadWidth}`);
  await openArea(page, "Pesquisa", loadWidth);
  await expect(page.getByTestId("research-first-load-skeleton")).toBeVisible();
  await capture(page, testInfo, `frente-a-pesquisa-primeira-carga-${loadWidth}`);
  await openArea(page, "Hoje", loadWidth);
  const [tourProgressResponse, screenProgressResponse] = await Promise.all([tourProgressRead, screenProgressRead]);
  let tourStatus = ((await tourProgressResponse.json()) as { status?: string }).status;
  const initialScreenIds = ((await screenProgressResponse.json()) as { seenScreenIds?: string[] }).seenScreenIds ?? [];
  const startTourResponse = tourStatus === "not_started"
    ? page.waitForResponse((response) => new URL(response.url()).pathname === "/api/onboarding/office-tour-v1" && response.request().method() === "PUT")
    : null;
  const readsWhileLoading = collectionReads.slice();
  await page.waitForTimeout(250);
  expect(collectionReads).toEqual(readsWhileLoading);
  const delayedTaskResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/tasks" && response.request().method() === "GET");
  releaseDelayedTaskReads?.();
  await delayedTaskResponse;
  await page.unroute(`${E2E_API_BASE_URL}/api/tasks`);
  await expect(page.getByTestId("workspace-session-bar").first()).toBeVisible({ timeout: 20_000 });
  if (startTourResponse) tourStatus = ((await (await startTourResponse).json()) as { status?: string }).status;

  const guidedTour = page.getByTestId("guided-tour-card");
  const screenGuide = page.getByTestId("guided-screen-card");
  const closedActiveTourForJourney = tourStatus === "in_progress";
  if (tourStatus === "in_progress") {
    await expect(guidedTour).toBeVisible({ timeout: 10_000 });
    await guidedTour.getByRole("button", { name: "Fechar e continuar depois", exact: true }).click();
    await expect(guidedTour).toHaveCount(0);
  }
  if ((tourStatus === "skipped" || tourStatus === "completed") && !initialScreenIds.includes("today") && !closedActiveTourForJourney) {
    await expect(screenGuide).toBeVisible({ timeout: 10_000 });
    await screenGuide.getByRole("button", { name: "Fechar guia", exact: true }).click();
    await expect(screenGuide).toHaveCount(0);
  } else if (closedActiveTourForJourney && await screenGuide.isVisible().catch(() => false)) {
    await screenGuide.getByRole("button", { name: "Fechar guia", exact: true }).click();
    await expect(screenGuide).toHaveCount(0);
  }

  const fixture = await page.evaluate(() => {
    const today = new Date();
    const dateParts = new Intl.DateTimeFormat("en-CA", { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(today);
    const part = (type: string) => dateParts.find((entry) => entry.type === type)?.value ?? "";
    const dateKey = `${part("year")}-${part("month")}-${part("day")}`;
    const timeAt = (hour: number, minute: number) => {
      const value = new Date();
      value.setHours(hour, minute, 0, 0);
      return value;
    };
    const firstStart = timeAt(10, 30);
    const secondStart = timeAt(14, 0);
    return {
      dateKey,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      appointments: [firstStart, secondStart].map((startsAt) => ({
        startsAt: startsAt.toISOString(),
        endsAt: new Date(startsAt.getTime() + 45 * 60_000).toISOString(),
      })),
    };
  });
  const fixtureHeaders = { Origin: E2E_WEB_BASE_URL, "Sec-Fetch-Site": "same-origin" };
  const localApi = page.context().request;
  const tasksResponse = await localApi.get(`${E2E_API_BASE_URL}/api/tasks`, { headers: fixtureHeaders });
  const appointmentsResponse = await localApi.get(`${E2E_API_BASE_URL}/api/appointments`, { headers: fixtureHeaders });
  const financeResponse = await localApi.get(`${E2E_API_BASE_URL}/api/financial-entries`, { headers: fixtureHeaders });
  expect([tasksResponse.status(), appointmentsResponse.status(), financeResponse.status()]).toEqual([200, 200, 200]);
  const [tasksJson, appointmentsJson, financeJson] = await Promise.all([tasksResponse.json(), appointmentsResponse.json(), financeResponse.json()]) as Array<{ items?: Array<Record<string, unknown>> }>;
  const existingTasks = (tasksJson.items ?? []).filter((item) => typeof item.title === "string" && item.title.startsWith("Frente A tarefa equivalente "));
  const existingAppointments = (appointmentsJson.items ?? []).filter((item) => typeof item.title === "string" && item.title.startsWith("Frente A compromisso equivalente "));
  const existingFinance = (financeJson.items ?? []).some((item) => item.description === "Frente A receita equivalente");
  for (let index = existingTasks.length; index < 5; index += 1) {
    const response = await localApi.post(`${E2E_API_BASE_URL}/api/tasks`, {
      headers: fixtureHeaders,
      data: { title: `Frente A tarefa equivalente ${index + 1}`, status: "todo", scheduledOn: fixture.dateKey },
    });
    expect(response.status(), await response.text()).toBe(201);
  }
  for (let index = existingAppointments.length; index < 2; index += 1) {
    const appointment = fixture.appointments[index]!;
    const response = await localApi.post(`${E2E_API_BASE_URL}/api/appointments`, {
      headers: fixtureHeaders,
      data: { title: `Frente A compromisso equivalente ${index + 1}`, startsAt: appointment.startsAt, endsAt: appointment.endsAt, timezone: fixture.timezone },
    });
    expect(response.status(), await response.text()).toBe(201);
  }
  if (!existingFinance) {
    const response = await localApi.post(`${E2E_API_BASE_URL}/api/financial-entries`, {
      headers: fixtureHeaders,
      data: { kind: "income", description: "Frente A receita equivalente", amountCents: 85000, currency: "BRL", dueOn: fixture.dateKey, timezone: fixture.timezone },
    });
    expect(response.status(), await response.text()).toBe(201);
  }
  await page.reload();
  await expect(page.getByRole("heading", { name: /^(Bom dia|Boa tarde|Boa noite), Márcia$/u })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("5", { exact: true })).toBeVisible();
  await expect(page.getByText("2", { exact: true })).toBeVisible();
  await expect(page.getByText(/R\$\s*850,00/u)).toBeVisible();

  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 360, height: 740 }]) {
    await page.setViewportSize(viewport);
    await expect(page.getByRole("heading", { name: /^(Bom dia|Boa tarde|Boa noite), Márcia$/u })).toBeVisible();
    await expect(page.getByRole("button", { name: "Nova tarefa", exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `frente-a-hoje-conectado-equivalente-${viewport.width}x${viewport.height}`);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Nova tarefa", exact: true }).click();
  await expect(page.getByTestId("agenda-task-form")).toBeVisible();
  await expect(page.getByLabel("Título da tarefa")).toBeFocused();
  await page.getByTestId("agenda-task-dialog").getByRole("button", { name: "Fechar painel" }).click();
  await expect(page.getByTestId("agenda-task-form")).toHaveCount(0, { timeout: 5_000 });

  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 360, height: 740 }]) {
    await page.setViewportSize(viewport);
    await openArea(page, "Conta", viewport.width);
    await expect(page.getByRole("heading", { name: "Segurança da conta" })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `frente-a-conta-${viewport.width}x${viewport.height}`);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await openArea(page, "Arquivos", 1440);
  await expect(page.getByRole("heading", { name: "Arquivos do escritório" })).toBeVisible();
  const filesGuide = page.getByTestId("guided-screen-card");
  if (await filesGuide.isVisible().catch(() => false)) {
    await expect(filesGuide.getByRole("button", { name: "Experimentar agora" })).toBeVisible();
    await capture(page, testInfo, "frente-a-tour-arquivos-1440x900");
    await filesGuide.getByRole("button", { name: "Experimentar agora" }).click();
    await expect(page.getByTestId("guided-tour-minimized")).toBeVisible();
    await page.getByRole("button", { name: "Continuar tour" }).click();
    await expect(filesGuide).toBeVisible();
    await filesGuide.getByRole("button", { name: "Fechar guia", exact: true }).click();
    await expect(filesGuide).toHaveCount(0);
  }
  const syntheticDocumentName = "Documento sintético para conferência visual.pdf";
  if (testInfo.project.name === "desktop-chromium") {
    await expect(page.getByText("Nenhum documento nesta lista", { exact: true })).toBeVisible({ timeout: 20_000 });
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 360, height: 740 }]) {
      await page.setViewportSize(viewport);
      await expectNoHorizontalOverflow(page);
      await capture(page, testInfo, `frente-a-arquivos-conectado-vazio-${viewport.width}x${viewport.height}`);
    }
  } else {
    await expect(page.getByRole("heading", { name: syntheticDocumentName, exact: true })).toBeVisible({ timeout: 20_000 });
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Adicionar documento", exact: true }).click();
  await expect(page.getByTestId("documents-source-form")).toBeVisible();
  const closeDocumentButton = page.getByTestId("documents-source-form").getByRole("button", { name: "Fechar formulário de documento" });
  await expect(closeDocumentButton).toHaveAccessibleName("Fechar formulário de documento");
  await expect(closeDocumentButton).toHaveText("×");
  await expect.poll(async () => {
    const bounds = await closeDocumentButton.boundingBox();
    return bounds ? Math.round(bounds.x + bounds.width) : Number.POSITIVE_INFINITY;
  }, { timeout: 2_000 }).toBeLessThanOrEqual(1440);
  const closeDocumentBounds = await closeDocumentButton.boundingBox();
  expect(closeDocumentBounds).not.toBeNull();
  expect(closeDocumentBounds!.x).toBeGreaterThanOrEqual(0);
  expect(closeDocumentBounds!.x + closeDocumentBounds!.width).toBeLessThanOrEqual(1440);
  await expectNoHorizontalOverflow(page);
  await capture(page, testInfo, "frente-a-arquivos-formulario-1440x900");

  for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 740 }]) {
    await page.setViewportSize(viewport);
    await expect(page.getByTestId("documents-source-form")).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `frente-a-arquivos-formulario-${viewport.width}x${viewport.height}`);
  }
  await page.getByTestId("documents-source-form").getByRole("button", { name: "Fechar formulário de documento" }).click();
  await expect(page.getByTestId("documents-source-form")).toHaveCount(0, { timeout: 5_000 });
  await expect(page.getByRole("button", { name: "Adicionar documento", exact: true })).toBeFocused();
  await page.emulateMedia({ reducedMotion: "no-preference" });

  if (testInfo.project.name === "desktop-chromium") {
    await page.getByRole("button", { name: "Adicionar documento", exact: true }).click();
    const fileChooserPromise = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Escolher PDF do dispositivo", exact: true }).click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles({
      name: "fixture-visual-sintetico.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n", "utf8"),
    });
    await page.getByLabel("Nome do documento").fill("Documento sintético para conferência visual");
    const uploadResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/documents" && response.request().method() === "POST");
    await page.getByRole("button", { name: "Guardar documento", exact: true }).click();
    expect((await uploadResponse).status()).toBe(201);
    await expect(page.getByRole("heading", { name: syntheticDocumentName, exact: true })).toBeVisible();
  }
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 360, height: 740 }]) {
    await page.setViewportSize(viewport);
    await expect(page.getByRole("heading", { name: syntheticDocumentName, exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `frente-a-arquivos-conectado-preenchido-${viewport.width}x${viewport.height}`);
  }

  await openArea(page, "Pesquisa", 360);
  await expect(page.getByRole("heading", { name: "Pesquisa jurídica", exact: true })).toBeVisible();
  const researchGuide = page.getByTestId("guided-screen-card");
  if (await researchGuide.isVisible().catch(() => false)) {
    await researchGuide.getByRole("button", { name: "Fechar guia", exact: true }).click();
    await expect(researchGuide).toHaveCount(0);
  }
  const researchTerms = `Frente A E2E sintético ${testInfo.project.name}`;
  await page.getByRole("button", { name: "Mais orientações do TJPR" }).click();
  await expect(page.getByText(/A tabela de precedentes qualificados do Projudi/u)).toBeVisible();
  await page.getByRole("button", { name: "Ocultar orientações do TJPR" }).click();
  await page.getByLabel("Questão jurídica para pesquisar").fill(researchTerms);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copiar termos da busca" }).click();
  await expect(page.getByText("Consulta copiada. Cole os termos no campo de pesquisa do tribunal.", { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(researchTerms);
  const previousQuery = `Frente A busca anterior ${testInfo.project.name}`;
  await page.getByLabel("Questão jurídica para pesquisar").fill(previousQuery);
  const previousSearchResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/legal-researches" && response.request().method() === "POST");
  await page.getByRole("button", { name: "Salvar busca no escritório" }).click();
  expect((await previousSearchResponse).status()).toBe(201);
  await expect(page.getByText(previousQuery, { exact: true })).toBeVisible();

  let releaseResearchRefresh: (() => void) | undefined;
  const researchRefreshGate = new Promise<void>((resolve) => { releaseResearchRefresh = resolve; });
  const archivedResearchRoute = (url: URL) => url.origin === E2E_API_BASE_URL && url.pathname === "/api/legal-researches" && url.searchParams.get("status") === "archived";
  await page.route(archivedResearchRoute, async (route) => {
    await researchRefreshGate;
    await route.continue();
  });
  const previousReadCounts = new Map(collectionPaths.map((path) => [path, collectionReads.filter((read) => read === path).length]));
  const archivedResearchRequest = page.waitForRequest((networkRequest) => {
    const url = new URL(networkRequest.url());
    return url.pathname === "/api/legal-researches" && url.searchParams.get("status") === "archived" && networkRequest.method() === "GET";
  });
  await page.getByRole("button", { name: "Ver consultas arquivadas", exact: true }).click();
  await archivedResearchRequest;
  await expect(page.getByText(previousQuery, { exact: true })).toBeVisible();
  await expect(page.getByText("Atualizando consultas salvas…", { exact: true })).toBeVisible();
  for (const path of collectionPaths) {
    expect(collectionReads.filter((read) => read === path).length, `leituras para ${path} durante atualização de pesquisa`).toBe((previousReadCounts.get(path) ?? 0) + (path === "/api/legal-researches" ? 1 : 0));
  }
  await capture(page, testInfo, "frente-a-pesquisa-refresh");
  const archivedResearchResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/legal-researches" && new URL(response.url()).searchParams.get("status") === "archived" && response.request().method() === "GET");
  releaseResearchRefresh?.();
  await archivedResearchResponse;
  await page.unroute(archivedResearchRoute);
  await expect(page.getByText("Nenhuma consulta arquivada.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Voltar às buscas recentes", exact: true }).click();
  await expect(page.getByText(previousQuery, { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pesquisa jurídica", exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, testInfo, "frente-a-pesquisa-conectada-360x740");
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoHorizontalOverflow(page);
  await capture(page, testInfo, "frente-a-pesquisa-conectada-390x844");
  await page.setViewportSize({ width: 1440, height: 900 });
  await openArea(page, "Pesquisa", 1440);
  await expect(page.getByRole("heading", { name: "Pesquisa jurídica", exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, testInfo, "frente-a-pesquisa-conectada-1440x900");
  expect(hydrationErrors, hydrationErrors.join("\n")).toEqual([]);
});
