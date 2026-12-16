import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { expect, test, type APIRequestContext, type Page, type TestInfo } from "@playwright/test";
import { E2E_API_BASE_URL, E2E_SETUP_TOKEN, E2E_USER, E2E_WEB_BASE_URL } from "./constants";
import isolationUser from "./isolation-user.json" with { type: "json" };
import { queryP00D1, seedPlan15P00Fixture } from "./plano15-p00-fixture";

const setupPassword = "Senha-E2E12!";

type WorkList<T> = { items: T[] };
type AgendaWindow = {
  tasks: Array<{ id: string; tenantId: string; title: string; scheduledOn: string | null; notes?: string | null }>;
  appointments: Array<{ id: string; tenantId: string; title: string; startsAt: string; notes?: string | null }>;
  next: { task: string | null; appointment: string | null } | null;
  summary: { openTasks: number; appointments: number; income: number | null; overdue: number } | null;
  checkedAt: string;
};
type SearchPage = {
  items: Array<{
    type: "client" | "matter" | "case" | "task" | "appointment";
    id: string;
    title: string;
    detail: string;
    archived: boolean;
    activityAt?: string;
  }>;
  nextCursor: string | null;
  checkedAt: string;
};

type SearchType = SearchPage["items"][number]["type"];

async function agendaPage(request: APIRequestContext, cookie: string, data: Record<string, unknown>) {
  const response = await request.post(E2E_API_BASE_URL + "/api/agenda-window", {
    headers: { Cookie: cookie, Origin: E2E_WEB_BASE_URL },
    data,
  });
  expect(response.status()).toBe(200);
  const body = await response.json() as { item: AgendaWindow };
  expect(Date.parse(body.item.checkedAt)).not.toBeNaN();
  return body.item;
}

async function signIn(page: Page) {
  await page.getByRole("button", { name: "Entrar com e-mail" }).click();
  await page.getByRole("textbox", { name: "E-mail" }).fill(E2E_USER.email);
  await page.getByLabel("Senha", { exact: true }).fill(setupPassword);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
}

async function cookieHeader(page: Page) {
  const cookies = await page.context().cookies(E2E_API_BASE_URL);
  return cookies.map(({ name, value }) => name + "=" + value).join("; ");
}

async function finishTour(request: APIRequestContext, cookie: string) {
  const headers = { Cookie: cookie, Origin: E2E_WEB_BASE_URL };
  const progressResponse = await request.get(E2E_API_BASE_URL + "/api/onboarding/office-tour-v1", { headers });
  expect(progressResponse.status()).toBe(200);
  const progress = await progressResponse.json() as { status: string; stepIndex: number; updatedAt: string | null };
  if (progress.status === "not_started" || progress.status === "in_progress") {
    const response = await request.put(E2E_API_BASE_URL + "/api/onboarding/office-tour-v1", {
      headers,
      data: { status: "skipped", stepIndex: progress.stepIndex, expectedUpdatedAt: progress.updatedAt },
    });
    expect([200, 409]).toContain(response.status());
  }
}

async function searchPage(request: APIRequestContext, cookie: string, input: {
  term: string;
  purpose?: "find" | "link";
  scope: "all" | "mine" | "working";
  types: SearchType[];
  cursor?: string;
}) {
  const response = await request.post(E2E_API_BASE_URL + "/api/workspace-search", {
    headers: { Cookie: cookie, Origin: E2E_WEB_BASE_URL },
    data: { purpose: "find", includeArchived: false, ...input },
  });
  expect(response.status()).toBe(200);
  const body = await response.json() as { item: SearchPage };
  expect(Date.parse(body.item.checkedAt)).not.toBeNaN();
  return body.item;
}

