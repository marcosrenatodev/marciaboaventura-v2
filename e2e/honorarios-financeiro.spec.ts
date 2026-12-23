import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { E2E_API_BASE_URL, E2E_WEB_BASE_URL } from "./constants";
import { signInOwner, apiCookieHeader, dismissGuides } from "./office-session";

function dateInSaoPaulo(date = new Date()) {
  const values = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => values.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function shiftCivilDate(value: string, days: number) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day! + days)).toISOString().slice(0, 10);
}

function shiftMonthAnchored(value: string, offset: number) {
  const [year, month, day] = value.split("-").map(Number);
  const monthIndex = month! - 1 + offset;
  const targetYear = year! + Math.floor(monthIndex / 12);
  const targetMonth = (monthIndex % 12 + 12) % 12 + 1;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const targetDay = Math.min(day!, lastDay);
  return `${String(targetYear).padStart(4, "0")}-${String(targetMonth).padStart(2, "0")}-${String(targetDay).padStart(2, "0")}`;
}

function toDateInput(value: string) {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

async function openFinanceTab(page: Page) {
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
  await dismissGuides(page);
  const viewport = page.viewportSize();
  const label = viewport && viewport.width < 1024 ? "Navegação principal" : "Áreas do escritório";
  const tab = page.getByRole("tablist", { name: label }).getByRole("tab", { name: "Financeiro", exact: true });
  await expect(tab).toBeVisible();
  if (await tab.getAttribute("aria-selected") !== "true") await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await dismissGuides(page);
}

async function fillRelationSearchIfVisible(page: Page, pickerTestId: string, query: string) {
  const search = page.getByTestId(`${pickerTestId}-search`);
  if (await search.isVisible().catch(() => false)) await search.fill(query);
}

async function capture(page: Page, name: string, project: string) {
  const viewportDir = project === "mobile-chromium" ? "mobile" : "desktop";
  const outputDir = resolve(".local/visual-review/processos-honorarios/frente-b", viewportDir);
  await mkdir(outputDir, { recursive: true });
  await page.screenshot({ path: join(outputDir, name), animations: "disabled" });
}

test("vincula, pré-visualiza, cria e acompanha parcelas de honorários com confirmação", async ({ page, request }, testInfo) => {
  test.setTimeout(180_000);
  const fixture = `E2E ${testInfo.project.name} ${testInfo.retry + 1}`;
  const clientName = `${fixture} · Cliente fictício`;
  const caseLabel = `${fixture} · Processo de exemplo`;
  const firstPlanDescription = `${fixture} · Honorários em três parcelas`;
  const statePlanDescription = `${fixture} · Honorários com estados`;
  const day = dateInSaoPaulo();
  const statePlanFirstDue = shiftMonthAnchored(day, -3);
  const tomorrow = shiftCivilDate(day, 1);
  const entryDue = shiftCivilDate(day, 2);
  const entryReceivedOn = shiftCivilDate(day, -5);

  await signInOwner(page, request);
  const cookie = await apiCookieHeader(page);
  const clientResponse = await page.context().request.post(`${E2E_API_BASE_URL}/api/clients`, {
    headers: { Origin: E2E_WEB_BASE_URL, Cookie: cookie },
    data: { displayName: clientName, email: null, phone: null },
  });
  expect(clientResponse.status()).toBe(201);
  const clientBody = await clientResponse.json() as { item: { id: string; updatedAt: string } };
  const sessionResponse = await page.context().request.get(`${E2E_API_BASE_URL}/api/session`, {
    headers: { Origin: E2E_WEB_BASE_URL, Cookie: cookie },
  });
  expect(sessionResponse.status()).toBe(200);
  const sessionBody = await sessionResponse.json() as { user: { id: string } };
  const caseResponse = await page.context().request.post(`${E2E_API_BASE_URL}/api/court-cases`, {
    headers: { Origin: E2E_WEB_BASE_URL, Cookie: cookie },
    data: {
      clientId: clientBody.item.id,
      assignment: { leadUserId: sessionBody.user.id, collaboratorUserIds: [] },
      courtName: "Tribunal de Exemplo",
      jurisdiction: "PR · Foro Sintético",
      label: caseLabel,
    },
  });
  expect(caseResponse.status()).toBe(201);
  const caseBody = await caseResponse.json() as { item: { id: string; updatedAt: string } };
  const otherClientName = `${fixture} · Cliente fora do filtro`;
  const otherClientResponse = await page.context().request.post(`${E2E_API_BASE_URL}/api/clients`, {
    headers: { Origin: E2E_WEB_BASE_URL, Cookie: cookie },
    data: { displayName: otherClientName, email: null, phone: null },
  });
  expect(otherClientResponse.status()).toBe(201);
  const otherClientBody = await otherClientResponse.json() as { item: { id: string } };

  await page.reload();
  await expect(page.getByTestId("workspace-session-bar")).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });

  let fullCaseRequests = 0;
  page.on("request", request => {
    const url = new URL(request.url());
    if (request.method() === "GET" && url.origin === E2E_API_BASE_URL && url.pathname === "/api/court-cases"
      && url.searchParams.get("scope") === "all") fullCaseRequests++;
  });
  const [summary] = await Promise.all([
    page.waitForResponse(response => response.request().method() === "GET"
      && response.url() === `${E2E_API_BASE_URL}/api/financial-summary`),
    openFinanceTab(page),
  ]);
  expect(summary.status()).toBe(200);
  expect(fullCaseRequests).toBe(0);
  await expect(page.getByRole("heading", { name: "Financeiro", exact: true }).first()).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Buscar lançamentos por descrição, categoria, cliente ou processo" })).toBeVisible();
  await page.getByRole("button", { name: "Novo lançamento", exact: true }).click();
  await expect(page.getByTestId("finance-entry-dialog")).toBeVisible();
  await page.getByRole("button", { name: "Parcelar honorários", exact: true }).click();
  await page.getByLabel("Descrição dos honorários").fill(firstPlanDescription);
  await page.getByLabel("Valor total em reais e centavos").fill("100,00");
  await page.getByTestId("finance-client-picker-trigger").click();
  await fillRelationSearchIfVisible(page, "finance-client-picker", clientName);
  await page.getByRole("option", { name: clientName, exact: true }).click();
  await page.getByTestId("finance-case-picker-trigger").click();
  await fillRelationSearchIfVisible(page, "finance-case-picker", caseLabel);
  await page.getByRole("option", { name: caseLabel, exact: true }).click();
  expect(fullCaseRequests).toBe(0);
  await page.getByLabel("Quantidade de parcelas").fill("3");
  await page.getByTestId("honorarium-first-due-date").fill("31/01/2027");
  await page.getByLabel("Descrição dos honorários").scrollIntoViewIfNeeded();
  await capture(page, "27-financeiro-novo-lancamento.png", testInfo.project.name);
  await page.getByRole("button", { name: "Pré-visualizar parcelas" }).click();
  const previewRows = page.getByTestId("honorarium-preview-installment");
  await expect(previewRows).toHaveCount(3);
  await expect(previewRows.nth(0)).toContainText("31/01/2027");
  await expect(previewRows.nth(0)).toContainText("33,33");
  await expect(previewRows.nth(1)).toContainText("28/02/2027");
  await expect(previewRows.nth(1)).toContainText("33,33");
  await expect(previewRows.nth(2)).toContainText("31/03/2027");
  await expect(previewRows.nth(2)).toContainText("33,34");
  await capture(page, "27-financeiro-previa-parcelas.png", testInfo.project.name);
  await page.getByRole("button", { name: "Voltar e ajustar" }).click();
  await expect(page.getByLabel("Valor total em reais e centavos")).toHaveValue("100,00");
  await page.getByRole("button", { name: "Pré-visualizar parcelas" }).click();

  let loseFirstPlanResponse = true;
  let firstSubmissionKey: string | undefined;
  let retrySubmissionKey: string | undefined;
  await page.route(`${E2E_API_BASE_URL}/api/honorarium-plans`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const payload = route.request().postDataJSON() as { idempotencyKey?: unknown };
    if (loseFirstPlanResponse) {
      loseFirstPlanResponse = false;
      firstSubmissionKey = typeof payload.idempotencyKey === "string" ? payload.idempotencyKey : undefined;
      const created = await route.fetch();
      expect([200, 201]).toContain(created.status());
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "synthetic_response_lost" }) });
      return;
    }
    retrySubmissionKey = typeof payload.idempotencyKey === "string" ? payload.idempotencyKey : undefined;
    await route.continue();
  });
  await page.getByRole("button", { name: "Confirmar plano de honorários" }).click();
  await expect(page.getByText("Não foi possível acessar o escritório agora. Tente novamente.")).toBeVisible();
  await page.getByRole("button", { name: "Voltar e ajustar" }).click();
  await page.getByRole("button", { name: "Pré-visualizar parcelas" }).click();
  await page.getByRole("button", { name: "Confirmar plano de honorários" }).click();
  await page.unroute(`${E2E_API_BASE_URL}/api/honorarium-plans`);
  expect(firstSubmissionKey).toBeTruthy();
  expect(retrySubmissionKey).toBe(firstSubmissionKey);
  await expect(page.getByText("Plano de honorários confirmado.")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("honorarium-plan-card").filter({ hasText: firstPlanDescription })).toHaveCount(1);
  const conflictingReplay = await page.context().request.post(`${E2E_API_BASE_URL}/api/honorarium-plans`, {
    headers: { Origin: E2E_WEB_BASE_URL, Cookie: cookie, "Sec-Fetch-Site": "same-origin" },
    data: {
      clientId: clientBody.item.id,
      caseId: caseBody.item.id,
      description: firstPlanDescription,
      totalCents: 10_000,
      installmentCount: 3,
      firstDueOn: "2027-02-01",
      idempotencyKey: firstSubmissionKey,
    },
  });
  expect(conflictingReplay.status()).toBe(409);
  expect(await conflictingReplay.json()).toEqual({ error: "idempotency_conflict" });

  const paidEntryResponse = await page.context().request.post(`${E2E_API_BASE_URL}/api/honorarium-plans`, {
    headers: { Origin: E2E_WEB_BASE_URL, Cookie: cookie, "Sec-Fetch-Site": "same-origin" },
    data: {
      clientId: clientBody.item.id,
      caseId: null,
      description: `${fixture} · Entrada recebida na criação`,
      totalCents: 2_000,
      entryCents: 500,
      entryStatus: "paid",
      entryDueOn: null,
      entryReceivedOn: day,
      installmentCount: 3,
      firstDueOn: day,
      idempotencyKey: `${clientBody.item.id}-paid-entry`,
    },
  });
  expect(paidEntryResponse.status()).toBe(201);
  const paidEntryBody = await paidEntryResponse.json() as { item: { id: string; downPayment: { id: string; amountCents: number; status: string; receivedOn: string; updatedAt: string } | null; installments: Array<{ amountCents: number }> } };
  expect(paidEntryBody.item.downPayment).toMatchObject({ amountCents: 500, status: "paid", receivedOn: day });
  expect(paidEntryBody.item.installments.map((item) => item.amountCents)).toEqual([500, 500, 500]);
  const genericEntryStatusUpdate = await page.context().request.post(`${E2E_API_BASE_URL}/api/financial-entries/${encodeURIComponent(paidEntryBody.item.downPayment!.id)}/status`, {
    headers: { Origin: E2E_WEB_BASE_URL, Cookie: cookie, "Sec-Fetch-Site": "same-origin" },
    data: { status: "planned", expectedUpdatedAt: paidEntryBody.item.downPayment!.updatedAt },
  });
  expect(genericEntryStatusUpdate.status()).toBe(409);
  expect(await genericEntryStatusUpdate.json()).toEqual({ error: "use_honorarium_plan_update" });
  const staleEntryUpdate = await page.context().request.patch(`${E2E_API_BASE_URL}/api/honorarium-plans/${encodeURIComponent(paidEntryBody.item.id)}/down-payment/${encodeURIComponent(paidEntryBody.item.downPayment!.id)}`, {
    headers: { Origin: E2E_WEB_BASE_URL, Cookie: cookie, "Sec-Fetch-Site": "same-origin" },
    data: { expectedUpdatedAt: "2020-01-01T00:00:00.000Z", status: "planned", receivedOn: null },
  });
  expect(staleEntryUpdate.status()).toBe(409);
  expect(await staleEntryUpdate.json()).toEqual({ error: "conflict" });
  const paidEntryReplay = await page.context().request.post(`${E2E_API_BASE_URL}/api/honorarium-plans`, {
    headers: { Origin: E2E_WEB_BASE_URL, Cookie: cookie, "Sec-Fetch-Site": "same-origin" },
    data: {
      clientId: clientBody.item.id,
      caseId: null,
      description: `${fixture} · Entrada recebida na criação`,
      totalCents: 2_000,
      entryCents: 500,
      entryStatus: "paid",
      entryDueOn: null,
      entryReceivedOn: day,
      installmentCount: 3,
      firstDueOn: day,
      idempotencyKey: `${clientBody.item.id}-paid-entry`,
    },
  });
  expect(paidEntryReplay.status()).toBe(200);
  const paidEntryReplayBody = await paidEntryReplay.json() as { item: { id: string } };
  expect(paidEntryReplayBody.item.id).toBe(paidEntryBody.item.id);
  const conflictingEntryReplay = await page.context().request.post(`${E2E_API_BASE_URL}/api/honorarium-plans`, {
    headers: { Origin: E2E_WEB_BASE_URL, Cookie: cookie, "Sec-Fetch-Site": "same-origin" },
    data: {
      clientId: clientBody.item.id,
      caseId: null,
      description: `${fixture} · Entrada recebida na criação`,
      totalCents: 2_000,
      entryCents: 500,
      entryStatus: "paid",
      entryDueOn: null,
      entryReceivedOn: shiftCivilDate(day, -1),
      installmentCount: 3,
      firstDueOn: day,
      idempotencyKey: `${clientBody.item.id}-paid-entry`,
    },
  });
  expect(conflictingEntryReplay.status()).toBe(409);

  await page.getByRole("button", { name: "Novo lançamento", exact: true }).click();
  await page.getByRole("button", { name: "Parcelar honorários", exact: true }).click();
  await page.getByLabel("Descrição dos honorários").fill(statePlanDescription);
  await page.getByLabel("Valor total em reais e centavos").fill("3.000,00");
  await page.getByLabel("Valor da entrada em reais e centavos").fill("600,00");
  await page.getByRole("button", { name: "Entrada em aberto selecionada" }).click();
  await page.getByTestId("honorarium-entry-due-date").fill(toDateInput(entryDue));
  await page.getByRole("button", { name: "Entrada recebida" }).click();
  await page.getByTestId("honorarium-entry-received-date").fill(toDateInput(day));
  await page.getByLabel("Valor da entrada em reais e centavos").fill("");
  await expect(page.getByTestId("honorarium-entry-received-date")).toHaveCount(0);
  await page.getByLabel("Valor da entrada em reais e centavos").fill("600,00");
  await page.getByTestId("honorarium-entry-due-date").fill(toDateInput(entryDue));
  await page.getByTestId("finance-client-picker-trigger").click();
  await fillRelationSearchIfVisible(page, "finance-client-picker", clientName);
  await page.getByRole("option", { name: clientName, exact: true }).click();
  await page.getByLabel("Quantidade de parcelas").fill("6");
  await page.getByTestId("honorarium-first-due-date").fill(toDateInput(statePlanFirstDue));
  await capture(page, "27-financeiro-plano-com-entrada.png", testInfo.project.name);
  await page.getByRole("button", { name: "Pré-visualizar parcelas" }).click();
  await expect(page.getByTestId("honorarium-preview-installment")).toHaveCount(6);
  await page.getByRole("button", { name: "Confirmar plano de honorários" }).click();
  await expect(page.getByText("Plano de honorários confirmado.")).toBeVisible({ timeout: 20_000 });

  const statePlan = page.getByTestId("honorarium-plan-card").filter({ hasText: statePlanDescription });
  await expect(statePlan).toBeVisible({ timeout: 20_000 });
  await expect(statePlan).toContainText(`Entrada · R$ 600,00 · em aberto · vence ${toDateInput(entryDue)}`);
  await statePlan.getByRole("button", { name: "Ver parcelas" }).click();
  await statePlan.getByRole("button", { name: "Alterar vencimento da entrada" }).click();
  await statePlan.getByTestId("honorarium-entry-edit-due-date").fill(toDateInput(tomorrow));
  await statePlan.getByRole("button", { name: "Salvar vencimento da entrada" }).click();
  await expect(statePlan).toContainText(`Entrada · R$ 600,00 · em aberto · vence ${toDateInput(tomorrow)}`);
  await statePlan.getByRole("button", { name: "Marcar entrada como recebida" }).click();
  await statePlan.getByTestId("honorarium-entry-confirm-received-date").fill(toDateInput(entryReceivedOn));
  await statePlan.getByRole("button", { name: "Confirmar recebimento da entrada" }).click();
  await expect(statePlan).toContainText(`Entrada · R$ 600,00 · recebida em ${toDateInput(entryReceivedOn)}`);
  await expect(statePlan.getByLabel(/Recebido R\$\s?600,00/u)).toBeVisible();
  await expect(statePlan.getByLabel(/A receber R\$\s?2\.400,00/u)).toBeVisible();
  await statePlan.getByRole("button", { name: "Corrigir data recebida" }).click();
  const correctedEntryDate = shiftCivilDate(day, -2);
  await statePlan.getByTestId("honorarium-entry-confirm-received-date").fill(toDateInput(correctedEntryDate));
  await statePlan.getByRole("button", { name: "Salvar data recebida da entrada" }).click();
  await expect(statePlan).toContainText(`Entrada · R$ 600,00 · recebida em ${toDateInput(correctedEntryDate)}`);
  await statePlan.getByRole("button", { name: "Desfazer recebimento da entrada" }).click();
  await statePlan.getByRole("button", { name: "Confirmar reversão da entrada" }).click();
  await expect(statePlan).toContainText(`Entrada · R$ 600,00 · em aberto · vence ${toDateInput(tomorrow)}`);
  await expect(statePlan.getByLabel(/Recebido R\$\s?0,00/u)).toBeVisible();
  await expect(statePlan.getByLabel(/A receber R\$\s?3\.000,00/u)).toBeVisible();
  await statePlan.getByRole("button", { name: "Marcar entrada como recebida" }).click();
  await statePlan.getByTestId("honorarium-entry-confirm-received-date").fill(toDateInput(entryReceivedOn));
  await statePlan.getByRole("button", { name: "Confirmar recebimento da entrada" }).click();
  await expect(statePlan).toContainText(`Entrada · R$ 600,00 · recebida em ${toDateInput(entryReceivedOn)}`);
  await statePlan.getByRole("button", { name: "Alterar vencimento da parcela 4 de 6" }).click();
  await statePlan.getByTestId("honorarium-due-4").fill(toDateInput(tomorrow));
  await statePlan.getByRole("button", { name: "Revisar novo vencimento" }).click();
  await statePlan.getByRole("button", { name: "Confirmar novo vencimento da parcela 4" }).click();
  await expect(statePlan.getByText("Vencimento da parcela 4 atualizado.")).toBeVisible({ timeout: 20_000 });
  await statePlan.getByRole("button", { name: "Marcar parcela 1 de 6 como recebida" }).click();
  await expect(statePlan.getByText(/Confirme o recebimento de R\$\s?400,00/u)).toBeVisible();
  await statePlan.getByRole("button", { name: "Confirmar recebimento da parcela 1 de 6" }).click();
  await statePlan.getByRole("button", { name: "Marcar parcela 2 de 6 como recebida" }).click();
  await expect(statePlan.getByText(/Confirme o recebimento de R\$\s?400,00/u)).toBeVisible();
  await statePlan.getByRole("button", { name: "Confirmar recebimento da parcela 2 de 6" }).click();
  await expect(statePlan.getByText("2 de 6 parcelas pagas · 4 faltam · 1 vencida")).toBeVisible({ timeout: 20_000 });
  await expect(statePlan.getByLabel(/Recebido R\$\s?1\.400,00/u)).toBeVisible();
  await expect(statePlan.getByLabel(/A receber R\$\s?1\.600,00/u)).toBeVisible();
  await statePlan.scrollIntoViewIfNeeded();
  await statePlan.getByRole("button", { name: "Ocultar parcelas" }).click();
  await expect(statePlan.getByRole("button", { name: "Ver parcelas" })).toBeVisible();
  await statePlan.scrollIntoViewIfNeeded();
  await capture(page, "25-financeiro.png", testInfo.project.name);
  await statePlan.getByRole("button", { name: "Ver parcelas" }).click();
  await expect(statePlan.getByRole("button", { name: "Ocultar parcelas" })).toBeVisible();
  await statePlan.scrollIntoViewIfNeeded();
  await capture(page, "25-financeiro-parcelas-expandidas.png", testInfo.project.name);

  await statePlan.getByRole("button", { name: "Desfazer recebimento da parcela 1 de 6" }).click();
  await statePlan.getByRole("button", { name: "Confirmar reversão do recebimento da parcela 1 de 6" }).click();
  await expect(statePlan.getByText("1 de 6 parcelas pagas · 5 faltam · 2 vencidas")).toBeVisible({ timeout: 20_000 });

  await statePlan.getByRole("button", { name: "Cancelar parcela 3 de 6" }).click();
  await expect(statePlan.getByText(/Cancelar a parcela de/)).toBeVisible();
  await statePlan.getByRole("button", { name: "Confirmar cancelamento da parcela 3 de 6" }).click();
  await expect(statePlan.getByText("1 cancelada · denominador original: 6 parcelas")).toBeVisible({ timeout: 20_000 });
  await expect(statePlan.getByText(/Parcelas canceladas · fora do cálculo do saldo/u)).toBeVisible();

  const outsideFilterDescriptions: string[] = [];
  for (let index = 1; index <= 51; index += 1) {
    const description = `${fixture} · Histórico ${String(index).padStart(2, "0")}`;
    outsideFilterDescriptions.push(description);
    const response = await page.context().request.post(`${E2E_API_BASE_URL}/api/financial-entries`, {
      headers: { Origin: E2E_WEB_BASE_URL, Cookie: cookie, "Sec-Fetch-Site": "same-origin" },
      data: { clientId: otherClientBody.item.id, caseId: null, matterId: null, kind: "income", description, amountCents: 12_345, dueOn: day },
    });
    expect(response.status(), await response.text()).toBe(201);
  }
  const otherClientListResponse = await request.get(`${E2E_API_BASE_URL}/api/financial-entries?clientId=${encodeURIComponent(otherClientBody.item.id)}`, {
    headers: { Origin: E2E_WEB_BASE_URL, Cookie: cookie },
  });
  expect(otherClientListResponse.status()).toBe(200);
  const otherClientFirstPage = await otherClientListResponse.json() as { items: Array<{ clientId: string; description: string }>; nextCursor: string | null };
  expect(otherClientFirstPage.items).toHaveLength(50);
  expect(otherClientFirstPage.items.every((item) => item.clientId === otherClientBody.item.id)).toBe(true);
  expect(otherClientFirstPage.nextCursor).toBeTruthy();
  const otherClientSecondPageResponse = await request.get(`${E2E_API_BASE_URL}/api/financial-entries?clientId=${encodeURIComponent(otherClientBody.item.id)}&cursor=${encodeURIComponent(otherClientFirstPage.nextCursor!)}`, {
    headers: { Origin: E2E_WEB_BASE_URL, Cookie: cookie },
  });
  expect(otherClientSecondPageResponse.status()).toBe(200);
  const otherClientSecondPage = await otherClientSecondPageResponse.json() as { items: Array<{ clientId: string; description: string }>; nextCursor: string | null };
  expect(otherClientSecondPage.items).toHaveLength(1);
  expect(otherClientSecondPage.items[0]?.clientId).toBe(otherClientBody.item.id);
  expect(otherClientSecondPage.nextCursor).toBeNull();

  const mainScopeResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return response.request().method() === "GET" && url.origin === E2E_API_BASE_URL && url.pathname === "/api/financial-entries"
      && url.searchParams.get("clientId") === clientBody.item.id && url.searchParams.get("caseId") === caseBody.item.id;
  });
  await page.goto(`/financeiro?clientId=${encodeURIComponent(clientBody.item.id)}&caseId=${encodeURIComponent(caseBody.item.id)}`);
  await openFinanceTab(page);
  expect((await mainScopeResponse).status()).toBe(200);
  await expect(page.getByTestId("finance-scope-filter")).toContainText(clientName);
  await expect(page.getByTestId("finance-scope-filter")).toContainText(caseLabel);
  await expect(page.getByTestId("financial-entry-row")).toHaveCount(3);
  await expect(page.getByTestId("financial-entry-row").filter({ hasText: firstPlanDescription })).toHaveCount(3);
  await expect(page.getByTestId("financial-entry-row").filter({ hasText: statePlanDescription })).toHaveCount(0);
  await expect(page.getByTestId("financial-entry-row").filter({ hasText: outsideFilterDescriptions[0]! })).toHaveCount(0);

  const otherScopeResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return response.request().method() === "GET" && url.origin === E2E_API_BASE_URL && url.pathname === "/api/financial-entries"
      && url.searchParams.get("clientId") === otherClientBody.item.id && !url.searchParams.has("caseId");
  });
  await page.goto(`/financeiro?clientId=${encodeURIComponent(otherClientBody.item.id)}`);
  await openFinanceTab(page);
  expect((await otherScopeResponse).status()).toBe(200);
  await expect(page.getByTestId("finance-scope-filter")).toContainText(otherClientName);
  await expect(page.getByTestId("financial-entry-row")).toHaveCount(50);
  const secondPageDescription = otherClientSecondPage.items[0]!.description;
  await expect(page.getByTestId("financial-entry-row").filter({ hasText: secondPageDescription })).toHaveCount(0);
  await page.getByRole("button", { name: "Carregar mais lançamentos" }).click();
  await expect(page.getByTestId("financial-entry-row")).toHaveCount(51);
  await expect(page.getByTestId("financial-entry-row").filter({ hasText: secondPageDescription })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Carregar mais lançamentos" })).toHaveCount(0);

  const archivedClientResponse = await page.context().request.post(`${E2E_API_BASE_URL}/api/clients/${encodeURIComponent(clientBody.item.id)}/status`, {
    headers: { Origin: E2E_WEB_BASE_URL, Cookie: cookie, "Sec-Fetch-Site": "same-origin" },
    data: { status: "archived", expectedUpdatedAt: clientBody.item.updatedAt },
  });
  expect(archivedClientResponse.status()).toBe(200);
  const archivedCaseResponse = await page.context().request.post(`${E2E_API_BASE_URL}/api/court-cases/${encodeURIComponent(caseBody.item.id)}/status`, {
    headers: { Origin: E2E_WEB_BASE_URL, Cookie: cookie, "Sec-Fetch-Site": "same-origin" },
    data: { status: "archived", expectedUpdatedAt: caseBody.item.updatedAt },
  });
  expect(archivedCaseResponse.status()).toBe(200);
  await page.reload();
  await expect(page.getByTestId("workspace-session-bar")).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
  const archivedScopeResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return response.request().method() === "GET" && url.origin === E2E_API_BASE_URL && url.pathname === "/api/financial-entries"
      && url.searchParams.get("clientId") === clientBody.item.id && url.searchParams.get("caseId") === caseBody.item.id;
  });
  await page.goto(`/financeiro?clientId=${encodeURIComponent(clientBody.item.id)}&caseId=${encodeURIComponent(caseBody.item.id)}`);
  await openFinanceTab(page);
  expect((await archivedScopeResponse).status()).toBe(200);
  await expect(page.getByTestId("finance-scope-filter")).toContainText(`${clientName} · Arquivado`);
  await expect(page.getByTestId("finance-scope-filter")).toContainText(`${caseLabel} · Arquivado`);
  await expect(page.getByTestId("financial-entry-row")).toHaveCount(3);
  await page.getByRole("button", { name: "Remover filtro e ver o escritório todo" }).click();
  await expect(page.getByTestId("finance-scope-filter")).toHaveCount(0);
  const officeRows = page.getByTestId("financial-entry-row");
  await expect(officeRows).toHaveCount(50);
  const firstPageRowCount = await officeRows.count();
  await page.getByRole("button", { name: "Carregar mais lançamentos" }).click();
  await expect.poll(() => officeRows.count()).toBeGreaterThan(firstPageRowCount);
  await expect(officeRows.filter({ hasText: outsideFilterDescriptions[0]! })).toHaveCount(1);
});
