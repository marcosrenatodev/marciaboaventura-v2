import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { E2E_API_BASE_URL, E2E_D1_DIR, E2E_SETUP_TOKEN, E2E_USER, E2E_WEB_BASE_URL } from "./constants";

type CapturedRequest = {
  method: string;
  path: string;
  kind: "workspace-list" | "workspace-record" | "onboarding" | "auth" | "session" | "other";
  startedAtMs: number;
  status?: number;
};

const artifactDirectory = resolve(process.env.MARCIA_E2E_VISUAL_DIR ?? ".local/visual-review/execucao-lovable/frente-b");
const workspaceListPaths = new Set([
  "/api/clients",
  "/api/matters",
  "/api/court-cases",
  "/api/tasks",
  "/api/appointments",
  "/api/financial-entries",
  "/api/legal-researches",
  "/api/social-drafts",
]);
const deferredWorkspaceListPaths = new Set(["/api/legal-researches", "/api/social-drafts"]);
const initialWorkspaceListPaths = new Set([...workspaceListPaths].filter((path) => !deferredWorkspaceListPaths.has(path)));

test.beforeEach(() => {
  // Each journey uses the disposable D1 independently; reset local counters so
  // repeated desktop/mobile setup does not inherit another test's rate limit.
  executeSyntheticD1Sql("DELETE FROM rateLimit; DELETE FROM api_rate_limits;");
});

function safePath(pathname: string) {
  return pathname
    .replace(/^\/api\/court-cases\/([^/]+)(?=\/|$)/u, (match, id: string) => id === "discover-djen" ? match : "/api/court-cases/:id")
    .replace(/^\/api\/(matters|clients|tasks|appointments|financial-entries|legal-researches|social-drafts|documents)\/[^/]+(?=\/|$)/u, "/api/$1/:id");
}

function requestKind(path: string): CapturedRequest["kind"] {
  const withoutQuery = path.split("?", 1)[0]!;
  if (workspaceListPaths.has(withoutQuery)) return "workspace-list";
  if (path.startsWith("/api/onboarding/")) return "onboarding";
  if (path.startsWith("/api/auth/")) return "auth";
  if (path === "/api/session") return "session";
  if (/^\/api\/(court-cases|matters|clients|tasks|appointments|financial-entries|legal-researches|social-drafts)\//u.test(path)) {
    return "workspace-record";
  }
  return "other";
}

function safeRequestPath(url: URL) {
  const path = safePath(url.pathname);
  const query = new URLSearchParams();
  for (const name of ["status", "includeArchived", "order"]) {
    const value = url.searchParams.get(name);
    if (value) query.set(name, value);
  }
  return query.size ? `${path}?${query}` : path;
}

function startCapture(page: Page) {
  const requests: CapturedRequest[] = [];
  const capturedRequests = new WeakMap<object, CapturedRequest>();
  const startedAt = performance.now();
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin !== E2E_API_BASE_URL || !url.pathname.startsWith("/api/")) return;
    const path = safeRequestPath(url);
    const classifiedKind = request.method() === "GET" ? requestKind(path)
      : path.startsWith("/api/onboarding/") ? "onboarding"
        : /^\/api\/(court-cases|matters|clients|tasks|appointments|financial-entries|legal-researches|social-drafts)(\/|$)/u.test(path)
          ? "workspace-record" : "other";
    const captured: CapturedRequest = {
      method: request.method(),
      path,
      kind: classifiedKind,
      startedAtMs: Math.round(performance.now() - startedAt),
    };
    requests.push(captured);
    capturedRequests.set(request, captured);
  });
  page.on("response", (response) => {
    const request = response.request();
    const url = new URL(request.url());
    if (url.origin !== E2E_API_BASE_URL || !url.pathname.startsWith("/api/")) return;
    const captured = capturedRequests.get(request);
    if (captured) captured.status = response.status();
  });
  return requests;
}

function summarize(requests: CapturedRequest[]) {
  const counts: Record<string, number> = {};
  for (const request of requests) {
    const key = request.method + " " + request.path;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return { counts, requests };
}

function executeSyntheticD1Sql(sql: string) {
  execFileSync("pnpm", ["exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to", E2E_D1_DIR, "--command", sql], {
    cwd: resolve(process.cwd(), "apps/api"),
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
    stdio: "pipe",
  });
}

function sqlOpaqueId(value: string) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw new Error("Expected a synthetic opaque identifier.");
  return "'" + value + "'";
}

function sqlText(value: string) {
  return "'" + value.replaceAll("'", "''") + "'";
}

function seedSyntheticTimeline(tenantId: string, userId: string, caseId: string, suffix: string) {
  const tenant = sqlOpaqueId(tenantId);
  const user = sqlOpaqueId(userId);
  const caseIdentifier = sqlOpaqueId(caseId);
  const fixtureHash = "e2eSyntheticPublicationHashB01";
  const movementHash = sqlOpaqueId("e2e-synthetic-movement-B01-" + suffix);
  const noteId = sqlOpaqueId("e2e-note-B01-" + suffix);
  const fixtureTime = "2026-11-25T12:00:00.000Z";
  executeSyntheticD1Sql([
    "INSERT INTO court_movements (tenant_id, case_id, source_hash, source, movement_code, movement_name, source_date, grade, first_seen_at, last_seen_at)",
    "VALUES (" + tenant + ", " + caseIdentifier + ", " + movementHash + ", 'DataJud/CNJ', '26', " +
      sqlText("Distribuição inicial · movimento sintético") + ", '2026-11-20T13:45:00.000Z', 'G1', '" + fixtureTime + "', '" + fixtureTime + "');",
    "INSERT INTO court_movement_syncs (tenant_id, case_id, status, tribunal_code, checked_at, source_updated_at, returned_count, warning_code, checked_by_user_id)",
    "VALUES (" + tenant + ", " + caseIdentifier + ", 'items_returned', 'TJPR', '" + fixtureTime + "', '2026-11-20T13:45:00.000Z', 1, 'coverage_unverified', " + user + ");",
    "INSERT INTO court_publications (tenant_id, case_id, source_hash, source_environment, tribunal_code, communication_type, available_on, first_seen_at, last_seen_at, mentioned_deadline_start_on, mentioned_deadline_early_read, deadline_source_inactive)",
    "VALUES (" + tenant + ", " + caseIdentifier + ", '" + fixtureHash + "', 'production', 'TJPR', " +
      sqlText("Comunicado sintético de prazo") + ", '2099-01-02', '" + fixtureTime + "', '" + fixtureTime + "', '2099-01-05', 1, 0);",
    "INSERT INTO court_publication_reviews (tenant_id, case_id, source_hash, status, reviewed_at, reviewed_by_user_id, updated_at, updated_by_user_id)",
    "VALUES (" + tenant + ", " + caseIdentifier + ", '" + fixtureHash + "', 'pending', NULL, NULL, '" + fixtureTime + "', " + user + ");",
    "INSERT INTO court_publication_syncs (tenant_id, case_id, status, source_environment, checked_at, returned_count, warning_code, checked_by_user_id)",
    "VALUES (" + tenant + ", " + caseIdentifier + ", 'items_returned', 'production', '" + fixtureTime + "', 1, 'coverage_unverified', " + user + ");",
    "INSERT INTO court_case_notes (tenant_id, note_id, case_id, body, created_at, created_by_user_id)",
    "VALUES (" + tenant + ", " + noteId + ", " + caseIdentifier + ", " + sqlText("Anotação sintética do escritório para revisão visual.") +
      ", '2026-11-25T11:00:00.000Z', " + user + ");",
  ].join("\n"));
}

async function saveEvidence(page: Page, testInfo: TestInfo, name: string) {
  const image = await page.screenshot({ fullPage: true, animations: "disabled" });
  const evidenceName = name + "-" + testInfo.project.name;
  await mkdir(artifactDirectory, { recursive: true });
  await writeFile(resolve(artifactDirectory, evidenceName + ".png"), image);
  await testInfo.attach(evidenceName, { body: image, contentType: "image/png" });
}