async function searchTodayActivity(page: Page, testInfo: TestInfo, input: {
  kind: "task" | "appointment";
  id: string;
  title: string;
  term: string;
}) {
  const typeLabel = input.kind === "task" ? "tarefa" : "compromisso";
  const rowTestId = input.kind === "task" ? "agenda-task-row" : "agenda-appointment-row";
  const rows = page.getByTestId(rowTestId);
  const workspaceSearch = page.getByRole("textbox", {
    name: "Buscar clientes, assuntos, processos, tarefas, compromissos ou lançamentos financeiros",
  });
  await expect(workspaceSearch).toBeVisible();
  await workspaceSearch.fill(input.term);
  const openButton = page.getByRole("button", { name: `Abrir ${typeLabel}: ${input.title}`, exact: true });
  await expect(openButton).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: testInfo.outputPath(`p00-hoje-busca-${typeLabel}.png`), fullPage: true });
  await openButton.click();

  await expect(page).toHaveURL((url) => url.pathname === "/agenda" && url.searchParams.get("item") === input.id);
  const selectedUrl = new URL(page.url());
  expect(selectedUrl.searchParams.get("term")).toBeNull();
  expect([...selectedUrl.searchParams.values()].some((value) => value.includes(input.term))).toBe(false);
  const agendaSearch = page.getByRole("textbox", { name: "Buscar na agenda" });
  await expect(agendaSearch).toHaveValue(input.term);
  await expect(page.getByText(input.kind === "task" ? "Tarefa selecionada em Hoje" : "Compromisso selecionado em Hoje")).toBeVisible();
  await expect(rows).toHaveCount(1, { timeout: 20_000 });
  await expect(rows.first()).toContainText(input.title);
  await page.screenshot({ path: testInfo.outputPath(`p00-agenda-item-${typeLabel}.png`), fullPage: true });

  await page.getByRole("button", { name: "Limpar busca da agenda", exact: true }).click();
  await expect(agendaSearch).toHaveValue("");
  await expect(page).toHaveURL((url) => url.pathname === "/agenda" && !url.searchParams.has("item"));
  await expect(rows).toHaveCount(30, { timeout: 20_000 });
}

async function closeScreenGuide(page: Page) {
  const guide = page.getByTestId("guided-screen-card");
  if (!await guide.isVisible().catch(() => false)) return;
  await guide.getByRole("button", { name: "Fechar guia", exact: true }).click();
  await expect(guide).toHaveCount(0);
}

function nextDate(value: string) {
  return new Date(Date.parse(value + "T12:00:00Z") + 86_400_000).toISOString().slice(0, 10);
}

test("P00: registra cap legado, janela Hoje/Agenda e busca isolada do item 137", async ({ page, request }, testInfo) => {
  test.setTimeout(240_000);
  const setup = queryP00D1("SELECT status FROM setup_control WHERE id = 1")[0]?.status;
  if (setup === "ready") {
    const response = await request.post(E2E_API_BASE_URL + "/api/setup/owner", {
      headers: { Origin: E2E_WEB_BASE_URL },
      data: { name: E2E_USER.name, email: E2E_USER.email, password: setupPassword, setupToken: E2E_SETUP_TOKEN },
    });
    expect(response.status()).toBe(200);
  } else {
    expect(setup).toBe("complete");
  }

  const owner = queryP00D1("SELECT membership.tenant_id, membership.user_id FROM tenant_memberships membership " +
    "JOIN user account ON account.id = membership.user_id WHERE account.email = '" + E2E_USER.email + "'")[0];
  expect(owner?.tenant_id).toBeTruthy();
  expect(owner?.user_id).toBeTruthy();
  const fixture = seedPlan15P00Fixture(String(owner!.tenant_id), String(owner!.user_id), E2E_USER.email, isolationUser.email);

  await page.goto("/");
  await signIn(page);
  const cookie = await cookieHeader(page);
  const sessionResponse = await request.get(E2E_API_BASE_URL + "/api/session", { headers: { Cookie: cookie } });
  expect(sessionResponse.status()).toBe(200);
  const session = await sessionResponse.json() as { tenant: { id: string }; user: { id: string } };
  expect(session.tenant.id).toBe(String(owner!.tenant_id));
  expect(session.user.id).toBe(String(owner!.user_id));
  await finishTour(request, cookie);
  await page.goto("/");

  const todayKey = fixture.businessDate;
  const tomorrowKey = fixture.nextBusinessDate;
  const oldTasksResponse = await request.get(E2E_API_BASE_URL + "/api/tasks", { headers: { Cookie: cookie } });
  const oldAppointmentsResponse = await request.get(E2E_API_BASE_URL + "/api/appointments", { headers: { Cookie: cookie } });
  expect(oldTasksResponse.status()).toBe(200);
  expect(oldAppointmentsResponse.status()).toBe(200);
  const oldTasks = await oldTasksResponse.json() as WorkList<{ id: string; title: string; tenantId: string }>;
  const oldAppointments = await oldAppointmentsResponse.json() as WorkList<{ id: string; title: string; tenantId: string }>;
  expect(oldTasks.items).toHaveLength(100);
  expect(oldAppointments.items).toHaveLength(100);
  expect(oldTasks.items.some((item) => item.id === fixture.targetTaskId)).toBe(false);
  expect(oldAppointments.items.some((item) => item.id === fixture.targetAppointmentId)).toBe(false);
  expect([...oldTasks.items, ...oldAppointments.items].every((item) => item.tenantId === session.tenant.id)).toBe(true);

  const windowBase = {
    from: todayKey,
    until: tomorrowKey,
    startsAt: fixture.todayStartsAt,
    endsAt: fixture.todayEndsAt,
  };
  const todayWindowResponse = await request.post(E2E_API_BASE_URL + "/api/agenda-window", {
    headers: { Cookie: cookie, Origin: E2E_WEB_BASE_URL },
    data: { mode: "today", ...windowBase },
  });
  expect(todayWindowResponse.status()).toBe(200);
  const todayWindow = (await todayWindowResponse.json() as { item: AgendaWindow }).item;
  expect(todayWindow.tasks.some((item) => item.id === fixture.targetTaskId && item.scheduledOn === todayKey)).toBe(true);
  expect(todayWindow.appointments.some((item) => item.id === fixture.targetAppointmentId)).toBe(true);
  expect(todayWindow.summary).toMatchObject({ openTasks: 124, appointments: 1, income: 0, overdue: 0 });
  expect(todayWindow.tasks.every((item) => item.tenantId === session.tenant.id)).toBe(true);
  expect(todayWindow.appointments.every((item) => item.tenantId === session.tenant.id)).toBe(true);

  const calendarWindowResponse = await request.post(E2E_API_BASE_URL + "/api/agenda-window", {
    headers: { Cookie: cookie, Origin: E2E_WEB_BASE_URL },
    data: { mode: "calendar", ...windowBase },
  });
  expect(calendarWindowResponse.status()).toBe(200);
  const calendarWindow = (await calendarWindowResponse.json() as { item: AgendaWindow }).item;
  expect(calendarWindow.tasks.map((item) => item.id)).toContain(fixture.targetTaskId);
  expect(calendarWindow.appointments.map((item) => item.id)).toContain(fixture.targetAppointmentId);
  expect(calendarWindow.next).toBeNull();

  const taskPages: AgendaWindow[] = [];
  let taskAfter: AgendaWindow["next"] = null;
  do {
    const result = await agendaPage(request, cookie, {
      mode: "tasks", ...windowBase, term: "P00 tarefa", ...(taskAfter ? { after: taskAfter } : {}),
    });
    taskPages.push(result);
    expect(result.tasks.length).toBeLessThanOrEqual(30);
    taskAfter = result.next;
    expect(taskPages.length).toBeLessThanOrEqual(6);
  } while (taskAfter);
  const allAgendaTasks = taskPages.flatMap((result) => result.tasks);
  expect(taskPages).toHaveLength(5);
  expect(allAgendaTasks).toHaveLength(125);
  expect(new Set(allAgendaTasks.map((item) => item.id)).size).toBe(125);
  expect(allAgendaTasks.map((item) => item.id)).toContain(fixture.targetTaskId);
  const openTaskPages: AgendaWindow[] = [];
  let openTaskAfter: AgendaWindow["next"] = null;
  do {
    const result = await agendaPage(request, cookie, {
      mode: "tasks", ...windowBase, term: "P00 tarefa", openOnly: true, ...(openTaskAfter ? { after: openTaskAfter } : {}),
    });
    openTaskPages.push(result);
    openTaskAfter = result.next;
    expect(openTaskPages.length).toBeLessThanOrEqual(6);
  } while (openTaskAfter);
  const openAgendaTasks = openTaskPages.flatMap((result) => result.tasks);
  expect(openAgendaTasks).toHaveLength(124);
  expect(openAgendaTasks.some((item) => item.id === "p15-p00-task-124")).toBe(false);
  const oldTaskByTitle = await agendaPage(request, cookie, { mode: "tasks", ...windowBase, term: fixture.targetTaskTitle });
  expect(oldTaskByTitle.tasks).toMatchObject([{ id: fixture.targetTaskId, title: fixture.targetTaskTitle }]);

  const appointmentPages: AgendaWindow[] = [];
  let appointmentAfter: AgendaWindow["next"] = null;
  do {
    const result = await agendaPage(request, cookie, {
      mode: "appointments", ...windowBase, term: "P00 compromisso", ...(appointmentAfter ? { after: appointmentAfter } : {}),
    });
    appointmentPages.push(result);
    expect(result.appointments.length).toBeLessThanOrEqual(30);
    appointmentAfter = result.next;
    expect(appointmentPages.length).toBeLessThanOrEqual(6);
  } while (appointmentAfter);
  const allAgendaAppointments = appointmentPages.flatMap((result) => result.appointments);
  expect(appointmentPages).toHaveLength(5);
  expect(allAgendaAppointments).toHaveLength(125);
  expect(new Set(allAgendaAppointments.map((item) => item.id)).size).toBe(125);
  const oldAppointmentByTitle = await agendaPage(request, cookie, { mode: "appointments", ...windowBase, term: fixture.targetAppointmentTitle });
  expect(oldAppointmentByTitle.appointments).toMatchObject([{ id: fixture.targetAppointmentId, title: fixture.targetAppointmentTitle }]);

  const pages: SearchPage[] = [];
  let cursor: string | undefined;
  const seenCursors = new Set<string>();
  do {
    const result = await searchPage(request, cookie, {
      scope: "all", types: ["case"], term: "P00 processo", ...(cursor ? { cursor } : {}),
    });
    pages.push(result);
    expect(result.items.length).toBeLessThanOrEqual(16);
    cursor = result.nextCursor ?? undefined;
    if (cursor) {
      expect(seenCursors.has(cursor)).toBe(false);
      seenCursors.add(cursor);
    }
    expect(pages.length).toBeLessThanOrEqual(10);
  } while (cursor);
  const allSearchCases = pages.flatMap((result) => result.items);
  expect(pages).toHaveLength(9);
  expect(allSearchCases).toHaveLength(137);
  expect(new Set(allSearchCases.map((item) => item.id)).size).toBe(137);
  expect(allSearchCases.at(-1)).toMatchObject({ type: "case", id: fixture.targetCaseId, title: fixture.targetCaseTitle });

  const accentedClients = await searchPage(request, cookie, { scope: "all", types: ["client"], term: "cliente ipe" });
  expect(accentedClients.items).toHaveLength(2);
  expect(accentedClients.items.map((item) => item.title)).toEqual([fixture.duplicateClientTitle, fixture.duplicateClientTitle]);
  expect(new Set(accentedClients.items.map((item) => item.id)).size).toBe(2);
  const deepAccentClients = await searchPage(request, cookie, { scope: "all", types: ["client"], term: "educação ipê" });
  expect(deepAccentClients.items).toMatchObject([{ type: "client", title: fixture.deepAccentClientTitle }]);
  const accentlessDeepAccentClients = await searchPage(request, cookie, { scope: "all", types: ["client"], term: "educacao ipe" });
  expect(accentlessDeepAccentClients.items).toMatchObject([{ type: "client", title: fixture.deepAccentClientTitle }]);
  const deepAccentMixedSearch = await searchPage(request, cookie, {
    scope: "all", types: ["client", "task", "appointment"], term: "educação ipê",
  });
  expect(deepAccentMixedSearch.items).toMatchObject([{ type: "client", title: fixture.deepAccentClientTitle }]);

  const activityLinkSearch = await request.post(E2E_API_BASE_URL + "/api/workspace-search", {
    headers: { Cookie: cookie, Origin: E2E_WEB_BASE_URL },
    data: { term: "P00", purpose: "link", scope: "all", types: ["task", "appointment"], includeArchived: false },
  });
  expect(activityLinkSearch.status()).toBe(400);
  await expect(activityLinkSearch.json()).resolves.toMatchObject({ error: "invalid_query" });

  const activitySearchPages: SearchPage[] = [];
  let activityCursor: string | undefined;
  const seenActivityCursors = new Set<string>();
  do {
    const result = await searchPage(request, cookie, {
      scope: "all", types: ["task", "appointment"], term: "P00", ...(activityCursor ? { cursor: activityCursor } : {}),
    });
    activitySearchPages.push(result);
    expect(result.items.length).toBeLessThanOrEqual(16);
    for (const item of result.items) {
      expect(item).not.toHaveProperty("notes");
      expect(item).not.toHaveProperty("tenantId");
      expect(item).not.toHaveProperty("tenant_id");
    }
    activityCursor = result.nextCursor ?? undefined;
    if (activityCursor) {
      expect(seenActivityCursors.has(activityCursor)).toBe(false);
      seenActivityCursors.add(activityCursor);
    }
    expect(activitySearchPages.length).toBeLessThanOrEqual(20);
  } while (activityCursor);
  const allActivityMatches = activitySearchPages.flatMap((result) => result.items);
  expect(activitySearchPages).toHaveLength(16);
  expect(allActivityMatches).toHaveLength(250);
  expect(allActivityMatches.filter((item) => item.type === "task")).toHaveLength(125);
  expect(allActivityMatches.filter((item) => item.type === "appointment")).toHaveLength(125);
  expect(new Set(allActivityMatches.map((item) => item.type + ":" + item.id)).size).toBe(250);
  expect(allActivityMatches.some((item) => item.type === "task" && item.id === fixture.targetTaskId)).toBe(true);
  expect(allActivityMatches.some((item) => item.type === "appointment" && item.id === fixture.targetAppointmentId)).toBe(true);
  const mineCase = await searchPage(request, cookie, { scope: "mine", types: ["case"], term: "P00 processo 137" });
  expect(mineCase.items).toMatchObject([{ type: "case", id: fixture.targetCaseId, title: fixture.targetCaseTitle }]);
  const workingCase = await searchPage(request, cookie, { scope: "working", types: ["case"], term: "P00 processo 137" });
  expect(workingCase.items).toMatchObject([{ type: "case", id: fixture.targetCaseId, title: fixture.targetCaseTitle }]);

  const crossOfficeTarget = queryP00D1("SELECT COUNT(DISTINCT tenant_id) AS count FROM court_cases " +
    "WHERE case_id = '" + fixture.targetCaseId + "' AND label = '" + fixture.targetCaseTitle + "'");
  expect(Number(crossOfficeTarget[0]?.count)).toBe(2);
  expect(allSearchCases.every((item) => item.title.startsWith("E2E Plano 15 P00 processo "))).toBe(true);

  await expect(page.getByText(fixture.targetTaskTitle, { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(fixture.targetAppointmentTitle, { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("p00-hoje.png"), fullPage: true });
  await closeScreenGuide(page);
  await searchTodayActivity(page, testInfo, {
    kind: "task", id: fixture.targetTaskId, title: fixture.targetTaskTitle, term: "tarefa antiga marcada",
  });
  await page.getByRole("tab", { name: "Hoje", exact: true }).click();
  await expect(page.getByRole("textbox", {
    name: "Buscar clientes, assuntos, processos, tarefas, compromissos ou lançamentos financeiros",
  })).toBeVisible();
  await searchTodayActivity(page, testInfo, {
    kind: "appointment", id: fixture.targetAppointmentId, title: fixture.targetAppointmentTitle, term: "compromisso antigo de hoje",
  });

  await page.goto("/agenda");
  await expect(page.getByRole("heading", { name: "Agenda", exact: true }).first()).toBeVisible();
  const appointmentRow = page.getByTestId("agenda-appointment-row").filter({ hasText: fixture.targetAppointmentTitle });
  await expect(appointmentRow).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: testInfo.outputPath("p00-agenda-calendario.png"), fullPage: true });
  const appointmentNote = "P00 revisão sintética do compromisso 001";
  await appointmentRow.getByRole("button", { name: `Editar compromisso: ${fixture.targetAppointmentTitle}`, exact: true }).click();
  await page.getByLabel("Observações do compromisso").fill(appointmentNote);
  await page.getByRole("button", { name: "Salvar alterações do compromisso", exact: true }).click();
  await expect(page.getByText("Alterações do compromisso salvas.")).toBeVisible({ timeout: 20_000 });
  await expect(appointmentRow.getByText(appointmentNote, { exact: true })).toBeVisible();
  const persistedAppointment = await agendaPage(request, cookie, { mode: "appointments", ...windowBase, term: fixture.targetAppointmentTitle });
  expect(persistedAppointment.appointments).toMatchObject([{ id: fixture.targetAppointmentId, title: fixture.targetAppointmentTitle, notes: appointmentNote }]);

  await page.getByTestId("agenda-view-tasks").click();
  const taskRow = page.getByTestId("agenda-task-row").filter({ hasText: fixture.targetTaskTitle });
  await expect(taskRow).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("p00-agenda-tarefas.png"), fullPage: true });
  const taskNote = "P00 revisão sintética da tarefa 001";
  await taskRow.getByRole("button", { name: `Editar tarefa: ${fixture.targetTaskTitle}`, exact: true }).click();
  await page.getByLabel("Observação da tarefa").fill(taskNote);
  await page.getByRole("button", { name: "Salvar alterações da tarefa", exact: true }).click();
  await expect(page.getByText("Alterações da tarefa salvas.")).toBeVisible({ timeout: 20_000 });
  await expect(taskRow.getByText(taskNote, { exact: true })).toBeVisible();
  const persistedTask = await agendaPage(request, cookie, { mode: "tasks", ...windowBase, term: fixture.targetTaskTitle });
  expect(persistedTask.tasks).toMatchObject([{ id: fixture.targetTaskId, title: fixture.targetTaskTitle, notes: taskNote }]);

  const caseListRequests: string[] = [];
  const remoteSearchRequests: string[] = [];
  page.on("request", (requestEvent) => {
    const url = new URL(requestEvent.url());
    if (url.origin !== E2E_API_BASE_URL) return;
    if (url.pathname === "/api/court-cases") caseListRequests.push(url.pathname + url.search);
    if (url.pathname === "/api/workspace-search") remoteSearchRequests.push(url.pathname);
  });
  await page.goto("/processos");
  await expect(page.getByRole("heading", { name: "Processos, assuntos e clientes", exact: true })).toBeVisible();
  const screenGuide = page.getByTestId("guided-screen-card");
  if (await screenGuide.isVisible().catch(() => false)) {
    await screenGuide.getByRole("button", { name: "Experimentar agora", exact: true }).click();
    await expect(screenGuide).toHaveCount(0);
  }
  await page.getByTestId("court-case-scope-picker-trigger").click();
  await page.getByRole("option", { name: "Todos do escritório", exact: true }).click();
  await expect(page.getByText("50 processos", { exact: true })).toBeVisible({ timeout: 20_000 });
  const listRequestsBeforeSearch = caseListRequests.length;
  await page.getByLabel("Buscar processos cadastrados", { exact: true }).fill("P00 processo 137");
  const targetCaseButton = page.getByRole("button", { name: "Abrir ficha do processo: " + fixture.targetCaseTitle, exact: true });
  await expect(targetCaseButton).toBeVisible({ timeout: 20_000 });
  expect(remoteSearchRequests.length).toBeGreaterThan(0);
  expect(caseListRequests.length).toBe(listRequestsBeforeSearch);
  await expect(page.getByRole("button", { name: "Ampliar busca carregando processos", exact: true })).toHaveCount(0);
  if (await screenGuide.isVisible().catch(() => false)) {
    await screenGuide.getByRole("button", { name: "Fechar guia", exact: true }).click();
    await expect(screenGuide).toHaveCount(0);
  }
  await page.screenshot({ path: testInfo.outputPath("p00-busca-processo-137.png"), fullPage: true });
  await targetCaseButton.click();
  await expect(page.getByTestId("court-case-detail")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: fixture.targetCaseTitle, exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("p00-ficha-processo-137.png"), fullPage: true });

  const artifactPath = testInfo.outputPath("p00-baseline.json");
  await mkdir(dirname(artifactPath), { recursive: true });
  await writeFile(artifactPath, JSON.stringify({
    date: fixture.businessDate,
    syntheticTenants: fixture.tenantCount,
    perTenant: fixture.perTenant,
    legacyApi: {
      tasksReturned: oldTasks.items.length,
      appointmentsReturned: oldAppointments.items.length,
      olderTodayTaskOmitted: !oldTasks.items.some((item) => item.id === fixture.targetTaskId),
      olderTodayAppointmentOmitted: !oldAppointments.items.some((item) => item.id === fixture.targetAppointmentId),
    },
    agendaWindow: {
      todayIncludesTask: todayWindow.tasks.some((item) => item.id === fixture.targetTaskId),
      todayIncludesAppointment: todayWindow.appointments.some((item) => item.id === fixture.targetAppointmentId),
      todaySummary: todayWindow.summary,
      calendarIncludesTask: calendarWindow.tasks.some((item) => item.id === fixture.targetTaskId),
      calendarIncludesAppointment: calendarWindow.appointments.some((item) => item.id === fixture.targetAppointmentId),
      taskPageCount: taskPages.length,
      taskFilteredCount: allAgendaTasks.length,
      openTaskFilteredCount: openAgendaTasks.length,
      exactOldTaskTitleSearch: oldTaskByTitle.tasks.length === 1,
      oldTaskNotesPersisted: persistedTask.tasks[0]?.notes === taskNote,
      appointmentPageCount: appointmentPages.length,
      appointmentFilteredCount: allAgendaAppointments.length,
      exactOldAppointmentTitleSearch: oldAppointmentByTitle.appointments.length === 1,
      oldAppointmentNotesPersisted: persistedAppointment.appointments[0]?.notes === appointmentNote,
    },
    workspaceSearch: {
      processResultCount: allSearchCases.length,
      pageCount: pages.length,
      targetFoundOnLastPage: allSearchCases.at(-1)?.id === fixture.targetCaseId,
      accentedHomonymsReturned: accentedClients.items.length,
      deepAccentedSearchReturnsAllVowelsAndCedilla: deepAccentClients.items.some((item) => item.title === fixture.deepAccentClientTitle),
      accentlessSearchReturnsDeepAccentedClient: accentlessDeepAccentClients.items.some((item) => item.title === fixture.deepAccentClientTitle),
      deepAccentedMixedSearchReturnsClient: deepAccentMixedSearch.items.some((item) => item.title === fixture.deepAccentClientTitle),
      activityLinkSearchRejected: activityLinkSearch.status() === 400,
      activityFindSearchCount: allActivityMatches.length,
      activityFindPageCount: activitySearchPages.length,
      activityFindSearchHasNoNotesOrTenantFields: allActivityMatches.every((item) => !("notes" in item) && !("tenantId" in item) && !("tenant_id" in item)),
      mineScopeReturnsAssignedTarget: mineCase.items.some((item) => item.id === fixture.targetCaseId),
      workingScopeReturnsAssignedTarget: workingCase.items.some((item) => item.id === fixture.targetCaseId),
      sameSyntheticTargetExistsInTwoTenants: Number(crossOfficeTarget[0]?.count) === 2,
      processTargetFoundByTitle: await targetCaseButton.isVisible(),
      processScreenUsedRemoteSearch: remoteSearchRequests.length > 0,
      processListRequestsDidNotIncreaseWhileSearching: caseListRequests.length === listRequestsBeforeSearch,
    },
  }, null, 2) + "\n", "utf8");
});