async function saveResponsiveEvidence(page: Page, name: string) {
  const originalViewport = page.viewportSize();
  const outputDirectory = resolve(artifactDirectory, "capturas");
  await mkdir(outputDirectory, { recursive: true });
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 360, height: 740 }]) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(180);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${name} should not overflow at ${viewport.width}px`).toBeLessThanOrEqual(viewport.width);
    const image = await page.screenshot({ fullPage: false, animations: "disabled" });
    await writeFile(resolve(outputDirectory, `${name}-${viewport.width}x${viewport.height}.png`), image);
  }
  if (originalViewport) await page.setViewportSize(originalViewport);
}

async function expectFooterVisible(page: Page, testID: string) {
  const footer = page.getByTestId(testID);
  await expect(footer).toBeVisible();
  const getGeometry = async () => ({
    bounds: await footer.boundingBox(),
    dom: await footer.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return {
        rect: { x: rect.x, y: rect.y, bottom: rect.bottom, height: rect.height },
        innerHeight: window.innerHeight,
        scrollY: window.scrollY,
        docHeight: document.documentElement.scrollHeight,
      };
    }).catch(() => null),
    viewport: page.viewportSize(),
  });
  try {
    await expect.poll(async () => {
      const { bounds, viewport } = await getGeometry();
      return Boolean(bounds && viewport && bounds.y >= 0 && bounds.y + bounds.height <= viewport.height);
    }, { timeout: 3000, message: `${testID} should finish its slide transition within the viewport.` }).toBe(true);
  } catch (error) {
    console.info("FRENTE_B_FOOTER_GEOMETRY", JSON.stringify({ testID, ...(await getGeometry()) }));
    throw error;
  }
}

async function openWorkspaceArea(page: Page, label: string) {
  const desktopLink = page.getByRole("tablist", { name: "Áreas do escritório" }).getByRole("tab", { name: label, exact: true });
  if (await desktopLink.isVisible().catch(() => false)) {
    await desktopLink.click();
    await dismissScreenGuide(page, false);
    return;
  }
  if (label === "Conta") {
    const desktopAccountLink = page.getByRole("tab", { name: "Conta", exact: true });
    if (await desktopAccountLink.isVisible().catch(() => false)) {
      await desktopAccountLink.click();
      await dismissScreenGuide(page, false);
      return;
    }
  }
  const primary = page.getByRole("tablist", { name: "Navegação principal" }).getByRole("tab", { name: label, exact: true });
  if (await primary.isVisible().catch(() => false)) {
    await primary.click();
    await dismissScreenGuide(page, false);
    return;
  }
  await page.getByRole("button", { name: "Mais áreas", exact: true }).click();
  await page.getByRole("dialog", { name: "Mais áreas" }).getByRole("button", { name: label, exact: true }).click();
  await dismissScreenGuide(page, false);
}

async function fillRelationSearchIfVisible(page: Page, pickerTestId: string, query: string) {
  const search = page.getByTestId(`${pickerTestId}-search`);
  if (await search.isVisible().catch(() => false)) await search.fill(query);
}

async function dismissScreenGuide(page: Page, waitForReady = false) {
  const fullTour = page.getByTestId("guided-tour-card");
  const screenGuide = page.getByTestId("guided-screen-card");
  const helpButton = page.getByRole("button", { name: /^(Ajuda:|Retomar tour completo|Rever tour completo)/u });
  if (waitForReady) {
    await expect.poll(async () => {
      if (await fullTour.isVisible().catch(() => false)) return "full-tour";
      if (await screenGuide.isVisible().catch(() => false)) return "screen-guide";
      if (await helpButton.isVisible().catch(() => false)) return "ready";
      return "loading";
    }, { timeout: 8_000, message: "The connected workspace should finish loading its tour state." }).not.toBe("loading");
  } else {
    await page.waitForTimeout(500);
  }

  const closeGuide = page.getByRole("button", { name: "Fechar guia desta tela" });
  if (await screenGuide.isVisible().catch(() => false)) {
    await closeGuide.click();
    await expect(screenGuide).toHaveCount(0);
  }
  const skipTour = page.getByRole("button", { name: "Pular tour" });
  if (await fullTour.isVisible().catch(() => false)) {
    await skipTour.click();
    await expect(fullTour).toHaveCount(0);
  }
}

async function finishNetworkScenario(page: Page, testInfo: TestInfo, requests: CapturedRequest[], scenarios: Array<{ scenario: string; evidence: ReturnType<typeof summarize> }>, scenario: string) {
  await page.waitForTimeout(400);
  const evidence = summarize(requests.splice(0));
  const writes = evidence.requests.filter((item) => item.kind === "workspace-record" && item.method !== "GET");
  if (writes.length > 0) {
    const collectionReads = evidence.requests.filter((item) => item.kind === "workspace-list" && item.method === "GET");
    expect(collectionReads.length, `${scenario} may revalidate only one dependent collection`).toBeLessThanOrEqual(1);
    if (collectionReads.length === 1) {
      const resource = writes[0]!.path.split("/")[2];
      expect(collectionReads[0]!.path, `${scenario} may only read the collection changed by the mutation`).toMatch(new RegExp(`^/api/${resource}(?:\\?|$)`, "u"));
    }
    expect(evidence.counts["GET /api/session"] ?? 0, `${scenario} must not reread the session`).toBe(0);
    expect(evidence.requests.filter((item) => item.kind === "onboarding" && item.method === "GET"), `${scenario} must not reread onboarding`).toHaveLength(0);
    expect(writes, `${scenario} should make one explicit API write`).toHaveLength(1);
  }
  scenarios.push({ scenario, evidence });
  await mkdir(artifactDirectory, { recursive: true });
  await writeFile(resolve(artifactDirectory, `mapa-rede-progresso-${testInfo.project.name}.json`), JSON.stringify({
    project: testInfo.project.name,
    source: "export web local + D1 descartável + respostas sintéticas interceptadas",
    scenarios,
  }, null, 2));
  if (scenario.includes("form-open")) await saveEvidence(page, testInfo, "current-visual-" + scenario);
  return evidence;
}

test("Frente B: mede GETs após cadastro e edição de processo", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000);
  const setup = await request.post(E2E_API_BASE_URL + "/api/setup/owner", {
    headers: {
      Origin: E2E_WEB_BASE_URL,
      "Sec-Fetch-Site": "same-origin",
      "CF-Connecting-IP": "203.0.113.45",
    },
    data: {
      name: E2E_USER.name,
      email: E2E_USER.email,
      password: E2E_USER.password,
      setupToken: E2E_SETUP_TOKEN,
    },
  });
  expect([200, 409]).toContain(setup.status());

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Acesse o escritório" })).toBeVisible();
  await page.getByRole("button", { name: "Entrar com e-mail" }).click();
  await page.getByRole("textbox", { name: "E-mail" }).fill(E2E_USER.email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_USER.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
  await dismissScreenGuide(page, true);

  await page.goto("/processos");
  await expect(page.getByRole("heading", { name: "Processos, assuntos e clientes", exact: true })).toBeVisible();
  await expect(page.getByText("Carregando dados do escritório…", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Carregando processos…", { exact: true })).toHaveCount(0);
  await dismissScreenGuide(page, true);
  const requests = startCapture(page);
  const phase = process.env.MARCIA_E2E_NETWORK_PHASE ?? "current-visual";
  const caseLabel = "Processo sintético Frente B " + testInfo.project.name;
  const revisedCaseLabel = caseLabel + " revisado";

  await page.getByTestId("tour-anchor-cases.new-process").getByRole("button", { name: "Novo processo" }).click();
  const courtPicker = page.getByTestId("court-picker-trigger");
  await courtPicker.click();
  await page.getByRole("option", { name: "TJPR · Tribunal de Justiça do Paraná" }).click();
  await page.getByLabel("Identificação curta, opcional").fill(caseLabel);

  const createResponse = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/court-cases" && response.request().method() === "POST");
  await page.getByRole("button", { name: "Cadastrar processo" }).click();
  expect((await createResponse).status()).toBe(201);
  await expect(page.getByText("Processo cadastrado.", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: caseLabel })).toBeVisible();
  await page.waitForTimeout(500);
  const createRequests = requests.splice(0);
  const createEvidence = summarize(createRequests);
  await saveEvidence(page, testInfo, phase + "-processo-criado");

  await page.getByRole("button", { name: "Editar processo: " + caseLabel }).click();
  await page.getByLabel("Identificação curta, opcional").fill(revisedCaseLabel);
  const updateResponse = page.waitForResponse((response) =>
    /^\/api\/court-cases\/[^/]+$/u.test(new URL(response.url()).pathname) && response.request().method() === "PATCH");
  await page.getByRole("button", { name: "Salvar alterações do processo" }).click();
  expect((await updateResponse).status()).toBe(200);
  await expect(page.getByText("Alterações do processo salvas.")).toBeVisible();
  await expect(page.getByRole("heading", { name: revisedCaseLabel, exact: true })).toBeVisible();
  await page.waitForTimeout(300);
  const updateRequests = requests.splice(0);
  const updateEvidence = summarize(updateRequests);
  await saveEvidence(page, testInfo, phase + "-processo-editado");

  const workspaceListReadsAfterCreate = createRequests.filter((item) => item.method === "GET" && item.kind === "workspace-list");
  const workspaceListReadsAfterUpdate = updateRequests.filter((item) => item.method === "GET" && item.kind === "workspace-list");
  expect(workspaceListReadsAfterCreate).toHaveLength(0);
  expect(workspaceListReadsAfterUpdate).toHaveLength(0);
  expect(updateEvidence.counts["GET /api/session"] ?? 0).toBe(0);
  expect(updateRequests.filter((item) => item.kind === "onboarding" && item.method === "GET")).toHaveLength(0);

  // A stale version conflict should read only the affected case detail and
  // leave the other collections/session untouched.
  await page.waitForTimeout(300);
  requests.splice(0);
  await page.route("**/api/court-cases/*", async (route) => {
    if (route.request().method() !== "PATCH") { await route.continue(); return; }
    await route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "record_version_conflict" }) });
  });
  await page.getByRole("button", { name: "Editar processo: " + revisedCaseLabel }).click();
  await page.getByLabel("Identificação curta, opcional").fill(revisedCaseLabel + " concorrente");
  const conflictPatch = page.waitForResponse((response) => response.status() === 409
    && /^\/api\/court-cases\/[^/]+$/u.test(new URL(response.url()).pathname)
    && response.request().method() === "PATCH");
  const conflictDetail = page.waitForResponse((response) => /^\/api\/court-cases\/[^/]+$/u.test(new URL(response.url()).pathname)
    && response.request().method() === "GET");
  await page.getByRole("button", { name: "Salvar alterações do processo" }).click();
  expect((await conflictPatch).status()).toBe(409);
  expect((await conflictDetail).status()).toBe(200);
  await expect(page.getByRole("alert").getByText("Esse registro mudou em outra tela. A lista correspondente foi atualizada; confira o estado antes de tentar novamente.", { exact: true })).toBeVisible();
  const conflictEvidence = summarize(requests.splice(0));
  expect(conflictEvidence.counts["PATCH /api/court-cases/:id"]).toBe(1);
  expect(conflictEvidence.counts["GET /api/court-cases/:id"]).toBe(1);
  expect(conflictEvidence.counts["GET /api/session"] ?? 0).toBe(0);
  expect(Object.keys(conflictEvidence.counts).filter((key) => key.startsWith("GET /api/") && workspaceListPaths.has(key.slice(4).split("?", 1)[0]!))).toHaveLength(0);
  expect(conflictEvidence.requests.filter((item) => item.kind === "onboarding" && item.method === "GET")).toHaveLength(0);
  await page.unroute("**/api/court-cases/*");

  let failTasksOnce = true;
  const failTasksRoute = (url: URL) => url.origin === E2E_API_BASE_URL && url.pathname === "/api/tasks";
  await page.route(failTasksRoute, async (route) => {
    if (route.request().method() !== "GET" || !failTasksOnce) { await route.continue(); return; }
    failTasksOnce = false;
    await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "synthetic_unavailable" }) });
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Processos, assuntos e clientes", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Não foi possível carregar" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tentar novamente" }).first()).toBeVisible();
  await saveEvidence(page, testInfo, phase + "-processos-dados-preservados-em-atualizacao");
  const refreshFailureEvidence = summarize(requests.splice(0));
  expect(refreshFailureEvidence.requests.find((item) => item.path === "/api/tasks")?.status).toBe(503);
  for (const path of initialWorkspaceListPaths) expect(refreshFailureEvidence.counts[`GET ${path}`] ?? 0, `failed refresh ${path} GET count`).toBe(1);
  for (const path of deferredWorkspaceListPaths) expect(refreshFailureEvidence.counts[`GET ${path}`] ?? 0, `failed refresh ${path} should stay deferred`).toBe(0);

  await page.getByRole("button", { name: "Tentar novamente" }).first().click();
  await expect(page.getByRole("heading", { name: "Não foi possível carregar" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: revisedCaseLabel })).toBeVisible();
  const errorRecoveryEvidence = summarize(requests.splice(0));
  for (const path of initialWorkspaceListPaths) expect(errorRecoveryEvidence.counts[`GET ${path}`] ?? 0, `retry ${path} GET count`).toBe(1);
  for (const path of deferredWorkspaceListPaths) expect(errorRecoveryEvidence.counts[`GET ${path}`] ?? 0, `retry ${path} should stay deferred`).toBe(0);
  await saveEvidence(page, testInfo, phase + "-processos-erro-recuperavel");
  await page.unroute(failTasksRoute);

  const result = { phase, project: testInfo.project.name, create: createEvidence, update: updateEvidence, conflict: conflictEvidence, refreshFailure: refreshFailureEvidence, errorRecovery: errorRecoveryEvidence };
  console.info("FRENTE_B_NETWORK_MEDIÇÃO", JSON.stringify(result));
  await testInfo.attach(phase + "-network-counts-" + testInfo.project.name + ".json", {
    body: Buffer.from(JSON.stringify(result, null, 2)),
    contentType: "application/json",
  });
  await mkdir(artifactDirectory, { recursive: true });
  await writeFile(resolve(artifactDirectory, phase + "-network-counts-" + testInfo.project.name + ".json"), JSON.stringify(result, null, 2));
});

test("Frente B: mapeia requisições de rotas e ações conectadas com fixtures locais", async ({ page, request }, testInfo) => {
  test.setTimeout(240_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => {
    pageErrors.push(error.stack ?? error.message);
    console.info("FRENTE_B_PAGE_ERROR", error.stack ?? error.message);
  });
  const setup = await request.post(E2E_API_BASE_URL + "/api/setup/owner", {
    headers: {
      Origin: E2E_WEB_BASE_URL,
      "Sec-Fetch-Site": "same-origin",
      "CF-Connecting-IP": "203.0.113.46",
    },
    data: {
      name: E2E_USER.name,
      email: E2E_USER.email,
      password: E2E_USER.password,
      setupToken: E2E_SETUP_TOKEN,
    },
  });
  expect([200, 409]).toContain(setup.status());

  const requests = startCapture(page);
  const scenarios: Array<{ scenario: string; evidence: ReturnType<typeof summarize> }> = [];
  const slowWorkspaceCounts: Record<string, number> = {};
  const slowWorkspaceRoute = (url: URL) => url.origin === E2E_API_BASE_URL && workspaceListPaths.has(url.pathname);
  await page.route(slowWorkspaceRoute, async (route) => {
    if (route.request().method() !== "GET") { await route.continue(); return; }
    const path = new URL(route.request().url()).pathname;
    slowWorkspaceCounts[path] = (slowWorkspaceCounts[path] ?? 0) + 1;
    const response = await route.fetch();
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 5000));
    const emptyItems = path === "/api/court-cases" || path === "/api/legal-researches"
      ? { items: [], nextCursor: null }
      : { items: [] };
    await route.fulfill({ response, body: JSON.stringify(emptyItems) });
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Acesse o escritório" })).toBeVisible();
  await page.getByRole("button", { name: "Entrar com e-mail" }).click();
  await page.getByRole("textbox", { name: "E-mail" }).fill(E2E_USER.email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_USER.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect.poll(async () => {
    const processesTab = page.getByRole("tab", { name: "Processos", exact: true }).first();
    const moreAreas = page.getByRole("button", { name: "Mais áreas" });
    return await processesTab.isVisible().catch(() => false) || await moreAreas.isVisible().catch(() => false);
  }, { timeout: 20_000 }).toBe(true);
  // Keep navigation in the SPA while the first workspace load is pending.
  await openWorkspaceArea(page, "Processos");
  await expect(page.getByRole("heading", { name: "Processos, assuntos e clientes", exact: true })).toBeVisible();
  await expect(page.getByTestId("process-collection-skeleton")).toBeVisible();
  await expect(page.getByText("Ainda não há processos cadastrados.", { exact: true })).toHaveCount(0);
  await saveEvidence(page, testInfo, "current-visual-processos-primeira-carga-lenta");

  await openWorkspaceArea(page, "Agenda");
  await expect(page.getByTestId("agenda-appointments-skeleton")).toBeVisible();
  await expect(page.getByText("Nenhum compromisso cadastrado.", { exact: true })).toHaveCount(0);
  await saveEvidence(page, testInfo, "current-visual-agenda-primeira-carga-lenta");
  await openWorkspaceArea(page, "Financeiro");
  await expect(page.getByTestId("finance-metrics-skeleton")).toBeVisible();
  await expect(page.getByTestId("finance-entries-skeleton")).toBeVisible();
  await expect(page.getByText("Ainda não há lançamentos.", { exact: true })).toHaveCount(0);
  await saveEvidence(page, testInfo, "current-visual-financeiro-primeira-carga-lenta");
  await expect(page.getByTestId("finance-entries-skeleton")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByText("Ainda não há lançamentos.", { exact: true })).toBeVisible({ timeout: 10_000 });
  await dismissScreenGuide(page, true);
  for (const path of initialWorkspaceListPaths) expect(slowWorkspaceCounts[path] ?? 0, `initial ${path} GET count`).toBe(1);
  for (const path of deferredWorkspaceListPaths) expect(slowWorkspaceCounts[path] ?? 0, `initial ${path} should stay deferred`).toBe(0);
  await page.unroute(slowWorkspaceRoute);
  await finishNetworkScenario(page, testInfo, requests, scenarios, "primeira-carga-lenta-skeletons-sem-gets-adicionais");
  await dismissScreenGuide(page);
  await openWorkspaceArea(page, "Agenda");
  await expect(page.getByText("Nenhum compromisso cadastrado.", { exact: true })).toBeVisible();
  await page.getByTestId("agenda-view-tasks").click();
  await expect(page.getByText("Ainda não há tarefas cadastradas.", { exact: true })).toBeVisible();
  await openWorkspaceArea(page, "Financeiro");
  await expect(page.getByText("Ainda não há lançamentos.", { exact: true })).toBeVisible({ timeout: 10_000 });
  expect(requests.filter((item) => item.method === "GET" && item.kind === "workspace-list")).toHaveLength(0);
  await finishNetworkScenario(page, testInfo, requests, scenarios, "estados-vazios-apos-primeira-carga-sem-leituras");
  await openWorkspaceArea(page, "Processos");

  const suffix = `${testInfo.project.name.replace(/[^a-z0-9]+/giu, "-")}-${Date.now().toString(36)}`;
  const clientName = `Cliente sintético rede ${suffix}`;
  const matterName = `Assunto sintético rede ${suffix}`;
  const taskName = `Tarefa sintética rede ${suffix}`;
  const appointmentName = `Compromisso sintético rede ${suffix}`;
  const financeName = `Lançamento sintético rede ${suffix}`;
  const researchName = `Pesquisa sintética rede ${suffix}`;
  const draftTopic = `Tema sintético rede ${suffix}`;

  await page.getByTestId("process-collection-clients").click();
  await page.getByRole("button", { name: "Novo cliente" }).click();
  await page.getByTestId("client-name-input").fill(clientName);
  const clientCreate = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/clients" && response.request().method() === "POST");
  await page.getByRole("button", { name: "Cadastrar cliente" }).click();
  expect((await clientCreate).status()).toBe(201);
  await expect(page.getByText("Cliente cadastrado.")).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-cliente-cadastrar");
  await page.getByRole("button", { name: `Editar cliente: ${clientName}` }).click();
  await page.getByTestId("client-name-input").fill(`${clientName} revisado`);
  const clientUpdate = page.waitForResponse((response) => /^\/api\/clients\/[^/]+$/u.test(new URL(response.url()).pathname) && response.request().method() === "PATCH");
  await page.getByRole("button", { name: "Salvar alterações do cliente" }).click();
  expect((await clientUpdate).status()).toBe(200);
  await expect(page.getByText("Alterações do cliente salvas.")).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-cliente-editar");

  await page.getByTestId("process-collection-matters").click();
  await page.getByRole("button", { name: "Novo assunto" }).click();
  await page.getByTestId("matter-name-input").fill(matterName);
  const matterCreate = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/matters" && response.request().method() === "POST");
  await page.getByRole("button", { name: "Cadastrar assunto" }).click();
  expect((await matterCreate).status()).toBe(201);
  await expect(page.getByText("Assunto cadastrado.", { exact: true })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-assunto-cadastrar");
  await page.getByRole("button", { name: `Editar assunto: ${matterName}` }).click();
  await page.getByTestId("matter-name-input").fill(`${matterName} revisado`);
  await page.getByTestId("matter-client-picker-trigger").click();
  await fillRelationSearchIfVisible(page, "matter-client-picker", `${clientName} revisado`);
  await page.getByRole("option", { name: `${clientName} revisado` }).click();
  const matterUpdate = page.waitForResponse((response) => /^\/api\/matters\/[^/]+$/u.test(new URL(response.url()).pathname) && response.request().method() === "PATCH");
  await page.getByRole("button", { name: "Salvar alterações do assunto" }).click();
  expect((await matterUpdate).status()).toBe(200);
  await expect(page.getByText("Alterações do assunto salvas.")).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-assunto-editar");
  await page.getByRole("button", { name: `Arquivar assunto: ${matterName} revisado` }).click();
  const matterArchive = page.waitForResponse((response) => /^\/api\/matters\/[^/]+\/status$/u.test(new URL(response.url()).pathname) && response.request().method() === "POST");
  await page.getByRole("button", { name: `Confirmar arquivamento do assunto: ${matterName} revisado` }).click();
  expect((await matterArchive).status()).toBe(200);
  await expect(page.getByRole("button", { name: `Reativar assunto: ${matterName} revisado` })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-assunto-status-arquivar");
  const matterRestore = page.waitForResponse((response) => /^\/api\/matters\/[^/]+\/status$/u.test(new URL(response.url()).pathname) && response.request().method() === "POST");
  await page.getByRole("button", { name: `Reativar assunto: ${matterName} revisado` }).click();
  expect((await matterRestore).status()).toBe(200);
  await expect(page.getByRole("button", { name: `Arquivar assunto: ${matterName} revisado` })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-assunto-status-reativar");

  await page.getByTestId("process-collection-courtCases").click();
  const processSearch = page.getByLabel("Buscar processos cadastrados");
  await processSearch.fill("filtro sintético sem resultado");
  await page.getByRole("tab", { name: "Arquivados", exact: true }).click();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-busca-filtro-local");
  await page.getByRole("tab", { name: "Ativos", exact: true }).click();
  await processSearch.fill("");

  const newProcessButton = page.getByTestId("tour-anchor-cases.new-process").getByRole("button", { name: "Novo processo" });
  await newProcessButton.click();
  await expect(page.getByTestId("court-case-form")).toBeVisible();
  await expectFooterVisible(page, "court-case-dialog-footer");
  const initialCourtPicker = page.getByTestId("court-picker-trigger");
  await initialCourtPicker.click();
  await initialCourtPicker.press("ArrowDown");
  const courtOptions = page.getByTestId("court-picker-options");
  await expect(courtOptions.getByRole("option", { name: "TJPR · Tribunal de Justiça do Paraná" })).toBeVisible();
  await expect(initialCourtPicker).toHaveAttribute("aria-activedescendant", "court-choice-0");
  await expect(courtOptions.getByRole("option", { name: "Outro tribunal" })).toHaveCount(1);
  await expect(courtOptions.getByRole("option").last()).toHaveAccessibleName("Outro tribunal");
  await expect(courtOptions.getByRole("option", { name: /^TRT9 ·/ })).toHaveCount(1);
  await expect(courtOptions.getByRole("option", { name: /^STJ ·/ })).toHaveCount(1);
  await saveEvidence(page, testInfo, "current-visual-court-picker-suggestions");
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-abrir-seletor-tribunal");
  await initialCourtPicker.press("Escape");
  await expect(initialCourtPicker).toHaveAccessibleName("Selecionar tribunal");
  await expect(courtOptions).toHaveCount(0);
  await page.getByTestId("court-case-dialog").getByRole("button").first().click();
  await page.getByRole("button", { name: "Buscar processos por OAB" }).click();
  await page.getByTestId("djen-search-button").click();
  await expect(page.getByText("Informe o número da OAB", { exact: true })).toBeVisible();
  await expect(page.getByText("Selecione a UF da inscrição", { exact: true })).toBeVisible();
  await expect(page.getByText("Informe uma data inicial válida.", { exact: true })).toHaveCount(0);
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-oab-entrada-invalida-sem-consulta");
  await page.getByTestId("djen-oab-number").fill("123456");
  const statePicker = page.getByTestId("djen-oab-state");
  await statePicker.fill("paran");
  await statePicker.press("ArrowDown");
  await expect(statePicker).toHaveAttribute("aria-activedescendant", "djen-uf-option-PR");
  await expect(page.getByTestId("djen-uf-options").getByRole("option", { name: "PR · Paraná" })).toBeVisible();
  await statePicker.press("Enter");
  await expect(statePicker).toHaveValue("PR · Paraná");
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-oab-uf-selecionada-por-teclado");

  await statePicker.fill("santa");
  await page.getByTestId("djen-search-button").click();
  await expect(page.getByText("Selecione a UF da inscrição", { exact: true })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-oab-uf-pendente-sem-consulta");
  await statePicker.press("Escape");
  await expect(statePicker).toHaveValue("PR · Paraná");
  await expect(page.getByTestId("djen-uf-options")).toHaveCount(0);
  await statePicker.press("ArrowDown");
  await expect(statePicker).toHaveAttribute("aria-expanded", "true");
  await expect(statePicker).toHaveAttribute("aria-activedescendant", "djen-uf-option-PR");
  await statePicker.press("Tab");
  await expect(statePicker).toHaveAttribute("aria-expanded", "false");
  await expect(statePicker).toHaveValue("PR · Paraná");
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-oab-uf-cancelada-e-reaberta");
  await expect(page.getByTestId("djen-period-last30")).toHaveAttribute("aria-selected", "true");

  await page.getByTestId("djen-period-custom").click();
  await page.getByTestId("djen-start-date").fill("31/02/2026");
  await page.getByTestId("djen-end-date").fill("31/03/2026");
  await page.getByTestId("djen-search-button").click();
  await expect(page.getByText("Informe uma data inicial válida.", { exact: true })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-oab-data-inexistente-sem-consulta");

  await page.getByTestId("djen-start-date").fill("02/01/2026");
  await page.getByTestId("djen-end-date").fill("01/01/2026");
  await page.getByTestId("djen-search-button").click();
  await expect(page.getByText("A data final precisa ser igual ou posterior à inicial", { exact: true })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-oab-periodo-invertido-sem-consulta");

  await page.getByTestId("djen-start-date").fill("01/01/2026");
  await page.getByTestId("djen-end-date").fill("01/01/2027");
  await page.getByTestId("djen-search-button").click();
  await expect(page.getByText("Escolha um período de até 1 ano (365 dias)", { exact: true })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-oab-periodo-maior-que-365-dias-sem-consulta");

  let capturedDiscoveryBody: Record<string, unknown> | undefined;
  await page.route("**/api/court-cases/discover-djen", async (route) => {
    capturedDiscoveryBody = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      status: 200,
      json: {
        source: "DJEN",
        checkedAt: new Date().toISOString(),
        page: 1,
        sourceCount: 1,
        returnedCount: 1,
        omittedCount: 0,
        hasMore: false,
        items: [{ discoveryId: "synthetic-network-discovery", discoveryStatus: "pending", discoveryUpdatedAt: new Date().toISOString(), existingCaseId: null,
          caseNumber: "0000000-04.9999.8.16.0001".replace(/\D/g, ""), tribunalCode: "TJPR", availableOn: "2026-11-25", alreadyRegistered: false }],
      },
    });
  });
  await page.getByTestId("djen-start-date").fill("15/01/2026");
  await page.getByTestId("djen-end-date").fill("15/01/2026");
  const oneDayResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/court-cases/discover-djen");
  await page.getByTestId("djen-search-button").click();
  expect((await oneDayResponse).status()).toBe(200);
  await expect(page.getByText(/processo encontrado nas páginas consultadas/u)).toBeVisible();
  expect(capturedDiscoveryBody).toMatchObject({ startDate: "2026-01-15", endDate: "2026-01-15" });
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-oab-periodo-de-um-dia-fixture-sintetica");

  await page.getByRole("button", { name: "Alterar busca por OAB" }).click();
  await page.getByTestId("djen-start-date").fill("01/01/2026");
  await page.getByTestId("djen-end-date").fill("31/12/2026");
  const djenSearchStartDate = await page.getByTestId("djen-start-date").inputValue();
  const djenSearchEndDate = await page.getByTestId("djen-end-date").inputValue();
  const boundaryResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/court-cases/discover-djen");
  await page.getByTestId("djen-search-button").click();
  expect((await boundaryResponse).status()).toBe(200);
  await expect(page.getByText(/processo encontrado nas páginas consultadas/u)).toBeVisible();
  await expect(page.getByText("Escolha um período de até 1 ano (365 dias)", { exact: true })).toHaveCount(0);
  await expect(page.getByText("A data final precisa ser igual ou posterior à inicial", { exact: true })).toHaveCount(0);
  if (!capturedDiscoveryBody) throw new Error("A fixture do DJEN não recebeu o corpo esperado.");
  expect(capturedDiscoveryBody).toMatchObject({ oabNumber: "123456", oabState: "PR" });
  expect(capturedDiscoveryBody?.startDate).toBe("2026-01-01");
  expect(capturedDiscoveryBody?.endDate).toBe("2026-12-31");
  expect(capturedDiscoveryBody?.startDate).toBe(new Date(`${djenSearchStartDate.split("/").reverse().join("-")}T12:00:00`).toISOString().slice(0, 10));
  expect(capturedDiscoveryBody?.endDate).toBe(new Date(`${djenSearchEndDate.split("/").reverse().join("-")}T12:00:00`).toISOString().slice(0, 10));
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-oab-limite-inclusivo-365-dias-fixture-sintetica");
  await saveEvidence(page, testInfo, "current-visual-oab-resultados-sinteticos");
  await page.unroute("**/api/court-cases/discover-djen");
  await page.getByRole("button", { name: "Alterar busca por OAB" }).click();
  await page.getByTestId("djen-period-custom").click();
  await page.getByTestId("djen-start-date-calendar-toggle").click();
  await saveEvidence(page, testInfo, "current-visual-oab-calendario-personalizado");
  const previousViewport = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 740 });
  await saveEvidence(page, testInfo, "current-visual-oab-calendario-360x740");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const startCalendar = page.getByTestId("djen-start-date-calendar");
  await expect(startCalendar.getByText("Janeiro de 2026", { exact: true })).toBeVisible();
  const nextMonthButton = startCalendar.getByRole("button", { name: "Mês seguinte" });
  await nextMonthButton.focus();
  await expect(nextMonthButton).toBeInViewport();
  await nextMonthButton.press("Enter");
  await expect(startCalendar.getByText("Fevereiro de 2026", { exact: true })).toBeVisible();
  const keyboardDay = startCalendar.getByRole("button", { name: "02/02/2026", exact: true });
  await keyboardDay.focus();
  await keyboardDay.press("Enter");
  await expect(page.getByTestId("djen-start-date")).toHaveValue("02/02/2026");
  await expect(startCalendar).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  if (previousViewport) await page.setViewportSize(previousViewport);
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-oab-periodo-personalizado-sem-consulta");
  await page.getByRole("button", { name: "Voltar aos processos" }).click();

  const mappedCaseLabel = `Processo sintético ficha ${suffix}`;
  await page.getByTestId("tour-anchor-cases.new-process").getByRole("button", { name: "Novo processo" }).click();
  const keyboardCourtPicker = page.getByTestId("court-picker-trigger");
  await keyboardCourtPicker.click();
  await keyboardCourtPicker.press("ArrowDown");
  await expect(keyboardCourtPicker).toHaveAttribute("aria-activedescendant", "court-choice-0");
  await keyboardCourtPicker.press("Enter");
  await expect(keyboardCourtPicker).toHaveAccessibleName("Tribunal: TJPR");
  await expect(page.getByLabel("Estado ou região do processo")).toHaveValue("PR");
  await keyboardCourtPicker.click();
  await page.getByRole("option", { name: "Outro tribunal" }).click();
  await expect(page.getByTestId("court-case-dialog-footer").getByRole("button", { name: "Cadastrar processo" })).toBeDisabled();
  await keyboardCourtPicker.press("Escape");
  await expect(keyboardCourtPicker).toHaveAccessibleName("Tribunal: TJPR");
  await expect(page.getByLabel("Estado ou região do processo")).toHaveValue("PR");
  await expect(page.getByTestId("court-picker-options")).toHaveCount(0);
  await keyboardCourtPicker.click();
  await keyboardCourtPicker.press("ArrowDown");
  await expect(keyboardCourtPicker).toHaveAttribute("aria-expanded", "true");
  await expect(keyboardCourtPicker).toHaveAttribute("aria-activedescendant", "court-choice-0");
  await keyboardCourtPicker.press("Escape");
  await expect(keyboardCourtPicker).toHaveAccessibleName("Tribunal: TJPR");
  await page.getByLabel("Identificação curta, opcional").fill(mappedCaseLabel);
  await page.getByTestId("court-case-matter-picker-trigger").click();
  await fillRelationSearchIfVisible(page, "court-case-matter-picker", `${matterName} revisado`);
  await page.getByRole("option", { name: `${matterName} revisado` }).click();
  await saveEvidence(page, testInfo, "current-visual-court-picker-selection-confirmed");
  const mappedCaseCreate = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/court-cases" && response.request().method() === "POST");
  await page.getByRole("button", { name: "Cadastrar processo" }).click();
  expect((await mappedCaseCreate).status()).toBe(201);
  await expect(page.getByRole("heading", { name: mappedCaseLabel, exact: true })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-cadastrar-caso-para-ficha");

  const sessionResponse = await page.request.get(E2E_API_BASE_URL + "/api/session");
  expect(sessionResponse.status()).toBe(200);
  const session = await sessionResponse.json() as { user: { id: string }; tenant: { id: string } };
  const caseListResponse = await page.request.get(E2E_API_BASE_URL + "/api/court-cases");
  expect(caseListResponse.status()).toBe(200);
  const caseList = await caseListResponse.json() as { items: Array<{ id: string; label: string | null; matterId: string | null }> };
  const mappedCase = caseList.items.find((item) => item.label === mappedCaseLabel);
  expect(mappedCase).toBeDefined();
  expect(mappedCase?.matterId).not.toBeNull();
  await saveResponsiveEvidence(page, "processos-lista");
  seedSyntheticTimeline(session.tenant.id, session.user.id, mappedCase!.id, suffix);
  await page.route("**/api/court-cases/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (route.request().method() !== "GET" || !["/movements", "/publications", "/notes"].some((part) => pathname.endsWith(part))) {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 350));
    await route.fulfill({ response });
  });
  await page.getByRole("button", { name: `Abrir ficha do processo: ${mappedCaseLabel}` }).click();
  await expect(page.getByRole("heading", { name: "Ficha do processo", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Linha do tempo do processo" })).toBeVisible();
  await expect(page.getByTestId("court-timeline-skeleton")).toBeVisible();
  await saveEvidence(page, testInfo, "current-visual-ficha-linha-do-tempo-carregando");
  await expect(page.getByRole("button", { name: /Consultar DJEN e DataJud|Buscar publicações no DJEN|Buscar andamentos no DataJud/u })).toHaveCount(0);
  await expect(page.getByText("Distribuição inicial · movimento sintético")).toBeVisible();
  await expect(page.getByRole("button", { name: "Comunicado sintético de prazo" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Anotação sintética do escritório/u })).toBeVisible();
  await expect(page.getByText("Pendente de conferência", { exact: true })).toBeVisible();
  await saveResponsiveEvidence(page, "processo-ficha-timeline");
  await page.getByRole("button", { name: "Publicações", exact: true }).click();
  await expect(page.getByRole("button", { name: "Publicações, filtro ativo" })).toBeVisible();
  await expect(page.getByText("Distribuição inicial · movimento sintético")).toHaveCount(0);
  await page.getByRole("button", { name: "Comunicado sintético de prazo" }).click();
  await expect(page.getByText("Disponibilizada no DJEN em 02/01/2099.")).toBeVisible();
  await expect(page.getByText(/Recebida pelo app em/u)).toBeVisible();
  await expect(page.getByText("Início do prazo informado no texto: 05/01/2099.")).toBeVisible();
  await expect(page.getByText(/Última consulta em/u).first()).toBeVisible();
  await saveEvidence(page, testInfo, "current-visual-ficha-linha-do-tempo-preenchida");
  await finishNetworkScenario(page, testInfo, requests, scenarios, "ficha-historico-sintetico-completo");
  await page.unroute("**/api/court-cases/**");

  await page.getByRole("button", { name: "Criar prazo", exact: true }).click();
  const deadlineDrawer = page.getByTestId("court-deadline-drawer");
  await expect(deadlineDrawer.getByLabel("Data base conferida")).toHaveValue("05/01/2099");
  await expect(deadlineDrawer.getByRole("button", { name: "Adicionar à Agenda" })).toBeDisabled();
  await expectFooterVisible(page, "court-deadline-drawer-footer");
  await deadlineDrawer.getByLabel("Quantidade de dias").fill("2");
  await deadlineDrawer.getByRole("button", { name: "Segunda a sexta" }).click();
  await expect(deadlineDrawer.getByText("Vencimento sugerido: 07/01/2099.")).toBeVisible();
  await deadlineDrawer.getByRole("button", { name: "Usar data sugerida" }).click();
  await deadlineDrawer.getByRole("checkbox", { name: "Conferi a data base e o vencimento na fonte oficial" }).click();
  await saveEvidence(page, testInfo, "current-visual-prazo-djen-footer");
  const deadlineSave = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/deadline") && response.request().method() === "POST");
  await page.getByTestId("court-deadline-drawer-footer").getByRole("button", { name: "Adicionar à Agenda" }).click();
  expect((await deadlineSave).status()).toBe(201);
  await expect(page.getByText("Prazo registrado na Agenda para 07/01/2099.")).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "ficha-prazo-confirmado");
  await page.getByRole("button", { name: "Abrir Agenda", exact: true }).click();
  await expect(page).toHaveURL(/\/agenda\?day=2099-01-07/u);
  await dismissScreenGuide(page);
  const confirmedAgendaDeadline = page.getByText("Prazo · Comunicado sintético de prazo", { exact: true }).last();
  await confirmedAgendaDeadline.scrollIntoViewIfNeeded();
  await expect(page.getByText("PRAZO CONFERIDO · DJEN", { exact: true }).last()).toBeVisible();
  await expect(confirmedAgendaDeadline).toBeVisible();
  await page.goBack();
  await page.getByRole("button", { name: "Voltar para processos" }).click();
  await expect(page.getByRole("heading", { name: "Processos, assuntos e clientes", exact: true })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "ficha-retorno-a-processos");

  await page.getByRole("button", { name: `Editar processo: ${mappedCaseLabel}` }).click();
  const editCourtPicker = page.getByTestId("court-picker-trigger");
  await expect(editCourtPicker).toHaveAccessibleName("Tribunal: TJPR");
  await editCourtPicker.click();
  await page.getByRole("option", { name: "Outro tribunal" }).click();
  await expect(page.getByTestId("court-case-dialog-footer").getByRole("button", { name: "Salvar alterações do processo" })).toBeDisabled();
  await editCourtPicker.press("Escape");
  await expect(editCourtPicker).toHaveAccessibleName("Tribunal: TJPR");
  await expect(page.getByLabel("Estado ou região do processo")).toHaveValue("PR");
  await editCourtPicker.click();
  await editCourtPicker.press("ArrowDown");
  await expect(editCourtPicker).toHaveAttribute("aria-activedescendant", "court-choice-0");
  await expect(page.getByTestId("court-picker-options").getByRole("option", { name: "TJPR · Tribunal de Justiça do Paraná" })).toHaveAttribute("aria-selected", "true");
  await editCourtPicker.press("Escape");
  await page.getByTestId("court-case-dialog-footer").getByRole("button", { name: "Cancelar" }).click();
  await page.getByTestId("court-case-dialog-footer").getByRole("button", { name: "Descartar alterações do processo" }).click();
  await expect(page.getByTestId("court-case-dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: `Editar processo: ${mappedCaseLabel}` })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "processos-edicao-cancelada-tribunal-preservado");

  await openWorkspaceArea(page, "Agenda");
  await expect(page.getByRole("heading", { name: "Agenda", exact: true })).toBeVisible();
  await page.getByTestId("agenda-view-tasks").click();
  await page.getByTestId("agenda-new-entry").click();
  await page.getByTestId("agenda-task-title-input").fill(taskName);
  const today = new Date();
  const todayInput = `${String(today.getDate()).padStart(2, "0")}/${String(today.getMonth() + 1).padStart(2, "0")}/${today.getFullYear()}`;
  await page.getByTestId("agenda-task-date-input").fill(todayInput);
  await expectFooterVisible(page, "agenda-task-dialog-footer");
  await saveEvidence(page, testInfo, "current-visual-agenda-tarefa-drawer");
  const taskCreate = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/tasks" && response.request().method() === "POST");
  await page.getByRole("button", { name: "Cadastrar tarefa" }).click();
  expect((await taskCreate).status()).toBe(201);
  await expect(page.getByText("Tarefa cadastrada.", { exact: true })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "agenda-tarefa-cadastrar");
  await page.getByRole("button", { name: `Editar tarefa: ${taskName}` }).click();
  await page.getByTestId("agenda-task-title-input").fill(`${taskName} revisada`);
  const taskUpdate = page.waitForResponse((response) => /^\/api\/tasks\/[^/]+$/u.test(new URL(response.url()).pathname) && response.request().method() === "PATCH");
  await page.getByRole("button", { name: "Salvar alterações da tarefa" }).click();
  expect((await taskUpdate).status()).toBe(200);
  await expect(page.getByText("Alterações da tarefa salvas.")).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "agenda-tarefa-editar");
  await page.getByRole("button", { name: `Concluir tarefa: ${taskName} revisada` }).click();
  await expect(page.getByRole("button", { name: `Reabrir tarefa: ${taskName} revisada` })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "agenda-tarefa-status");

  await page.getByTestId("agenda-view-calendar").click();
  await page.getByTestId("agenda-new-entry").click();
  await page.getByTestId("agenda-appointment-title-input").fill(appointmentName);
  await page.getByTestId("agenda-appointment-date-input").fill(todayInput);
  await page.getByTestId("agenda-appointment-start-input").fill("10:00");
  await page.getByTestId("agenda-appointment-end-input").fill("10:30");
  await expectFooterVisible(page, "agenda-appointment-dialog-footer");
  await saveEvidence(page, testInfo, "current-visual-agenda-compromisso-drawer");
  const appointmentCreate = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/appointments" && response.request().method() === "POST");
  await page.getByRole("button", { name: "Cadastrar compromisso" }).click();
  expect((await appointmentCreate).status()).toBe(201);
  await expect(page.getByText("Compromisso cadastrado no escritório.")).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "agenda-compromisso-cadastrar");
  await saveResponsiveEvidence(page, "agenda-mes-dia-selecionado");
  await page.getByRole("button", { name: `Editar compromisso: ${appointmentName}` }).click();
  await page.getByTestId("agenda-appointment-title-input").fill(`${appointmentName} revisado`);
  const appointmentUpdate = page.waitForResponse((response) => /^\/api\/appointments\/[^/]+$/u.test(new URL(response.url()).pathname) && response.request().method() === "PATCH");
  await page.getByRole("button", { name: "Salvar alterações do compromisso" }).click();
  expect((await appointmentUpdate).status()).toBe(200);
  await expect(page.getByText("Alterações do compromisso salvas.")).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "agenda-compromisso-editar");
  await page.getByRole("button", { name: `Cancelar compromisso: ${appointmentName} revisado` }).click();
  const appointmentCancel = page.waitForResponse((response) => /^\/api\/appointments\/[^/]+\/cancel$/u.test(new URL(response.url()).pathname) && response.request().method() === "POST");
  await page.getByRole("button", { name: `Confirmar cancelamento: ${appointmentName} revisado` }).click();
  expect((await appointmentCancel).status()).toBe(200);
  await expect(page.getByLabel(`Status do compromisso ${appointmentName} revisado: Cancelado`)).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "agenda-compromisso-status-cancelar");

  await openWorkspaceArea(page, "Financeiro");
  await expect(page.getByRole("heading", { name: "Financeiro" })).toBeVisible();
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await page.getByLabel("Descrição do lançamento").fill(financeName);
  await page.getByLabel("Valor em reais e centavos").fill("1.250,00");
  await page.getByTestId("finance-due-date").fill(todayInput);
  await expectFooterVisible(page, "finance-entry-dialog-footer");
  await saveEvidence(page, testInfo, "current-visual-financeiro-lancamento-drawer");
  const financeCreate = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/financial-entries" && response.request().method() === "POST");
  await page.getByRole("button", { name: "Cadastrar lançamento" }).click();
  expect((await financeCreate).status()).toBe(201);
  await expect(page.getByText("Lançamento salvo.", { exact: true })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "financeiro-lancamento-cadastrar");
  await expect(page.getByTestId("financial-entry-row").filter({ hasText: financeName })).toContainText(/R\$\s*1\.250,00/u);
  await saveResponsiveEvidence(page, "financeiro-lancamentos");
  await page.getByRole("button", { name: `Editar lançamento: ${financeName}` }).click();
  await page.getByLabel("Descrição do lançamento").fill(`${financeName} revisado`);
  const financeUpdate = page.waitForResponse((response) => /^\/api\/financial-entries\/[^/]+$/u.test(new URL(response.url()).pathname) && response.request().method() === "PATCH");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  expect((await financeUpdate).status()).toBe(200);
  await expect(page.getByText("Alterações salvas.")).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "financeiro-lancamento-editar");
  const financeStatus = page.waitForResponse((response) => /^\/api\/financial-entries\/[^/]+\/status$/u.test(new URL(response.url()).pathname) && response.request().method() === "POST");
  await page.getByRole("button", { name: `Marcar como recebido: ${financeName} revisado` }).click();
  await page.getByRole("button", { name: "Confirmar recebimento integral", exact: true }).click();
  expect((await financeStatus).status()).toBe(200);
  await expect(page.getByLabel(`Status do lançamento ${financeName} revisado: Recebido`)).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "financeiro-lancamento-status-receber");

  await openWorkspaceArea(page, "Arquivos");
  await expect(page.getByRole("heading", { name: "Arquivos do escritório" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Adicionar documento" })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "arquivos-entrada-na-rota");
  await page.getByRole("button", { name: "Adicionar documento" }).click();
  await expect(page.getByTestId("documents-source-form")).toBeVisible();
  await saveEvidence(page, testInfo, "current-visual-arquivos-escolha-origem");
  await finishNetworkScenario(page, testInfo, requests, scenarios, "arquivos-abrir-drawer-sem-fonte-externa");
  await page.getByTestId("documents-source-form").getByRole("button").first().click();
  await page.getByRole("button", { name: "Atualizar lista de documentos" }).click();
  await expect(page.getByText("Nenhum documento nesta lista")).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "arquivos-atualizacao-manual");

  const legalResearchesFirstLoad = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/legal-researches" && response.request().method() === "GET");
  await openWorkspaceArea(page, "Pesquisa");
  expect((await legalResearchesFirstLoad).status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Pesquisa jurídica" })).toBeVisible();
  await page.getByLabel("Questão jurídica para pesquisar").fill(researchName);
  await page.getByRole("button", { name: "Salvar busca no escritório" }).click();
  await expect(page.getByText("Busca salva no escritório. Os resultados precisam ser conferidos na fonte oficial.")).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "pesquisa-busca-salvar");
  await page.getByRole("button", { name: `Editar consulta salva: ${researchName}` }).click();
  await page.getByLabel("Editar termos da consulta salva").fill(`${researchName} revisada`);
  const researchUpdate = page.waitForResponse((response) => /^\/api\/legal-researches\/[^/]+$/u.test(new URL(response.url()).pathname) && response.request().method() === "PATCH");
  await page.getByRole("button", { name: "Salvar alterações da consulta" }).click();
  expect((await researchUpdate).status()).toBe(200);
  await expect(page.getByText("Alterações da consulta salvas.")).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "pesquisa-busca-editar");
  await page.getByRole("button", { name: `Arquivar consulta salva: ${researchName} revisada` }).click();
  const researchArchive = page.waitForResponse((response) => /^\/api\/legal-researches\/[^/]+\/status$/u.test(new URL(response.url()).pathname) && response.request().method() === "POST");
  await page.getByRole("button", { name: `Confirmar arquivamento da consulta: ${researchName} revisada` }).click();
  expect((await researchArchive).status()).toBe(200);
  await expect(page.getByText("Consulta arquivada. Você pode restaurá-la em Consultas arquivadas.")).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "pesquisa-busca-status-arquivar");
  await page.getByRole("button", { name: "Ver consultas arquivadas" }).click();
  await expect(page.getByRole("heading", { name: "Consultas arquivadas" })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "pesquisa-filtro-arquivadas");
  const researchRestore = page.waitForResponse((response) => /^\/api\/legal-researches\/[^/]+\/status$/u.test(new URL(response.url()).pathname) && response.request().method() === "POST");
  await page.getByRole("button", { name: `Restaurar consulta salva: ${researchName} revisada` }).click();
  expect((await researchRestore).status()).toBe(200);
  await expect(page.getByText("Consulta restaurada nas buscas recentes.")).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "pesquisa-busca-status-restaurar");
  await expect(page.getByText(`${researchName} revisada`, { exact: true })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "pesquisa-retorno-buscas-recentes");

  const socialDraftsFirstLoad = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/social-drafts" && response.request().method() === "GET");
  await openWorkspaceArea(page, "Conteúdo");
  expect((await socialDraftsFirstLoad).status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Conteúdo para compartilhar" })).toBeVisible();
  await page.getByLabel("Tema informativo").fill(draftTopic);
  await page.getByLabel("Texto do rascunho").fill("Texto educativo sintético. Confira a fonte oficial antes de compartilhar.");
  await page.getByRole("button", { name: "Salvar rascunho" }).click();
  await expect(page.getByText(/Rascunho salvo no escritório/u)).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "conteudo-rascunho-salvar");
  await page.getByLabel("Tema informativo").fill(`${draftTopic} revisado`);
  await page.getByLabel("Texto do rascunho").fill("Texto educativo sintético revisado. Confira a fonte oficial antes de compartilhar.");
  const draftUpdate = page.waitForResponse((response) => /^\/api\/social-drafts\/[^/]+$/u.test(new URL(response.url()).pathname) && response.request().method() === "PATCH");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  expect((await draftUpdate).status()).toBe(200);
  await expect(page.getByText("Rascunho atualizado no escritório.")).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "conteudo-rascunho-editar");

  await openWorkspaceArea(page, "Conta");
  await expect(page.getByRole("heading", { name: "Segurança da conta" })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "conta-entrada-na-rota");
  await openWorkspaceArea(page, "Hoje");
  await expect(page.getByRole("heading", { name: /^(?:Bom dia|Boa tarde|Boa noite), Márcia/u })).toBeVisible();
  await finishNetworkScenario(page, testInfo, requests, scenarios, "hoje-retorno-a-rota");

  const result = { project: testInfo.project.name, source: "export web local + D1 descartável + respostas sintéticas interceptadas", scenarios, pageErrors };
  console.info("FRENTE_B_MAPA_REDE", JSON.stringify(result));
  await mkdir(artifactDirectory, { recursive: true });
  const resultFile = `mapa-rede-${testInfo.project.name}.json`;
  await writeFile(resolve(artifactDirectory, resultFile), JSON.stringify(result, null, 2));
  await testInfo.attach(resultFile, { body: Buffer.from(JSON.stringify(result, null, 2)), contentType: "application/json" });
});


test("DJEN exibe o ato citado e conserva os detalhes após reabrir a ficha", async ({ page, request }, testInfo) => {
  const headers = { Origin: E2E_WEB_BASE_URL, "Sec-Fetch-Site": "same-origin" };
  const setup = await request.post(E2E_API_BASE_URL + "/api/setup/owner", {
    headers,
    data: { ...E2E_USER, setupToken: E2E_SETUP_TOKEN },
  });
  expect([200, 409]).toContain(setup.status());

  await page.goto("/login");
  await page.getByRole("textbox", { name: "E-mail" }).fill(E2E_USER.email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_USER.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
  await dismissScreenGuide(page, true);

  const create = await page.request.post(E2E_API_BASE_URL + "/api/court-cases", {
    headers,
    data: { courtName: "Tribunal de Justiça do Paraná", caseNumber: "0000000-04.9999.8.16.0001",
      label: "Processo fictício DJEN " + testInfo.project.name },
  });
  expect(create.status()).toBe(201);
  const { item } = await create.json() as { item: { id: string } };
  // Desktop and mobile share this disposable D1 during the suite.
  executeSyntheticD1Sql("DELETE FROM court_query_rate_limits WHERE id = 1");
  const casePath = "/processo/" + item.id;
  await page.goto(casePath);
  await dismissScreenGuide(page);
  const refresh = page.getByRole("button", { name: /Consultar DJEN e DataJud|Buscar publicações no DJEN|Buscar andamentos no DataJud/u });
  const sync = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/publications/sync"));
  await refresh.click();
  expect((await sync).status()).toBe(200);

  const publication = page.getByRole("button", { name: "JUNTADA SINTÉTICA" });
  await expect(publication).toBeVisible();
  await page.reload();
  await dismissScreenGuide(page);
  await publication.click();
  await expect(page.getByText("Órgão · Vara Cível Sintética", { exact: true })).toBeVisible();
  await expect(page.getByText("Texto da publicação", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Abrir certidão oficial", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Criar prazo", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Marcar publicação como conferida", exact: true }).click();
  await expect(page.getByRole("button", { name: "Voltar para pendentes de conferência", exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("djen-detalhes.png"), fullPage: true });
});

test("OAB do perfil preenche a busca e permite uma inscrição temporária", async ({ page, request }) => {
  const headers = { Origin: E2E_WEB_BASE_URL, "Sec-Fetch-Site": "same-origin" };
  const setup = await request.post(E2E_API_BASE_URL + "/api/setup/owner", {
    headers,
    data: { ...E2E_USER, setupToken: E2E_SETUP_TOKEN },
  });
  expect([200, 409]).toContain(setup.status());

  await page.goto("/login");
  await page.getByRole("textbox", { name: "E-mail" }).fill(E2E_USER.email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_USER.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
  await dismissScreenGuide(page, true);

  // Both projects use the same disposable account. Reset its profile before the scenario.
  const clearProfile = await page.request.put(E2E_API_BASE_URL + "/api/profile/professional-oab", {
    headers, data: { professionalOab: null },
  });
  expect(clearProfile.status()).toBe(200);
  const markCasesGuideSeen = await page.request.post(E2E_API_BASE_URL + "/api/onboarding/office-screens-v1", {
    headers, data: { screenId: "cases" },
  });
  expect(markCasesGuideSeen.ok()).toBeTruthy();

  let courtRequests = 0;
  await page.route("**/api/court-cases/discover-djen", async (route) => {
    courtRequests += 1;
    await route.abort();
  });
  await page.goto("/seguranca");
  await dismissScreenGuide(page);
  const profileNumber = page.getByRole("textbox", { name: "Número da OAB do perfil" });
  const profileState = page.getByRole("textbox", { name: "UF da OAB do perfil" });
  await profileNumber.fill("84621");
  await profileState.fill("xx");
  await page.getByRole("button", { name: "Salvar OAB" }).click();
  await expect(page.getByText("Informe o número da OAB e uma UF válida, como PR.")).toBeVisible();
  await profileState.fill("pr");
  await page.getByRole("button", { name: "Salvar OAB" }).click();
  await expect(page.getByText("OAB salva no perfil.")).toBeVisible();
  await page.reload();
  await expect(profileNumber).toHaveValue("84621");
  await expect(profileState).toHaveValue("PR");

  await page.goto("/processos");
  await dismissScreenGuide(page);
  await page.getByRole("button", { name: "Buscar processos por OAB", exact: true }).click();
  await expect(page.getByText("Minha OAB · PR 84621 · Últimos 30 dias")).toBeVisible();
  await expect(page.getByTestId("djen-oab-number")).toHaveCount(0);
  await page.getByRole("button", { name: "Alterar filtros", exact: true }).click();
  const searchNumber = page.getByTestId("djen-oab-number");
  const searchState = page.getByTestId("djen-oab-state");
  await expect(searchNumber).toHaveValue("84621");
  await expect(searchState).toHaveValue("PR · Paraná");
  await page.getByRole("button", { name: "Limpar OAB da busca" }).click();
  await expect(searchNumber).toHaveValue("");
  await expect(searchState).toHaveValue("");
  await searchNumber.fill("123");
  await expect(searchNumber).toHaveValue("123");
  await page.getByRole("button", { name: "Usar OAB do perfil" }).click();
  await expect(searchNumber).toHaveValue("84621");
  await expect(searchState).toHaveValue("PR · Paraná");

  await page.goto("/seguranca");
  await dismissScreenGuide(page);
  await expect(profileNumber).toHaveValue("84621");
  await page.getByRole("button", { name: "Remover OAB do perfil" }).click();
  await expect(page.getByText("OAB removida do perfil.")).toBeVisible();
  await page.reload();
  await expect(profileNumber).toHaveValue("");
  expect(courtRequests).toBe(0);
});

test("Triagem OAB retoma pendências e vincula um cliente sem criar assunto", async ({ page, request }, testInfo) => {
  const headers = { Origin: E2E_WEB_BASE_URL, "Sec-Fetch-Site": "same-origin" };
  const setup = await request.post(E2E_API_BASE_URL + "/api/setup/owner", {
    headers, data: { ...E2E_USER, setupToken: E2E_SETUP_TOKEN },
  });
  expect([200, 409]).toContain(setup.status());
  await page.goto("/login");
  await page.getByRole("textbox", { name: "E-mail" }).fill(E2E_USER.email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_USER.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false");
  await dismissScreenGuide(page, true);
  await page.goto("/processos");
  await dismissScreenGuide(page);
  let searchCount = 0;
  page.on("request", (outgoing) => {
    if (new URL(outgoing.url()).pathname === "/api/court-cases/discover-djen") searchCount += 1;
  });
  const openSearch = page.getByRole("button", { name: "Buscar processos por OAB", exact: true });
  await openSearch.click();
  await page.getByTestId("djen-oab-number").fill(testInfo.project.name === "desktop-chromium" ? "555551" : "666661");
  await page.getByTestId("djen-oab-state").fill("Paraná");
  await page.getByRole("option", { name: "PR · Paraná", exact: true }).click();
  executeSyntheticD1Sql("DELETE FROM court_query_rate_limits WHERE id = 1");
  const searchResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/court-cases/discover-djen");
  await page.getByRole("button", { name: "Buscar processos no DJEN" }).click();
  const response = await searchResponse;
  expect(response.status()).toBe(200);
  const { items } = await response.json() as { items: Array<{ discoveryId: string; caseNumber: string }> };
  expect(items).toHaveLength(2);
  await expect(page.getByText("2 processos encontrados nas páginas consultadas", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Voltar aos processos" }).click();
  await openSearch.click();
  await page.getByTestId("oab-discovery-load-pending").click();
  const [link, discard] = items;
  const linkedRow = page.getByTestId(`oab-discovery-item-${link.discoveryId}`);
  await expect(linkedRow).toBeVisible();
  await linkedRow.getByTestId(`oab-discovery-open-${link.discoveryId}`).click();
  const editor = page.getByTestId("oab-discovery-organize-dialog");
  await editor.getByRole("button", { name: "Criar cliente rápido" }).click();
  const clientName = `Cliente fictício ${testInfo.project.name}`;
  await editor.getByLabel("Nome do novo cliente").fill(clientName);
  await editor.getByTestId(`oab-discovery-resolve-${link.discoveryId}`).click();
  await expect(linkedRow).toHaveCount(0);
  await page.getByTestId(`oab-discovery-dismiss-${discard.discoveryId}`).click();
  await expect(page.getByTestId(`oab-discovery-item-${discard.discoveryId}`)).toHaveCount(0);
  const cases = await page.request.get(E2E_API_BASE_URL + "/api/court-cases");
  expect(cases.status()).toBe(200);
  const { items: saved } = await cases.json() as { items: Array<{ caseNumber: string | null; clientId: string | null }> };
  const linkedCase = saved.find((item) => item.caseNumber?.replace(/\D/gu, "") === link.caseNumber);
  expect(linkedCase).toMatchObject({ matterId: null, clientId: expect.any(String) });
  const clients = await page.request.get(E2E_API_BASE_URL + "/api/clients");
  expect(clients.status()).toBe(200);
  expect((await clients.json()).items).toContainEqual(expect.objectContaining({ id: linkedCase?.clientId, displayName: clientName }));
  expect(searchCount).toBe(1);
});
